/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import useSWR from "swr";
import { validate as uuidValidate } from "uuid";
// plane imports
import { AnchorButton } from "@makeplane/propel/components/anchor-button";
import { Button } from "@makeplane/propel/components/button";
import { EmptyStateDetailed } from "@plane/blocks/empty-state";
// components
import { LogoSpinner } from "@/components/common/logo-spinner";
// constants
import { WORKSPACE_INVITATION } from "@plane/constants";
import { SLUG_REGEX } from "@plane/utils";
// helpers
import { EPageTypes } from "@/helpers/authentication.helper";
// hooks
import { useUser } from "@/hooks/store/user";
import { useAppRouter } from "@/hooks/use-app-router";
// wrappers
import { AuthenticationWrapper } from "@/lib/wrappers/authentication-wrapper";
import { WorkspaceService } from "@/services/workspace.service";
// services

// service initialization
const workspaceService = new WorkspaceService();

function WorkspaceInvitationPage() {
  // router
  const router = useAppRouter();
  // query params
  const searchParams = useSearchParams();
  // Both go into API request paths, so accept only a UUID and a workspace slug.
  const rawInvitationId = searchParams.get("invitation_id");
  const rawSlug = searchParams.get("slug");
  const invitation_id = rawInvitationId && uuidValidate(rawInvitationId) ? rawInvitationId : null;
  const slug = rawSlug && SLUG_REGEX.test(rawSlug) ? rawSlug : null;
  const token = searchParams.get("token");
  // store hooks
  const { data: currentUser } = useUser();

  const { data: invitationDetail, error } = useSWR(
    invitation_id && slug && WORKSPACE_INVITATION(invitation_id.toString()),
    invitation_id && slug
      ? () => workspaceService.getWorkspaceInvitation(slug.toString(), invitation_id.toString())
      : null
  );

  const handleAccept = () => {
    if (!invitationDetail || !slug || !invitation_id) return;
    workspaceService
      .joinWorkspace(slug, invitation_id, {
        accepted: true,
        token: token,
      })
      .then(() => router.push(invitationDetail.email === currentUser?.email ? `/${slug}` : "/"))
      .catch((err: unknown) => console.error(err));
  };

  const handleReject = () => {
    if (!invitationDetail || !token || !slug || !invitation_id) return;
    void workspaceService
      .joinWorkspace(slug, invitation_id, {
        accepted: false,
        token: token,
      })
      .then(() => router.push("/"))
      .catch((err: unknown) => console.error(err));
  };

  return (
    <AuthenticationWrapper pageType={EPageTypes.PUBLIC}>
      <div className="flex h-full w-full flex-col items-center justify-center px-3">
        {invitationDetail && !invitationDetail.responded_at ? (
          error ? (
            <EmptyStateDetailed
              align="center"
              assetKey="invalid-link"
              assetClassName="size-40"
              title="CONVITE NÃO ENCONTRADO"
            />
          ) : (
            <EmptyStateDetailed
              align="center"
              assetKey="inbox"
              title={`Você foi convidado para ${invitationDetail.workspace.name}`}
              description="Seu espaço de trabalho é onde você cria projetos, colabora nos itens de trabalho e organiza as diferentes frentes de trabalho na sua conta do Plane."
              actions={[
                { label: "Aceitar", variant: "primary", onClick: handleAccept },
                { label: "Ignorar", variant: "secondary", onClick: handleReject },
              ]}
            />
          )
        ) : error || invitationDetail?.responded_at || !invitation_id || !slug ? (
          invitationDetail?.accepted ? (
            <EmptyStateDetailed
              align="center"
              assetKey="project"
              title={`Você já é membro de ${invitationDetail.workspace.name}`}
              description="Seu espaço de trabalho é onde você cria projetos, colabora nos itens de trabalho e organiza as diferentes frentes de trabalho na sua conta do Plane."
              customButton={
                <Button
                  variant="primary"
                  size="lg"
                  stretch="auto"
                  label="Continuar para o início"
                  nativeButton={false}
                  render={<Link href="/" />}
                />
              }
            />
          ) : (
            <EmptyStateDetailed
              align="center"
              assetKey="invalid-link"
              title="Este link de convite não está mais ativo."
              description="Seu espaço de trabalho é onde você cria projetos, colabora nos itens de trabalho e organiza as diferentes frentes de trabalho na sua conta do Plane."
              customButton={
                <div className="flex flex-col items-center gap-4">
                  <Button
                    variant="primary"
                    size="lg"
                    stretch="auto"
                    label={!currentUser ? "Entre para continuar" : "Continuar para o início"}
                    nativeButton={false}
                    render={<Link href="/" />}
                  />
                  <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
                    <AnchorButton
                      variant="secondary"
                      size="md"
                      href="https://github.com/makeplane"
                      external
                      label="Dê uma estrela no GitHub"
                    />
                    <AnchorButton
                      variant="secondary"
                      size="md"
                      href="https://forum.plane.so"
                      external
                      label="Participe da nossa comunidade"
                    />
                    <AnchorButton
                      variant="secondary"
                      size="md"
                      render={<Link href="/" />}
                      label="Ou comece com um projeto vazio"
                    />
                  </div>
                </div>
              }
            />
          )
        ) : (
          <div className="flex h-full w-full items-center justify-center">
            <LogoSpinner />
          </div>
        )}
      </div>
    </AuthenticationWrapper>
  );
}

export default observer(WorkspaceInvitationPage);
