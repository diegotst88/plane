/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { TickOutline } from "@makeplane/propel/icons";
import { useState } from "react";
import type { ReactElement } from "react";
import { observer } from "mobx-react";
import { useParams, useSearchParams } from "next/navigation";
import { cn } from "@plane/utils";
import { supersegService as api } from "../service";
import { Btn, erro } from "../ui";
import { InboxIcon, ReplyIcon } from "./icons";
import { InboxItem } from "./item";
import { useInbox } from "./use-inbox";

type Aba = "responder" | "respostas" | "feitos";

const VAZIO: Record<Aba, string> = {
  responder: "Nada para responder. Quando alguém marcar você com @ ou atribuir um comentário a você, aparece aqui.",
  respostas: "Nenhuma resposta nova. Quando alguém comentar num card depois de você, aparece aqui.",
  feitos: "Nada resolvido nos últimos 30 dias.",
};

export const SupersegInboxPage = observer(function SupersegInboxPage() {
  const { workspaceSlug } = useParams();
  const busca = useSearchParams();
  const ws = workspaceSlug?.toString() ?? "";
  const [aba, setAba] = useState<Aba>((busca.get("aba") as Aba) || "responder");
  const { data, mutate, isLoading } = useInbox(ws);
  const itens = data?.[aba] ?? [];
  const limparTudo = async () => {
    if (!itens.length || !window.confirm(`Marcar os ${itens.length} itens desta lista como resolvidos?`)) return;
    try {
      await api.inboxDone(
        ws,
        itens.map((i) => i.comment_id),
        true
      );
      await mutate();
    } catch (e) {
      erro(e);
    }
  };
  const abas: [Aba, string, number | null, ReactElement | null][] = [
    ["responder", "Para responder", data?.contagem.responder ?? null, <InboxIcon key="i" />],
    ["respostas", "Respostas", data?.contagem.respostas ?? null, <ReplyIcon key="r" />],
    ["feitos", "Resolvidos", null, null],
  ];
  return (
    <div className="mx-auto flex h-full w-full max-w-3xl flex-col gap-4 overflow-y-auto px-4 py-6">
      <div className="flex items-center justify-between">
        <h1 className="text-h4-semibold text-primary">Caixa de entrada</h1>
        {aba !== "feitos" && itens.length > 0 && (
          <Btn variant="ghost" onClick={() => void limparTudo()}>
            <TickOutline className="size-3.5" /> Resolver tudo
          </Btn>
        )}
      </div>
      <div className="flex gap-1 border-b border-subtle">
        {abas.map(([k, rotulo, n, icone]) => (
          <button
            key={k}
            type="button"
            onClick={() => setAba(k)}
            className={cn(
              "-mb-px flex items-center gap-1.5 border-b-2 px-3 py-2 text-body-sm-medium",
              aba === k ? "border-accent-strong text-primary" : "border-transparent text-tertiary hover:text-secondary"
            )}
          >
            {icone}
            {rotulo}
            {n ? (
              <span className="rounded-full bg-danger-primary px-1.5 text-caption-sm-semibold text-on-color">{n}</span>
            ) : null}
          </button>
        ))}
      </div>
      {isLoading ? (
        <p className="text-body-sm-regular text-tertiary">Carregando…</p>
      ) : itens.length ? (
        <div className="flex flex-col gap-2">
          {itens.map((i) => (
            <InboxItem
              key={i.comment_id}
              workspaceSlug={ws}
              item={i}
              resolvido={aba === "feitos"}
              onMudou={() => void mutate()}
            />
          ))}
        </div>
      ) : (
        <div className="rounded-lg border border-dashed border-subtle p-8 text-center text-body-sm-regular text-tertiary">
          {VAZIO[aba]}
        </div>
      )}
    </div>
  );
});
