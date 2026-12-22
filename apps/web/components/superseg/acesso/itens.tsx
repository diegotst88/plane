/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import useSWR from "swr";
import { LockOutline } from "@makeplane/propel/icons";
import { SettingsHeading } from "@/components/settings/heading";
import { erro, fmtDataHora, ok } from "../ui";
import { acessoService, useEquipes, usePessoas } from "./service";
import type { TItemAcesso, TItens, TNivel, TPessoa } from "./types";
import { Btn, campoAuto, EscolherPessoas, Estado, Foto, NIVEIS, Opcao, Selo, Suspenso, Tela, Vazio } from "./ui";

type Tipo = "departamento" | "quadro";

export function ItensTela({ ws }: { ws: string }) {
  const { data, error, mutate } = useSWR(["acesso-itens", ws], () => acessoService.itens(ws));
  const { data: pedidos, mutate: mutatePedidos } = useSWR(["acesso-pedidos", ws], () => acessoService.pedidos(ws));
  const { data: pessoas = [] } = usePessoas(ws);
  const [ocupado, setOcupado] = useState(false);

  const fazer = async (acao: () => Promise<TItens>, msg: string) => {
    setOcupado(true);
    try {
      await mutate(await acao(), { revalidate: false });
      ok(msg);
    } catch (e) {
      erro(e);
    } finally {
      setOcupado(false);
    }
  };

  const responder = async (id: string, aprovar: boolean) => {
    setOcupado(true);
    try {
      await acessoService.responderPedido(ws, id, aprovar);
      await Promise.all([mutatePedidos(), mutate()]);
      ok(aprovar ? "Acesso liberado." : "Pedido negado.");
    } catch (e) {
      erro(e);
    } finally {
      setOcupado(false);
    }
  };

  const linha = (item: TItemAcesso, tipo: Tipo, herda = false) => (
    <Item
      herda={herda}
      key={item.id}
      ws={ws}
      item={item}
      tipo={tipo}
      pessoas={pessoas}
      ocupado={ocupado}
      fazer={fazer}
    />
  );
  const aResponder = (pedidos ?? []).filter((p) => p.pode_responder);
  const soltos = data?.quadros.filter((q) => !q.departamento_id) ?? [];

  return (
    <Tela aba="acesso">
      <SettingsHeading
        className="pb-4"
        title="Acesso a departamentos e quadros"
        description="Um departamento privado some do menu de quem não participa. Os quadros de dentro seguem o departamento."
      />
      {aResponder.length > 0 && (
        <section className="mb-6 rounded-lg border border-subtle">
          <h4 className="border-b border-subtle px-3 py-2 text-body-sm-medium text-primary">
            Pedidos de acesso ({aResponder.length})
          </h4>
          <ul className="divide-y divide-subtle">
            {aResponder.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-2 px-3 py-2 text-body-xs-regular text-primary">
                <Foto nome={p.pessoa.nome} url={p.pessoa.avatar_url} size="sm" />
                <span className="min-w-0 flex-1">
                  <b className="font-medium">{p.pessoa.nome}</b> pediu para{" "}
                  {NIVEIS.find((n) => n.valor === p.nivel)?.nome.toLowerCase()} em{" "}
                  <b className="font-medium">{p.quadro}</b>
                  {p.mensagem && <span className="block text-secondary">“{p.mensagem}”</span>}
                  <span className="block text-caption-md-regular text-tertiary">{fmtDataHora(p.created_at)}</span>
                </span>
                <Btn variant="ghost" disabled={ocupado} onClick={() => void responder(p.id, false)}>
                  Negar
                </Btn>
                <Btn variant="primary" disabled={ocupado} onClick={() => void responder(p.id, true)}>
                  Liberar
                </Btn>
              </li>
            ))}
          </ul>
        </section>
      )}
      {!data ? (
        <Estado erro={error} />
      ) : (
        <div className="flex flex-col gap-4">
          {data.departamentos.map((d) => {
            const quadros = data.quadros.filter((q) => q.departamento_id === d.id);
            return (
              <section key={d.id} className="rounded-lg border border-subtle">
                <div className="border-l-4 px-3 py-3" style={{ borderLeftColor: d.color }}>
                  {linha(d, "departamento")}
                  {(d.dono_id || d.privado) && (
                    <label className="mt-2 flex items-center gap-2 text-caption-md-regular text-tertiary">
                      Responsável
                      <select
                        className={campoAuto}
                        disabled={!d.pode_gerir || ocupado}
                        value={d.dono_id ?? ""}
                        onChange={(e) =>
                          void fazer(
                            () => acessoService.mudarDepartamento(ws, d.id, { dono_id: e.target.value }),
                            "Responsável alterado."
                          )
                        }
                      >
                        {!d.dono_id && <option value="">Ninguém</option>}
                        {pessoas
                          .filter(
                            (p) =>
                              p.id === d.dono_id ||
                              (p.status === "ativo" && ["owner", "admin", "member"].includes(p.funcao_base))
                          )
                          .map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.nome}
                            </option>
                          ))}
                      </select>
                    </label>
                  )}
                </div>
                <div className="divide-y divide-subtle border-t border-subtle pl-6">
                  {quadros.map((q) => (
                    <div key={q.id} className="px-3 py-2">
                      {linha(q, "quadro", d.privado)}
                    </div>
                  ))}
                  {!quadros.length && <Vazio>Nenhum quadro neste departamento.</Vazio>}
                </div>
              </section>
            );
          })}
          {soltos.length > 0 && (
            <section className="rounded-lg border border-subtle">
              <h4 className="border-b border-subtle px-3 py-2 text-body-sm-medium text-primary">
                Quadros sem departamento
              </h4>
              <div className="divide-y divide-subtle">
                {soltos.map((q) => (
                  <div key={q.id} className="px-3 py-2">
                    {linha(q, "quadro")}
                  </div>
                ))}
              </div>
            </section>
          )}
          {!data.departamentos.length && !soltos.length && <Vazio>Nenhum quadro para mostrar.</Vazio>}
        </div>
      )}
    </Tela>
  );
}

type ItemProps = {
  ws: string;
  item: TItemAcesso;
  tipo: Tipo;
  /** Quadro dentro de um departamento privado: já é fechado junto com ele. */
  herda: boolean;
  pessoas: TPessoa[];
  ocupado: boolean;
  fazer: (acao: () => Promise<TItens>, msg: string) => Promise<void>;
};

function Item({ ws, item, tipo, herda, pessoas, ocupado, fazer }: ItemProps) {
  const { data: equipes = [] } = useEquipes(ws);
  const [aberto, setAberto] = useState(false);
  const [confirmando, setConfirmando] = useState(false);
  const livre = item.pode_gerir && !ocupado;
  const possiveis = pessoas
    .filter((p) => p.status === "ativo" && (tipo === "quadro" || p.funcao_base !== "guest"))
    .map((p) => ({ id: p.id, nome: p.nome, avatar_url: p.avatar_url, convidado: p.funcao_base === "guest" }));

  const privacidade = (privado: boolean) => {
    setConfirmando(false);
    void fazer(
      () =>
        tipo === "departamento"
          ? acessoService.mudarDepartamento(ws, item.id, { privado })
          : acessoService.mudarQuadro(ws, item.id, privado),
      privado ? `${item.name} agora é privado.` : `${item.name} agora é aberto.`
    );
  };

  const dar = (quem: { user_id?: string; equipe_id?: string }, nivel: TNivel) =>
    fazer(() => acessoService.compartilhar(ws, { tipo, item_id: item.id, nivel, ...quem }), "Acesso salvo.");

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex min-w-0 flex-1 items-center gap-2 text-body-xs-medium text-primary">
          <span className="truncate">{item.name}</span>
          {item.privado && (
            <Selo tom="aviso">
              <LockOutline className="mr-1 inline size-3" />
              Privado
            </Selo>
          )}
          {herda && !item.privado && <Selo>Fechado junto com o departamento</Selo>}
        </span>
        <Btn variant="ghost" onClick={() => setAberto(!aberto)}>
          Quem tem acesso ({item.compartilhado.length}) {aberto ? "▾" : "▸"}
        </Btn>
        {item.pode_gerir &&
          (!herda || item.privado) &&
          (confirmando ? (
            <span className="flex items-center gap-1 text-caption-md-regular text-secondary">
              Quem já participa continua. Fechar para os outros?
              <Btn variant="ghost" onClick={() => setConfirmando(false)}>
                Não
              </Btn>
              <Btn variant="primary" disabled={!livre} onClick={() => privacidade(true)}>
                Fechar
              </Btn>
            </span>
          ) : (
            <Btn disabled={!livre} onClick={() => (item.privado ? privacidade(false) : setConfirmando(true))}>
              {item.privado ? "Abrir para todos" : "Tornar privado"}
            </Btn>
          ))}
      </div>
      {aberto && (
        <div className="mt-2 flex flex-col gap-1 rounded-md bg-layer-1 p-2">
          {item.compartilhado.map((c) => {
            const p = pessoas.find((x) => x.id === c.user_id);
            const e = equipes.find((x) => x.id === c.equipe_id);
            const nome = p?.nome ?? (e ? `Equipe ${e.name}` : "...");
            return (
              <div key={c.id} className="flex items-center gap-2 text-body-xs-regular text-primary">
                {p ? (
                  <Foto nome={p.nome} url={p.avatar_url} size="xs" />
                ) : (
                  <span className="size-4 rounded-full" style={{ backgroundColor: e?.color }} aria-hidden />
                )}
                <span className="min-w-0 flex-1 truncate">{nome}</span>
                <select
                  aria-label={`Nível de ${nome}`}
                  className={campoAuto}
                  disabled={!livre}
                  value={c.nivel}
                  onChange={(ev) =>
                    void dar(
                      c.user_id ? { user_id: c.user_id } : { equipe_id: c.equipe_id ?? "" },
                      ev.target.value as TNivel
                    )
                  }
                >
                  {NIVEIS.map((n) => (
                    <option key={n.valor} value={n.valor}>
                      {n.nome}
                    </option>
                  ))}
                </select>
                {item.pode_gerir && (
                  <Btn
                    variant="danger"
                    disabled={!livre}
                    onClick={() =>
                      void fazer(() => acessoService.descompartilhar(ws, c.id), `${nome} saiu de ${item.name}.`)
                    }
                  >
                    Tirar
                  </Btn>
                )}
              </div>
            );
          })}
          {!item.compartilhado.length && (
            <p className="text-caption-md-regular text-tertiary">
              {herda
                ? "As mesmas pessoas do departamento."
                : item.privado
                  ? "Só o responsável e os administradores."
                  : "Sem regra especial: vale a função de cada pessoa."}
            </p>
          )}
          {item.pode_gerir && (
            <div className="flex gap-1 pt-1">
              <Suspenso rotulo={`Adicionar pessoa em ${item.name}`} gatilho="+ Pessoa" disabled={ocupado}>
                {(fechar) => (
                  <EscolherPessoas
                    pessoas={possiveis}
                    marcados={item.compartilhado.flatMap((c) => c.user_id ?? [])}
                    onToggle={(id) => {
                      fechar();
                      if (!item.compartilhado.some((c) => c.user_id === id)) void dar({ user_id: id }, "editar");
                    }}
                    extra={
                      tipo === "departamento" && (
                        <p className="text-caption-sm-regular text-tertiary">
                          Convidados não entram em departamentos, só em quadros.
                        </p>
                      )
                    }
                  />
                )}
              </Suspenso>
              <Suspenso rotulo={`Adicionar equipe em ${item.name}`} gatilho="+ Equipe" disabled={ocupado}>
                {(fechar) => (
                  <div className="max-h-60 w-56 overflow-y-auto">
                    {equipes.map((e) => (
                      <Opcao
                        key={e.id}
                        titulo={e.name}
                        descricao={`${e.membros.length} ${e.membros.length === 1 ? "pessoa" : "pessoas"}`}
                        marcada={item.compartilhado.some((c) => c.equipe_id === e.id)}
                        onClick={() => {
                          fechar();
                          if (!item.compartilhado.some((c) => c.equipe_id === e.id))
                            void dar({ equipe_id: e.id }, "editar");
                        }}
                      />
                    ))}
                    {!equipes.length && <Vazio>Nenhuma equipe ainda.</Vazio>}
                  </div>
                )}
              </Suspenso>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
