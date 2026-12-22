/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

// Texto com pessoas e tarefas marcadas, e as reações. Usado no chat e no mural da equipe.

import { observer } from "mobx-react";
import { cn } from "@plane/utils";
import type { TChatIssue, TReaction } from "@/services/chat.service";
// local
import { splitText, useChatNames } from "./util";

export const EMOJIS = ["👍", "❤️", "😂", "🎉", "👀", "✅", "🙏", "🚨"];

type TextProps = { text: string; issues: TChatIssue[]; onOpenIssue: (issue: TChatIssue) => void };

export const RichText = observer(function RichText({ text, issues, onOpenIssue }: TextProps) {
  const { me, personName } = useChatNames();
  return (
    <>
      {splitText(text).map((part, i) => {
        // a ordem das partes só muda se o texto mudar
        const key = `${i}-${part.kind}`;
        if (part.kind === "link")
          return (
            <a
              key={key}
              href={part.value}
              target="_blank"
              rel="noopener noreferrer"
              className="text-accent-primary underline"
            >
              {part.value}
            </a>
          );
        if (part.kind === "person")
          return (
            <span
              key={key}
              className={cn("rounded-sm px-1 font-medium", {
                "bg-accent-primary text-on-color": part.value === me?.id,
                "bg-accent-subtle text-accent-primary": part.value !== me?.id,
              })}
            >
              @{personName(part.value)}
            </span>
          );
        if (part.kind === "issue") {
          const issue = issues.find((item) => item.id === part.value);
          return issue ? (
            <button
              key={key}
              type="button"
              onClick={() => onOpenIssue(issue)}
              className="rounded-sm bg-layer-2 px-1 font-medium text-secondary hover:text-primary"
            >
              {issue.identifier}
            </button>
          ) : (
            <span key={key} className="rounded-sm bg-layer-2 px-1 text-tertiary italic">
              tarefa sem acesso
            </span>
          );
        }
        return <span key={key}>{part.value}</span>;
      })}
    </>
  );
});

type ChipsProps = { reactions: TReaction[]; onReact: (emoji: string) => void };

export const ReactionChips = observer(function ReactionChips({ reactions, onReact }: ChipsProps) {
  const { me, personName } = useChatNames();
  if (!reactions.length) return null;
  return (
    <div className="mt-1 flex flex-wrap gap-1">
      {reactions.map((r) => (
        <button
          key={r.emoji}
          type="button"
          title={r.user_ids.map(personName).join(", ")}
          onClick={() => onReact(r.emoji)}
          className={cn("flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-12", {
            "border-accent-strong bg-accent-subtle": !!me && r.user_ids.includes(me.id),
            "border-subtle bg-layer-1": !me || !r.user_ids.includes(me.id),
          })}
        >
          {r.emoji} <span className="text-secondary">{r.user_ids.length}</span>
        </button>
      ))}
    </div>
  );
});
