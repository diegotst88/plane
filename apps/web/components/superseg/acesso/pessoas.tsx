/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { observer } from "mobx-react";
import Link from "next/link";
import { mutate as mutateGlobal } from "swr";
import { MoreHorizontalOutline } from "@makeplane/propel/icons";
import { copyTextToClipboard } from "@plane/utils";
import { SettingsHeading } from "@/components/settings/heading";
import { useUser } from "@/hooks/store/user";
import { erro, fmtDataHora, inputCls, ok } from "../ui";
import { acessoService, useEu, useFuncoes, usePessoas } from "./service";
import type { TFuncao, TPessoa } from "./types";
import { Btn, campoAuto, campoBusca, Estado, Foto, Janela, Opcao, Selo, Suspenso, td, Tela, th, Vazio } from "./ui";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const RANK = { owner: 4, admin: 3, member: 2, limited_member: 1, guest: 0 };
const CONVITE: Record<string, string> = {
  admin: "convidar_membros",
  member: "convidar_membros",
  limited_member: "convidar_limitados",
  guest: "convidar_convidados",
};
const COLUNAS = [
  ["email", "E-mail"],
  ["funcao", "Função"],
  ["atividade", "Última atividade"],
  ["convidado_por", "Convidado por"],
] as const;
type TColunaId = (typeof COLUNAS)[number][0];
const CHAVE = "superseg-pessoas-colunas";

function lerOcultas(): TColunaId[] {
  try {
    return JSON.parse(window.localStorage.getItem(CHAVE) ?? "[]") as TColunaId[];
  } catch {
    return [];
  }
}

const casa = (p: TPessoa, f: string) =>
  f === "todos" ? p.status !== "desativado" : f === p.status || (f === p.funcao_id && p.status !== "desativado");
const completo = (l: string) => new URL(l, window.location.origin).href;

type Confirmacao = { titulo: string; texto: string; botao: string; acao: () => Promise<unknown>; feito: string };

export const PessoasTela = observer(function PessoasTela({ ws }: { ws: string }) {
  const { eu, pode } = useEu(ws);
  const { data: euUsuario } = useUser();
  const { data: pessoas, error, mutate } = usePessoas(ws);
  const { data: funcoes = [] } = useFuncoes(ws);
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState("todos");
  const [ocultas, setOcultas] = useState<TColunaId[]>(lerOcultas);
  const [convite, setConvite] = useState<string | null>(null);
  const [confirmar, setConfirmar] = useState<Confirmacao | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const gere = pode("gerenciar_usuarios");
  const meuRank = eu ? RANK[eu.funcao.base] : 0;
  const daMinhaAlcada = funcoes.filter((f) => f.base !== "owner" && RANK[f.base] <= meuRank);
  const convidaveis = daMinhaAlcada.filter((f) => pode(CONVITE[f.base]));
  const nomeFuncao = Object.fromEntries(funcoes.map((f) => [f.id, f.name]));
  const todas = pessoas ?? [];
  const conta = (f: string) => todas.filter((p) => casa(p, f)).length;
  const filtros: [string, string][] = [
    ["todos", "Todos os usuários"],
    ...funcoes.map((f): [string, string] => [f.id, f.name]),
    ["pendente", "Convites pendentes"],
    ["desativado", "Desativados"],
  ];
  const termo = busca.trim().toLowerCase();
  const lista = todas.filter((p) => casa(p, filtro) && `${p.nome} ${p.email}`.toLowerCase().includes(termo));
  const ve = (c: TColunaId) => !ocultas.includes(c);

  const atualizar = async () => {
    await mutate();
    void mutateGlobal(["acesso-funcoes", ws]);
  };

  const fazer = async (acao: () => Promise<unknown>, msg: string) => {
    setOcupado(true);
    try {
      await acao();
      await atualizar();
      ok(msg);
      return true;
    } catch (e) {
      erro(e);
      return false;
    } finally {
      setOcupado(false);
    }
  };

  const exportar = async () => {
    try {
      const url = URL.createObjectURL(await acessoService.exportarPessoas(ws));
      const a = document.createElement("a");
      a.href = url;
      a.download = "pessoas.csv";
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      erro(e, "Não foi possível exportar.");
    }
  };

  const mudarColuna = (c: TColunaId) => {
    const novas = ocultas.includes(c) ? ocultas.filter((o) => o !== c) : [...ocultas, c];
    setOcultas(novas);
    window.localStorage.setItem(CHAVE, JSON.stringify(novas));
  };

  const mudarFuncao = (p: TPessoa, f: TFuncao) =>
    fazer(
      () =>
        p.status === "pendente"
          ? acessoService.alterarConvite(ws, p.id, f.id)
          : acessoService.alterarPessoa(ws, p.id, { funcao_id: f.id }),
      `${p.nome} agora é ${f.name}.`
    );

  const podeMexer = (p: TPessoa) => gere && !p.proprietario && p.id !== euUsuario?.id && RANK[p.funcao_base] <= meuRank;

  return (
    <Tela aba="members">
      <SettingsHeading
        className="pb-4"
        title="Pessoas"
        description="Quem participa do espaço de trabalho e o que cada um pode fazer."
        control={
          <div className="flex flex-wrap items-center gap-2">
            <Link href={`/${ws}/settings/permissoes`} className="text-body-xs-medium text-accent-primary">
              Permissões de função
            </Link>
            {pode("exportar_workspace") && <Btn onClick={() => void exportar()}>Exportar</Btn>}
            {convidaveis.length > 0 && (
              <Btn variant="primary" onClick={() => setConvite("")}>
                Convidar pessoas
              </Btn>
            )}
          </div>
        }
      />
      <div className="flex flex-wrap items-center gap-2 pb-3">
        <input
          aria-label="Procurar ou convidar por e-mail"
          className={campoBusca}
          placeholder="Procurar ou convidar por e-mail"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
        />
        <select
          aria-label="Filtrar por tipo"
          className={campoAuto}
          value={filtro}
          onChange={(e) => setFiltro(e.target.value)}
        >
          {filtros.map(([v, n]) => (
            <option key={v} value={v}>
              {n} ({conta(v)})
            </option>
          ))}
        </select>
        <Suspenso rotulo="Escolher colunas" gatilho="Colunas">
          {() => (
            <div className="w-48">
              {COLUNAS.map(([c, n]) => (
                <Opcao key={c} titulo={n} marcada={ve(c)} onClick={() => mudarColuna(c)} />
              ))}
            </div>
          )}
        </Suspenso>
      </div>

      {!pessoas ? (
        <Estado erro={error} />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-subtle">
          <table className="w-full min-w-[760px]">
            <thead className="border-b border-subtle bg-layer-1">
              <tr>
                <th className={th}>Nome</th>
                {COLUNAS.filter(([c]) => ve(c)).map(([c, n]) => (
                  <th key={c} className={th}>
                    {n}
                  </th>
                ))}
                <th className={th}>
                  <span className="sr-only">Mais opções</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-subtle">
              {lista.map((p) => (
                <tr key={p.id} className={p.status === "desativado" ? "opacity-60" : undefined}>
                  <td className={td}>
                    <span className="flex items-center gap-2">
                      <Foto nome={p.nome} url={p.avatar_url} />
                      <span className="max-w-56 truncate">{p.nome}</span>
                      {p.id === euUsuario?.id && <span className="text-tertiary">(você)</span>}
                      {p.proprietario && <Selo tom="destaque">Proprietário</Selo>}
                      {p.status === "pendente" && <Selo tom="aviso">Pendente</Selo>}
                      {p.status === "desativado" && <Selo>Desativado</Selo>}
                      {p.apenas_exibicao && <Selo>Apenas exibição</Selo>}
                    </span>
                  </td>
                  {ve("email") && <td className={td + " text-secondary"}>{p.email}</td>}
                  {ve("funcao") && (
                    <td className={td}>
                      <Suspenso
                        rotulo={`Função de ${p.nome}`}
                        disabled={!podeMexer(p) || p.status === "desativado" || ocupado}
                        gatilho={
                          <>
                            {nomeFuncao[p.funcao_id] ?? "..."}
                            {podeMexer(p) && p.status !== "desativado" && <span className="text-tertiary">▾</span>}
                          </>
                        }
                      >
                        {(fechar) => (
                          <div className="w-72">
                            {daMinhaAlcada.map((f) => (
                              <Opcao
                                key={f.id}
                                titulo={f.name}
                                descricao={
                                  f.description ||
                                  `Personalizada, a partir de ${funcoes.find((x) => x.key === f.base)?.name}.`
                                }
                                marcada={f.id === p.funcao_id}
                                onClick={() => {
                                  fechar();
                                  if (f.id !== p.funcao_id) void mudarFuncao(p, f);
                                }}
                              />
                            ))}
                            {pode("funcoes_personalizadas") && (
                              <Link
                                href={`/${ws}/settings/permissoes?nova=1`}
                                className="block border-t border-subtle px-2 pt-2 text-body-xs-medium text-accent-primary"
                              >
                                Adicionar função personalizada
                              </Link>
                            )}
                          </div>
                        )}
                      </Suspenso>
                    </td>
                  )}
                  {ve("atividade") && (
                    <td className={td + " whitespace-nowrap text-secondary"}>
                      {fmtDataHora(p.ultima_atividade) || "Nunca"}
                    </td>
                  )}
                  {ve("convidado_por") && <td className={td + " text-secondary"}>{p.convidado_por ?? ""}</td>}
                  <td className={td + " text-right"}>
                    <Suspenso
                      rotulo={`Mais opções de ${p.nome}`}
                      align="end"
                      gatilho={<MoreHorizontalOutline className="size-4" />}
                    >
                      {(fechar) => (
                        <MenuPessoa
                          p={p}
                          mexe={podeMexer(p)}
                          pode={pode}
                          souDono={!!eu?.proprietario}
                          membro={funcoes.find((f) => f.key === "member")}
                          fechar={fechar}
                          ws={ws}
                          fazer={fazer}
                          mudarFuncao={mudarFuncao}
                          pedirConfirmacao={setConfirmar}
                        />
                      )}
                    </Suspenso>
                  </td>
                </tr>
              ))}
              {convidaveis.length > 0 && (
                <tr>
                  <td className={td} colSpan={6}>
                    <button
                      type="button"
                      className="text-body-xs-medium text-accent-primary"
                      onClick={() => setConvite(EMAIL.test(termo) ? termo : "")}
                    >
                      {EMAIL.test(termo) && !lista.length ? `+ Convidar ${termo}` : "+ Adicionar usuários"}
                    </button>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          {!lista.length && <Vazio>Ninguém encontrado.</Vazio>}
        </div>
      )}

      {convite !== null && (
        <Convidar
          ws={ws}
          inicial={convite}
          funcoes={convidaveis}
          onClose={() => setConvite(null)}
          onDone={() => {
            setBusca("");
            void atualizar();
          }}
        />
      )}
      {confirmar && (
        <Janela titulo={confirmar.titulo} onClose={() => setConfirmar(null)}>
          <p className="text-body-xs-regular text-secondary">{confirmar.texto}</p>
          <div className="flex justify-end gap-2">
            <Btn variant="ghost" onClick={() => setConfirmar(null)}>
              Cancelar
            </Btn>
            <Btn
              variant="primary"
              disabled={ocupado}
              onClick={() => void fazer(confirmar.acao, confirmar.feito).then((deu) => deu && setConfirmar(null))}
            >
              {confirmar.botao}
            </Btn>
          </div>
        </Janela>
      )}
    </Tela>
  );
});

type MenuProps = {
  p: TPessoa;
  ws: string;
  mexe: boolean;
  souDono: boolean;
  membro?: TFuncao;
  pode: (chave: string) => boolean;
  fechar: () => void;
  fazer: (acao: () => Promise<unknown>, msg: string) => Promise<boolean>;
  mudarFuncao: (p: TPessoa, f: TFuncao) => Promise<boolean>;
  pedirConfirmacao: (c: Confirmacao) => void;
};

function MenuPessoa(props: MenuProps) {
  const { p, ws, mexe, souDono, membro, pode, fechar, fazer, mudarFuncao, pedirConfirmacao } = props;
  const copiar = (texto: string, msg: string) => {
    fechar();
    void copyTextToClipboard(texto).then(() => ok(msg));
  };
  const ir = (f: () => unknown) => () => {
    fechar();
    void f();
  };
  if (p.status === "pendente")
    return (
      <div className="w-60">
        {p.link_convite && (
          <Opcao
            titulo="Copiar link do convite"
            onClick={() => copiar(completo(p.link_convite ?? ""), "Link copiado.")}
          />
        )}
        {mexe && (
          <Opcao
            titulo="Cancelar convite"
            perigo
            onClick={ir(() => fazer(() => acessoService.cancelarConvite(ws, p.id), "Convite cancelado."))}
          />
        )}
      </div>
    );
  return (
    <div className="w-64">
      <Opcao titulo="Copiar ID do membro" onClick={() => copiar(p.id, "ID copiado.")} />
      {mexe && p.status === "ativo" && (
        <>
          {p.funcao_base === "guest" && membro && (
            <Opcao titulo="Tornar membro completo" onClick={ir(() => mudarFuncao(p, membro))} />
          )}
          {p.funcao_base === "guest" && (
            <Opcao
              titulo="Apenas exibição"
              descricao="Vê os quadros, mas não altera nem comenta."
              marcada={p.apenas_exibicao}
              onClick={ir(() =>
                fazer(
                  () => acessoService.alterarPessoa(ws, p.id, { apenas_exibicao: !p.apenas_exibicao }),
                  p.apenas_exibicao ? `${p.nome} voltou a poder alterar.` : `${p.nome} agora só visualiza.`
                )
              )}
            />
          )}
          {pode("link_login") && (
            <Opcao
              titulo="Enviar link de login"
              descricao="Vai por e-mail e precisa do e-mail configurado no servidor."
              onClick={ir(() => fazer(() => acessoService.linkLogin(ws, p.id), "Pedido de envio registrado."))}
            />
          )}
          {pode("permissoes_workspace") && p.dois_fatores && (
            <Opcao
              titulo="Zerar verificação em duas etapas"
              onClick={ir(() =>
                pedirConfirmacao({
                  titulo: "Zerar verificação em duas etapas?",
                  texto: `Use quando ${p.nome} perdeu o celular. A pessoa vai poder entrar sem o código e configurar outro aparelho.`,
                  botao: "Zerar",
                  acao: () => acessoService.zerarDoisFatores(ws, p.id),
                  feito: "Verificação zerada.",
                })
              )}
            />
          )}
          {souDono && p.funcao_base !== "guest" && (
            <Opcao
              titulo="Transferir propriedade"
              onClick={ir(() =>
                pedirConfirmacao({
                  titulo: `Transferir a propriedade para ${p.nome}?`,
                  texto: "Você passa a ser Administrador, e só o novo proprietário pode desfazer isso.",
                  botao: "Transferir",
                  acao: async () => {
                    await acessoService.transferir(ws, p.id);
                    await mutateGlobal(["acesso-eu", ws]);
                  },
                  feito: "Propriedade transferida.",
                })
              )}
            />
          )}
          <Opcao
            titulo="Remover do espaço de trabalho"
            perigo
            onClick={ir(() =>
              pedirConfirmacao({
                titulo: `Remover ${p.nome}?`,
                texto:
                  "A pessoa perde o acesso agora. Os cards e comentários dela ficam. Os acessos são guardados por um tempo, e se você reativar dentro do prazo ela volta como estava.",
                botao: "Remover",
                acao: () => acessoService.removerPessoa(ws, p.id),
                feito: `${p.nome} foi removida do espaço de trabalho.`,
              })
            )}
          />
        </>
      )}
      {mexe && p.status === "desativado" && (
        <Opcao
          titulo="Reativar"
          descricao={
            p.guardado_ate && new Date(p.guardado_ate) > new Date()
              ? `Volta com os acessos de antes (guardados até ${new Date(p.guardado_ate).toLocaleDateString("pt-BR")}).`
              : "Volta sem os acessos antigos aos quadros."
          }
          onClick={ir(() => fazer(() => acessoService.alterarPessoa(ws, p.id, { ativo: true }), "Pessoa reativada."))}
        />
      )}
    </div>
  );
}

type ConvidarProps = {
  ws: string;
  inicial: string;
  funcoes: TFuncao[];
  onClose: () => void;
  onDone: () => void;
};

function Convidar({ ws, inicial, funcoes, onClose, onDone }: ConvidarProps) {
  const [texto, setTexto] = useState(inicial);
  const [funcaoId, setFuncaoId] = useState((funcoes.find((f) => f.key === "member") ?? funcoes[0])?.id ?? "");
  const [soVer, setSoVer] = useState(false);
  const [links, setLinks] = useState<{ email: string; link: string }[] | null>(null);
  const [enviando, setEnviando] = useState(false);
  const emails = texto.split(/[\s,;]+/).filter(Boolean);
  const ruins = emails.filter((e) => !EMAIL.test(e));
  const funcao = funcoes.find((f) => f.id === funcaoId);

  const enviar = async () => {
    setEnviando(true);
    try {
      const r = await acessoService.convidar(ws, {
        emails,
        funcao_id: funcaoId,
        apenas_exibicao: soVer && funcao?.base === "guest",
      });
      setLinks(r.convites);
      onDone();
    } catch (e) {
      erro(e, "Não foi possível convidar.");
    } finally {
      setEnviando(false);
    }
  };

  if (links)
    return (
      <Janela titulo="Convites criados" onClose={onClose} larga>
        <p className="text-body-xs-regular text-secondary">
          Se o e-mail do servidor estiver configurado, cada pessoa recebe o convite. Você também pode mandar o link.
        </p>
        <ul className="flex max-h-72 flex-col gap-2 overflow-y-auto">
          {links.map((l) => (
            <li key={l.email} className="flex items-center gap-2 text-body-xs-regular text-primary">
              <span className="min-w-0 flex-1 truncate">{l.email}</span>
              <Btn onClick={() => void copyTextToClipboard(completo(l.link)).then(() => ok("Link copiado."))}>
                Copiar link
              </Btn>
            </li>
          ))}
        </ul>
        <div className="flex justify-end">
          <Btn variant="primary" onClick={onClose}>
            Pronto
          </Btn>
        </div>
      </Janela>
    );

  return (
    <Janela titulo="Convidar pessoas" onClose={onClose} larga>
      <label className="flex flex-col gap-1 text-body-xs-medium text-secondary">
        E-mails
        <textarea
          className={inputCls}
          rows={3}
          ref={(el) => {
            if (el && !el.dataset.foco) {
              el.dataset.foco = "1";
              el.focus();
            }
          }}
          placeholder="Um ou vários, separados por vírgula, espaço ou linha"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
        />
      </label>
      {ruins.length > 0 && <p className="text-caption-md-regular text-danger-primary">Confira: {ruins.join(", ")}</p>}
      <fieldset className="flex flex-col gap-1">
        <legend className="pb-1 text-body-xs-medium text-secondary">Função</legend>
        {funcoes.map((f) => (
          <Opcao
            key={f.id}
            titulo={f.name}
            descricao={f.description}
            marcada={f.id === funcaoId}
            onClick={() => setFuncaoId(f.id)}
          />
        ))}
      </fieldset>
      {funcao?.base === "guest" && (
        <label className="flex items-center gap-2 text-body-xs-regular text-primary">
          <input type="checkbox" checked={soVer} onChange={(e) => setSoVer(e.target.checked)} />
          Apenas exibição: vê os quadros, mas não altera nem comenta
        </label>
      )}
      <div className="flex justify-end gap-2">
        <Btn variant="ghost" onClick={onClose}>
          Cancelar
        </Btn>
        <Btn
          variant="primary"
          disabled={!emails.length || ruins.length > 0 || !funcaoId || enviando}
          onClick={() => void enviar()}
        >
          Convidar
        </Btn>
      </div>
    </Janela>
  );
}
