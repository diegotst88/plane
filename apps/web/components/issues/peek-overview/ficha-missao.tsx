/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

// Ficha "missão" da Super Seg: cabeçalho de Ordem de Serviço em papel, com logo, carimbo de guerra,
// propriedades da tarefa, faixa de atraso e os dados da OS lidos da descrição.
// Textos em pt-BR de propósito: a tela foi feita só para a Super Seg.

import type { ReactNode } from "react";
import { observer } from "mobx-react";
import type { TIssue } from "@plane/types";
import { getFileURL } from "@plane/utils";
// hooks
import { useLabel } from "@/hooks/store/use-label";
import { useMember } from "@/hooks/store/use-member";
import { useProject } from "@/hooks/store/use-project";
import { useProjectState } from "@/hooks/store/use-project-state";
// agenda (datas e textos de atraso)
import { diasEntre, paraISO, somarDias, textoAtraso } from "../../home/agenda/util";

// ---------- leitura dos dados da OS na descrição ----------
const CAMPOS: Record<string, RegExp> = {
  servico: /^servi[cç]o\s*:/i,
  contato: /^nome do respons[aá]vel( \(cliente\))?\s*:/i,
  telefone: /^telefone\s*:/i,
  endereco: /^endere[cç]o\s*:/i,
  email: /^e-?mail\s*:/i,
  valor: /^valor comercial\s*:/i,
  budget: /^budget\s*:/i,
  cnpj: /^cnpj\s*:/i,
  orcamento: /^n[uú]mero do or[cç]amento\s*:/i,
  cliente: /^(cliente|raz[aã]o social)\s*:/i,
};
type TDadosOS = Partial<Record<keyof typeof CAMPOS, string>>;

export const lerDadosOS = (html: string | undefined | null): TDadosOS => {
  if (!html) return {};
  const texto = html
    .replace(/<\/(p|li|h[1-6]|div)>|<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");
  const dados: TDadosOS = {};
  for (const linha of texto.split("\n").map((l) => l.trim())) {
    for (const [chave, re] of Object.entries(CAMPOS)) {
      const k = chave as keyof typeof CAMPOS;
      if (!dados[k] && re.test(linha)) dados[k] = linha.replace(re, "").trim();
    }
  }
  return dados;
};

const formatar = (iso?: string | null) => {
  if (!iso) return null;
  const [a, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${a}`;
};

const PRIORIDADES: Record<string, { nome: string; cor: string }> = {
  urgent: { nome: "▲ URGENTE", cor: "#b71c1c" },
  high: { nome: "▲ ALTA", cor: "#c0692b" },
  medium: { nome: "■ MÉDIA", cor: "#9a7d0a" },
  low: { nome: "▼ BAIXA", cor: "#2e7d4f" },
  none: { nome: "— SEM PRIORIDADE", cor: "#6b7280" },
};

export const ESTILO_MISSAO = `
.missao-papel { background: radial-gradient(circle at 20% 8%, #fbf7ec 0, #f4eedf 55%, #efe7d3 100%); color: #1f2933; }
.missao-rot { font-size: 10px; letter-spacing: 1.6px; color: #4b5563; font-weight: 700; text-transform: uppercase; }
.missao-val { font-size: 14px; margin-top: 3px; color: #1f2933; }
.missao-campo { padding: 7px 0 8px; border-bottom: 1px dashed #c9bfa6; min-width: 0; }
.missao-sec { margin-top: 22px; padding-left: 16px; border-left: 6px solid #1f3a5f; }
.missao-sec h2 { font-size: 19px; font-weight: 500; letter-spacing: .5px; color: #111827; margin-bottom: 4px; }
.missao-sec h2 .n { margin-right: 8px; }
@keyframes missao-carimbar { 0% { opacity: 0; transform: rotate(-8deg) scale(2.2); } 70% { opacity: 1; transform: rotate(-8deg) scale(.95); } 100% { opacity: .95; transform: rotate(-8deg) scale(1); } }
.missao-carimbo { animation: missao-carimbar .5s cubic-bezier(.2,1.4,.4,1) both; mix-blend-mode: multiply; }
`;

export function SecaoMissao({
  n,
  titulo,
  cor,
  sub,
  children,
}: {
  n: string;
  titulo: string;
  cor: string;
  sub?: string;
  children?: ReactNode;
}) {
  return (
    <div className="missao-sec" style={{ borderColor: cor }}>
      <h2>
        <span className="n" style={{ color: cor }}>
          {n}
        </span>
        {titulo}
        {sub && <span style={{ fontSize: 12, color: "#6b7280", marginLeft: 8 }}>{sub}</span>}
      </h2>
      {children}
    </div>
  );
}

function Carimbo({ numero, linha3, cor }: { numero: string; linha3: string; cor: string }) {
  return (
    <svg className="missao-carimbo" viewBox="0 0 300 190" width={200} height={127} aria-hidden>
      <defs>
        <filter id="missao-gasto" x="-10%" y="-10%" width="120%" height="120%">
          <feTurbulence type="fractalNoise" baseFrequency="1.2" numOctaves="2" seed="7" result="ruido" />
          <feColorMatrix
            in="ruido"
            type="matrix"
            values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -1.5 1.45"
            result="buracos"
          />
          <feComposite in="SourceGraphic" in2="buracos" operator="in" result="tinta" />
          <feTurbulence type="turbulence" baseFrequency="0.035" numOctaves="2" seed="3" result="ondas" />
          <feDisplacementMap in="tinta" in2="ondas" scale="4" />
        </filter>
      </defs>
      <g filter="url(#missao-gasto)" fill="none" stroke={cor} fontFamily="'Courier New', monospace" fontWeight={900}>
        <rect x="8" y="8" width="284" height="174" rx="6" strokeWidth="7" />
        <rect x="20" y="20" width="260" height="150" rx="3" strokeWidth="2.5" />
        <text x="150" y="52" fill={cor} stroke="none" fontSize="20" textAnchor="middle" letterSpacing="3">
          ★ ORDEM DE SERVIÇO ★
        </text>
        <line x1="34" y1="64" x2="266" y2="64" strokeWidth="2.5" />
        <text
          x="150"
          y="112"
          fill={cor}
          stroke="none"
          fontSize={numero.length > 7 ? 34 : 46}
          textAnchor="middle"
          letterSpacing="2"
        >
          Nº {numero}
        </text>
        <line x1="34" y1="128" x2="266" y2="128" strokeWidth="2.5" />
        <text
          x="150"
          y="156"
          fill={cor}
          stroke="none"
          fontSize={linha3.length > 18 ? 13 : 17}
          textAnchor="middle"
          letterSpacing="4"
        >
          {linha3}
        </text>
      </g>
    </svg>
  );
}

type Props = {
  issue: TIssue;
  disabled?: boolean;
  atualizar: (dados: Partial<TIssue>) => void;
};

export const FichaMissao = observer(function FichaMissao({ issue, disabled, atualizar }: Props) {
  const { getProjectById } = useProject();
  const { getStateById, getProjectStates } = useProjectState();
  const { getUserDetails } = useMember();
  const { getLabelById } = useLabel();

  const projeto = getProjectById(issue.project_id);
  const estado = getStateById(issue.state_id);
  const dados = lerDadosOS(issue.description_html);
  const hoje = paraISO(new Date());

  // número da OS: o começo do título ("37842 | Cliente") ou o identificador da tarefa
  const numeroTitulo = issue.name.match(/^\s*(\d{3,})\s*[|\-–]/)?.[1];
  const identificador = `${projeto?.identifier ?? ""}-${issue.sequence_id}`;
  const numero = numeroTitulo ?? dados.orcamento ?? identificador;
  const cliente = dados.cliente ?? (numeroTitulo ? issue.name.replace(/^\s*\d+\s*[|\-–]\s*/, "") : undefined);

  const encerrada = estado?.group === "completed" || estado?.group === "cancelled";
  const dia = issue.target_date || issue.start_date || null;
  const atraso = !encerrada && dia && dia < hoje ? diasEntre(dia, hoje) : 0;
  const linha3 =
    estado?.group === "completed"
      ? "MISSÃO CUMPRIDA"
      : atraso > 0
        ? "MISSÃO EM ATRASO"
        : (estado?.name ?? "").toUpperCase();
  const corCarimbo = estado?.group === "completed" ? "#1b5e20" : "#8e1b1b";
  const prioridade = PRIORIDADES[issue.priority ?? "none"] ?? PRIORIDADES.none;

  const concluir = () => {
    const alvo = [...(getProjectStates(issue.project_id) ?? [])]
      .sort((a, b) => a.sequence - b.sequence)
      .find((s) => s.group === "completed");
    if (alvo) atualizar({ state_id: alvo.id });
  };

  const botao = "rounded-sm border px-2.5 py-1 text-[12px] font-bold";

  return (
    <div className="relative">
      <style>{ESTILO_MISSAO}</style>
      <div className="absolute -top-2 right-0">
        <Carimbo numero={numero} linha3={linha3} cor={corCarimbo} />
      </div>

      {/* cabeçalho */}
      <div className="flex flex-wrap items-start gap-5 pr-[210px]">
        <div className="flex items-center gap-3 border-r-2 pr-5" style={{ borderColor: "#1f3a5f" }}>
          <img src="/superseg/logo_symbol.png" alt="" style={{ height: 58, width: "auto" }} />
          <div>
            {/* i18n-ignore: nome da empresa */}
            <div style={{ fontSize: 26, letterSpacing: 2, color: "#1f3a5f", fontWeight: 600, lineHeight: 1 }}>
              SUPER SEG
            </div>
            <div style={{ fontSize: 9, letterSpacing: 1.5, color: "#2e7d4f", fontWeight: 700, marginTop: 5 }}>
              ASSESSORIA EM SEGURANÇA E MEDICINA DO TRABALHO
            </div>
            <div style={{ fontSize: 9, letterSpacing: 1.4, color: "#6b7280", marginTop: 3 }}>
              MAUÁ / SP · DESDE 2013
            </div>
          </div>
        </div>
        <div>
          <div className="missao-rot">Ordem de serviço · {identificador}</div>
          <div style={{ fontSize: 28, marginTop: 2, color: "#1f2933" }}>
            OS Nº <span style={{ color: "#9b2c2c" }}>{numero}</span>
          </div>
          <div style={{ fontSize: 9, letterSpacing: 1.4, color: "#9b2c2c", marginTop: 2 }}>
            USO INTERNO · NÃO ENVIAR AO CLIENTE
          </div>
        </div>
      </div>

      {/* propriedades da tarefa */}
      <div className="mt-8 grid grid-cols-2 gap-x-6 border-t-2 pt-2 md:grid-cols-4" style={{ borderColor: "#1f3a5f" }}>
        <div className="missao-campo">
          <div className="missao-rot">Estado</div>
          <div className="missao-val">
            <span
              className="inline-block rounded-full px-2.5 py-0.5 text-[12px] font-bold text-white"
              style={{ background: estado?.color ?? "#6b7280" }}
            >
              ● {(estado?.name ?? "—").toUpperCase()}
            </span>
          </div>
        </div>
        <div className="missao-campo">
          <div className="missao-rot">Prioridade</div>
          <div className="missao-val" style={{ color: prioridade.cor, fontWeight: 700, letterSpacing: 1 }}>
            {prioridade.nome}
          </div>
        </div>
        <div className="missao-campo">
          <div className="missao-rot">Responsáveis</div>
          <div className="missao-val flex flex-wrap gap-1">
            {issue.assignee_ids.length === 0 && "A definir"}
            {issue.assignee_ids.map((id) => {
              const u = getUserDetails(id);
              const foto = u?.avatar_url ? getFileURL(u.avatar_url) : undefined;
              return foto ? (
                <img
                  key={id}
                  src={foto}
                  alt={u?.display_name}
                  title={u?.display_name}
                  className="h-6 w-6 rounded-full object-cover"
                />
              ) : (
                <span
                  key={id}
                  title={u?.display_name}
                  className="grid h-6 w-6 place-items-center rounded-full text-[10px] font-bold text-white"
                  style={{ background: "#1f3a5f" }}
                >
                  {(u?.first_name || u?.display_name || "?").slice(0, 2).toUpperCase()}
                </span>
              );
            })}
          </div>
        </div>
        <div className="missao-campo">
          <div className="missao-rot">Etiquetas</div>
          <div className="missao-val flex flex-wrap gap-1">
            {issue.label_ids.length === 0 && "—"}
            {issue.label_ids.map((id) => {
              const l = getLabelById(id);
              return l ? (
                <span
                  key={id}
                  className="rounded-full border px-2 text-[12px]"
                  style={{ borderColor: l.color, background: "#fffdf6" }}
                >
                  {l.name}
                </span>
              ) : null;
            })}
          </div>
        </div>
        <div className="missao-campo">
          <div className="missao-rot">Data de início</div>
          <div className="missao-val">{formatar(issue.start_date) ?? "—"}</div>
        </div>
        <div className="missao-campo">
          <div className="missao-rot">Prazo</div>
          <div className="missao-val" style={{ color: issue.target_date ? undefined : "#9b2c2c" }}>
            {formatar(issue.target_date) ?? "Sem prazo"}
          </div>
        </div>
        <div className="missao-campo">
          <div className="missao-rot">Criada em</div>
          <div className="missao-val">{formatar(issue.created_at) ?? "—"}</div>
        </div>
        <div className="missao-campo">
          <div className="missao-rot">Projeto</div>
          <div className="missao-val truncate">{projeto?.name}</div>
        </div>
      </div>

      {/* atraso */}
      {atraso > 0 && (
        <div
          className="mt-4 flex flex-wrap items-center gap-3 border-2 border-dashed px-3 py-2 text-[14px] font-semibold"
          style={{ borderColor: "#9b2c2c", background: "#fbe9e7", color: "#7f1d1d" }}
        >
          <span className="flex-1">
            ⚠ {textoAtraso(atraso)}
            {!issue.target_date ? " (sem prazo de entrega definido)" : ""}.
          </span>
          {!disabled && (
            <span className="flex gap-2">
              <button
                type="button"
                onClick={concluir}
                className={botao}
                style={{ background: "#2e7d4f", borderColor: "#2e7d4f", color: "#fff" }}
              >
                ✓ Feito
              </button>
              <button
                type="button"
                onClick={() => atualizar({ target_date: hoje })}
                className={botao}
                style={{ borderColor: "#7f1d1d", background: "#fff" }}
              >
                Faço hoje
              </button>
              <button
                type="button"
                onClick={() => atualizar({ target_date: somarDias(hoje, 1) })}
                className={botao}
                style={{ borderColor: "#7f1d1d", background: "#fff" }}
              >
                Amanhã
              </button>
            </span>
          )}
        </div>
      )}

      {/* dados da OS lidos da descrição */}
      {(cliente || dados.cnpj || dados.servico) && (
        <SecaoMissao n="01" titulo="OBJETIVO DA MISSÃO" cor="#1f3a5f">
          <div className="grid grid-cols-[1.6fr_1fr] gap-x-6">
            <div className="missao-campo">
              <div className="missao-rot">Cliente (razão social)</div>
              <div className="missao-val">{cliente ?? "A definir"}</div>
            </div>
            <div className="missao-campo">
              <div className="missao-rot">CNPJ</div>
              <div className="missao-val">{dados.cnpj ?? "—"}</div>
            </div>
          </div>
          {dados.servico && (
            <div className="missao-campo">
              <div className="missao-rot">O que deve ser feito</div>
              <div className="missao-val">{dados.servico}</div>
            </div>
          )}
        </SecaoMissao>
      )}

      {(dados.endereco || dados.contato || dados.telefone) && (
        <SecaoMissao n="02" titulo="LOCAL E PRAZO DE EXECUÇÃO" cor="#c0692b">
          <div className="missao-campo">
            <div className="missao-rot">Endereço completo</div>
            <div className="missao-val">{dados.endereco ?? "A definir"}</div>
          </div>
          <div className="grid grid-cols-3 gap-x-6">
            <div className="missao-campo">
              <div className="missao-rot">Contato no local</div>
              <div className="missao-val">{dados.contato ?? "A definir"}</div>
            </div>
            <div className="missao-campo">
              <div className="missao-rot">Telefone</div>
              <div className="missao-val">{dados.telefone ?? "—"}</div>
            </div>
            <div className="missao-campo">
              <div className="missao-rot">E-mail</div>
              <div className="missao-val truncate">{dados.email ?? "—"}</div>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-x-6">
            <div className="missao-campo">
              <div className="missao-rot">Início</div>
              <div className="missao-val">{formatar(issue.start_date) ?? "A combinar"}</div>
            </div>
            <div className="missao-campo">
              <div className="missao-rot">Prazo de entrega</div>
              <div className="missao-val" style={{ color: issue.target_date ? undefined : "#9b2c2c" }}>
                {formatar(issue.target_date) ?? "A definir"}
              </div>
            </div>
            <div className="missao-campo">
              <div className="missao-rot">Nº do orçamento</div>
              <div className="missao-val">{dados.orcamento ?? "—"}</div>
            </div>
          </div>
        </SecaoMissao>
      )}

      {(dados.valor || dados.budget) && (
        <SecaoMissao n="03" titulo="DADOS COMERCIAIS" cor="#1f3a5f">
          <div className="grid grid-cols-2 gap-x-6">
            <div className="missao-campo">
              <div className="missao-rot">Valor comercial</div>
              <div className="missao-val">{dados.valor ?? "—"}</div>
            </div>
            <div className="missao-campo">
              <div className="missao-rot">Budget</div>
              <div className="missao-val">{dados.budget ?? "—"}</div>
            </div>
          </div>
        </SecaoMissao>
      )}
    </div>
  );
});
