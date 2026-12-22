/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

// Avisa em qualquer página do Plane sobre post novo, comentário no meu post ou menção no mural.

import { useEffect, useRef } from "react";
import { observer } from "mobx-react";
import { useParams, usePathname, useRouter } from "next/navigation";
import { setToast } from "@plane/blocks/toast";
import { CountBadge } from "@/components/chat/unread-badge";
import { useChatNames, usePlainText } from "@/components/chat/util";
// local
import { useTeamNews } from "./util";

export const TeamNewsBadge = observer(function TeamNewsBadge() {
  const { data = [] } = useTeamNews(useParams().workspaceSlug?.toString() ?? "");
  return <CountBadge count={data.length} strong={data.some((n) => n.mentions_me || n.kind === "comment")} />;
});

export const TeamAlerts = observer(function TeamAlerts({ workspaceSlug }: { workspaceSlug: string }) {
  const { data } = useTeamNews(workspaceSlug);
  const { personName } = useChatNames();
  const plainText = usePlainText();
  const pathname = usePathname();
  const router = useRouter();
  const known = useRef<Set<string> | null>(null);

  useEffect(() => {
    if (!data) return;
    const previous = known.current;
    known.current = new Set([...(previous ?? []), ...data.map((n) => n.id)]);
    const fresh = previous ? data.filter((n) => !previous.has(n.id)) : [];
    if (!fresh.length || (document.visibilityState === "visible" && pathname.includes("/equipe"))) return;

    const [n] = fresh;
    const href = `/${workspaceSlug}/equipe`;
    const did = n.mentions_me ? "marcou você no mural" : n.kind === "post" ? "publicou no mural" : "comentou seu post";
    const title = fresh.length > 1 ? `${fresh.length} novidades no mural` : `${personName(n.author_id)} ${did}`;
    const body = plainText(n.text).slice(0, 140) || "Foto";
    if (typeof Notification !== "undefined" && Notification.permission === "granted" && document.hidden) {
      const notification = new Notification(title, { body, tag: n.id });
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
    // só reage a dados novos; o resto é lido no momento do aviso
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  return null;
});
