// Sincroniza as Ordens de Serviço do Plane com uma agenda do Google.
//
//   node sincronizar.mjs autorizar   -> abre o navegador para você entrar na conta Google (uma vez só)
//   node sincronizar.mjs             -> copia/atualiza as OS com data para a agenda "Ordens de Serviço (Plane)"
//
// Sem dependências: só Node 18+. Configuração em config.json (veja config.exemplo.json).
// Cada OS com data vira um evento de dia inteiro no prazo (ou na data de início, se não tiver prazo). Se a OS perder as datas
// ou for apagada no Plane, o evento some da agenda. Só mexe na agenda criada por este script.

import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { exec } from "node:child_process";

const DIR = path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, "$1"));
const CONFIG_FILE = path.join(DIR, "config.json");
const TOKEN_FILE = path.join(DIR, "google-token.json");
const LOG_FILE = path.join(DIR, "sincronizar.log");
const SCOPE = "https://www.googleapis.com/auth/calendar.app.created";
const GCAL = "https://www.googleapis.com/calendar/v3";

const log = (...a) => {
  const line = `[${new Date().toLocaleString("pt-BR")}] ${a.join(" ")}`;
  console.log(line);
  fs.appendFileSync(LOG_FILE, line + "\n");
};

if (!fs.existsSync(CONFIG_FILE)) {
  console.error("Falta o config.json. Copie config.exemplo.json para config.json e preencha.");
  process.exit(1);
}
const cfg = JSON.parse(fs.readFileSync(CONFIG_FILE, "utf8"));
const save = (f, o) => fs.writeFileSync(f, JSON.stringify(o, null, 2));

// ---------- Google OAuth (app de computador, redirecionamento para 127.0.0.1) ----------
async function autorizar() {
  const server = http.createServer();
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const redirect = `http://127.0.0.1:${server.address().port}`;
  const url =
    "https://accounts.google.com/o/oauth2/v2/auth?" +
    new URLSearchParams({
      client_id: cfg.google_client_id,
      redirect_uri: redirect,
      response_type: "code",
      scope: SCOPE,
      access_type: "offline",
      prompt: "consent",
    });
  console.log("Abrindo o navegador para entrar na conta Google...\nSe não abrir, copie este link:\n" + url);
  exec(`start "" "${url}"`);
  const code = await new Promise((resolve, reject) => {
    server.on("request", (req, res) => {
      const q = new URL(req.url, redirect).searchParams;
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(q.get("code") ? "<h2>Pronto! Pode fechar esta aba.</h2>" : "<h2>Autorização cancelada.</h2>");
      server.close();
      q.get("code") ? resolve(q.get("code")) : reject(new Error(q.get("error") || "sem código"));
    });
  });
  const tok = await tokenRequest({ code, redirect_uri: redirect, grant_type: "authorization_code" });
  if (!tok.refresh_token) throw new Error("O Google não devolveu refresh_token. Rode 'autorizar' de novo.");
  save(TOKEN_FILE, { refresh_token: tok.refresh_token });
  console.log("Conta Google conectada. Agora rode: node sincronizar.mjs");
}

async function tokenRequest(params) {
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: cfg.google_client_id, client_secret: cfg.google_client_secret, ...params }),
  });
  const j = await r.json();
  if (!r.ok) throw new Error("Google token: " + JSON.stringify(j));
  return j;
}

let accessToken;
async function gapi(method, p, body) {
  if (!accessToken) {
    if (!fs.existsSync(TOKEN_FILE)) throw new Error("Conta Google não conectada. Rode: node sincronizar.mjs autorizar");
    const { refresh_token } = JSON.parse(fs.readFileSync(TOKEN_FILE, "utf8"));
    accessToken = (await tokenRequest({ refresh_token, grant_type: "refresh_token" })).access_token;
  }
  const r = await fetch(GCAL + p, {
    method,
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (r.status === 204) return null;
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(`Google ${method} ${p}: ${r.status} ${JSON.stringify(j)}`), { status: r.status });
  return j;
}

// ---------- Plane ----------
async function plane(p) {
  const r = await fetch(cfg.plane_api_url.replace(/\/$/, "") + p, { headers: { "X-API-Key": cfg.plane_api_key } });
  if (!r.ok) throw new Error(`Plane ${p}: ${r.status} ${await r.text()}`);
  return r.json();
}

async function listar(p) {
  const out = [];
  let cursor;
  for (let i = 0; i < 100; i++) {
    const sep = p.includes("?") ? "&" : "?";
    const j = await plane(p + sep + "per_page=100" + (cursor ? `&cursor=${cursor}` : ""));
    out.push(...(j.results ?? j));
    if (!j.next_page_results || !j.next_cursor) break;
    cursor = j.next_cursor;
  }
  return out;
}

// ---------- Sincronização ----------
const addDays = (d, n) => {
  const x = new Date(d + "T12:00:00Z");
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
};

async function garantirAgenda() {
  const state = fs.existsSync(TOKEN_FILE) ? JSON.parse(fs.readFileSync(TOKEN_FILE, "utf8")) : {};
  if (state.calendar_id) {
    try {
      await gapi("GET", `/calendars/${encodeURIComponent(state.calendar_id)}`);
      return state.calendar_id;
    } catch (e) {
      if (e.status !== 404) throw e;
    }
  }
  const cal = await gapi("POST", "/calendars", {
    summary: cfg.nome_agenda || "Ordens de Serviço (Plane)",
    timeZone: cfg.fuso_horario || "America/Sao_Paulo",
  });
  save(TOKEN_FILE, { ...state, calendar_id: cal.id });
  log("Agenda criada:", cal.summary);
  return cal.id;
}

async function sincronizar() {
  const { workspace_slug: ws, projeto_id: pid } = cfg;
  const [projeto, estados, itens] = await Promise.all([
    plane(`/api/v1/workspaces/${ws}/projects/${pid}/`),
    listar(`/api/v1/workspaces/${ws}/projects/${pid}/states/`),
    listar(`/api/v1/workspaces/${ws}/projects/${pid}/work-items/`),
  ]);
  const nomeEstado = Object.fromEntries(estados.map((s) => [s.id, s.name]));
  const calId = await garantirAgenda();
  const calPath = `/calendars/${encodeURIComponent(calId)}/events`;

  // eventos já criados por este script, indexados pelo id da OS
  const existentes = new Map();
  let pageToken;
  do {
    const j = await gapi("GET", `${calPath}?maxResults=2500&showDeleted=false${pageToken ? `&pageToken=${pageToken}` : ""}`);
    for (const ev of j.items ?? []) {
      const id = ev.extendedProperties?.private?.planeIssueId;
      if (id) existentes.set(id, ev);
    }
    pageToken = j.nextPageToken;
  } while (pageToken);

  let criados = 0, atualizados = 0, removidos = 0;
  const vistos = new Set();
  for (const it of itens) {
    // um evento de dia inteiro no prazo (data de vencimento); sem prazo, na data de início
    const dia = it.target_date || it.start_date;
    if (!dia) continue;
    vistos.add(it.id);
    const link = `${cfg.plane_web_url.replace(/\/$/, "")}/${ws}/browse/${projeto.identifier}-${it.sequence_id}/`;
    const evento = {
      summary: `${projeto.identifier}-${it.sequence_id} ${it.name}`,
      description:
        `Estado: ${nomeEstado[it.state] ?? "-"}\n` +
        `Início: ${it.start_date ?? "-"}\nPrazo: ${it.target_date ?? "-"}\n\nAbrir no Plane: ${link}`,
      start: { date: dia },
      end: { date: addDays(dia, 1) }, // no Google o fim de evento de dia inteiro é exclusivo
      source: { title: "Plane", url: link },
      extendedProperties: { private: { planeIssueId: it.id } },
      transparency: "transparent",
    };
    const atual = existentes.get(it.id);
    if (!atual) {
      await gapi("POST", calPath, evento);
      criados++;
    } else if (
      atual.summary !== evento.summary ||
      atual.description !== evento.description ||
      atual.start?.date !== evento.start.date ||
      atual.end?.date !== evento.end.date
    ) {
      await gapi("PATCH", `${calPath}/${atual.id}`, evento);
      atualizados++;
    }
  }
  for (const [id, ev] of existentes) {
    if (!vistos.has(id)) {
      await gapi("DELETE", `${calPath}/${ev.id}`);
      removidos++;
    }
  }
  log(`OK: ${itens.length} OS lidas, ${vistos.size} com data. Criados ${criados}, atualizados ${atualizados}, removidos ${removidos}.`);
}

const cmd = process.argv[2];
(cmd === "autorizar" ? autorizar() : sincronizar()).catch((e) => {
  log("ERRO:", e.message);
  process.exit(1);
});
