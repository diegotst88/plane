/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

// Avisa sobre mensagem direta ou menção, em qualquer página do Plane.

import { useEffect, useRef } from "react";
import { observer } from "mobx-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { setToast } from "@plane/blocks/toast";
// local
import { useChatConversations, useChatNames, useSummary } from "./util";

export const ChatAlerts = observer(function ChatAlerts({ workspaceSlug }: { workspaceSlug: string }) {
  const { data } = useChatConversations(workspaceSlug);
  const { me, personName } = useChatNames();
  const summary = useSummary();
  const pathname = usePathname();
  const openId = useSearchParams().get("c");
  const router = useRouter();
  // última mensagem e menções já conhecidas de cada conversa
  const known = useRef<Record<string, { last?: string; mentions: number }> | null>(null);

  useEffect(() => {
    if (!data || !me) return;
    const previous = known.current;
    known.current = Object.fromEntries(
      data.map((c) => [c.id, { last: c.last_message?.id, mentions: c.mention_count }])
    );
    if (!previous) return;

    for (const c of data) {
      const message = c.last_message;
      const before = previous[c.id];
      if (!message || message.id === before?.last || message.sender_id === me.id || !c.unread_count) continue;
      const mentioned = c.mention_count > (before?.mentions ?? 0);
      if (c.type === "channel" && !mentioned) continue;
      const watching = document.visibilityState === "visible" && pathname.includes("/chat") && openId === c.id;
      if (watching) continue;

      const href = `/${workspaceSlug}/chat?c=${c.id}`;
      const title = `${personName(message.sender_id)}${mentioned ? " marcou você" : ""}${
        c.type === "channel" ? ` em #${c.name}` : ""
      }`;
      const body = summary(message.text, message.attachment).slice(0, 140);
      if (typeof Notification !== "undefined" && Notification.permission === "granted" && document.hidden) {
        const notification = new Notification(title, { body, tag: message.id });
        notification.addEventListener("click", () => {
          window.focus();
          router.push(href);
          notification.close();
        });
      } else {
        setToast({
          type: "info",
          title,
          message: body,
          actionItems: [{ label: "Abrir", onClick: () => router.push(href) }],
        });
      }
    }
    // só reage a dados novos; o resto é lido no momento do aviso
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [data, me]);

  return null;
});
