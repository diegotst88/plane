/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useRef, useState } from "react";
import { observer } from "mobx-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import type { TInboxItem } from "../types";
import { BellIcon } from "./icons";
import { InboxItem } from "./item";
import { useInbox } from "./use-inbox";

/** Sino no canto superior direito (como no Trello), ligado à Caixa de entrada. */
export const SupersegBell = observer(function SupersegBell() {
  const { workspaceSlug } = useParams();
  const ws = workspaceSlug?.toString() ?? "";
  const { data, mutate } = useInbox(ws);
  const [aberto, setAberto] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setAberto(false);
    };
    document.addEventListener("mousedown", fora);
    return () => document.removeEventListener("mousedown", fora);
  }, [aberto]);
  const total = (data?.contagem.responder ?? 0) + (data?.contagem.respostas ?? 0);
  const todos: TInboxItem[] = [...(data?.responder ?? []), ...(data?.respostas ?? [])];
  todos.sort((a, b) => b.created_at.localeCompare(a.created_at));
  const itens = todos.slice(0, 8);
  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        aria-label="Avisos"
        title="Avisos"
        onClick={() => {
          setAberto(!aberto);
          void mutate();
        }}
        className={`relative flex size-8 items-center justify-center rounded-md text-secondary hover:bg-layer-transparent-hover ${aberto ? "bg-layer-transparent-selected text-primary" : ""}`}
      >
        <BellIcon />
        {total > 0 && (
          <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-danger-primary px-1 text-[10px] leading-none font-semibold text-on-color">
            {total > 99 ? "99+" : total}
          </span>
        )}
      </button>
      {aberto && (
        <div className="shadow-xl absolute top-10 right-0 z-50 w-[420px] rounded-lg border border-subtle bg-surface-1">
          <div className="flex items-center justify-between border-b border-subtle px-4 py-3">
            <span className="text-body-sm-semibold text-primary">Avisos</span>
            <span className="text-caption-sm-regular text-tertiary">
              {data?.contagem.responder ?? 0} para responder · {data?.contagem.respostas ?? 0} respostas
            </span>
          </div>
          <div className="flex max-h-[60vh] flex-col gap-2 overflow-y-auto p-3">
            {itens.length ? (
              itens.map((i) => (
                <InboxItem key={i.comment_id} workspaceSlug={ws} item={i} compacto onMudou={() => void mutate()} />
              ))
            ) : (
              <p className="py-6 text-center text-body-sm-regular text-tertiary">Tudo em dia. Nenhum aviso novo.</p>
            )}
          </div>
          <Link
            href={`/${ws}/caixa-de-entrada/`}
            onClick={() => setAberto(false)}
            className="block border-t border-subtle px-4 py-2.5 text-center text-body-xs-medium text-accent-primary hover:bg-layer-transparent-hover"
          >
            Abrir a Caixa de entrada
          </Link>
        </div>
      )}
    </div>
  );
});
