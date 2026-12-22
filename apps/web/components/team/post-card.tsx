/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { observer } from "mobx-react";
import useSWR from "swr";
import { ChatOutline, DeleteOutline, EditOutline, PinOutline, ReactionOutline } from "@makeplane/propel/icons";
import { cn, getFileURL } from "@plane/utils";
// components
import { Composer } from "@/components/chat/composer";
import { EMOJIS, ReactionChips, RichText } from "@/components/chat/rich-text";
import { TaskCard } from "@/components/chat/task-card";
import { dayLabel, timeOf, useChatNames } from "@/components/chat/util";
import { ButtonAvatars } from "@/components/dropdowns/member/avatar";
import { useMember } from "@/hooks/store/use-member";
import type { TTeamPost } from "@/services/team.service";
import { teamService } from "@/services/team.service";
// local
import { Poll } from "./poll";
import type { TOpenIssue } from "./root";
import { attempt, plural, useIsAdmin } from "./util";

type Props = {
  workspaceSlug: string;
  post: TTeamPost;
  onChanged: (post: TTeamPost) => void;
  onRefresh: () => void;
  onOpenIssue: TOpenIssue;
  onOpenPerson: (userId: string) => void;
};

export const PostCard = observer(function PostCard(props: Props) {
  const { workspaceSlug, post, onChanged, onRefresh, onOpenIssue, onOpenPerson } = props;
  const { me, personName } = useChatNames();
  const isAdmin = useIsAdmin(workspaceSlug);
  const {
    workspace: { workspaceMemberIds },
  } = useMember();
  const [mode, setMode] = useState<"view" | "edit" | "delete" | "react">("view");
  const [showComments, setShowComments] = useState(false);
  const mine = post.author_id === me?.id;

  const change = (work: Promise<TTeamPost>) => attempt(work.then(onChanged));
  const react = (emoji: string) => change(teamService.react(workspaceSlug, post.id, emoji));

  const action =
    "flex h-7 items-center gap-1 rounded-md px-2 text-12 text-tertiary hover:bg-layer-2 hover:text-primary";

  return (
    <article
      aria-label={`Post de ${personName(post.author_id)}`}
      className="rounded-lg border border-subtle bg-surface-1"
    >
      <div className="p-4">
        <header className="mb-2 flex items-center gap-2.5">
          <ButtonAvatars showTooltip={false} userIds={post.author_id} size="sm" />
          <div className="min-w-0 flex-1">
            <button
              type="button"
              onClick={() => onOpenPerson(post.author_id)}
              className="block truncate text-13 font-semibold text-primary hover:underline"
            >
              {personName(post.author_id)}
            </button>
            <span className="text-11 text-tertiary">
              {dayLabel(post.created_at)} às {timeOf(post.created_at)}
              {post.edited_at && " (editado)"}
            </span>
          </div>
          {post.is_pinned && (
            <span className="flex items-center gap-1 rounded-full bg-accent-subtle px-2 py-0.5 text-11 font-medium text-accent-primary">
              <PinOutline className="size-3" /> Fixado
            </span>
          )}
        </header>

        {mode === "edit" ? (
          <Composer
            workspaceSlug={workspaceSlug}
            conversationId={post.id}
            participantIds={workspaceMemberIds ?? []}
            placeholder="Editar post"
            multiline
            editing={post}
            onCancelEdit={() => setMode("view")}
            onSubmit={async (text) => {
              onChanged(await teamService.updatePost(workspaceSlug, post.id, { text }));
              setMode("view");
            }}
          />
        ) : (
          <div className="text-14 leading-relaxed break-words whitespace-pre-wrap text-primary">
            <RichText text={post.text} issues={post.issues} onOpenIssue={onOpenIssue} />
          </div>
        )}

        {post.images.length > 0 && (
          <div className={cn("mt-3 grid gap-1.5", { "grid-cols-2": post.images.length > 1 })}>
            {post.images.map((image) => (
              <a key={image.id} href={getFileURL(image.url)} target="_blank" rel="noopener noreferrer">
                <img
                  src={getFileURL(image.url)}
                  alt={`Foto publicada por ${personName(post.author_id)}`}
                  loading="lazy"
                  className={cn("w-full rounded-md", {
                    "h-52 object-cover": post.images.length > 1,
                    "max-h-[480px] bg-layer-1 object-contain": post.images.length === 1,
                  })}
                />
              </a>
            ))}
          </div>
        )}

        {post.issues.map((issue) => (
          <TaskCard key={issue.id} issue={issue} onOpen={() => onOpenIssue(issue)} />
        ))}

        {post.poll && (
          <Poll
            poll={post.poll}
            onVote={(optionId) => void change(teamService.vote(workspaceSlug, post.id, optionId))}
            onClose={
              mine || isAdmin
                ? () => void change(teamService.updatePost(workspaceSlug, post.id, { close_poll: true }))
                : undefined
            }
          />
        )}

        <ReactionChips reactions={post.reactions} onReact={(emoji) => void react(emoji)} />
      </div>

      <footer className="flex flex-wrap items-center gap-1 border-t border-subtle px-2 py-1">
        {mode === "delete" ? (
          <span className="flex items-center gap-2 px-2 py-1 text-12 text-secondary">
            Apagar este post para todo mundo?
            <button
              type="button"
              className="font-semibold text-danger-primary"
              onClick={async () => {
                if (await attempt(teamService.deletePost(workspaceSlug, post.id))) onRefresh();
              }}
            >
              Apagar
            </button>
            <button type="button" onClick={() => setMode("view")}>
              Cancelar
            </button>
          </span>
        ) : mode === "react" ? (
          EMOJIS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              className={action}
              onClick={() => {
                void react(emoji);
                setMode("view");
              }}
            >
              {emoji}
            </button>
          ))
        ) : (
          <>
            <button type="button" className={action} onClick={() => setMode("react")}>
              <ReactionOutline className="size-4" /> Reagir
            </button>
            <button
              type="button"
              className={action}
              aria-expanded={showComments}
              onClick={() => setShowComments(!showComments)}
            >
              <ChatOutline className="size-4" />
              {post.comment_count ? plural(post.comment_count, "comentário", "comentários") : "Comentar"}
            </button>
            <span className="flex-1" />
            {isAdmin && (
              <button
                type="button"
                className={action}
                onClick={async () => {
                  const pinned = { is_pinned: !post.is_pinned };
                  if (await change(teamService.updatePost(workspaceSlug, post.id, pinned))) onRefresh();
                }}
              >
                <PinOutline className="size-4" /> {post.is_pinned ? "Desafixar" : "Fixar"}
              </button>
            )}
            {mine && (
              <button type="button" className={action} aria-label="Editar post" onClick={() => setMode("edit")}>
                <EditOutline className="size-4" />
              </button>
            )}
            {(mine || isAdmin) && (
              <button type="button" className={action} aria-label="Apagar post" onClick={() => setMode("delete")}>
                <DeleteOutline className="size-4" />
              </button>
            )}
          </>
        )}
      </footer>

      {showComments && (
        <Comments workspaceSlug={workspaceSlug} post={post} onOpenIssue={onOpenIssue} onChanged={onRefresh} />
      )}
    </article>
  );
});

type CommentsProps = { workspaceSlug: string; post: TTeamPost; onOpenIssue: TOpenIssue; onChanged: () => void };

const Comments = observer(function Comments({ workspaceSlug, post, onOpenIssue, onChanged }: CommentsProps) {
  const { me, personName } = useChatNames();
  const isAdmin = useIsAdmin(workspaceSlug);
  const {
    workspace: { workspaceMemberIds },
  } = useMember();
  // a contagem entra na chave: comentário novo de outra pessoa recarrega a lista
  const { data: comments, mutate } = useSWR(
    `TEAM_COMMENTS_${post.id}_${post.comment_count}`,
    () => teamService.comments(workspaceSlug, post.id),
    { keepPreviousData: true }
  );
  const changed = async () => {
    await mutate();
    onChanged();
  };

  return (
    <div className="flex flex-col gap-3 border-t border-subtle p-4">
      {comments?.map((c) => (
        <div key={c.id} className="group flex gap-2.5">
          <ButtonAvatars showTooltip={false} userIds={c.author_id} size="sm" />
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline gap-2">
              <span className="text-12 font-semibold text-primary">{personName(c.author_id)}</span>
              <span className="text-11 text-tertiary">
                {dayLabel(c.created_at)} às {timeOf(c.created_at)}
              </span>
              {(c.author_id === me?.id || isAdmin) && (
                <button
                  type="button"
                  aria-label="Apagar comentário"
                  className="ml-auto text-tertiary opacity-0 group-hover:opacity-100 hover:text-danger-primary focus:opacity-100"
                  onClick={async () => {
                    if (await attempt(teamService.deleteComment(workspaceSlug, post.id, c.id))) await changed();
                  }}
                >
                  <DeleteOutline className="size-3.5" />
                </button>
              )}
            </div>
            <div className="text-13 leading-5 break-words whitespace-pre-wrap text-primary">
              <RichText text={c.text} issues={c.issues} onOpenIssue={onOpenIssue} />
            </div>
          </div>
        </div>
      ))}
      <Composer
        workspaceSlug={workspaceSlug}
        conversationId={post.id}
        placeholder="Escreva um comentário"
        participantIds={workspaceMemberIds ?? []}
        onSubmit={async (text) => {
          await teamService.addComment(workspaceSlug, post.id, text);
          await changed();
        }}
      />
    </div>
  );
});
