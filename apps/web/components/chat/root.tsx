/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { observer } from "mobx-react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { AddOutline, HashOutline, LockOutline } from "@makeplane/propel/icons";
import { BellIcon } from "@/components/superseg/inbox/icons";
import { EUserPermissions, EUserPermissionsLevel } from "@plane/constants";
import { cn } from "@plane/utils";
// components
import { ButtonAvatars } from "@/components/dropdowns/member/avatar";
import { HomePeekOverviewsRoot } from "@/components/issues/peek-overview/peek-overviews";
import { useUserPermissions } from "@/hooks/store/user";
import type { TChatConversation } from "@/services/chat.service";
// local
import { Conversation } from "./conversation";
import type { TPeopleDialogMode } from "./people-dialog";
import { PeopleDialog } from "./people-dialog";
import { CountBadge } from "./unread-badge";
import { shortWhen, useChatConversations, useChatNames, useSummary } from "./util";

export const ChatRoot = observer(function ChatRoot() {
  const workspaceSlug = useParams().workspaceSlug?.toString() ?? "";
  const router = useRouter();
  const selectedId = useSearchParams().get("c");
  const { data: conversations, error, mutate } = useChatConversations(workspaceSlug);
  const { me, personName, conversationName } = useChatNames();
  const summary = useSummary();
  const { allowPermissions } = useUserPermissions();
  const [dialog, setDialog] = useState<TPeopleDialogMode | null>(null);
  const [permission, setPermission] = useState(
    typeof Notification === "undefined" ? "unsupported" : Notification.permission
  );

  const open = (id: string | null) => router.push(`/${workspaceSlug}/chat${id ? `?c=${id}` : ""}`);
  const channels = (conversations ?? [])
    .filter((c) => c.type === "channel")
    .toSorted((a, b) => Number(b.is_default) - Number(a.is_default) || a.name.localeCompare(b.name, "pt-BR"));
  const directs = (conversations ?? []).filter((c) => c.type === "direct");
  const selected = conversations?.find((c) => c.id === selectedId);
  const canCreateChannel = allowPermissions(
    [EUserPermissions.ADMIN, EUserPermissions.MEMBER],
    EUserPermissionsLevel.WORKSPACE,
    workspaceSlug
  );

  const row = (c: TChatConversation, icon: React.ReactNode, preview?: string) => (
    <button
      key={c.id}
      type="button"
      onClick={() => open(c.id)}
      aria-current={c.id === selectedId ? "page" : undefined}
      className={cn("flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-layer-1", {
        "bg-layer-2": c.id === selectedId,
      })}
    >
      {icon}
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span
            className={cn("truncate text-13 text-secondary", {
              "font-semibold text-primary": c.unread_count > 0 || c.id === selectedId,
            })}
          >
            {conversationName(c)}
          </span>
          {preview && c.last_message && (
            <span className="ml-auto flex-shrink-0 text-10 text-tertiary">{shortWhen(c.last_message.created_at)}</span>
          )}
        </span>
        {preview && <span className="block truncate text-12 text-tertiary">{preview}</span>}
      </span>
      <CountBadge count={c.unread_count} strong={c.type === "direct" || c.mention_count > 0} />
    </button>
  );

  const section = (label: string, mode: TPeopleDialogMode, canAdd: boolean) => (
    <div className="flex items-center justify-between px-2 pt-4 pb-1">
      <span className="text-12 font-semibold text-tertiary">{label}</span>
      {canAdd && (
        <button
          type="button"
          title={mode === "channel" ? "Novo canal" : "Nova conversa"}
          aria-label={mode === "channel" ? "Novo canal" : "Nova conversa"}
          onClick={() => setDialog(mode)}
          className="rounded-sm p-0.5 text-tertiary hover:bg-layer-2 hover:text-primary"
        >
          <AddOutline className="size-3.5" />
        </button>
      )}
    </div>
  );

  const previewOf = (c: TChatConversation) => {
    if (!c.last_message) return "Nenhuma mensagem ainda";
    const { sender_id, text, attachment } = c.last_message;
    const who = sender_id === me?.id ? "Você: " : c.member_ids.length > 2 ? `${personName(sender_id)}: ` : "";
    return who + summary(text, attachment);
  };

  return (
    <div className="flex h-full w-full overflow-hidden">
      <aside
        className={cn("h-full w-full flex-shrink-0 overflow-y-auto border-r border-subtle px-2 pb-4 md:block md:w-72", {
          hidden: !!selected,
        })}
      >
        {section("Canais", "channel", canCreateChannel)}
        {channels.map((c) =>
          row(
            c,
            c.is_private ? (
              <LockOutline className="size-4 flex-shrink-0 text-tertiary" />
            ) : (
              <HashOutline className="size-4 flex-shrink-0 text-tertiary" />
            )
          )
        )}
        {section("Conversas", "direct", true)}
        {directs.map((c) =>
          row(
            c,
            <span className="flex-shrink-0">
              <ButtonAvatars showTooltip userIds={c.member_ids.find((m) => m !== me?.id) ?? null} size="sm" />
            </span>,
            previewOf(c)
          )
        )}
        {conversations && !directs.length && (
          <button
            type="button"
            onClick={() => setDialog("direct")}
            className="px-2 py-1 text-left text-12 text-accent-primary"
          >
            Começar uma conversa individual
          </button>
        )}
        {!conversations && (
          <p className="p-2 text-13 text-tertiary">
            {error ? "Não foi possível carregar o chat. Tentando de novo..." : "Carregando..."}
          </p>
        )}
        {permission === "default" && (
          <button
            type="button"
            onClick={async () => setPermission(await Notification.requestPermission())}
            className="mt-4 w-full rounded-md border border-subtle px-2 py-2 text-left text-12 text-secondary hover:bg-layer-1"
          >
            <BellIcon className="mr-1 inline size-3.5 align-text-bottom" />
            Ativar avisos no computador quando alguém falar com você
          </button>
        )}
      </aside>

      {selected ? (
        <Conversation
          key={selected.id}
          workspaceSlug={workspaceSlug}
          conversation={selected}
          onBack={() => open(null)}
          onAddPeople={() => setDialog("members")}
          onDeleted={() => {
            open(null);
            void mutate();
          }}
          onActivity={() => void mutate()}
        />
      ) : (
        <div className="hidden flex-1 place-items-center text-13 text-tertiary md:grid">
          Escolha um canal ou uma conversa ao lado.
        </div>
      )}

      {dialog && (
        <PeopleDialog
          workspaceSlug={workspaceSlug}
          mode={dialog}
          conversation={selected}
          onClose={() => setDialog(null)}
          onDone={async (c) => {
            setDialog(null);
            await mutate();
            open(c.id);
          }}
        />
      )}
      <HomePeekOverviewsRoot />
    </div>
  );
});
