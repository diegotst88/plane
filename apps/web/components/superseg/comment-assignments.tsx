/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { ChatOutline } from "@makeplane/propel/icons";
import { observer } from "mobx-react";
import { cn } from "@plane/utils";
import useSWR from "swr";
import { useMember } from "@/hooks/store/use-member";
import { useUser } from "@/hooks/store/user";
import { supersegService as api } from "./service";
import { Btn, Section, erro, inputCls } from "./ui";

type Props = { workspaceSlug: string; projectId: string; issueId: string; disabled?: boolean };

export const useCommentAssignments = (ws: string, pid: string, iid: string) =>
  useSWR(["superseg-comment-assign", iid], () => api.commentAssignments(ws, pid, iid));

/** Botão "Atribuir" que fica em cada comentário. */
export const AssignCommentButton = observer(function AssignCommentButton(props: Props & { commentId: string }) {
  const { workspaceSlug, projectId, issueId, commentId, disabled } = props;
  const {
    project: { getProjectMemberIds },
    getUserDetails,
  } = useMember();
  const { data: currentUser } = useUser();
  const { data, mutate } = useCommentAssignments(workspaceSlug, projectId, issueId);
  const atual = data?.find((a) => a.comment === commentId);
  const atribuir = async (assignee: string) => {
    try {
      if (!assignee && atual) await api.removeAssignment(workspaceSlug, projectId, atual.id);
      else if (assignee) await api.assignComment(workspaceSlug, projectId, issueId, commentId, assignee);
      await mutate();
    } catch (e) {
      erro(e);
    }
  };
  const resolver = async () => {
    if (!atual) return;
    await api.resolveAssignment(workspaceSlug, projectId, atual.id, !atual.resolved_at);
    await mutate();
  };
  return (
    <div className="mt-1 flex items-center gap-2 text-caption-sm-regular">
      {atual ? (
        <>
          <span className={atual.resolved_at ? "text-success-primary" : "text-accent-primary"}>
            {atual.resolved_at ? "Resolvido, atribuído a" : "Atribuído a"}{" "}
            {getUserDetails(atual.assignee)?.display_name}
          </span>
          {(atual.assignee === currentUser?.id || !disabled) && (
            <Btn variant="ghost" onClick={() => void resolver()}>
              {atual.resolved_at ? "Reabrir" : "Marcar resolvido"}
            </Btn>
          )}
        </>
      ) : null}
      {!disabled && (
        <select
          className={cn(inputCls, "w-auto py-0 text-caption-sm-regular")}
          value=""
          onChange={(e) => void atribuir(e.target.value)}
          title="Atribuir este comentário a alguém"
        >
          <option value="">{atual ? "Trocar responsável…" : "Atribuir comentário…"}</option>
          {(getProjectMemberIds(projectId, false) ?? []).map((id) => (
            <option key={id} value={id}>
              {getUserDetails(id)?.display_name}
            </option>
          ))}
          {atual && <option value="">Remover atribuição</option>}
        </select>
      )}
    </div>
  );
});

/** Lista dos comentários atribuídos a mim que ainda não resolvi. */
export function MyAssignedComments({ workspaceSlug }: { workspaceSlug: string }) {
  const { data, mutate } = useSWR(workspaceSlug ? ["superseg-my-comments", workspaceSlug] : null, () =>
    api.myAssignedComments(workspaceSlug)
  );
  if (!data?.length) return null;
  return (
    <Section title={`Comentários atribuídos a você (${data.length})`} icon={ChatOutline}>
      <ul className="space-y-2">
        {data.map((c) => (
          <li key={c.id} className="flex items-start gap-2 text-body-xs-regular">
            <a className="flex-1" href={`/${workspaceSlug}/projects/${c.project_id}/issues/${c.issue}`}>
              <span className="font-medium text-primary">{c.issue_identifier}</span>{" "}
              <span className="text-secondary">{c.issue_name}</span>
              <span className="block truncate text-tertiary">{c.comment_stripped}</span>
            </a>
            <Btn
              onClick={() => void api.resolveAssignment(workspaceSlug, c.project_id, c.id, true).then(() => mutate())}
            >
              Resolvido
            </Btn>
          </li>
        ))}
      </ul>
    </Section>
  );
}
