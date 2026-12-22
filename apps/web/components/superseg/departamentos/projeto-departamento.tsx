/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { cn } from "@plane/utils";
import { inputCls } from "../ui";
import { departamentosService, useDepartamentos } from "./use-departamentos";

/** Escolha do departamento de um quadro (fica nas configurações do projeto). */
export const ProjetoDepartamentoSelect = observer(function ProjetoDepartamentoSelect(props: {
  workspaceSlug: string;
  projectId: string;
}) {
  const { workspaceSlug, projectId } = props;
  const { departamentos, mutate } = useDepartamentos(workspaceSlug);
  const atual = departamentos.find((d) => d.project_ids.includes(projectId))?.id ?? "";
  return (
    <select
      aria-label="Departamento"
      className={cn(inputCls, "w-64")}
      value={atual}
      onChange={(e) => {
        void departamentosService.mover(workspaceSlug, projectId, e.target.value || null).then((d) => mutate(d, false));
      }}
    >
      <option value="">Sem departamento</option>
      {departamentos.map((d) => (
        <option key={d.id} value={d.id}>
          {d.name}
        </option>
      ))}
    </select>
  );
});
