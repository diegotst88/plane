/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { EUserPermissions, EUserPermissionsLevel } from "@plane/constants";
import { NotAuthorizedView } from "@/components/auth-screens/not-authorized-view";
import { PageHead } from "@/components/core/page-title";
import { SettingsContentWrapper } from "@/components/settings/content-wrapper";
import { SettingsHeading } from "@/components/settings/heading";
import { ProjetoDepartamentoSelect } from "@/components/superseg/departamentos/projeto-departamento";
import { FieldsSettings } from "@/components/superseg/settings/fields-settings";
import { FormsSettings } from "@/components/superseg/settings/forms-settings";
import { TemplatesSettings } from "@/components/superseg/settings/templates-settings";
import { useProject } from "@/hooks/store/use-project";
import { useUserPermissions } from "@/hooks/store/user";
import type { Route } from "./+types/page";

function SupersegSettingsPage({ params }: Route.ComponentProps) {
  const { workspaceSlug, projectId } = params;
  const { workspaceUserInfo, allowPermissions } = useUserPermissions();
  const { currentProjectDetails } = useProject();
  const isAdmin = allowPermissions([EUserPermissions.ADMIN], EUserPermissionsLevel.PROJECT);
  if (workspaceUserInfo && !isAdmin) return <NotAuthorizedView section="settings" isProjectView className="h-auto" />;
  const ctx = { workspaceSlug, projectId };
  return (
    <SettingsContentWrapper hugging>
      <PageHead
        title={
          currentProjectDetails?.name ? `${currentProjectDetails.name} - Campos, modelos e formulários` : undefined
        }
      />
      <section className="w-full space-y-10">
        <div>
          <SettingsHeading
            title="Departamento"
            description="Em qual departamento este quadro aparece no menu da esquerda."
          />
          <div className="mt-4">
            <ProjetoDepartamentoSelect workspaceSlug={workspaceSlug} projectId={projectId} />
          </div>
        </div>
        <div>
          <SettingsHeading
            title="Campos da OS"
            description="Campos que aparecem em todos os cards deste projeto, como no ClickUp: CNPJ, valor, telefone, vendedora, departamento…"
          />
          <div className="mt-4">
            <FieldsSettings {...ctx} />
          </div>
        </div>
        <div>
          <SettingsHeading
            title="Modelos de card"
            description="Cards prontos para repetir: título, descrição, campos, checklist e subtarefas."
          />
          <div className="mt-4">
            <TemplatesSettings {...ctx} />
          </div>
        </div>
        <div>
          <SettingsHeading
            title="Formulários"
            description="Um link público (para cliente ou site) que cria um card neste projeto a cada envio, sem precisar de login."
          />
          <div className="mt-4">
            <FormsSettings {...ctx} />
          </div>
        </div>
      </section>
    </SettingsContentWrapper>
  );
}

export default observer(SupersegSettingsPage);
