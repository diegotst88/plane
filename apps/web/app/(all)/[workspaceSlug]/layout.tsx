/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { Outlet } from "react-router";
import { AuthenticationWrapper } from "@/lib/wrappers/authentication-wrapper";
import { WorkspaceContentWrapper } from "@/components/workspace/content-wrapper";
import { AppRailVisibilityProvider } from "@/lib/app-rail";
import { ChatAlerts } from "@/components/chat/alerts";
import { TeamAlerts } from "@/components/team/alerts";
import { GlobalModals } from "@/components/common/modal/global";
import { PortaoAcesso } from "@/components/superseg/acesso/portao";
import { WorkspaceAuthWrapper } from "@/layouts/auth-layout/workspace-wrapper";
import type { Route } from "./+types/layout";

export default function WorkspaceLayout(props: Route.ComponentProps) {
  const { workspaceSlug } = props.params;

  return (
    <AuthenticationWrapper>
      <PortaoAcesso ws={workspaceSlug}>
        <WorkspaceAuthWrapper>
          <AppRailVisibilityProvider>
            <WorkspaceContentWrapper>
              <GlobalModals workspaceSlug={workspaceSlug} />
              <ChatAlerts workspaceSlug={workspaceSlug} />
              <TeamAlerts workspaceSlug={workspaceSlug} />
              <Outlet />
            </WorkspaceContentWrapper>
          </AppRailVisibilityProvider>
        </WorkspaceAuthWrapper>
      </PortaoAcesso>
    </AuthenticationWrapper>
  );
}
