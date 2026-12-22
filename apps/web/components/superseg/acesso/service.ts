/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useCallback } from "react";
import useSWR from "swr";
import { API_BASE_URL } from "@plane/constants";
import { APIService } from "@/services/api.service";
import type {
  TAuditoria,
  TConexao,
  TEquipe,
  TEu,
  TFuncao,
  TItens,
  TMatriz,
  TNivel,
  TPedido,
  TPessoa,
  TSeguranca,
} from "./types";

export type TNovoCompartilhamento = {
  tipo: "departamento" | "quadro";
  item_id: string;
  nivel: TNivel;
  user_id?: string;
  equipe_id?: string;
};

class AcessoService extends APIService {
  constructor() {
    super(API_BASE_URL);
  }

  private u = (ws: string, caminho: string) => `/api/workspaces/${ws}/acesso/${caminho}`;

  private async d<T>(promise: Promise<{ data: T }>): Promise<T> {
    return (await promise).data;
  }

  eu = (ws: string) => this.d<TEu>(this.get(this.u(ws, "eu/")));

  // pessoas
  pessoas = (ws: string) => this.d<TPessoa[]>(this.get(this.u(ws, "pessoas/")));
  exportarPessoas = (ws: string) => this.d<Blob>(this.get(this.u(ws, "pessoas/exportar/"), { responseType: "blob" }));
  alterarPessoa = (ws: string, id: string, body: { funcao_id?: string; apenas_exibicao?: boolean; ativo?: boolean }) =>
    this.patch(this.u(ws, `pessoas/${id}/`), body);
  removerPessoa = (ws: string, id: string) => this.delete(this.u(ws, `pessoas/${id}/`));
  linkLogin = (ws: string, id: string) => this.post(this.u(ws, `pessoas/${id}/link-login/`));
  zerarDoisFatores = (ws: string, id: string) => this.post(this.u(ws, `pessoas/${id}/zerar-2fa/`));
  transferir = (ws: string, user_id: string) => this.post(this.u(ws, "transferir/"), { user_id });
  convidar = (ws: string, body: { emails: string[]; funcao_id: string; apenas_exibicao: boolean }) =>
    this.d<{ convites: { email: string; link: string }[] }>(this.post(this.u(ws, "convites/"), body));
  alterarConvite = (ws: string, id: string, funcao_id: string) =>
    this.patch(this.u(ws, `convites/${id}/`), { funcao_id });
  cancelarConvite = (ws: string, id: string) => this.delete(this.u(ws, `convites/${id}/`));

  // equipes
  equipes = (ws: string) => this.d<TEquipe[]>(this.get(this.u(ws, "equipes/")));
  criarEquipe = (ws: string, name: string) => this.d<TEquipe[]>(this.post(this.u(ws, "equipes/"), { name }));
  editarEquipe = (ws: string, id: string, body: { name: string; handle: string }) =>
    this.d<TEquipe[]>(this.patch(this.u(ws, `equipes/${id}/`), body));
  excluirEquipe = (ws: string, id: string) => this.d<TEquipe[]>(this.delete(this.u(ws, `equipes/${id}/`)));
  membrosEquipe = (ws: string, id: string, user_ids: string[]) =>
    this.d<TEquipe[]>(this.put(this.u(ws, `equipes/${id}/membros/`), { user_ids }));

  // funções
  funcoes = (ws: string) => this.d<TFuncao[]>(this.get(this.u(ws, "funcoes/")));
  matriz = (ws: string) => this.d<TMatriz>(this.get(this.u(ws, "matriz/")));
  criarFuncao = (ws: string, name: string, base: string) =>
    this.d<TMatriz>(this.post(this.u(ws, "funcoes/"), { name, base }));
  renomearFuncao = (ws: string, id: string, name: string) =>
    this.d<TMatriz>(this.patch(this.u(ws, `funcoes/${id}/`), { name }));
  excluirFuncao = (ws: string, id: string) => this.d<TMatriz>(this.delete(this.u(ws, `funcoes/${id}/`)));
  mudarPermissoes = (ws: string, id: string, mudancas: Record<string, string>) =>
    this.d<TMatriz>(this.patch(this.u(ws, `funcoes/${id}/permissoes/`), { mudancas }));

  // departamentos e quadros
  itens = (ws: string) => this.d<TItens>(this.get(this.u(ws, "itens/")));
  mudarDepartamento = (ws: string, id: string, body: { privado?: boolean; dono_id?: string }) =>
    this.d<TItens>(this.patch(this.u(ws, `departamentos/${id}/`), body));
  mudarQuadro = (ws: string, id: string, privado: boolean) =>
    this.d<TItens>(this.patch(this.u(ws, `quadros/${id}/`), { privado }));
  compartilhar = (ws: string, body: TNovoCompartilhamento) =>
    this.d<TItens>(this.post(this.u(ws, "compartilhar/"), body));
  descompartilhar = (ws: string, id: string) => this.d<TItens>(this.delete(this.u(ws, `compartilhar/${id}/`)));
  pedidos = (ws: string) => this.d<TPedido[]>(this.get(this.u(ws, "pedidos/")));
  pedir = (ws: string, project_id: string, mensagem: string) =>
    this.post(this.u(ws, "pedidos/"), { project_id, mensagem });
  responderPedido = (ws: string, id: string, aprovar: boolean, nivel?: TNivel) =>
    this.patch(this.u(ws, `pedidos/${id}/`), { aprovar, nivel });

  // segurança
  seguranca = (ws: string) => this.d<TSeguranca>(this.get(this.u(ws, "seguranca/")));
  mudarSeguranca = (ws: string, body: Partial<TSeguranca>) =>
    this.d<TSeguranca>(this.patch(this.u(ws, "seguranca/"), body));
  auditoria = (ws: string, params: Record<string, string>) =>
    this.d<TAuditoria>(this.get(this.u(ws, "auditoria/"), { params }));

  // conexões
  conexoes = (ws: string) => this.d<TConexao[]>(this.get(this.u(ws, "conexoes/")));
  desconectar = (ws: string, ids: string[]) =>
    this.d<TConexao[]>(this.post(this.u(ws, "conexoes/desconectar/"), { ids }));

  // verificação em duas etapas da própria pessoa
  doisFatores = () => this.d<{ ligado: boolean; verificado: boolean }>(this.get("/api/users/me/acesso/2fa/"));
  acaoDoisFatores = (acao: "iniciar" | "confirmar" | "verificar" | "desligar", codigo?: string) =>
    this.d<{ segredo?: string; uri?: string; codigos_recuperacao?: string[] }>(
      this.post("/api/users/me/acesso/2fa/", { acao, codigo })
    );
}

export const acessoService = new AcessoService();

/** O que a pessoa logada pode fazer neste espaço de trabalho. */
export function useEu(ws: string | undefined) {
  const r = useSWR(ws ? ["acesso-eu", ws] : null, () => acessoService.eu(ws ?? ""), { revalidateOnFocus: true });
  const permissoes = r.data?.permissoes;
  const pode = useCallback((chave: string) => !!permissoes && (permissoes[chave] ?? "nao") !== "nao", [permissoes]);
  return { ...r, eu: r.data, pode };
}

export const usePessoas = (ws: string) => useSWR(["acesso-pessoas", ws], () => acessoService.pessoas(ws));
export const useEquipes = (ws: string) => useSWR(["acesso-equipes", ws], () => acessoService.equipes(ws));
export const useFuncoes = (ws: string) => useSWR(["acesso-funcoes", ws], () => acessoService.funcoes(ws));
