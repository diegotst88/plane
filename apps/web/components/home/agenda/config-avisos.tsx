/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

// Intervalos dos avisos de cada colaborador, ajustados pelo administrador.

import { useState } from "react";
import useSWR from "swr";
import { setToast } from "@plane/blocks/toast";
// services
import { IssueService } from "@/services/issue/issue.service";
import { WorkspaceService } from "@/services/workspace.service";
// local
import type { TConfigAvisos } from "./util";
import { CONFIG_PADRAO, lerConfig, montarConfig, PREFIXO_CONFIG } from "./util";

const issueService = new IssueService();
const workspaceService = new WorkspaceService();

type TItemConfig = TConfigAvisos & { issueId: string; projectId: string };

export const useConfigsAvisos = (workspaceSlug: string) => {
  const { data = {}, mutate } = useSWR(
    `AGENDA_CONFIGS_${workspaceSlug}`,
    async () => {
      const r = await workspaceService.searchWorkspace(workspaceSlug, {
        search: PREFIXO_CONFIG,
        workspace_search: true,
      });
      const itens = ((r?.results as unknown as { issue?: { name: string; id: string; project_id: string }[] })?.issue ??
        []) as { name: string; id: string; project_id: string }[];
      const mapa: Record<string, TItemConfig> = {};
      for (const i of itens) {
        const c = lerConfig(i.name);
        if (c)
          mapa[c.userId] = {
            cobrancaMin: c.cobrancaMin,
            rotinaMin: c.rotinaMin,
            issueId: i.id,
            projectId: i.project_id,
          };
      }
      return mapa;
    },
    { revalidateOnFocus: true }
  );
  const configDe = (userId: string): TConfigAvisos => data[userId] ?? CONFIG_PADRAO;

  const salvarConfig = async (
    userId: string,
    pessoa: string,
    c: TConfigAvisos,
    projetoPadrao: string | undefined,
    estadoConcluido: (projectId: string) => string | undefined
  ) => {
    const nome = montarConfig(pessoa, userId, c);
    const atual = data[userId];
    try {
      if (atual) await issueService.patchIssue(workspaceSlug, atual.projectId, atual.issueId, { name: nome });
      else if (projetoPadrao)
        await issueService.createIssue(workspaceSlug, projetoPadrao, {
          name: nome,
          priority: "none",
          state_id: estadoConcluido(projetoPadrao),
        });
      setToast({ type: "success", title: `Avisos de ${pessoa} atualizados` });
      void mutate();
    } catch {
      setToast({ type: "error", title: "Não consegui salvar a configuração" });
    }
  };
  return { configDe, salvarConfig };
};

export function EditarAvisos({
  pessoa,
  config,
  aoSalvar,
}: {
  pessoa: string;
  config: TConfigAvisos;
  aoSalvar: (c: TConfigAvisos) => void;
}) {
  const [aberto, setAberto] = useState(false);
  const [cobranca, setCobranca] = useState(config.cobrancaMin);
  const [rotina, setRotina] = useState(config.rotinaMin);
  if (!aberto)
    return (
      <button
        type="button"
        onClick={() => {
          setCobranca(config.cobrancaMin);
          setRotina(config.rotinaMin);
          setAberto(true);
        }}
        className="text-xs rounded-sm border border-subtle px-2 py-1 hover:bg-layer-1"
        title={`Ajustar os avisos de ${pessoa}`}
      >
        ⚙ Avisos: {config.cobrancaMin} min
        {config.rotinaMin ? ` · rotina ${config.rotinaMin} min` : ""}
      </button>
    );
  const numero = "w-16 rounded-sm border border-subtle bg-surface-1 px-1 py-0.5 text-right";
  return (
    <div className="text-xs flex w-80 flex-col gap-1 rounded-md border border-subtle bg-surface-1 p-2 text-left">
      <label className="flex items-center justify-between gap-2 whitespace-nowrap">
        Lembrar atrasadas a cada
        <span>
          <input
            type="number"
            min={5}
            max={480}
            step={5}
            className={numero}
            value={cobranca}
            onChange={(e) => setCobranca(Number(e.target.value))}
          />{" "}
          min
        </span>
      </label>
      <label className="flex items-center justify-between gap-2 whitespace-nowrap">
        Repetir aviso da rotina a cada
        <span>
          <input
            type="number"
            min={0}
            max={240}
            step={5}
            className={numero}
            value={rotina}
            onChange={(e) => setRotina(Number(e.target.value))}
          />{" "}
          min
        </span>
      </label>
      <span className="text-placeholder">
        Atrasadas: só pelo aviso do computador. Rotina com 0 avisa só uma vez em cada horário.
      </span>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={() => setAberto(false)} className="px-2 py-0.5 opacity-70">
          Cancelar
        </button>
        <button
          type="button"
          onClick={() => {
            aoSalvar({ cobrancaMin: Math.max(5, cobranca || 5), rotinaMin: Math.max(0, rotina || 0) });
            setAberto(false);
          }}
          className="rounded-sm px-2 py-0.5 font-semibold text-white"
          style={{ background: "#1565c0" }}
        >
          Salvar
        </button>
      </div>
    </div>
  );
}
