/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { TickOutline } from "@makeplane/propel/icons";
import { observer } from "mobx-react";
import { cn } from "@plane/utils";
import { useChatNames } from "@/components/chat/util";
import type { TTeamPoll } from "@/services/team.service";
// local
import { plural } from "./util";

type Props = { poll: TTeamPoll; onVote: (optionId: string) => void; onClose?: () => void };

export const Poll = observer(function Poll({ poll, onVote, onClose }: Props) {
  const { me, personName } = useChatNames();
  const voters = new Set(poll.options.flatMap((o) => o.voter_ids)).size;
  const closesAt = poll.closes_at
    ? new Date(poll.closes_at).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })
    : null;

  return (
    <div className="mt-3 flex flex-col gap-1.5">
      {poll.options.map((o) => {
        const mine = !!me && o.voter_ids.includes(me.id);
        const percent = voters ? Math.round((100 * o.voter_ids.length) / voters) : 0;
        return (
          <button
            key={o.id}
            type="button"
            role={poll.multiple ? "checkbox" : "radio"}
            aria-checked={mine}
            disabled={poll.closed}
            title={o.voter_ids.map(personName).join(", ") || "Ninguém votou nesta opção"}
            onClick={() => onVote(o.id)}
            className={cn("relative overflow-hidden rounded-md border px-3 py-2 text-left text-13", {
              "border-accent-strong": mine,
              "border-subtle": !mine,
              "hover:border-strong": !poll.closed && !mine,
            })}
          >
            <span className="absolute inset-y-0 left-0 bg-accent-subtle" style={{ width: `${percent}%` }} />
            <span className="relative flex items-center gap-2">
              <span className="w-3.5 text-accent-primary">{mine && <TickOutline className="size-3.5" />}</span>
              <span className="min-w-0 flex-1 break-words text-primary">{o.text}</span>
              <span className="text-12 text-secondary">
                {percent}% ({o.voter_ids.length})
              </span>
            </span>
          </button>
        );
      })}
      <div className="flex flex-wrap items-center gap-x-2 text-12 text-tertiary">
        <span>{plural(voters, "pessoa votou", "pessoas votaram")}</span>
        {poll.multiple && <span>· Mais de uma resposta</span>}
        {poll.closed ? <span>· Enquete encerrada</span> : closesAt && <span>· Encerra em {closesAt}</span>}
        {onClose && !poll.closed && (
          <button type="button" onClick={onClose} className="ml-auto hover:text-primary">
            Encerrar enquete
          </button>
        )}
      </div>
    </div>
  );
});
