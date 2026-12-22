/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { TickOutline } from "@makeplane/propel/icons";
import { useState } from "react";
import Link from "next/link";
import { cn } from "@plane/utils";
import { supersegService as api } from "../service";
import type { TInboxItem } from "../types";
import { Btn, erro, inputCls } from "../ui";

const MOTIVO = { mencao: "marcou você", atribuido: "atribuiu a você", resposta: "respondeu" } as const;

export function tempoAtras(iso: string) {
  const s = Math.max(1, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return "agora";
  const m = Math.floor(s / 60);
  if (m < 60) return `há ${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return `há ${h} h`;
  const d = Math.floor(h / 24);
  if (d < 7) return `há ${d} dia${d > 1 ? "s" : ""}`;
  return new Date(iso).toLocaleDateString("pt-BR");
}

function escapar(t: string) {
  return t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

type Props = {
  workspaceSlug: string;
  item: TInboxItem;
  resolvido?: boolean;
  compacto?: boolean;
  onMudou: () => void;
};

export function InboxItem({ workspaceSlug, item, resolvido, compacto, onMudou }: Props) {
  const [resp, setResp] = useState("");
  const [abrir, setAbrir] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const href = `/${workspaceSlug}/browse/${item.issue_ident}/`;
  const marcar = async (feito: boolean) => {
    try {
      await api.inboxDone(workspaceSlug, [item.comment_id], feito);
      onMudou();
    } catch (e) {
      erro(e);
    }
  };
  const responder = async () => {
    if (!resp.trim()) return;
    setEnviando(true);
    try {
      const html = resp
        .split("\n")
        .map((l) => `<p>${escapar(l)}</p>`)
        .join("");
      await api.reply(workspaceSlug, item.project_id, item.issue_id, html);
      await api.inboxDone(workspaceSlug, [item.comment_id], true);
      setResp("");
      onMudou();
    } catch (e) {
      erro(e, "Não foi possível enviar a resposta.");
    } finally {
      setEnviando(false);
    }
  };
  return (
    <div className={cn("rounded-lg border border-subtle bg-surface-1 p-3", { "opacity-70": resolvido })}>
      <div className="flex items-start gap-3">
        <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-accent-primary text-body-xs-semibold text-on-color">
          {(item.autor || "?").slice(0, 1).toUpperCase()}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-1 text-body-xs-regular">
            <span className="font-semibold text-primary">{item.autor}</span>
            <span className="text-secondary">{MOTIVO[item.motivo]}</span>
            <span className="text-tertiary">· {tempoAtras(item.created_at)}</span>
          </div>
          <Link
            href={href}
            className="mt-0.5 flex min-w-0 items-center gap-2 text-caption-sm-medium text-accent-primary hover:underline"
          >
            <span className="shrink-0">{item.issue_ident}</span>
            <span className="truncate">{item.issue_nome}</span>
            {item.etapa && (
              <span className="shrink-0 rounded-sm px-1 text-white" style={{ background: item.etapa_cor || "#64748b" }}>
                {item.etapa}
              </span>
            )}
          </Link>
          <p className={cn("mt-1 text-body-sm-regular whitespace-pre-wrap text-primary", { "line-clamp-2": compacto })}>
            {item.texto}
          </p>
          {!compacto && (
            <div className="mt-2 flex flex-wrap items-center gap-1">
              {resolvido ? (
                <Btn variant="ghost" onClick={() => void marcar(false)}>
                  Voltar para a caixa
                </Btn>
              ) : (
                <>
                  <Btn variant="primary" onClick={() => setAbrir(!abrir)}>
                    Responder
                  </Btn>
                  <Btn onClick={() => void marcar(true)}>
                    <TickOutline className="size-3.5" /> {item.motivo === "resposta" ? "Marcar como lida" : "Resolvido"}
                  </Btn>
                </>
              )}
              <Link href={href} className="ml-auto text-caption-sm-medium text-secondary hover:text-primary">
                Abrir card →
              </Link>
            </div>
          )}
          {abrir && !resolvido && (
            <div className="mt-2 flex gap-2">
              <textarea
                className={cn(inputCls, "w-full")}
                rows={2}
                placeholder={`Responder para ${item.autor}… (vai como comentário no card)`}
                value={resp}
                onChange={(e) => setResp(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) void responder();
                }}
              />
              <Btn variant="primary" disabled={enviando || !resp.trim()} onClick={() => void responder()}>
                {enviando ? "Enviando…" : "Enviar"}
              </Btn>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
