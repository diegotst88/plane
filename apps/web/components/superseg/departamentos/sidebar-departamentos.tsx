/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useRef, useState } from "react";
import { observer } from "mobx-react";
import { useParams } from "next/navigation";
import { Collapsible } from "@makeplane/propel/components/collapsible";
import { AddOutline, DeleteOutline, EditOutline, MoreHorizontalOutline } from "@makeplane/propel/icons";
import { IconButton } from "@makeplane/propel/components/icon-button";
import { Icon } from "@makeplane/propel/components/icon";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@makeplane/propel/components/menu";
import { Tooltip } from "@makeplane/propel/components/tooltip";
import { cn } from "@plane/utils";
import { CreateProjectModal } from "@/components/project/create-project-modal";
import { SidebarProjectsListItem } from "@/components/workspace/sidebar/projects-list-item";
import { useProject } from "@/hooks/store/use-project";
import { DepartamentoExcluirDialog, DepartamentoNomeDialog } from "./departamento-dialogos";
import { departamentosService, useDepartamentos } from "./use-departamentos";

type Props = {
  projectIds: string[];
  podeCriar: boolean;
  /** Admin do espaço: renomeia e exclui departamentos. */
  podeGerir: boolean;
  handleCopyText: (projectId: string) => void;
};

const CHAVE = "superseg-departamentos-abertos";

function lerAbertos(): Record<string, boolean> {
  try {
    return JSON.parse(window.localStorage.getItem(CHAVE) ?? "{}") as Record<string, boolean>;
  } catch {
    return {};
  }
}

export const SupersegSidebarDepartamentos = observer(function SupersegSidebarDepartamentos(props: Props) {
  const { projectIds, podeCriar, podeGerir, handleCopyText } = props;
  const { workspaceSlug } = useParams();
  const ws = workspaceSlug?.toString() ?? "";
  const { departamentos, mutate } = useDepartamentos(ws);
  const { joinedProjectIds } = useProject();
  const [abertos, setAbertos] = useState<Record<string, boolean>>(() =>
    typeof window === "undefined" ? {} : lerAbertos()
  );
  const [criandoEm, setCriandoEm] = useState<string | null>(null);
  const [menuDe, setMenuDe] = useState<string | null>(null);
  const [acao, setAcao] = useState<{ tipo: "renomear" | "excluir"; id: string; name: string } | null>(null);
  const antes = useRef<string[]>([]);

  const alternar = (id: string, aberto: boolean) => {
    const novo = { ...abertos, [id]: aberto };
    setAbertos(novo);
    window.localStorage.setItem(CHAVE, JSON.stringify(novo));
  };

  const abrirCriacao = (depId: string) => {
    antes.current = [...joinedProjectIds];
    setCriandoEm(depId);
  };

  const fecharCriacao = () => {
    const dep = criandoEm;
    setCriandoEm(null);
    if (!dep) return;
    // o quadro novo é o que apareceu na lista depois de criar
    const esperar = (tentativa: number) => {
      const novo = joinedProjectIds.find((id) => !antes.current.includes(id));
      if (novo) {
        void departamentosService.mover(ws, novo, dep).then((d) => mutate(d, false));
      } else if (tentativa < 10) {
        window.setTimeout(() => esperar(tentativa + 1), 300);
      }
    };
    esperar(0);
  };

  const noDepartamento = new Set(departamentos.flatMap((d) => d.project_ids));
  const semDepartamento = projectIds.filter((id) => !noDepartamento.has(id));
  const grupos = [
    ...departamentos.map((d) => ({
      id: d.id,
      name: d.name,
      color: d.color,
      ids: d.project_ids.filter((id) => projectIds.includes(id)),
    })),
    ...(semDepartamento.length
      ? [{ id: "sem", name: "Sem departamento", color: "#9ca3af", ids: semDepartamento }]
      : []),
  ];

  return (
    <>
      {ws && criandoEm && (
        <CreateProjectModal isOpen onClose={fecharCriacao} setToFavorite={false} workspaceSlug={ws} />
      )}
      {ws && acao?.tipo === "renomear" && (
        <DepartamentoNomeDialog workspaceSlug={ws} departamento={acao} onClose={() => setAcao(null)} />
      )}
      {ws && acao?.tipo === "excluir" && (
        <DepartamentoExcluirDialog workspaceSlug={ws} departamento={acao} onClose={() => setAcao(null)} />
      )}
      <div className="flex w-full flex-col gap-1">
        {grupos.map((g) => (
          <Collapsible
            key={g.id}
            placement="sidebar"
            render={<div className="group/dep" />}
            open={abertos[g.id] ?? true}
            onOpenChange={(a: boolean) => alternar(g.id, a)}
            trigger={
              <span className="flex items-center gap-2 text-body-xs-semibold whitespace-nowrap text-secondary">
                <span className="size-2.5 shrink-0 rounded-sm" style={{ background: g.color }} />
                {g.name}
                <span className="text-caption-sm-regular text-placeholder">{g.ids.length || ""}</span>
              </span>
            }
            trailing={
              podeCriar && g.id !== "sem" ? (
                <span
                  className={cn(
                    "hidden text-placeholder group-focus-within/dep:inline-flex group-hover/dep:inline-flex",
                    { "inline-flex": menuDe === g.id }
                  )}
                >
                  {podeGerir && (
                    <Menu onOpenChange={(aberto: boolean) => setMenuDe(aberto ? g.id : null)}>
                      <MenuTrigger
                        render={
                          <IconButton
                            variant="ghost"
                            size="xs"
                            icon={<Icon icon={MoreHorizontalOutline} />}
                            aria-label={`Opções de ${g.name}`}
                          />
                        }
                      />
                      <MenuContent side="bottom" align="start">
                        <MenuItem
                          icon={<Icon icon={EditOutline} />}
                          label="Renomear"
                          onClick={() => setAcao({ tipo: "renomear", id: g.id, name: g.name })}
                        />
                        <MenuItem
                          icon={<Icon icon={DeleteOutline} />}
                          label="Excluir"
                          onClick={() => setAcao({ tipo: "excluir", id: g.id, name: g.name })}
                        />
                      </MenuContent>
                    </Menu>
                  )}
                  <Tooltip label={`Novo quadro em ${g.name}`}>
                    <IconButton
                      variant="ghost"
                      size="xs"
                      showTooltip={false}
                      icon={<Icon icon={AddOutline} />}
                      onClick={() => abrirCriacao(g.id)}
                      aria-label={`Novo quadro em ${g.name}`}
                    />
                  </Tooltip>
                </span>
              ) : null
            }
          >
            <div className="flex w-full flex-col gap-px pl-3">
              {g.ids.length === 0 && (
                <span className="px-2 py-1 text-caption-sm-regular text-placeholder">Nenhum quadro ainda</span>
              )}
              {g.ids.map((projectId, index) => (
                <SidebarProjectsListItem
                  key={projectId}
                  projectId={projectId}
                  handleCopyText={() => handleCopyText(projectId)}
                  projectListType="JOINED"
                  abrirDireto
                  disableDrag
                  disableDrop
                  isLastChild={index === g.ids.length - 1}
                  handleOnProjectDrop={() => {}}
                />
              ))}
            </div>
          </Collapsible>
        ))}
      </div>
    </>
  );
});
