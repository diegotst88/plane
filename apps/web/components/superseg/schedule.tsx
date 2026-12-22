/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { BellIcon } from "./inbox/icons";
import { ClockOutline, CloseOutline, TickCircleOutline } from "@makeplane/propel/icons";
import { useEffect, useState } from "react";
import { observer } from "mobx-react";
import { cn } from "@plane/utils";
import useSWR, { mutate as mutateGlobal } from "swr";
import { useMember } from "@/hooks/store/use-member";
import { useUser } from "@/hooks/store/user";
import { supersegService as api } from "./service";
import { Btn, Section, erro, fmtDataHora, fmtDuracao, inputCls, ok } from "./ui";

type Props = { workspaceSlug: string; projectId: string; issueId: string; disabled?: boolean };

const atalho = (horas: number) => new Date(Date.now() + horas * 3600_000).toISOString();
const amanha9 = () => {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(9, 0, 0, 0);
  return d.toISOString();
};

export const ScheduleSection = observer(function ScheduleSection(props: Props) {
  const { workspaceSlug, projectId, issueId, disabled } = props;
  const { data: currentUser } = useUser();
  const {
    project: { getProjectMemberIds },
    getUserDetails,
  } = useMember();
  const { data: sched, mutate } = useSWR(["superseg-schedule", issueId], () =>
    api.schedule(workspaceSlug, projectId, issueId)
  );
  const { data: lembretes, mutate: mutLemb } = useSWR(["superseg-reminders", issueId], () =>
    api.reminders(workspaceSlug, projectId, issueId)
  );
  const [estH, setEstH] = useState("");
  const [estM, setEstM] = useState("");
  useEffect(() => {
    const m = sched?.estimate_minutes ?? 0;
    setEstH(m ? String(Math.floor(m / 60)) : "");
    setEstM(m ? String(m % 60) : "");
  }, [sched?.estimate_minutes]);
  const [quando, setQuando] = useState("");
  const [nota, setNota] = useState("");
  const [para, setPara] = useState("");

  const salvar = async (body: Record<string, unknown>) => {
    try {
      await api.setSchedule(workspaceSlug, projectId, issueId, body);
      await mutate();
      void mutateGlobal(["superseg-schedules", projectId]);
    } catch (e) {
      erro(e);
    }
  };
  const salvarEstimativa = () => {
    const total = (parseInt(estH || "0", 10) || 0) * 60 + (parseInt(estM || "0", 10) || 0);
    if (total !== (sched?.estimate_minutes ?? 0)) void salvar({ estimate_minutes: total || null });
  };
  const addLembrete = async (iso?: string) => {
    const alvo = iso || (quando ? new Date(quando).toISOString() : "");
    if (!alvo) return;
    try {
      await api.addReminder(workspaceSlug, projectId, issueId, {
        remind_at: alvo,
        note: nota,
        user: para || currentUser?.id,
      });
      setQuando("");
      setNota("");
      ok("Lembrete criado. Ele aparece nas suas notificações na hora marcada.");
      await mutLemb();
    } catch (e) {
      erro(e);
    }
  };

  return (
    <Section
      title="Horários, estimativa e lembretes"
      icon={ClockOutline}
      defaultOpen={Boolean(sched?.due_time || sched?.estimate_minutes || lembretes?.length)}
    >
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <label>
          <span className="mb-0.5 block text-caption-sm-medium text-tertiary">Hora de início</span>
          <input
            type="time"
            className={inputCls}
            disabled={disabled}
            value={sched?.start_time?.slice(0, 5) ?? ""}
            onChange={(e) => void salvar({ start_time: e.target.value || null })}
          />
        </label>
        <label>
          <span className="mb-0.5 block text-caption-sm-medium text-tertiary">Hora do prazo</span>
          <input
            type="time"
            className={inputCls}
            disabled={disabled}
            value={sched?.due_time?.slice(0, 5) ?? ""}
            onChange={(e) => void salvar({ due_time: e.target.value || null })}
          />
        </label>
        <div>
          <span className="mb-0.5 block text-caption-sm-medium text-tertiary">Estimativa</span>
          <div className="flex items-center gap-1">
            <input
              className={cn(inputCls, "w-14")}
              inputMode="numeric"
              disabled={disabled}
              value={estH}
              onChange={(e) => setEstH(e.target.value.replace(/\D/g, ""))}
              onBlur={salvarEstimativa}
            />
            <span className="text-caption-sm-regular text-tertiary">h</span>
            <input
              className={cn(inputCls, "w-14")}
              inputMode="numeric"
              disabled={disabled}
              value={estM}
              onChange={(e) => setEstM(e.target.value.replace(/\D/g, ""))}
              onBlur={salvarEstimativa}
            />
            <span className="text-caption-sm-regular text-tertiary">min</span>
          </div>
        </div>
      </div>
      <p className="mt-1 text-caption-sm-regular text-tertiary">
        As datas de início e prazo ficam nas propriedades do card. Aqui você completa com a hora.
      </p>

      <div className="mt-4">
        <div className="mb-1 text-caption-sm-medium text-tertiary">Lembretes</div>
        <ul className="mb-2 space-y-1">
          {(lembretes ?? []).map((l) => (
            <li key={l.id} className="flex items-center gap-2 text-body-xs-regular">
              <span className={l.sent_at ? "text-success-primary" : "text-tertiary"}>
                {l.sent_at ? <TickCircleOutline className="size-3.5" /> : <BellIcon className="size-3.5" />}
              </span>
              <span className="text-primary">{fmtDataHora(l.remind_at)}</span>
              <span className="text-tertiary">{getUserDetails(l.user)?.display_name}</span>
              {l.note && <span className="truncate text-secondary">· {l.note}</span>}
              <Btn
                variant="danger"
                className="ml-auto"
                onClick={() => void api.deleteReminder(workspaceSlug, projectId, l.id).then(() => mutLemb())}
              >
                <CloseOutline className="size-3.5" aria-label="Remover" />
              </Btn>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="datetime-local"
            className={cn(inputCls, "w-52")}
            value={quando}
            onChange={(e) => setQuando(e.target.value)}
          />
          <input
            className={cn(inputCls, "w-48")}
            placeholder="Observação (opcional)"
            value={nota}
            onChange={(e) => setNota(e.target.value)}
          />
          <select className={cn(inputCls, "w-40")} value={para} onChange={(e) => setPara(e.target.value)}>
            <option value="">Para mim</option>
            {(getProjectMemberIds(projectId, false) ?? [])
              .filter((id) => id !== currentUser?.id)
              .map((id) => (
                <option key={id} value={id}>
                  {getUserDetails(id)?.display_name}
                </option>
              ))}
          </select>
          <Btn variant="primary" onClick={() => void addLembrete()} disabled={!quando}>
            Lembrar
          </Btn>
        </div>
        <div className="mt-2 flex flex-wrap gap-1">
          <Btn variant="ghost" onClick={() => void addLembrete(atalho(1))}>
            Em 1 hora
          </Btn>
          <Btn variant="ghost" onClick={() => void addLembrete(atalho(3))}>
            Em 3 horas
          </Btn>
          <Btn variant="ghost" onClick={() => void addLembrete(amanha9())}>
            Amanhã 9h
          </Btn>
          <Btn variant="ghost" onClick={() => void addLembrete(atalho(24 * 7))}>
            Em 1 semana
          </Btn>
        </div>
      </div>
      {sched?.estimate_minutes ? (
        <p className="mt-3 text-caption-sm-regular text-tertiary">
          Estimado: {fmtDuracao(sched.estimate_minutes * 60)}
        </p>
      ) : null}
    </Section>
  );
});
