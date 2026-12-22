/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import useSWR from "swr";
import { API_BASE_URL } from "@plane/constants";
import { APIService } from "@/services/api.service";

export type TDepartamento = { id: string; name: string; color: string; sort_order: number; project_ids: string[] };

class DepartamentosService extends APIService {
  constructor() {
    super(API_BASE_URL);
  }
  private u(ws: string) {
    return `/api/workspaces/${ws}/superseg/departamentos/`;
  }
  async listar(ws: string) {
    const { data } = await this.get(this.u(ws));
    return data as TDepartamento[];
  }
  async criar(ws: string, body: { name?: string; color?: string; padrao?: boolean }) {
    const { data } = await this.post(this.u(ws), body);
    return data as TDepartamento[];
  }
  async editar(ws: string, id: string, body: Partial<TDepartamento>) {
    const { data } = await this.patch(`${this.u(ws)}${id}/`, body);
    return data as TDepartamento[];
  }
  async apagar(ws: string, id: string) {
    const { data } = await this.delete(`${this.u(ws)}${id}/`);
    return data as TDepartamento[];
  }
  async mover(ws: string, projectId: string, departamentoId: string | null) {
    const { data } = await this.put(`${this.u(ws)}projeto/${projectId}/`, { departamento_id: departamentoId });
    return data as TDepartamento[];
  }
}

export const departamentosService = new DepartamentosService();

export function useDepartamentos(ws: string | undefined) {
  const r = useSWR(ws ? ["superseg-departamentos", ws] : null, () => departamentosService.listar(ws ?? ""));
  return { ...r, departamentos: r.data ?? [] };
}
