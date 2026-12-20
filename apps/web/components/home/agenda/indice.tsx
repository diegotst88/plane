/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

// Índice do colaborador (foto + pontuação automática) e ranking da equipe para administradores.

import { useState } from "react";
import { observer } from "mobx-react";
import useSWR from "swr";
import { getFileURL } from "@plane/utils";
// hooks
import { useMember } from "@/hooks/store/use-member";
import { useProjectState } from "@/hooks/store/use-project-state";
// services
import { UserService } from "@/services/user.service";
// local
import { EditarAvisos } from "./config-avisos";
import type { TConfigAvisos, TIndice, TTarefa } from "./util";
import { calcularIndice, nivelDe } from "./util";

const userService = new UserService();

export const buscarTarefasDe = async (workspaceSlug: string, userId: string) => {
  const r = await userService.getUserProfileIssues(workspaceSlug, userId, { assignees: userId, per_page: 1000 });
  const res: unknown = r?.results;
  if (Array.isArray(res)) return res as TTarefa[];
  return Object.values((res ?? {}) as Record<string, { results?: TTarefa[] }>).flatMap((g) => g.results ?? []);
};

export function Foto({ url, nome, tamanho = 56 }: { url?: string | null; nome: string; tamanho?: number }) {
  const src = url ? getFileURL(url) : undefined;
  if (src)
    return (
      <img
        src={src}
        alt={nome}
        className="shrink-0 rounded-full object-cover"
        style={{ width: tamanho, height: tamanho, border: "3px solid #fff", boxShadow: "0 2px 6px rgba(0,0,0,.25)" }}
      />
    );
  return (
    <span
      className="grid shrink-0 place-items-center rounded-full font-bold text-white"
      style={{
        width: tamanho,
        height: tamanho,
        background: "#546e7a",
        fontSize: tamanho / 2.4,
        border: "3px solid #fff",
        boxShadow: "0 2px 6px rgba(0,0,0,.25)",
      }}
    >
      {(nome || "?").slice(0, 1).toUpperCase()}
    </span>
  );
}

function Anel({ indice, cor }: { indice: number | null; cor: string }) {
  const r = 30;
  const c = 2 * Math.PI * r;
  return (
    <svg width="76" height="76" viewBox="0 0 76 76" className="shrink-0">
      <circle cx="38" cy="38" r={r} fill="none" stroke="#e0e0e0" strokeWidth="8" />
      <circle
        cx="38"
        cy="38"
        r={r}
        fill="none"
        stroke={cor}
        strokeWidth="8"
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={c * (1 - (indice ?? 0) / 100)}
        transform="rotate(-90 38 38)"
        style={{ transition: "stroke-dashoffset .8s ease" }}
      />
      <text x="38" y="44" textAnchor="middle" fontSize="20" fontWeight="700" fill={cor}>
        {indice ?? "—"}
      </text>
    </svg>
  );
}

const pct = (v: number | null) => (v === null ? "—" : `${Math.round(v * 100)}%`);

export function MeuIndice({ nome, avatar, indice }: { nome: string; avatar?: string | null; indice: TIndice }) {
  const [explicar, setExplicar] = useState(false);
  const nivel = nivelDe(indice.indice);
  const cor = nivel?.cor ?? "#90a4ae";
  return (
    <div className="rounded-md border border-subtle p-4">
      <div className="text-sm mb-3 font-semibold">Meu índice (últimos 30 dias)</div>
      <div className="flex items-center gap-3">
        <Foto url={avatar} nome={nome} />
        <Anel indice={indice.indice} cor={cor} />
      </div>
      <div className="text-sm mt-2 font-semibold" style={{ color: cor }}>
        {nivel ? `${nivel.emoji} ${nivel.nome}` : "Poucos dados ainda"}
      </div>
      <div className="text-xs mt-1 text-placeholder">{indice.pontos} pontos</div>
      <div className="text-xs mt-3 grid grid-cols-2 gap-x-3 gap-y-1">
        <span>✅ No prazo</span>
        <span className="text-right font-semibold">{indice.noPrazo}</span>
        <span>🕒 Com atraso</span>
        <span className="text-right font-semibold">{indice.comAtraso}</span>
        <span>⚠ Atrasadas abertas</span>
        <span className="text-right font-semibold" style={{ color: indice.atrasadasAbertas ? "#c62828" : undefined }}>
          {indice.atrasadasAbertas}
        </span>
        <span>Pontualidade</span>
        <span className="text-right font-semibold">{pct(indice.pontualidade)}</span>
      </div>
      <button type="button" onClick={() => setExplicar(!explicar)} className="text-xs mt-3 underline opacity-70">
        {explicar ? "Fechar" : "Como a pontuação funciona"}
      </button>
      {explicar && (
        <div className="text-xs mt-2 space-y-1 leading-relaxed text-secondary">
          <p>
            <strong>Índice de 0 a 100</strong>: 60% é a pontualidade (das tarefas com prazo que você concluiu, quantas
            foram no prazo) e 40% é ficar em dia (quanto do que venceu você não deixou parado).
          </p>
          <p>
            Ele compara proporções, então quem tem mais ou menos tarefas é medido do mesmo jeito. Só contam as tarefas
            em que você é o responsável.
          </p>
          <p>
            <strong>Pontos</strong>: concluída no prazo +10, com atraso +4, sem prazo +3. Cada dia de atraso de uma
            tarefa aberta tira 2 pontos, até no máximo 20 por tarefa. Urgente vale 2×, Essencial 1,5× e Não esquecer
            1,2×.
          </p>
          <p>
            Rotinas com horário e aniversários não entram na conta. Com menos de 3 tarefas no período, o índice fica em
            branco.
          </p>
        </div>
      )}
    </div>
  );
}

// ---------- ranking (só administradores) ----------
export const RankingEquipe = observer(function RankingEquipe({
  workspaceSlug,
  hoje,
  configDe,
  salvarConfig,
}: {
  workspaceSlug: string;
  hoje: string;
  configDe: (userId: string) => TConfigAvisos;
  salvarConfig: (userId: string, pessoa: string, c: TConfigAvisos) => void;
}) {
  const {
    workspace: { getWorkspaceMemberIds },
    getUserDetails,
  } = useMember();
  const { getStateById } = useProjectState();
  const ids = getWorkspaceMemberIds(workspaceSlug);
  const { data, isLoading } = useSWR(
    ids.length ? `AGENDA_RANKING_${workspaceSlug}_${ids.join(",")}` : null,
    async () => {
      const lista = await Promise.all(
        ids.map(async (id) => ({ id, tarefas: await buscarTarefasDe(workspaceSlug, id) }))
      );
      return lista;
    },
    { revalidateOnFocus: false, refreshInterval: 300000 }
  );

  const linhas = (data ?? [])
    .map(({ id, tarefas }) => {
      const u = getUserDetails(id);
      return {
        id,
        nome: u ? `${u.first_name} ${u.last_name}`.trim() || u.display_name : "—",
        avatar: u?.avatar_url,
        indice: calcularIndice(tarefas, (t) => getStateById(t.state_id)?.group, hoje),
      };
    })
    .sort((a, b) => (b.indice.indice ?? -1) - (a.indice.indice ?? -1) || b.indice.pontos - a.indice.pontos);

  return (
    <div className="mt-8 rounded-md border border-subtle p-5">
      <div className="mb-1 flex items-center gap-2">
        <span className="text-xl">🏅</span>
        <span className="text-lg font-semibold">Ranking da equipe</span>
        <span className="text-xs ml-2 rounded-sm bg-layer-1 px-2 py-0.5 text-placeholder">só administradores veem</span>
      </div>
      <p className="text-xs mb-4 text-placeholder">
        Ordenado pelo índice dos últimos 30 dias; empate é decidido pelos pontos. Em ⚙ Avisos você define, para cada
        pessoa, de quanto em quanto tempo a agenda cobra as atrasadas e repete o aviso das rotinas.
      </p>
      {isLoading && <p className="text-sm text-placeholder">Calculando...</p>}
      <div className="flex flex-col gap-2">
        {linhas.map((l, i) => {
          const nivel = nivelDe(l.indice.indice);
          const cor = nivel?.cor ?? "#90a4ae";
          const medalha = ["🥇", "🥈", "🥉"][i];
          return (
            <div key={l.id} className="flex items-center gap-3 rounded-md px-3 py-2 hover:bg-layer-1">
              <span className="text-lg w-8 text-center font-bold">
                {l.indice.indice !== null && medalha ? medalha : `${i + 1}º`}
              </span>
              <Foto url={l.avatar} nome={l.nome} tamanho={40} />
              <div className="min-w-0 flex-1">
                <div className="text-sm truncate font-medium">{l.nome}</div>
                <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-layer-2">
                  <div
                    className="h-full rounded-full"
                    style={{ width: `${l.indice.indice ?? 0}%`, background: cor, transition: "width .8s ease" }}
                  />
                </div>
              </div>
              <div className="w-40 text-right">
                <div className="text-sm font-bold" style={{ color: cor }}>
                  {l.indice.indice ?? "—"} {nivel ? nivel.emoji : ""}
                </div>
                <div className="text-xs text-placeholder">{nivel ? nivel.nome : "Poucos dados"}</div>
              </div>
              <div className="text-xs w-28 text-right text-placeholder">
                {l.indice.pontos} pts
                <br />
                {l.indice.atrasadasAbertas} atrasada(s)
              </div>
              <div className="flex shrink-0 justify-end">
                <EditarAvisos pessoa={l.nome} config={configDe(l.id)} aoSalvar={(c) => salvarConfig(l.id, l.nome, c)} />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
});
