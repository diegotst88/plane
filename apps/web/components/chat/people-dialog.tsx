/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

// Janela para começar uma conversa, criar um canal ou pôr gente num canal fechado.

import { useState } from "react";
import { observer } from "mobx-react";
import { CloseOutline, TickOutline } from "@makeplane/propel/icons";
import { setToast } from "@plane/blocks/toast";
import { cn } from "@plane/utils";
// components
import { ButtonAvatars } from "@/components/dropdowns/member/avatar";
import { useMember } from "@/hooks/store/use-member";
import type { TChatConversation } from "@/services/chat.service";
import { chatService } from "@/services/chat.service";
// local
import { errorMessage, useAutoFocus, useChatNames } from "./util";

export type TPeopleDialogMode = "direct" | "channel" | "members";

type Props = {
  workspaceSlug: string;
  mode: TPeopleDialogMode;
  /** Canal que vai receber as pessoas, no modo "members". */
  conversation?: TChatConversation;
  onClose: () => void;
  onDone: (conversation: TChatConversation) => void;
};

const TITLES: Record<TPeopleDialogMode, string> = {
  direct: "Nova conversa",
  channel: "Novo canal",
  members: "Adicionar pessoas ao canal",
};

export const PeopleDialog = observer(function PeopleDialog(props: Props) {
  const { workspaceSlug, mode, conversation, onClose, onDone } = props;
  const {
    workspace: { workspaceMemberIds },
  } = useMember();
  const { me, personName } = useChatNames();
  const focus = useAutoFocus<HTMLInputElement>();
  const [name, setName] = useState("");
  const [isPrivate, setIsPrivate] = useState(false);
  const [search, setSearch] = useState("");
  const [chosen, setChosen] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const showPeople = mode !== "channel" || isPrivate;
  const people = (workspaceMemberIds ?? [])
    .filter((id) => id !== me?.id && !(mode === "members" && conversation?.member_ids.includes(id)))
    .map((id) => ({ id, name: personName(id) }))
    .filter((p) => p.name.toLowerCase().includes(search.toLowerCase()))
    .toSorted((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  const ready = mode === "channel" ? !!name.trim() : chosen.length > 0;

  const save = async () => {
    if (!ready || saving) return;
    setSaving(true);
    try {
      onDone(
        mode === "members" && conversation
          ? await chatService.addMembers(workspaceSlug, conversation.id, chosen)
          : await chatService.createConversation(workspaceSlug, {
              type: mode === "channel" ? "channel" : "direct",
              member_ids: showPeople ? chosen : [],
              name,
              is_private: isPrivate,
            })
      );
    } catch (error) {
      setToast({ type: "error", title: "Não deu certo", message: errorMessage(error) });
      setSaving(false);
    }
  };

  const field =
    "w-full rounded-md border border-strong bg-surface-1 px-3 py-2 text-13 text-primary outline-none placeholder:text-placeholder focus:border-accent-strong";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={TITLES[mode]}
      className="fixed inset-0 z-30 grid place-items-center bg-backdrop p-4"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
      onKeyDown={(e) => e.key === "Escape" && onClose()}
    >
      <form
        className="shadow-xl flex w-full max-w-[420px] flex-col gap-3 rounded-lg bg-surface-1 p-4"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-16 font-semibold text-primary">{TITLES[mode]}</h2>
          <button type="button" aria-label="Fechar" onClick={onClose}>
            <CloseOutline className="size-4 text-tertiary" />
          </button>
        </div>

        {mode === "channel" && (
          <>
            <input
              ref={focus}
              value={name}
              maxLength={80}
              onChange={(e) => setName(e.target.value)}
              placeholder="Nome do canal, por exemplo: Comercial"
              className={field}
            />
            <label className="flex items-center gap-2 text-13 text-secondary">
              <input type="checkbox" checked={isPrivate} onChange={(e) => setIsPrivate(e.target.checked)} />
              Canal fechado: só entra quem eu escolher
            </label>
          </>
        )}

        {showPeople && (
          <>
            <input
              ref={mode === "channel" ? undefined : focus}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Procurar pessoa"
              className={field}
            />
            <div className="flex max-h-64 flex-col gap-0.5 overflow-y-auto">
              {people.map((p) => {
                const selected = chosen.includes(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setChosen(selected ? chosen.filter((i) => i !== p.id) : [...chosen, p.id])}
                    className={cn(
                      "flex items-center gap-2 rounded-md px-2 py-1.5 text-left text-13 text-primary hover:bg-layer-1",
                      { "bg-accent-subtle": selected }
                    )}
                  >
                    <ButtonAvatars showTooltip userIds={p.id} size="sm" />
                    <span className="flex-1 truncate">{p.name}</span>
                    {selected && <TickOutline className="size-4 text-accent-primary" />}
                  </button>
                );
              })}
              {!people.length && <p className="px-2 py-3 text-13 text-tertiary">Ninguém encontrado.</p>}
            </div>
          </>
        )}

        <button
          type="submit"
          disabled={!ready || saving}
          className="rounded-md bg-accent-primary px-3 py-2 text-13 font-medium text-on-color disabled:opacity-40"
        >
          {mode === "direct" ? "Conversar" : mode === "channel" ? "Criar canal" : "Adicionar"}
        </button>
      </form>
    </div>
  );
});
