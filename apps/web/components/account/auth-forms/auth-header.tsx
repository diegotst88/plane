/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import useSWR from "swr";
import { validate as uuidValidate } from "uuid";
import { WorkspaceAvatar } from "@makeplane/propel/components/workspace-avatar";
import { SuperSegSymbol } from "@plane/blocks/icons";
import { useTranslation } from "@plane/i18n";
import type { IWorkspaceMemberInvitation } from "@plane/types";
import { getFileURL, SLUG_REGEX } from "@plane/utils";
// components
import { LogoSpinner } from "@/components/common/logo-spinner";
// helpers
import { EAuthModes, EAuthSteps } from "@/helpers/authentication.helper";
// services
import { WorkspaceService } from "@/services/workspace.service";

type TAuthHeader = {
  workspaceSlug: string | undefined;
  invitationId: string | undefined;
  invitationEmail: string | undefined;
  authMode: EAuthModes;
  currentAuthStep: EAuthSteps;
};

const Titles = {
  [EAuthModes.SIGN_IN]: {
    [EAuthSteps.EMAIL]: {
      header: "ui.auth.work_in_all_dimensions",
      subHeader: "ui.auth.welcome_back",
    },
    [EAuthSteps.PASSWORD]: {
      header: "ui.auth.work_in_all_dimensions",
      subHeader: "ui.auth.welcome_back",
    },
    [EAuthSteps.UNIQUE_CODE]: {
      header: "ui.auth.work_in_all_dimensions",
      subHeader: "ui.auth.welcome_back",
    },
  },
  [EAuthModes.SIGN_UP]: {
    [EAuthSteps.EMAIL]: {
      header: "ui.auth.work_in_all_dimensions",
      subHeader: "ui.auth.create_your_account",
    },
    [EAuthSteps.PASSWORD]: {
      header: "ui.auth.work_in_all_dimensions",
      subHeader: "ui.auth.create_your_account",
    },
    [EAuthSteps.UNIQUE_CODE]: {
      header: "ui.auth.work_in_all_dimensions",
      subHeader: "ui.auth.create_your_account",
    },
  },
};

const workSpaceService = new WorkspaceService();

export const AuthHeader = observer(function AuthHeader(props: TAuthHeader) {
  const { workspaceSlug, invitationId, invitationEmail, authMode, currentAuthStep } = props;
  // plane imports
  const { t } = useTranslation();

  // Both go into an API request path, so accept only a workspace slug and a UUID.
  const isValidInvitation =
    !!workspaceSlug && SLUG_REGEX.test(workspaceSlug) && !!invitationId && uuidValidate(invitationId);
  const { data: invitationDetail, isLoading } = useSWR(
    isValidInvitation ? `WORKSPACE_INVITATION_${workspaceSlug}_${invitationId}` : null,
    async () => workspaceSlug && invitationId && workSpaceService.getWorkspaceInvitation(workspaceSlug, invitationId),
    {
      revalidateOnFocus: false,
      shouldRetryOnError: false,
    }
  );

  const getHeaderSubHeader = (
    step: EAuthSteps,
    mode: EAuthModes,
    invitation: IWorkspaceMemberInvitation | undefined,
    email: string | undefined
  ) => {
    if (invitation && email && invitation.email === email && invitation.workspace) {
      const workspace = invitation.workspace;
      return {
        header: (
          <div className="relative inline-flex items-center gap-2">
            {t("common.join")}{" "}
            <WorkspaceAvatar size="xl" src={getFileURL(workspace?.logo_url ?? "")} alt={workspace?.name} aria-hidden />{" "}
            {workspace.name}
          </div>
        ),
        subHeader: mode == EAuthModes.SIGN_UP ? t("auth.sign_up.header.label") : t("auth.sign_in.header.label"),
      };
    }

    const titles = Titles[mode][step];
    return { header: t(titles.header), subHeader: t(titles.subHeader) };
  };

  const { header, subHeader } = getHeaderSubHeader(
    currentAuthStep,
    authMode,
    invitationDetail || undefined,
    invitationEmail
  );

  if (isLoading)
    return (
      <div className="flex h-full w-full items-center justify-center">
        <LogoSpinner />
      </div>
    );

  return <AuthHeaderBase subHeader={subHeader} header={header} />;
});

type TAuthHeaderBase = {
  header: React.ReactNode;
  subHeader: string;
};

export function AuthHeaderBase(props: TAuthHeaderBase) {
  return (
    <div className="flex flex-col gap-1">
      <SuperSegSymbol className="mb-4 h-11 w-auto self-start" />
      <h1 className="text-h3-semibold text-primary">{props.header}</h1>
      <p className="text-body-sm-regular text-tertiary">{props.subHeader}</p>
    </div>
  );
}
