/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { observer } from "mobx-react";
import { DeleteOutline, EditOutline, ReactionOutline, ReplyOutline } from "@makeplane/propel/icons";
import { cn } from "@plane/utils";
// components
import { ButtonAvatars } from "@/components/dropdowns/member/avatar";
import type { TChatIssue, TChatMessage } from "@/services/chat.service";
// local
import { Attachments } from "./attachments";
import { Composer } from "./composer";
import { EMOJIS, ReactionChips, RichText } from "./rich-text";
import { TaskCard } from "./task-card";
import { timeOf, useChatNames, useSummary } from "./util";

type Props = {
  workspaceSlug: string;
  conversationId: string;
  participantIds: string[];
  message: TChatMessage;
  /** Mensagem seguida da mesma pessoa: não repete foto e nome. */
  compact: boolean;
  onOpenIssue: (issue: TChatIssue) => void;
  onReply: () => void;
  onEdit: (text: string) => Promise<void>;
  onDelete: () => void;
  onReact: (emoji: string) => void;
};

export const Message = observer(function Message(props: Props) {
  const { workspaceSlug, conversationId, participantIds, message, compact } = props;
  const { onOpenIssue, onReply, onEdit, onDelete, onReact } = props;
  const { me, personName } = useChatNames();
  const summary = useSummary();
  const [mode, setMode] = useState<"view" | "edit" | "delete" | "react">("view");
  const mine = message.sender_id === me?.id;

  const action = "grid size-7 place-items-center rounded-md text-tertiary hover:bg-layer-2 hover:text-primary";

  return (
    <div
      id={`mensagem-${message.id}`}
      className={cn("group relative flex gap-2.5 rounded-md px-3 py-0.5 hover:bg-layer-1", { "mt-3": !compact })}
      onMouseLeave={() => mode === "react" && setMode("view")}
    >
      <div className="w-8 flex-shrink-0 pt-0.5">
        {compact ? (
          <span className="hidden text-10 leading-5 text-tertiary group-hover:block">{timeOf(message.created_at)}</span>
        ) : (
          <ButtonAvatars showTooltip userIds={message.sender_id} size="sm" />
        )}
      </div>

      <div className="min-w-0 flex-1">
        {!compact && (
          <div className="flex items-baseline gap-2">
            <span className="text-13 font-semibold text-primary">{personName(message.sender_id)}</span>
            <span className="text-11 text-tertiary">{timeOf(message.created_at)}</span>
          </div>
        )}
        {message.reply_to && (
          <button
            type="button"
            onClick={() =>
              document.getElementById(`mensagem-${message.reply_to?.id}`)?.scrollIntoView({ block: "center" })
            }
            className="my-0.5 block max-w-full truncate border-l-2 border-strong pl-2 text-left text-12 text-tertiary hover:text-secondary"
          >
            <b>{personName(message.reply_to.sender_id)}</b>:{" "}
            {message.reply_to.text === null
              ? "mensagem apagada"
              : summary(message.reply_to.text, message.reply_to.attachment)}
          </button>
        )}

        {mode === "edit" ? (
          <Composer
            workspaceSlug={workspaceSlug}
            conversationId={conversationId}
            participantIds={participantIds}
            placeholder="Editar mensagem"
            editing={message}
            allowEmpty={message.attachments.length > 0}
            onCancelEdit={() => setMode("view")}
            onSubmit={async (text) => {
              await onEdit(text);
              setMode("view");
            }}
          />
        ) : (
          (message.text || message.edited_at) && (
            <div className="text-14 leading-5 break-words whitespace-pre-wrap text-primary">
              <RichText text={message.text} issues={message.issues} onOpenIssue={onOpenIssue} />
              {message.edited_at && <span className="ml-1 text-11 text-tertiary">(editada)</span>}
            </div>
          )
        )}

        <Attachments attachments={message.attachments} />

        {message.issues.map((issue) => (
          <TaskCard key={issue.id} issue={issue} onOpen={() => onOpenIssue(issue)} />
        ))}

        <ReactionChips reactions={message.reactions} onReact={onReact} />

        {mode === "delete" && (
          <div className="mt-1 flex items-center gap-2 text-12 text-secondary">
            Apagar esta mensagem?
            <button type="button" className="font-semibold text-danger-primary" onClick={onDelete}>
              Apagar
            </button>
            <button type="button" onClick={() => setMode("view")}>
              Cancelar
            </button>
          </div>
        )}
      </div>

      {mode !== "edit" && (
        <div
          className={cn(
            "shadow-sm absolute -top-4 right-3 z-10 flex rounded-lg border border-subtle bg-surface-1 p-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100",
            { "opacity-100": mode === "react" }
          )}
        >
          {mode === "react" ? (
            EMOJIS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                className={action}
                onClick={() => {
                  onReact(emoji);
                  setMode("view");
                }}
              >
                {emoji}
              </button>
            ))
          ) : (
            <>
              <button
                type="button"
                title="Reagir"
                aria-label="Reagir"
                className={action}
                onClick={() => setMode("react")}
              >
                <ReactionOutline className="size-4" />
              </button>
              <button type="button" title="Responder" aria-label="Responder" className={action} onClick={onReply}>
                <ReplyOutline className="size-4" />
              </button>
              {mine && (
                <>
                  <button
                    type="button"
                    title="Editar"
                    aria-label="Editar"
                    className={action}
                    onClick={() => setMode("edit")}
                  >
                    <EditOutline className="size-4" />
                  </button>
                  <button
                    type="button"
                    title="Apagar"
                    aria-label="Apagar"
                    className={action}
                    onClick={() => setMode("delete")}
                  >
                    <DeleteOutline className="size-4" />
                  </button>
                </>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
});
