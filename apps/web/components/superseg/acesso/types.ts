/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

export type TBase = "owner" | "admin" | "member" | "limited_member" | "guest";
export type TNivel = "total" | "editar" | "comentar" | "visualizar";

export type TEu = {
  funcao: { key: string; name: string; base: TBase };
  proprietario: boolean;
  apenas_exibicao: boolean;
  permissoes: Record<string, string>;
  niveis: Record<string, TNivel>;
  dois_fatores: { ligado: boolean; verificado: boolean; exigido: boolean; pendente: boolean };
  sso_pendente: boolean;
  sso: string;
  pedir_acesso: boolean;
  pedir_edicao: boolean;
  bloquear_publico: boolean;
};

export type TPessoa = {
  id: string;
  nome: string;
  display_name: string;
  avatar_url: string | null;
  email: string;
  membro_id: string | null;
  funcao_id: string;
  funcao_base: TBase;
  status: "ativo" | "pendente" | "desativado";
  apenas_exibicao: boolean;
  proprietario: boolean;
  dois_fatores: boolean;
  ultima_atividade: string | null;
  convidado_por: string | null;
  entrou_em: string;
  guardado_ate: string | null;
  link_convite?: string | null;
};

export type TEquipe = { id: string; name: string; handle: string; color: string; membros: string[] };

export type TFuncao = {
  id: string;
  key: string;
  name: string;
  base: TBase;
  is_system: boolean;
  description: string;
  pessoas: number;
};

export type TPermissao = {
  key: string;
  grupo: string;
  label: string;
  descricao: string;
  opcoes: string[];
  aplicada: boolean;
};

export type TColuna = TFuncao & { celulas: Record<string, { valor: string; travada: boolean }> };

export type TMatriz = {
  grupos: { key: string; label: string }[];
  permissoes: TPermissao[];
  funcoes: TColuna[];
  pode_editar: boolean;
  pode_criar_funcoes: boolean;
};

export type TCompartilhado = { id: string; user_id: string | null; equipe_id: string | null; nivel: TNivel };

export type TItemAcesso = {
  id: string;
  name: string;
  privado: boolean;
  compartilhado: TCompartilhado[];
  pode_gerir: boolean;
};

export type TItens = {
  departamentos: (TItemAcesso & { color: string; dono_id: string | null })[];
  quadros: (TItemAcesso & { departamento_id: string | null })[];
};

export type TPedido = {
  id: string;
  pessoa: { id: string; nome: string; avatar_url: string | null };
  project_id: string;
  quadro: string | null;
  nivel: TNivel;
  mensagem: string;
  status: "pendente" | "aprovado" | "negado";
  pode_responder: boolean;
  created_at: string;
};

export type TSeguranca = {
  dois_fatores: "nao" | "terceiro_login" | "nao_sso" | "todos";
  sso: string;
  sessao_horas: number;
  inatividade_minutos: number;
  chat_canais_dias: number;
  chat_diretas_dias: number;
  retencao_permissoes_dias: number;
  publico_exige_login: boolean;
  bloquear_publico: boolean;
  formularios_autenticados: boolean;
  pedir_acesso: boolean;
  pedir_edicao: boolean;
  novos_privados: boolean;
  admins_gerenciam_privados: boolean;
  pessoas: number;
  com_dois_fatores: number;
};

export type TAuditoria = {
  total: number;
  paginas: number;
  eventos: {
    id: string;
    autor: { id: string; nome: string; avatar_url: string | null } | null;
    acao: string;
    alvo_tipo: string;
    alvo_nome: string;
    antes: Record<string, unknown> | null;
    depois: Record<string, unknown> | null;
    created_at: string;
  }[];
};

export type TConexao = {
  id: string;
  app: string;
  conta: string;
  dono: { id: string; nome: string; avatar_url: string | null } | null;
  escopo: "pessoal" | "workspace";
  nativa: boolean;
  conectada: boolean;
  ultima_sincronizacao: string | null;
  itens: number | null;
};
