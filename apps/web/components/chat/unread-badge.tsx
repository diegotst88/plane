/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useParams } from "next/navigation";
import { useChatConversations } from "./util";

export function CountBadge({ count, strong = true }: { count: number; strong?: boolean }) {
  if (!count) return null;
  return (
    <span
      className={`ml-auto grid h-4 min-w-4 flex-shrink-0 place-items-center rounded-full px-1 text-10 font-semibold ${
        strong ? "bg-accent-primary text-on-color" : "bg-layer-3 text-secondary"
      }`}
    >
      {count > 99 ? "99+" : count}
    </span>
  );
}

export function ChatUnreadBadge() {
  const { workspaceSlug } = useParams();
  const { data = [] } = useChatConversations(workspaceSlug?.toString());
  const count = data.reduce((sum, c) => sum + c.unread_count, 0);
  const forMe = data.some((c) => c.mention_count > 0 || (c.type === "direct" && c.unread_count > 0));
  return <CountBadge count={count} strong={forMe} />;
}
