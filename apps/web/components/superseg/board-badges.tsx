/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import useSWR from "swr";
import { CheckSquareOutline, ClockOutline, TimeTrackingOutline } from "@makeplane/propel/icons";
import { cn } from "@plane/utils";
import { useMember } from "@/hooks/store/use-member";
import { useCustomFields, valorLegivel } from "./custom-fields";
import { supersegService as api } from "./service";
import { fmtDuracao } from "./ui";

type Props = { workspaceSlug: string; projectId: string; issueId: string };

const opcoes = { revalidateOnFocus: false, dedupingInterval: 15_000 };

/** Selos que aparecem no cartão do quadro: campos marcados "mostrar no cartão", checklist, hora e tempo. */
export const SupersegCardBadges = observer(function SupersegCardBadges(props: Props) {
  const { workspaceSlug, projectId, issueId } = props;
  const { getUserDetails } = useMember();
  const { data: fields } = useCustomFields(props);
  const { data: valores } = useSWR(
    ["superseg-board-values", projectId],
    () => api.boardValues(workspaceSlug, projectId),
    opcoes
  );
  const { data: prog } = useSWR(
    ["superseg-checklist-progress", projectId],
    () => api.checklistProgress(workspaceSlug, projectId),
    opcoes
  );
  const { data: tempos } = useSWR(
    ["superseg-time-totals", projectId],
    () => api.timeTotals(workspaceSlug, projectId),
    opcoes
  );
  const { data: horarios } = useSWR(
    ["superseg-schedules", projectId],
    () => api.boardSchedules(workspaceSlug, projectId),
    opcoes
  );

  const meus = valores?.[issueId] ?? {};
  const campos = (fields ?? [])
    .filter((f) => f.show_on_card && meus[f.id] != null && meus[f.id] !== "")
    .map((f) => ({ f, texto: valorLegivel(f, meus[f.id], (id) => getUserDetails(id)?.display_name) }))
    .filter((c) => c.texto);
  const p = prog?.[issueId];
  const t = tempos?.[issueId];
  const h = horarios?.[issueId];
  if (!campos.length && !p && !t && !h?.due_time) return null;

  return (
    <div className="mt-1 flex flex-col gap-1">
      {campos.length > 0 && (
        <div className="flex flex-col gap-0.5">
          {campos.map(({ f, texto }) => {
            const cor = f.field_type === "select" ? f.options.find((o) => o.id === meus[f.id])?.color : undefined;
            return (
              <div key={f.id} className="flex min-w-0 items-center gap-1 text-caption-sm-regular">
                <span className="shrink-0 text-tertiary">{f.name}:</span>
                {cor ? (
                  <span className="truncate rounded-sm px-1 text-white" style={{ background: cor }}>
                    {texto}
                  </span>
                ) : (
                  <span className="truncate text-secondary">{texto}</span>
                )}
              </div>
            );
          })}
        </div>
      )}
      {(p || t || h?.due_time) && (
        <div className="flex flex-wrap items-center gap-2 text-caption-sm-medium">
          {p && (
            <span
              className={cn(
                "inline-flex items-center gap-1",
                p[0] === p[1] ? "text-success-primary" : "text-secondary"
              )}
              title="Checklist"
            >
              <CheckSquareOutline className="size-3.5" aria-hidden /> {p[0]}/{p[1]}
            </span>
          )}
          {h?.due_time && (
            <span className="inline-flex items-center gap-1 text-secondary" title="Hora do prazo">
              <ClockOutline className="size-3.5" aria-hidden /> {h.due_time.slice(0, 5)}
            </span>
          )}
          {t ? (
            <span className="inline-flex items-center gap-1 text-secondary" title="Tempo registrado">
              <TimeTrackingOutline className="size-3.5" aria-hidden /> {fmtDuracao(t)}
            </span>
          ) : null}
        </div>
      )}
    </div>
  );
});
