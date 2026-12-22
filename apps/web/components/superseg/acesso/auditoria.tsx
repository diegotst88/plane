/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import useSWR from "swr";
import { fmtDataHora } from "../ui";
import { acessoService, usePessoas } from "./service";
import type { TAuditoria } from "./types";
import { Btn, campoAuto, Estado, Foto, NIVEIS, td, th, Vazio } from "./ui";

export const ACOES: Record<string, string> = {
  acesso_departamento: "Mudou o acesso do departamento",
  acesso_quadro: "Mudou o acesso do quadro",
  apenas_exibicao: "Mudou a opção apenas exibição",
  compartilhado: "Compartilhou",
  compartilhamento_removido: "Tirou o acesso",
  conexao_criada: "Ligou uma conexão",
  conexao_desfeita: "Desligou uma conexão",
  convite_alterado: "Mudou um convite",
  convite_cancelado: "Cancelou um convite",
  convite_enviado: "Convidou",
  dois_fatores_zerado: "Zerou a verificação em duas etapas",
  equipe_alterada: "Alterou a equipe",
  equipe_criada: "Criou a equipe",
  equipe_excluida: "Excluiu a equipe",
  equipe_membros: "Mudou os membros da equipe",
  funcao_alterada: "Trocou a função",
  funcao_criada: "Criou a função",
  funcao_excluida: "Excluiu a função",
  funcao_renomeada: "Renomeou a função",
  link_login_enviado: "Enviou link de login",
  papel_alterado: "Mudou o papel",
  pedido_aprovado: "Aprovou um pedido de acesso",
  pedido_negado: "Negou um pedido de acesso",
  permissao_alterada: "Mudou permissões da função",
  pessoa_entrou: "Entrou no espaço de trabalho",
  pessoa_reativada: "Reativou",
  pessoa_removida: "Removeu",
  pessoas_exportadas: "Exportou a lista de pessoas",
  propriedade_transferida: "Transferiu a propriedade",
  seguranca_alterada: "Mudou a segurança",
};

const CAMPOS: Record<string, string> = {
  acessos_restaurados: "acessos restaurados",
  admins_gerenciam_privados: "administradores gerenciam privados",
  apenas_exibicao: "apenas exibição",
  base: "origem",
  bloquear_publico: "bloquear links públicos",
  chat_canais_dias: "guardar canais (dias)",
  chat_diretas_dias: "guardar diretas (dias)",
  dois_fatores: "verificação em duas etapas",
  dono: "responsável",
  entraram: "entraram",
  escopo: "tipo",
  formularios_autenticados: "formulários só para quem é daqui",
  funcao: "função",
  guardado_por_dias: "acessos guardados (dias)",
  handle: "identificador",
  is_active: "ativo",
  inatividade_minutos: "inatividade (minutos)",
  membros: "membros",
  name: "nome",
  nivel: "nível",
  novos_privados: "novos departamentos privados",
  papel: "papel",
  pedir_acesso: "pedir acesso",
  pedir_edicao: "pedir edição",
  privado: "privado",
  proprietario: "proprietário",
  publico_exige_login: "links públicos com login",
  quem: "quem",
  retencao_permissoes_dias: "guardar acessos (dias)",
  role: "papel",
  sairam: "saíram",
  sessao_horas: "duração da sessão (horas)",
  sso: "login único",
};
const PAPEIS: Record<string, string> = { "20": "Administrador", "15": "Membro", "5": "Convidado" };
const VALORES: Record<string, string> = {
  sim: "Sim",
  nao: "Não",
  so_criados: "Somente se criado",
  todos: "Todos",
  nao_sso: "Quem não usa Google",
  terceiro_login: "Até o terceiro login",
  google: "Google",
  workspace: "Espaço de trabalho",
  pessoal: "Pessoal",
  ...Object.fromEntries(NIVEIS.map((n) => [n.valor, n.nome])),
};

const vazio = (v: unknown) => Array.isArray(v) && !v.length;

export function valorTexto(v: unknown): string {
  if (v === true) return "Sim";
  if (v === false) return "Não";
  if (v === null || v === undefined || v === "") return "nada";
  if (Array.isArray(v)) return v.length ? v.join(", ") : "ninguém";
  return VALORES[String(v)] ?? String(v);
}

/** "função: Membro → Administrador", só com o que mudou. */
export function diferencas(e: Pick<TAuditoria["eventos"][number], "antes" | "depois">): string[] {
  const antes = e.antes ?? {};
  const depois = e.depois ?? {};
  return [...new Set([...Object.keys(antes), ...Object.keys(depois)])].flatMap((k) => {
    const texto = (v: unknown) => (k === "role" && PAPEIS[String(v)]) || valorTexto(v);
    const [a, d] = [texto(antes[k]), texto(depois[k])];
    if (vazio(antes[k]) || vazio(depois[k])) return [];
    const nome = CAMPOS[k] ?? k;
    if (k in antes && k in depois) return a === d ? (k === "quem" ? [d] : []) : [`${nome}: de ${a} para ${d}`];
    return [`${nome}: ${k in depois ? d : a}`];
  });
}

export function AuditoriaLista({ ws }: { ws: string }) {
  const [filtros, setFiltros] = useState<Record<string, string>>({});
  const [pagina, setPagina] = useState(1);
  const { data: pessoas = [] } = usePessoas(ws);
  const { data, error } = useSWR(
    ["acesso-auditoria", ws, filtros, pagina],
    () => acessoService.auditoria(ws, { ...filtros, pagina: String(pagina) }),
    { keepPreviousData: true }
  );
  const filtrar = (campo: string, valor: string) => {
    const { [campo]: _, ...resto } = filtros;
    setFiltros(valor ? { ...resto, [campo]: valor } : resto);
    setPagina(1);
  };
  const cls = campoAuto;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2 text-caption-md-regular text-tertiary">
        <select aria-label="Quem fez" className={cls} onChange={(e) => filtrar("autor", e.target.value)}>
          <option value="">Todas as pessoas</option>
          {pessoas
            .filter((p) => p.status !== "pendente")
            .map((p) => (
              <option key={p.id} value={p.id}>
                {p.nome}
              </option>
            ))}
        </select>
        <select aria-label="O que fez" className={cls} onChange={(e) => filtrar("acao", e.target.value)}>
          <option value="">Todas as ações</option>
          {Object.entries(ACOES).map(([k, n]) => (
            <option key={k} value={k}>
              {n}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-1">
          De <input type="date" className={cls} onChange={(e) => filtrar("de", e.target.value)} />
        </label>
        <label className="flex items-center gap-1">
          até <input type="date" className={cls} onChange={(e) => filtrar("ate", e.target.value)} />
        </label>
      </div>
      {!data ? (
        <Estado erro={error} />
      ) : (
        <>
          <div className="overflow-x-auto rounded-lg border border-subtle">
            <table className="w-full min-w-[720px]">
              <thead className="border-b border-subtle bg-layer-1">
                <tr>
                  <th className={th}>Quando</th>
                  <th className={th}>Quem</th>
                  <th className={th}>O que fez</th>
                  <th className={th}>Detalhe</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-subtle">
                {data.eventos.map((e) => (
                  <tr key={e.id} className="align-top">
                    <td className={td + " whitespace-nowrap text-secondary"}>{fmtDataHora(e.created_at)}</td>
                    <td className={td}>
                      {e.autor ? (
                        <span className="flex items-center gap-2 whitespace-nowrap">
                          <Foto nome={e.autor.nome} url={e.autor.avatar_url} size="xs" /> {e.autor.nome}
                        </span>
                      ) : (
                        <span className="text-tertiary">Sistema</span>
                      )}
                    </td>
                    <td className={td}>
                      {ACOES[e.acao] ?? e.acao} <b className="font-medium">{e.alvo_nome}</b>
                    </td>
                    <td className={td + " text-secondary"}>
                      {diferencas(e).map((d) => (
                        <span key={d} className="block">
                          {d}
                        </span>
                      ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!data.eventos.length && <Vazio>Nenhum registro com esses filtros.</Vazio>}
          </div>
          <div className="flex items-center justify-end gap-2 text-caption-md-regular text-tertiary">
            {data.total} {data.total === 1 ? "registro" : "registros"}, página {pagina} de {data.paginas}
            <Btn disabled={pagina <= 1} onClick={() => setPagina(pagina - 1)}>
              Anterior
            </Btn>
            <Btn disabled={pagina >= data.paginas} onClick={() => setPagina(pagina + 1)}>
              Próxima
            </Btn>
          </div>
        </>
      )}
    </div>
  );
}
