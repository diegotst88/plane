/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState, useRef, useEffect } from "react";
import { combine } from "@atlaskit/pragmatic-drag-and-drop/combine";
import { autoScrollForElements } from "@atlaskit/pragmatic-drag-and-drop-auto-scroll/element";
import { observer } from "mobx-react";
import { useParams, usePathname } from "next/navigation";
import { Collapsible } from "@makeplane/propel/components/collapsible";
import { AddOutline } from "@makeplane/propel/icons";
// plane imports
import { EUserPermissions, EUserPermissionsLevel } from "@plane/constants";
import { useTranslation } from "@plane/i18n";
import { IconButton } from "@makeplane/propel/components/icon-button";
import { Icon } from "@makeplane/propel/components/icon";
import { ListItem, ListItemLabel } from "@makeplane/propel/components/list";
import { ListItemButton } from "@makeplane/propel/elements/list";
import { setToast } from "@plane/blocks/toast";
import { Tooltip } from "@makeplane/propel/components/tooltip";
import { Loader } from "@plane/blocks/skeleton";
import { copyUrlToClipboard, cn } from "@plane/utils";
// components
import { CreateProjectModal } from "@/components/project/create-project-modal";
// hooks
import { useCommandPalette } from "@/hooks/store/use-command-palette";
import { useProject } from "@/hooks/store/use-project";
import { useUserPermissions } from "@/hooks/store/user";
// plane web imports
// local imports
import { DepartamentoNomeDialog } from "@/components/superseg/departamentos/departamento-dialogos";
import { SupersegSidebarDepartamentos } from "@/components/superseg/departamentos/sidebar-departamentos";

export const SidebarProjectsList = observer(function SidebarProjectsList() {
  // states
  const [isAllProjectsListOpen, setIsAllProjectsListOpen] = useState(true);
  const [isProjectModalOpen, setIsProjectModalOpen] = useState(false);
  const [criandoDepartamento, setCriandoDepartamento] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false); // scroll animation state
  // refs
  const containerRef = useRef<HTMLDivElement | null>(null);
  // store hooks
  const { t } = useTranslation();
  const { toggleCreateProjectModal } = useCommandPalette();
  const { allowPermissions } = useUserPermissions();

  const { loader, joinedProjectIds: joinedProjects } = useProject();
  // router params
  const { workspaceSlug } = useParams();
  const pathname = usePathname();

  // auth
  const isAuthorizedUser = allowPermissions(
    [EUserPermissions.ADMIN, EUserPermissions.MEMBER],
    EUserPermissionsLevel.WORKSPACE
  );

  // Super Seg: só admin cria, renomeia e exclui departamento
  const isWorkspaceAdmin = allowPermissions([EUserPermissions.ADMIN], EUserPermissionsLevel.WORKSPACE);

  const handleCopyText = (projectId: string) => {
    void copyUrlToClipboard(`${workspaceSlug}/projects/${projectId}/issues`).then(() =>
      setToast({
        type: "success",
        title: t("link_copied"),
        message: t("project_link_copied_to_clipboard"),
      })
    );
  };

  /**
   * Implementing scroll animation styles based on the scroll length of the container
   */
  useEffect(() => {
    const handleScroll = () => {
      if (containerRef.current) {
        const scrollTop = containerRef.current.scrollTop;
        setIsScrolled(scrollTop > 0);
      }
    };
    const currentContainerRef = containerRef.current;
    if (currentContainerRef) {
      currentContainerRef.addEventListener("scroll", handleScroll);
    }
    return () => {
      if (currentContainerRef) {
        currentContainerRef.removeEventListener("scroll", handleScroll);
      }
    };
  }, [containerRef]);

  useEffect(() => {
    const element = containerRef.current;

    if (!element) return;

    return combine(
      autoScrollForElements({
        element,
        canScroll: ({ source }) => source?.data?.dragInstanceId === "PROJECTS",
        getAllowedAxis: () => "vertical",
      })
    );
  }, [containerRef]);

  const toggleListDisclosure = (isOpen: boolean) => {
    setIsAllProjectsListOpen(isOpen);
    localStorage.setItem("isAllProjectsListOpen", isOpen.toString());
  };
  useEffect(() => {
    if (pathname.includes("projects")) {
      setIsAllProjectsListOpen(true);
      localStorage.setItem("isAllProjectsListOpen", "true");
    }
  }, [pathname]);
  return (
    <>
      {workspaceSlug && (
        <CreateProjectModal
          isOpen={isProjectModalOpen}
          onClose={() => setIsProjectModalOpen(false)}
          setToFavorite={false}
          workspaceSlug={workspaceSlug.toString()}
        />
      )}
      {workspaceSlug && criandoDepartamento && (
        <DepartamentoNomeDialog
          workspaceSlug={workspaceSlug.toString()}
          onClose={() => setCriandoDepartamento(false)}
        />
      )}
      <div
        ref={containerRef}
        className={cn({
          "border-t border-strong": isScrolled,
        })}
      >
        <>
          <Collapsible
            placement="sidebar"
            // the group marker lives on the root: CollapsibleHeader takes no className. The root extends into
            // the left gutter so absolutely positioned drag handles stay visible while the header and rows
            // keep the same start as other sidebar sections.
            render={
              <div className="group/projects-section -ml-3 w-[calc(100%+0.75rem)]! [&>div:first-child]:ml-3 [&>div:first-child]:w-[calc(100%-0.75rem)]!" />
            }
            open={isAllProjectsListOpen}
            onOpenChange={toggleListDisclosure}
            trigger={<span className="text-body-xs-semibold whitespace-nowrap text-tertiary">Departamentos</span>}
            trailing={
              isAuthorizedUser ? (
                <span className="hidden text-placeholder group-focus-within/projects-section:inline-flex group-hover/projects-section:inline-flex">
                  <Tooltip label={isWorkspaceAdmin ? "Novo departamento" : t("create_project")}>
                    <IconButton
                      variant="ghost"
                      size="xs"
                      showTooltip={false}
                      icon={<Icon icon={AddOutline} />}
                      onClick={() => {
                        if (isWorkspaceAdmin) setCriandoDepartamento(true);
                        else setIsProjectModalOpen(true);
                      }}
                      aria-label={
                        isWorkspaceAdmin ? "Novo departamento" : t("aria_labels.projects_sidebar.create_new_project")
                      }
                    />
                  </Tooltip>
                </span>
              ) : null
            }
          >
            <div className="pl-3">
              <div className="flex w-full flex-col gap-px">
                {loader === "init-loader" && (
                  <Loader className="w-full space-y-1.5">
                    {Array.from({ length: 4 }).map((_, index) => (
                      // oxlint-disable-next-line react/no-array-index-key
                      <Loader.Item key={index} height="28px" />
                    ))}
                  </Loader>
                )}
                {/* Super Seg: quadros agrupados por departamento */}
                <SupersegSidebarDepartamentos
                  projectIds={joinedProjects}
                  podeCriar={isAuthorizedUser}
                  podeGerir={isWorkspaceAdmin}
                  handleCopyText={handleCopyText}
                />
              </div>
            </div>
          </Collapsible>
        </>

        {isAuthorizedUser && joinedProjects?.length === 0 && (
          <ListItem density="comfortable">
            <ListItemButton
              type="button"
              onClick={() => {
                toggleCreateProjectModal(true);
              }}
            >
              <ListItemLabel>{t("add_project")}</ListItemLabel>
            </ListItemButton>
          </ListItem>
        )}
      </div>
    </>
  );
});
