/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { mutate } from "swr";
import { AISection } from "./ai";
import { ChecklistsSection } from "./checklists";
import { CustomFieldsSection } from "./custom-fields";
import { RecurrenceSection } from "./recurrence";
import { ScheduleSection } from "./schedule";
import { supersegService as api } from "./service";
import { TimeInStatusSection, TimeTrackingSection } from "./time-tracking";
import { Btn, erro, ok } from "./ui";

type Props = { workspaceSlug: string; projectId: string; issueId: string; disabled?: boolean };

/** Tudo o que a Super Seg acrescentou ao card: campos, checklist, horários, tempo, recorrência, IA. */
export function SupersegCardPanel(props: Props) {
  const { workspaceSlug, projectId, issueId, disabled } = props;
  const salvarModelo = async () => {
    const nome = window.prompt("Nome do modelo (ex.: OS de PGR, Visita técnica)");
    if (!nome) return;
    try {
      await api.saveTemplate(workspaceSlug, projectId, issueId, nome);
      void mutate(["superseg-templates", projectId]);
      ok(`Modelo "${nome}" salvo. Para usar, vá em Configurações do projeto > Campos, modelos e formulários.`);
    } catch (e) {
      erro(e);
    }
  };
  return (
    <div className="flex flex-col gap-3">
      <CustomFieldsSection {...props} />
      <ChecklistsSection {...props} />
      <ScheduleSection {...props} />
      <TimeTrackingSection {...props} />
      <TimeInStatusSection {...props} />
      <RecurrenceSection {...props} />
      <AISection {...props} />
      {!disabled && (
        <div className="flex justify-end">
          <Btn variant="ghost" onClick={() => void salvarModelo()}>
            💾 Salvar este card como modelo
          </Btn>
        </div>
      )}
    </div>
  );
}
