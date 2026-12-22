/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useState } from "react";
import { observer } from "mobx-react";
import useSWR from "swr";
import type { TTeamPost } from "@/services/team.service";
import { teamService } from "@/services/team.service";
// local
import { PostCard } from "./post-card";
import { PostComposer } from "./post-composer";
import type { TOpenIssue } from "./root";
import { useTeamNews } from "./util";

const PAGE = 20;
const FEED_INTERVAL = 10000;

type Props = { workspaceSlug: string; onOpenIssue: TOpenIssue; onOpenPerson: (userId: string) => void };

export const Feed = observer(function Feed({ workspaceSlug, onOpenIssue, onOpenPerson }: Props) {
  const [limit, setLimit] = useState(PAGE);
  const { data, error, mutate } = useSWR(
    `TEAM_POSTS_${workspaceSlug}_${limit}`,
    () => teamService.posts(workspaceSlug, limit),
    { refreshInterval: FEED_INTERVAL, keepPreviousData: true }
  );
  const { data: news, mutate: refreshNews } = useTeamNews(workspaceSlug);

  // Olhar o mural zera o contador do menu
  const newest = news?.[0]?.created_at;
  useEffect(() => {
    const seen = () => {
      if (!newest || document.visibilityState !== "visible") return;
      teamService
        .markSeen(workspaceSlug, newest)
        .then(() => refreshNews())
        .catch(() => undefined);
    };
    seen();
    document.addEventListener("visibilitychange", seen);
    return () => document.removeEventListener("visibilitychange", seen);
  }, [newest, workspaceSlug, refreshNews]);

  const replace = (changed: TTeamPost) =>
    void mutate((page) => page && { ...page, posts: page.posts.map((p) => (p.id === changed.id ? changed : p)) }, {
      revalidate: false,
    });

  return (
    <div className="mx-auto flex w-full max-w-[680px] flex-col gap-4 px-4 py-5">
      <PostComposer workspaceSlug={workspaceSlug} onPublished={() => void mutate()} />
      {data?.posts.map((post) => (
        <PostCard
          key={post.id}
          workspaceSlug={workspaceSlug}
          post={post}
          onChanged={replace}
          onRefresh={() => void mutate()}
          onOpenIssue={onOpenIssue}
          onOpenPerson={onOpenPerson}
        />
      ))}
      {data && !data.posts.length && (
        <p className="py-10 text-center text-13 text-tertiary">
          O mural está vazio. Publique o primeiro recado para a equipe.
        </p>
      )}
      {!data && (
        <p className="py-10 text-center text-13 text-tertiary">
          {error ? "Não foi possível carregar o mural. Tentando de novo..." : "Carregando..."}
        </p>
      )}
      {data?.has_more && (
        <button
          type="button"
          onClick={() => setLimit(limit + PAGE)}
          className="self-center rounded-md border border-subtle px-3 py-1.5 text-13 text-secondary hover:bg-layer-1"
        >
          Ver posts mais antigos
        </button>
      )}
    </div>
  );
});
