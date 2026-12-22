/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { cn } from "@plane/utils";
// components
import { HomePeekOverviewsRoot } from "@/components/issues/peek-overview/peek-overviews";
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
// local
import { Feed } from "./feed";
import { People } from "./people";
import { PersonPanel } from "./person-panel";

export type TOpenIssue = (issue: { id: string; project_id: string }) => void;

export const TeamRoot = observer(function TeamRoot() {
  const workspaceSlug = useParams().workspaceSlug?.toString() ?? "";
  const router = useRouter();
  const search = useSearchParams();
  const { setPeekIssue } = useIssueDetail();
  const tab = search.get("aba") === "pessoas" ? "pessoas" : "mural";
  const personId = search.get("p");

  const go = (nextTab: string, person?: string) =>
    router.push(`/${workspaceSlug}/equipe?aba=${nextTab}${person ? `&p=${person}` : ""}`);
  const openIssue: TOpenIssue = (issue) =>
    setPeekIssue({ workspaceSlug, projectId: issue.project_id, issueId: issue.id });

  return (
    <div className="flex h-full w-full overflow-hidden">
      <div className="flex h-full min-w-0 flex-1 flex-col">
        <div role="tablist" className="flex flex-shrink-0 gap-4 border-b border-subtle px-5">
          {[
            ["mural", "Mural"],
            ["pessoas", "Pessoas"],
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              onClick={() => go(key)}
              className={cn("border-b-2 py-2.5 text-13 font-medium", {
                "border-accent-strong text-primary": tab === key,
                "border-transparent text-tertiary hover:text-secondary": tab !== key,
              })}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {tab === "mural" ? (
            <Feed workspaceSlug={workspaceSlug} onOpenIssue={openIssue} onOpenPerson={(id) => go("mural", id)} />
          ) : (
            <People
              workspaceSlug={workspaceSlug}
              selectedId={personId}
              onOpenIssue={openIssue}
              onOpenPerson={(id) => go("pessoas", id)}
            />
          )}
        </div>
      </div>
      {personId && (
        <PersonPanel
          key={personId}
          workspaceSlug={workspaceSlug}
          userId={personId}
          onOpenIssue={openIssue}
          onClose={() => go(tab)}
        />
      )}
      <HomePeekOverviewsRoot />
    </div>
  );
});
