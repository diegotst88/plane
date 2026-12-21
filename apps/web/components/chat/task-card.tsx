/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { PriorityIcon, StateGroupIcon } from "@plane/blocks/icons";
// components
import { ButtonAvatars } from "@/components/dropdowns/member/avatar";
import type { TChatIssue } from "@/services/chat.service";

const isClosed = (issue: TChatIssue) => issue.state_group === "completed" || issue.state_group === "cancelled";

const dueLabel = (iso: string) => {
  const [year, month, day] = iso.split("-");
  return `${day}/${month}/${year}`;
};

const todayISO = () => new Date().toLocaleDateString("en-CA");

export const TaskCard = observer(function TaskCard({ issue, onOpen }: { issue: TChatIssue; onOpen: () => void }) {
  const late = !!issue.target_date && !isClosed(issue) && issue.target_date < todayISO();
  return (
    <button
      type="button"
      onClick={onOpen}
      className="mt-1.5 flex w-full max-w-[420px] flex-col gap-2 rounded-lg border border-subtle bg-surface-1 p-3 text-left hover:border-strong hover:bg-layer-1"
      style={{ borderLeft: `4px solid ${issue.state_color ?? "#9aa0a6"}` }}
    >
      <span className="flex w-full items-center gap-2 text-11 font-medium text-tertiary">
        <StateGroupIcon stateGroup={issue.state_group ?? "backlog"} color={issue.state_color ?? undefined} />
        <span>{issue.identifier}</span>
        <span className="ml-auto truncate rounded-sm bg-layer-2 px-1.5 py-0.5 text-secondary">{issue.state_name}</span>
      </span>
      <span className="line-clamp-2 text-13 font-medium text-primary">{issue.name}</span>
      <span className="flex w-full items-center gap-2 text-11 text-tertiary">
        <PriorityIcon priority={issue.priority} />
        {issue.target_date && (
          <span className={late ? "font-semibold text-danger-primary" : ""}>
            {late ? "Atrasada: " : "Prazo: "}
            {dueLabel(issue.target_date)}
          </span>
        )}
        {issue.assignee_ids.length > 0 && (
          <span className="ml-auto">
            <ButtonAvatars showTooltip={false} userIds={issue.assignee_ids} size="xs" max={3} />
          </span>
        )}
      </span>
    </button>
  );
});
