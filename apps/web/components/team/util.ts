/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import useSWR from "swr";
import { EUserPermissions, EUserPermissionsLevel } from "@plane/constants";
import { setToast } from "@plane/blocks/toast";
// components
import { errorMessage } from "@/components/chat/util";
import { useUserPermissions } from "@/hooks/store/user";
import { teamService } from "@/services/team.service";

const NEWS_INTERVAL = 15000;

/** O mural é interno: convidados não veem. */
export const useIsTeam = (workspaceSlug: string) => {
  const { allowPermissions } = useUserPermissions();
  return allowPermissions(
    [EUserPermissions.ADMIN, EUserPermissions.MEMBER],
    EUserPermissionsLevel.WORKSPACE,
    workspaceSlug
  );
};

export const useIsAdmin = (workspaceSlug: string) => {
  const { allowPermissions } = useUserPermissions();
  return allowPermissions([EUserPermissions.ADMIN], EUserPermissionsLevel.WORKSPACE, workspaceSlug);
};

export const useTeamNews = (workspaceSlug: string) => {
  const isTeam = useIsTeam(workspaceSlug);
  return useSWR(workspaceSlug && isTeam ? `TEAM_NEWS_${workspaceSlug}` : null, () => teamService.news(workspaceSlug), {
    refreshInterval: NEWS_INTERVAL,
    refreshWhenHidden: true,
    dedupingInterval: 1000,
  });
};

/** Mostra o erro na tela. Devolve se deu certo. */
export const attempt = async (work: Promise<unknown>) => {
  try {
    await work;
    return true;
  } catch (error) {
    setToast({ type: "error", title: "Não deu certo", message: errorMessage(error) });
    return false;
  }
};

export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export const shortDate = (iso: string) => {
  const [year, month, day] = iso.split("-");
  return `${day}/${month}/${year}`;
};

export const ago = (iso: string) => {
  const minutes = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000));
  if (minutes < 1) return "agora";
  if (minutes < 60) return `há ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `há ${hours} h`;
  return `há ${plural(Math.floor(hours / 24), "dia", "dias")}`;
};
