/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { observer } from "mobx-react";
import useSWR from "swr";
import { cn } from "@plane/utils";
// components
import { useChatNames } from "@/components/chat/util";
import { ButtonAvatars } from "@/components/dropdowns/member/avatar";
import type { TTeamPersonRow } from "@/services/team.service";
import { teamService } from "@/services/team.service";
// local
import type { TOpenIssue } from "./root";
import { ago, plural, shortDate } from "./util";

const PEOPLE_INTERVAL = 30000;

export const peopleKey = (workspaceSlug: string) => `TEAM_PEOPLE_${workspaceSlug}`;

type Props = {
  workspaceSlug: string;
  selectedId: string | null;
  onOpenIssue: TOpenIssue;
  onOpenPerson: (userId: string) => void;
};

export const OnlineDot = ({ online }: { online: boolean }) => (
  <span
    className={cn("inline-block size-2 flex-shrink-0 rounded-full border", {
      "border-transparent bg-(--ss-data-success)": online,
      "border-strong bg-transparent": !online,
    })}
  />
);

export const People = observer(function People({ workspaceSlug, selectedId, onOpenIssue, onOpenPerson }: Props) {
  const { personName } = useChatNames();
  const [search, setSearch] = useState("");
  const [team, setTeam] = useState("");
  const { data, error } = useSWR(peopleKey(workspaceSlug), () => teamService.people(workspaceSlug), {
    refreshInterval: PEOPLE_INTERVAL,
  });

  const teams = [...new Set((data ?? []).flatMap((p) => p.teams))].toSorted((a, b) => a.localeCompare(b, "pt-BR"));
  const rows = (data ?? [])
    .filter((p) => !team || p.teams.includes(team))
    .filter((p) => personName(p.user_id).toLowerCase().includes(search.toLowerCase()))
    .toSorted(
      (a, b) => b.overdue_count - a.overdue_count || personName(a.user_id).localeCompare(personName(b.user_id), "pt-BR")
    );
  const overdue = rows.reduce((sum, p) => sum + p.overdue_count, 0);

  const doing = (p: TTeamPersonRow) => {
    if (p.time_off) return <span className="text-tertiary">🌴 De folga até {shortDate(p.time_off.end_date)}</span>;
    if (!p.now) return <span className="text-tertiary">Nada nas últimas 24 horas</span>;
    const { issue, since, timer } = p.now;
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onOpenIssue(issue);
        }}
        className="block w-full text-left hover:underline"
      >
        <span className="block truncate text-primary">
          <span className="text-tertiary">{issue.identifier}</span> {issue.name}
        </span>
        <span className="text-11 text-tertiary">
          {timer ? `⏱ Cronômetro ligado ${ago(since)}` : `Última ação ${ago(since)}`}
        </span>
      </button>
    );
  };

  const field =
    "rounded-md border border-strong bg-surface-1 px-2.5 py-1.5 text-13 text-primary outline-none placeholder:text-placeholder focus:border-accent-strong";
  const number = "px-3 py-2.5 text-right tabular-nums";

  return (
    <div className="flex flex-col gap-3 px-5 py-4">
      <div className="flex flex-wrap items-center gap-2">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Procurar pessoa"
          className={field}
        />
        {teams.length > 0 && (
          <select value={team} aria-label="Equipe" onChange={(e) => setTeam(e.target.value)} className={field}>
            <option value="">Todas as equipes</option>
            {teams.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        )}
        {data && (
          <span className="text-12 text-tertiary">
            {plural(rows.length, "pessoa", "pessoas")},{" "}
            {overdue ? plural(overdue, "tarefa em atraso", "tarefas em atraso") : "nenhuma tarefa em atraso"}
          </span>
        )}
      </div>
      <div className="overflow-x-auto rounded-lg border border-subtle">
        <table className="w-full min-w-[540px] table-fixed text-13">
          <thead>
            <tr className="border-b border-subtle bg-layer-1 text-left text-12 text-tertiary">
              <th className="w-[28%] px-3 py-2 font-medium">Pessoa</th>
              <th className="px-3 py-2 font-medium">Fazendo agora</th>
              <th className="w-[80px] px-3 py-2 text-right font-medium">Abertas</th>
              <th className="w-[88px] px-3 py-2 text-right font-medium">Em atraso</th>
              <th className="w-[104px] px-3 py-2 text-right font-medium" title="Entregues nos últimos 7 dias">
                Entregues 7d
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => (
              <tr
                key={p.user_id}
                onClick={() => onOpenPerson(p.user_id)}
                className={cn("cursor-pointer border-b border-subtle last:border-0 hover:bg-layer-1", {
                  "bg-layer-2": p.user_id === selectedId,
                })}
              >
                <td className="px-3 py-2.5">
                  <span className="flex items-center gap-2.5">
                    <ButtonAvatars showTooltip={false} userIds={p.user_id} size="sm" />
                    <span className="min-w-0">
                      <span className="flex items-center gap-1.5">
                        <button type="button" className="truncate font-medium text-primary">
                          {personName(p.user_id)}
                        </button>
                        <span title={p.online ? "Com o Plane aberto" : "Off-line"}>
                          <OnlineDot online={p.online} />
                        </span>
                      </span>
                      <span className="block truncate text-11 text-tertiary">
                        {p.title || p.teams.join(", ") || (p.role === 20 ? "Administrador" : "Membro")}
                      </span>
                    </span>
                  </span>
                </td>
                <td className="px-3 py-2.5">{doing(p)}</td>
                <td className={cn(number, "text-secondary")}>{p.open_count}</td>
                <td
                  className={cn(number, {
                    "font-semibold text-danger-primary": p.overdue_count > 0,
                    "text-tertiary": !p.overdue_count,
                  })}
                >
                  {p.overdue_count}
                </td>
                <td className={cn(number, "text-secondary")}>{p.done_count}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && (
          <p className="p-6 text-center text-13 text-tertiary">
            {data
              ? "Ninguém encontrado."
              : error
                ? "Não foi possível carregar a equipe. Tentando de novo..."
                : "Carregando..."}
          </p>
        )}
      </div>
      <p className="text-12 text-tertiary">Os números contam só as tarefas dos projetos em que você está.</p>
    </div>
  );
});
