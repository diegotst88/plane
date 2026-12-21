/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import useSWR from "swr";
import { cn } from "@plane/utils";
import { supersegService as api } from "../service";
import type { TTemplate } from "../types";
import { Btn, erro, inputCls, ok } from "../ui";
import type { Ctx } from "./common";

export const useTemplates = (ctx: Ctx) =>
  useSWR(["superseg-templates", ctx.projectId], () => api.templates(ctx.workspaceSlug, ctx.projectId));

function resumo(t: TTemplate) {
  const d = t.data as {
    checklists?: { items?: unknown[] }[];
    sub_issues?: unknown[];
    custom_fields?: object;
    label_ids?: unknown[];
  };
  const partes = [];
  if (d.checklists?.length) partes.push(`${d.checklists.length} checklist(s)`);
  if (d.sub_issues?.length) partes.push(`${d.sub_issues.length} subtarefa(s)`);
  if (d.custom_fields && Object.keys(d.custom_fields).length)
    partes.push(`${Object.keys(d.custom_fields).length} campo(s)`);
  if (d.label_ids?.length) partes.push(`${d.label_ids.length} etiqueta(s)`);
  return partes.join(" · ") || "Só título e descrição";
}

export function TemplatesSettings(ctx: Ctx) {
  const { data, mutate } = useTemplates(ctx);
  const [criando, setCriando] = useState("");
  const usar = async (t: TTemplate) => {
    const nome = window.prompt("Título do novo card", String((t.data as { name?: string }).name ?? t.name));
    if (nome === null) return;
    setCriando(t.id);
    try {
      const r = await api.applyTemplate(ctx.workspaceSlug, ctx.projectId, t.id, { name: nome || undefined });
      ok(`Card #${r.sequence_id} criado a partir do modelo.`);
      window.open(`/${ctx.workspaceSlug}/projects/${ctx.projectId}/issues/${r.id}`, "_blank");
    } catch (e) {
      erro(e);
    } finally {
      setCriando("");
    }
  };
  if (!data?.length)
    return (
      <p className="text-body-xs-regular text-tertiary">
        Nenhum modelo ainda. Abra um card bem preenchido (campos, checklist, subtarefas) e clique em "Salvar este card
        como modelo".
      </p>
    );
  return (
    <div className="space-y-2">
      {data.map((t) => (
        <div key={t.id} className="flex flex-wrap items-center gap-3 rounded-md border border-subtle p-3">
          <input
            className={cn(inputCls, "w-64 font-medium")}
            defaultValue={t.name}
            onBlur={(e) =>
              e.target.value.trim() &&
              e.target.value !== t.name &&
              void api
                .updateTemplate(ctx.workspaceSlug, ctx.projectId, t.id, { name: e.target.value.trim() })
                .then(() => mutate())
            }
          />
          <span className="text-caption-sm-regular text-tertiary">{resumo(t)}</span>
          <span className="ml-auto flex gap-1">
            <Btn variant="primary" disabled={criando === t.id} onClick={() => void usar(t)}>
              {criando === t.id ? "Criando…" : "Criar card com este modelo"}
            </Btn>
            <Btn
              variant="danger"
              onClick={() =>
                window.confirm(`Apagar o modelo "${t.name}"?`) &&
                void api.deleteTemplate(ctx.workspaceSlug, ctx.projectId, t.id).then(() => mutate())
              }
            >
              Apagar
            </Btn>
          </span>
        </div>
      ))}
    </div>
  );
}
