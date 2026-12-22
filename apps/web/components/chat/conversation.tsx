/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { observer } from "mobx-react";
import useSWR from "swr";
import { AddOutline, ArrowLeftOutline, DeleteOutline } from "@makeplane/propel/icons";
import { EUserPermissions, EUserPermissionsLevel } from "@plane/constants";
import { setToast } from "@plane/blocks/toast";
// hooks
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { useMember } from "@/hooks/store/use-member";
import { useUserPermissions } from "@/hooks/store/user";
import type { TChatConversation, TChatMessage } from "@/services/chat.service";
import { chatService } from "@/services/chat.service";
// local
import { ChatComposer } from "./chat-composer";
import { Message } from "./message";
import { dayLabel, errorMessage, useChatNames } from "./util";

const MESSAGES_INTERVAL = 3000;
const GROUP_WINDOW = 5 * 60000;

type Props = {
  workspaceSlug: string;
  conversation: TChatConversation;
  onBack: () => void;
  onAddPeople: () => void;
  onDeleted: () => void;
  /** Atualiza a lista lateral depois de enviar ou ler. */
  onActivity: () => void;
};

export const Conversation = observer(function Conversation(props: Props) {
  const { workspaceSlug, conversation, onBack, onAddPeople, onDeleted, onActivity } = props;
  const { me, conversationName } = useChatNames();
  const { setPeekIssue } = useIssueDetail();
  const { allowPermissions } = useUserPermissions();
  const {
    workspace: { workspaceMemberIds, getWorkspaceMemberDetails },
  } = useMember();
  const [older, setOlder] = useState<TChatMessage[]>([]);
  const [olderHasMore, setOlderHasMore] = useState<boolean | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [replyTo, setReplyTo] = useState<TChatMessage | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [visible, setVisible] = useState(document.visibilityState === "visible");
  const scroller = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  const heightBefore = useRef<number | null>(null);

  const id = conversation.id;
  const isDirect = conversation.type === "direct";
  const { data, error, mutate } = useSWR(
    `CHAT_MESSAGES_${workspaceSlug}_${id}`,
    () => chatService.messages(workspaceSlug, id),
    { refreshInterval: MESSAGES_INTERVAL, dedupingInterval: 500 }
  );

  // A página recente anda conforme chegam mensagens; o que sai dela continua na tela por "older"
  const previousPage = useRef<TChatMessage[]>([]);
  useEffect(() => {
    if (!data) return;
    const first = data.messages[0];
    const dropped = first ? previousPage.current.filter((m) => m.created_at < first.created_at) : [];
    previousPage.current = data.messages;
    if (dropped.length) setOlder((list) => [...list, ...dropped.filter((d) => !list.some((m) => m.id === d.id))]);
  }, [data]);

  const recent = data?.messages ?? [];
  const recentIds = new Set(recent.map((m) => m.id));
  const messages = [...older.filter((m) => !recentIds.has(m.id)), ...recent];
  const hasMore = olderHasMore ?? data?.has_more ?? false;
  const lastId = messages.at(-1)?.id;

  // ---------- rolagem ----------
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    if (heightBefore.current !== null) {
      // mantém a leitura no lugar ao carregar mensagens antigas
      el.scrollTop += el.scrollHeight - heightBefore.current;
      heightBefore.current = null;
    } else if (atBottom.current) el.scrollTop = el.scrollHeight;
  }, [data, older]);

  const loadOlder = async () => {
    if (!messages[0] || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const page = await chatService.messages(workspaceSlug, id, messages[0].created_at);
      heightBefore.current = scroller.current?.scrollHeight ?? null;
      setOlder((list) => [...page.messages, ...list]);
      setOlderHasMore(page.has_more);
    } catch (e) {
      setToast({ type: "error", title: "Não foi possível carregar", message: errorMessage(e) });
    } finally {
      setLoadingOlder(false);
    }
  };

  // ---------- leitura ----------
  useEffect(() => {
    const update = () => setVisible(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);
  useEffect(() => {
    if (!visible || !lastId || !conversation.unread_count) return;
    chatService
      .markRead(workspaceSlug, id, lastId)
      .then(onActivity)
      .catch(() => undefined);
    // onActivity muda a cada desenho e não deve repetir a marcação
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, lastId, conversation.unread_count, workspaceSlug, id]);

  // ---------- ações ----------
  const replace = (changed: TChatMessage) => {
    const swap = (list: TChatMessage[]) => list.map((m) => (m.id === changed.id ? changed : m));
    setOlder(swap);
    void mutate((page) => page && { ...page, messages: swap(page.messages) }, { revalidate: false });
  };
  const guard = async (work: Promise<unknown>) => {
    try {
      await work;
    } catch (e) {
      setToast({ type: "error", title: "Não deu certo", message: errorMessage(e) });
    }
  };
  const send = async (text: string, fileIds: string[]) => {
    const message = await chatService.sendMessage(workspaceSlug, id, {
      text,
      reply_to: replyTo?.id,
      file_ids: fileIds,
    });
    atBottom.current = true;
    setReplyTo(null);
    await mutate(
      (page) => page && { ...page, messages: [...page.messages.filter((m) => m.id !== message.id), message] },
      { revalidate: false }
    );
    onActivity();
  };
  const remove = async (messageId: string) => {
    await chatService.deleteMessage(workspaceSlug, id, messageId);
    previousPage.current = previousPage.current.filter((m) => m.id !== messageId);
    setOlder((list) => list.filter((m) => m.id !== messageId));
    await mutate();
    onActivity();
  };

  const isAdmin = allowPermissions([EUserPermissions.ADMIN], EUserPermissionsLevel.WORKSPACE, workspaceSlug);
  const canManage = !isDirect && !conversation.is_default && (isAdmin || conversation.created_by === me?.id);
  // Num canal aberto dá para marcar qualquer membro, mesmo quem ainda não abriu o chat
  const participantIds =
    isDirect || conversation.is_private
      ? conversation.member_ids
      : (workspaceMemberIds ?? []).filter(
          (m) =>
            conversation.member_ids.includes(m) ||
            Number(getWorkspaceMemberDetails(m)?.role) > Number(EUserPermissions.GUEST)
        );
  const title = `${isDirect ? "" : "#"}${conversationName(conversation)}`;

  return (
    <section className="flex h-full min-w-0 flex-1 flex-col">
      <header className="flex h-12 flex-shrink-0 items-center gap-2 border-b border-subtle px-4">
        <button type="button" aria-label="Voltar" className="md:hidden" onClick={onBack}>
          <ArrowLeftOutline className="size-4" />
        </button>
        <h1 className="min-w-0 flex-1 truncate text-14 font-semibold text-primary">{title}</h1>
        {canManage && conversation.is_private && (
          <button
            type="button"
            onClick={onAddPeople}
            className="flex items-center gap-1 rounded-md px-2 py-1 text-12 text-secondary hover:bg-layer-1"
          >
            <AddOutline className="size-3.5" /> Pessoas
          </button>
        )}
        {canManage &&
          (confirmDelete ? (
            <span className="flex items-center gap-2 text-12 text-secondary">
              Excluir o canal e as mensagens?
              <button
                type="button"
                className="font-semibold text-danger-primary"
                onClick={() => void guard(chatService.deleteConversation(workspaceSlug, id).then(onDeleted))}
              >
                Excluir
              </button>
              <button type="button" onClick={() => setConfirmDelete(false)}>
                Cancelar
              </button>
            </span>
          ) : (
            <button
              type="button"
              title="Excluir canal"
              aria-label="Excluir canal"
              onClick={() => setConfirmDelete(true)}
            >
              <DeleteOutline className="size-4 text-tertiary hover:text-danger-primary" />
            </button>
          ))}
      </header>

      <div
        ref={scroller}
        className="flex-1 overflow-y-auto px-1 py-3"
        onScroll={(e) => {
          const el = e.currentTarget;
          atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }}
      >
        {hasMore && (
          <button
            type="button"
            onClick={() => void loadOlder()}
            className="mx-auto mb-2 block rounded-full border border-subtle px-3 py-1 text-12 text-secondary hover:bg-layer-1"
          >
            {loadingOlder ? "Carregando..." : "Ver mensagens anteriores"}
          </button>
        )}
        {!data && (
          <p className="p-6 text-center text-13 text-tertiary">
            {error ? "Não foi possível abrir a conversa. Tentando de novo..." : "Carregando..."}
          </p>
        )}
        {data && !messages.length && (
          <p className="p-10 text-center text-13 text-tertiary">
            Nenhuma mensagem ainda. Use @ para marcar uma pessoa e @@ para mostrar o card de uma tarefa.
          </p>
        )}
        {messages.map((m, i) => {
          const before = messages[i - 1];
          const newDay = !before || dayLabel(before.created_at) !== dayLabel(m.created_at);
          const compact =
            !newDay &&
            !m.reply_to &&
            before.sender_id === m.sender_id &&
            Date.parse(m.created_at) - Date.parse(before.created_at) < GROUP_WINDOW;
          return (
            <div key={m.id}>
              {newDay && (
                <div className="my-3 flex items-center gap-3 px-3 text-11 font-medium text-tertiary">
                  <span className="h-px flex-1 bg-layer-3" />
                  {dayLabel(m.created_at)}
                  <span className="h-px flex-1 bg-layer-3" />
                </div>
              )}
              <Message
                workspaceSlug={workspaceSlug}
                conversationId={id}
                participantIds={participantIds}
                message={m}
                compact={compact}
                onOpenIssue={(issue) => setPeekIssue({ workspaceSlug, projectId: issue.project_id, issueId: issue.id })}
                onReply={() => setReplyTo(m)}
                onEdit={async (text) => replace(await chatService.editMessage(workspaceSlug, id, m.id, text))}
                onDelete={() => void guard(remove(m.id))}
                onReact={(emoji) => void guard(chatService.react(workspaceSlug, id, m.id, emoji).then(replace))}
              />
            </div>
          );
        })}
      </div>

      <div className="flex-shrink-0 px-4 pb-4">
        <ChatComposer
          workspaceSlug={workspaceSlug}
          conversationId={id}
          participantIds={participantIds}
          placeholder={`Mensagem para ${title}`}
          replyTo={replyTo}
          onCancelReply={() => setReplyTo(null)}
          onSend={send}
        />
      </div>
    </section>
  );
});
