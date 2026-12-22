/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { RepeatOutline } from "@makeplane/propel/icons";
import { useEffect, useState } from "react";
import { cn } from "@plane/utils";
import useSWR from "swr";
import { supersegService as api } from "./service";
import type { TRecurrence } from "./types";
import { Btn, Section, erro, fmtDataHora, inputCls, ok } from "./ui";

type Props = { workspaceSlug: string; projectId: string; issueId: string; disabled?: boolean };

const FREQ = { daily: "dia(s)", weekly: "semana(s)", monthly: "mês(es)", yearly: "ano(s)" } as const;
const DIAS = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];

export function RecurrenceSection(props: Props) {
  const { workspaceSlug, projectId, issueId, disabled } = props;
  const { data, mutate } = useSWR(["superseg-recurrence", issueId], () =>
    api.recurrence(workspaceSlug, projectId, issueId)
  );
  const [form, setForm] = useState<Partial<TRecurrence>>({
    frequency: "monthly",
    interval: 1,
    weekdays: [],
    trigger: "on_complete",
  });
  useEffect(() => {
    if (data) setForm(data);
  }, [data]);
  const salvar = async () => {
    try {
      await api.setRecurrence(workspaceSlug, projectId, issueId, { ...form, is_active: true });
      await mutate();
      ok("Recorrência salva.");
    } catch (e) {
      erro(e);
    }
  };
  const remover = async () => {
    await api.deleteRecurrence(workspaceSlug, projectId, issueId);
    setForm({ frequency: "monthly", interval: 1, weekdays: [], trigger: "on_complete" });
    await mutate(null, false);
  };
  const resumo = data
    ? `A cada ${data.interval} ${FREQ[data.frequency]}, ${data.trigger === "on_complete" ? "quando este card for concluído" : "na data agendada"}`
    : "";
  return (
    <Section
      title="Repetir este card"
      icon={RepeatOutline}
      defaultOpen={Boolean(data)}
      extra={data && <span className="text-caption-sm-regular text-accent-primary">Ativa</span>}
    >
      {data && (
        <p className="mb-2 text-body-xs-regular text-secondary">
          {resumo}.{data.next_run && ` Próxima: ${fmtDataHora(data.next_run)}.`}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2 text-body-xs-regular">
        <span>A cada</span>
        <input
          className={cn(inputCls, "w-14")}
          inputMode="numeric"
          disabled={disabled}
          value={form.interval ?? 1}
          onChange={(e) => setForm({ ...form, interval: parseInt(e.target.value.replace(/\D/g, "") || "1", 10) })}
        />
        <select
          className={cn(inputCls, "w-32")}
          disabled={disabled}
          value={form.frequency}
          onChange={(e) => setForm({ ...form, frequency: e.target.value as TRecurrence["frequency"] })}
        >
          {Object.entries(FREQ).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <select
          className={cn(inputCls, "w-64")}
          disabled={disabled}
          value={form.trigger}
          onChange={(e) => setForm({ ...form, trigger: e.target.value as TRecurrence["trigger"] })}
        >
          <option value="on_complete">quando o card for concluído</option>
          <option value="on_schedule">na data, mesmo sem concluir</option>
        </select>
      </div>
      {form.frequency === "weekly" && (
        <div className="mt-2 flex gap-1">
          {DIAS.map((d, i) => {
            const on = (form.weekdays ?? []).includes(i);
            return (
              <button
                key={d}
                type="button"
                disabled={disabled}
                onClick={() =>
                  setForm({
                    ...form,
                    weekdays: on ? (form.weekdays ?? []).filter((x) => x !== i) : [...(form.weekdays ?? []), i],
                  })
                }
                className={`rounded-md px-2 py-1 text-caption-sm-medium ${on ? "bg-accent-primary text-on-color" : "bg-layer-2 text-secondary"}`}
              >
                {d}
              </button>
            );
          })}
        </div>
      )}
      <div className="mt-2 flex items-center gap-2 text-body-xs-regular">
        <span className="text-tertiary">Parar de repetir em</span>
        <input
          type="date"
          className={cn(inputCls, "w-40")}
          disabled={disabled}
          value={form.ends_at ?? ""}
          onChange={(e) => setForm({ ...form, ends_at: e.target.value || null })}
        />
      </div>
      <p className="mt-2 text-caption-sm-regular text-tertiary">
        Ao repetir, um card novo é criado com os mesmos dados, responsáveis, campos e checklist (desmarcado), e as datas
        avançam.
      </p>
      {!disabled && (
        <div className="mt-2 flex gap-2">
          <Btn variant="primary" onClick={() => void salvar()}>
            {data ? "Atualizar" : "Ativar repetição"}
          </Btn>
          {data && (
            <Btn variant="danger" onClick={() => void remover()}>
              Parar de repetir
            </Btn>
          )}
        </div>
      )}
    </Section>
  );
}
