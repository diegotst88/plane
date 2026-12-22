/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { CloseOutline, TimeInStateOutline, TimeTrackingOutline } from "@makeplane/propel/icons";
import { useEffect, useState } from "react";
import { observer } from "mobx-react";
import { cn } from "@plane/utils";
import useSWR, { mutate as mutateGlobal } from "swr";
import { useMember } from "@/hooks/store/use-member";
import { useUser } from "@/hooks/store/user";
import { supersegService as api } from "./service";
import { Btn, Section, erro, fmtDataHora, fmtDuracao, fmtDuracaoLonga, inputCls } from "./ui";

type Props = { workspaceSlug: string; projectId: string; issueId: string; disabled?: boolean };

function useAgora(ativo: boolean) {
  const [agora, setAgora] = useState(Date.now());
  useEffect(() => {
    if (!ativo) return;
    const t = setInterval(() => setAgora(Date.now()), 1000);
    return () => clearInterval(t);
  }, [ativo]);
  return agora;
}

export const TimeTrackingSection = observer(function TimeTrackingSection(props: Props) {
  const { workspaceSlug, projectId, issueId, disabled } = props;
  const { data: currentUser } = useUser();
  const { getUserDetails } = useMember();
  const { data, mutate } = useSWR(["superseg-time", issueId], () => api.timeEntries(workspaceSlug, projectId, issueId));
  const { data: sched } = useSWR(["superseg-schedule", issueId], () => api.schedule(workspaceSlug, projectId, issueId));
  const meu = data?.entries.find((e) => !e.ended_at && e.user === currentUser?.id);
  const agora = useAgora(Boolean(meu));
  const [min, setMin] = useState("");
  const [nota, setNota] = useState("");
  const [dia, setDia] = useState("");

  const atualizar = () => {
    void mutate();
    void mutateGlobal(["superseg-my-timer", workspaceSlug]);
    void mutateGlobal(["superseg-time-totals", projectId]);
  };
  const cron = async (acao: "start" | "stop") => {
    try {
      await api.timer(workspaceSlug, projectId, issueId, acao);
      atualizar();
    } catch (e) {
      erro(e);
    }
  };
  const lancar = async () => {
    const m = parseInt(min, 10);
    if (!m) return;
    try {
      await api.addTime(workspaceSlug, projectId, issueId, m, nota, dia || undefined);
      setMin("");
      setNota("");
      atualizar();
    } catch (e) {
      erro(e);
    }
  };
  const decorrido = meu ? Math.floor((agora - new Date(meu.started_at).getTime()) / 1000) : 0;
  const total = (data?.entries ?? []).reduce(
    (soma, e) =>
      soma +
      (e.ended_at ? e.duration_seconds : Math.max(0, Math.floor((agora - new Date(e.started_at).getTime()) / 1000))),
    0
  );
  const estimado = (sched?.estimate_minutes ?? 0) * 60;
  const pct = estimado ? Math.min(100, Math.round((total / estimado) * 100)) : 0;
  const hh = String(Math.floor(decorrido / 3600)).padStart(2, "0");
  const mm = String(Math.floor((decorrido % 3600) / 60)).padStart(2, "0");
  const ss = String(decorrido % 60).padStart(2, "0");

  return (
    <Section
      title="Controle de tempo"
      icon={TimeTrackingOutline}
      defaultOpen={Boolean(data?.entries.length)}
      extra={
        <>
          <span className="text-caption-sm-regular text-tertiary">{fmtDuracao(total)}</span>
          {!disabled &&
            (meu ? (
              <Btn variant="danger" onClick={() => void cron("stop")}>
                ■ {hh}:{mm}:{ss}
              </Btn>
            ) : (
              <Btn variant="primary" onClick={() => void cron("start")}>
                ▶ Iniciar
              </Btn>
            ))}
        </>
      }
    >
      {estimado > 0 && (
        <div className="mb-3">
          <div className="mb-1 flex justify-between text-caption-sm-regular text-tertiary">
            <span>
              {fmtDuracao(total)} de {fmtDuracao(estimado)} estimados
            </span>
            <span>{pct}%</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-layer-3">
            <div
              className="h-full"
              style={{
                width: `${pct}%`,
                background: total > estimado ? "var(--ss-data-danger)" : "var(--ss-data-primary)",
              }}
            />
          </div>
        </div>
      )}
      <ul className="mb-3 space-y-1">
        {(data?.entries ?? []).map((e) => (
          <li key={e.id} className="flex items-center gap-2 text-body-xs-regular">
            <span className="w-28 text-tertiary">{fmtDataHora(e.started_at)}</span>
            <span className="w-24 truncate text-secondary">{getUserDetails(e.user)?.display_name}</span>
            <span className="w-16 font-medium text-primary">
              {e.ended_at ? fmtDuracao(e.duration_seconds) : "rodando…"}
            </span>
            <span className="flex-1 truncate text-tertiary">{e.note}</span>
            {e.user === currentUser?.id && e.ended_at && (
              <Btn variant="danger" onClick={() => void api.deleteTime(workspaceSlug, projectId, e.id).then(atualizar)}>
                <CloseOutline className="size-3.5" aria-label="Remover" />
              </Btn>
            )}
          </li>
        ))}
      </ul>
      {!disabled && (
        <div className="flex flex-wrap items-center gap-2">
          <input
            className={cn(inputCls, "w-24")}
            inputMode="numeric"
            placeholder="Minutos"
            value={min}
            onChange={(e) => setMin(e.target.value.replace(/\D/g, ""))}
          />
          <input type="date" className={cn(inputCls, "w-40")} value={dia} onChange={(e) => setDia(e.target.value)} />
          <input
            className={cn(inputCls, "flex-1")}
            placeholder="O que foi feito"
            value={nota}
            onChange={(e) => setNota(e.target.value)}
          />
          <Btn onClick={() => void lancar()} disabled={!min}>
            Lançar tempo
          </Btn>
        </div>
      )}
    </Section>
  );
});

export function TimeInStatusSection(props: Props) {
  const { workspaceSlug, projectId, issueId } = props;
  const { data } = useSWR(["superseg-tis", issueId], () => api.timeInStatus(workspaceSlug, projectId, issueId));
  if (!data?.length) return null;
  const max = Math.max(...data.map((d) => d.seconds), 1);
  return (
    <Section title="Tempo em cada etapa" icon={TimeInStateOutline} defaultOpen={false}>
      <ul className="space-y-1.5">
        {data.map((d) => (
          <li key={d.state_id} className="flex items-center gap-2 text-body-xs-regular">
            <span className="w-36 truncate text-primary">
              <span className="mr-1 inline-block size-2 rounded-full" style={{ background: d.color }} />
              {d.name}
              {d.current && <span className="ml-1 text-caption-sm-regular text-accent-primary">(agora)</span>}
            </span>
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-layer-3">
              <div
                className="h-full"
                style={{ width: `${Math.max(3, (d.seconds / max) * 100)}%`, background: d.color }}
              />
            </div>
            <span className="w-20 text-right text-tertiary">{fmtDuracaoLonga(d.seconds)}</span>
          </li>
        ))}
      </ul>
    </Section>
  );
}

/** Cronômetro ativo do usuário, para mostrar no topo do app. */
export function MyRunningTimer({ workspaceSlug }: { workspaceSlug: string }) {
  const { data, mutate } = useSWR(
    workspaceSlug ? ["superseg-my-timer", workspaceSlug] : null,
    () => api.myTimer(workspaceSlug),
    {
      refreshInterval: 60_000,
    }
  );
  const agora = useAgora(Boolean(data));
  if (!data) return null;
  const seg = Math.floor((agora - new Date(data.started_at).getTime()) / 1000);
  const hh = String(Math.floor(seg / 3600)).padStart(2, "0");
  const mm = String(Math.floor((seg % 3600) / 60)).padStart(2, "0");
  return (
    <div className="flex items-center gap-1 rounded-md bg-danger-subtle px-2 py-1 text-caption-sm-medium text-danger-primary">
      <a
        href={`/${workspaceSlug}/projects/${data.project_id}/issues/${data.issue}`}
        className="max-w-48 truncate"
        title={data.issue_name}
      >
        ⏱ {data.issue_identifier} · {hh}:{mm}
      </a>
      <button
        type="button"
        title="Parar"
        className="ml-1"
        onClick={() => void api.timer(workspaceSlug, data.project_id, data.issue, "stop").then(() => mutate())}
      >
        ■
      </button>
    </div>
  );
}
