/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect } from "react";
import { observer } from "mobx-react";
import { cn } from "@plane/utils";
import { useLabel } from "@/hooks/store/use-label";
import { useMember } from "@/hooks/store/use-member";
import { useProjectState } from "@/hooks/store/use-project-state";
import { inputCls } from "../ui";

export type Ctx = { workspaceSlug: string; projectId: string };

export const PRIORIDADES: [string, string][] = [
  ["urgent", "Urgente"],
  ["high", "Alta"],
  ["medium", "Média"],
  ["low", "Baixa"],
  ["none", "Nenhuma"],
];

export const useProjetoDados = ({ workspaceSlug, projectId }: Ctx) => {
  const { getProjectStates, fetchProjectStates } = useProjectState();
  const { getProjectLabels, fetchProjectLabels } = useLabel();
  const {
    project: { getProjectMemberIds },
    getUserDetails,
  } = useMember();
  useEffect(() => {
    if (!workspaceSlug || !projectId) return;
    void fetchProjectStates(workspaceSlug, projectId);
    void fetchProjectLabels(workspaceSlug, projectId);
  }, [workspaceSlug, projectId, fetchProjectStates, fetchProjectLabels]);
  return {
    estados: getProjectStates(projectId) ?? [],
    etiquetas: getProjectLabels(projectId) ?? [],
    membros: (getProjectMemberIds(projectId, false) ?? []).map((id) => ({
      id,
      nome: getUserDetails(id)?.display_name ?? id,
    })),
  };
};

type SelProps = Ctx & { value?: string; onChange: (v: string) => void; vazio?: string; className?: string };

export const EstadoSelect = observer(function EstadoSelect(p: SelProps) {
  const { estados } = useProjetoDados(p);
  return (
    <select
      className={cn(inputCls, "w-44", p.className)}
      value={p.value ?? ""}
      onChange={(e) => p.onChange(e.target.value)}
    >
      <option value="">{p.vazio ?? "Qualquer etapa"}</option>
      {estados.map((s) => (
        <option key={s.id} value={s.id}>
          {s.name}
        </option>
      ))}
    </select>
  );
});

type MultiProps = Ctx & { value: string[]; onChange: (v: string[]) => void; tipo: "membros" | "etiquetas" };

export const MultiEscolha = observer(function MultiEscolha(p: MultiProps) {
  const { membros, etiquetas } = useProjetoDados(p);
  const itens = p.tipo === "membros" ? membros : etiquetas.map((l) => ({ id: l.id, nome: l.name }));
  return (
    <div className="flex max-h-28 flex-wrap gap-1 overflow-y-auto">
      {itens.map((i) => {
        const on = p.value.includes(i.id);
        return (
          <button
            key={i.id}
            type="button"
            onClick={() => p.onChange(on ? p.value.filter((v) => v !== i.id) : [...p.value, i.id])}
            className={cn(
              "rounded-full border border-subtle px-2 py-0.5 text-caption-sm-medium",
              on ? "bg-accent-primary text-white" : "text-secondary"
            )}
          >
            {i.nome}
          </button>
        );
      })}
    </div>
  );
});
