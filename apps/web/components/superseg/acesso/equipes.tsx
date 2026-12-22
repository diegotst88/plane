/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { observer } from "mobx-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MoreHorizontalOutline } from "@makeplane/propel/icons";
import { SettingsHeading } from "@/components/settings/heading";
import { useUser } from "@/hooks/store/user";
import { chatService } from "@/services/chat.service";
import { erro, inputCls, ok } from "../ui";
import { acessoService, useEquipes, useEu, usePessoas } from "./service";
import type { TEquipe } from "./types";
import {
  Btn,
  campoBusca,
  EscolherPessoas,
  Estado,
  Foto,
  iniciais,
  Janela,
  Opcao,
  Suspenso,
  td,
  Tela,
  th,
  Vazio,
} from "./ui";

export const EquipesTela = observer(function EquipesTela({ ws }: { ws: string }) {
  const { pode } = useEu(ws);
  const { data: euUsuario } = useUser();
  const { data: equipes, error, mutate } = useEquipes(ws);
  const { data: pessoas = [] } = usePessoas(ws);
  const router = useRouter();
  const [criando, setCriando] = useState(false);
  const [nome, setNome] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [editando, setEditando] = useState<TEquipe | null>(null);
  const gere = pode("gerenciar_equipes");
  const ativos = pessoas
    .filter((p) => p.status === "ativo")
    .map((p) => ({ id: p.id, nome: p.nome, avatar_url: p.avatar_url, convidado: p.funcao_base === "guest" }));
  const pessoa = Object.fromEntries(ativos.map((p) => [p.id, p]));

  const fazer = async (acao: () => Promise<TEquipe[]>, msg: string) => {
    setSalvando(true);
    try {
      await mutate(await acao(), { revalidate: false });
      ok(msg);
      return true;
    } catch (e) {
      erro(e);
      return false;
    } finally {
      setSalvando(false);
    }
  };

  const criar = async () => {
    if (!nome.trim() || salvando) return;
    if (await fazer(() => acessoService.criarEquipe(ws, nome.trim()), "Equipe criada.")) {
      setNome("");
      setCriando(false);
    }
  };

  const alternar = async (e: TEquipe, id: string) => {
    const novos = e.membros.includes(id) ? e.membros.filter((m) => m !== id) : [...e.membros, id];
    try {
      await mutate(await acessoService.membrosEquipe(ws, e.id, novos), { revalidate: false });
    } catch (x) {
      erro(x);
    }
  };

  const conversar = async (e: TEquipe) => {
    try {
      const c = await chatService.createConversation(ws, {
        type: "direct",
        member_ids: e.membros.filter((id) => id !== euUsuario?.id),
      });
      router.push(`/${ws}/chat?c=${c.id}`);
    } catch (x) {
      erro({ response: { data: x } }, "Não foi possível abrir a conversa.");
    }
  };

  return (
    <Tela aba="equipes">
      <SettingsHeading
        className="pb-4"
        title="Equipes"
        description="Junte pessoas para dar acesso e conversar com todas de uma vez."
        control={
          <div className="flex items-center gap-2">
            <Link href={`/${ws}/settings/permissoes`} className="text-body-xs-medium text-accent-primary">
              Permissões de função
            </Link>
            {gere && (
              <Btn variant="primary" onClick={() => setCriando(true)}>
                Nova equipe
              </Btn>
            )}
          </div>
        }
      />
      <p className="pb-3 text-caption-md-regular text-tertiary">
        Convidados podem entrar em equipes. Quem é &quot;apenas exibição&quot; continua só vendo, mesmo dentro da
        equipe.
      </p>
      {!equipes ? (
        <Estado erro={error} />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-subtle">
          <table className="w-full min-w-[640px]">
            <thead className="border-b border-subtle bg-layer-1">
              <tr>
                <th className={th}>Nome</th>
                <th className={th}>Nome alternativo</th>
                <th className={th}>Membros</th>
                <th className={th}>
                  <span className="sr-only">Mais configurações</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-subtle">
              {criando && (
                <tr>
                  <td className={td} colSpan={4}>
                    <form
                      className="flex items-center gap-2"
                      onSubmit={(e) => {
                        e.preventDefault();
                        void criar();
                      }}
                    >
                      <input
                        aria-label="Nome da nova equipe"
                        ref={(el) => el?.focus()}
                        className={campoBusca}
                        placeholder="Nome da equipe"
                        maxLength={80}
                        value={nome}
                        onChange={(e) => setNome(e.target.value)}
                      />
                      <Btn variant="ghost" onClick={() => setCriando(false)}>
                        Cancelar
                      </Btn>
                      <Btn type="submit" variant="primary" disabled={!nome.trim() || salvando}>
                        Salvar
                      </Btn>
                    </form>
                  </td>
                </tr>
              )}
              {equipes.map((e) => {
                const membros = e.membros.flatMap((id) => pessoa[id] ?? []);
                const outros = e.membros.filter((id) => id !== euUsuario?.id);
                return (
                  <tr key={e.id}>
                    <td className={td}>
                      <span className="flex items-center gap-2">
                        <span
                          className="grid size-7 shrink-0 place-items-center rounded-full text-caption-sm-medium text-white"
                          style={{ backgroundColor: e.color }}
                          aria-hidden
                        >
                          {iniciais(e.name)}
                        </span>
                        {e.name}
                      </span>
                    </td>
                    <td className={td + " text-secondary"}>@{e.handle}</td>
                    <td className={td}>
                      <Suspenso
                        rotulo={`Membros de ${e.name}`}
                        disabled={!gere}
                        gatilho={
                          membros.length ? (
                            <span className="flex items-center -space-x-1.5">
                              {membros.slice(0, 5).map((m) => (
                                <Foto key={m.id} nome={m.nome} url={m.avatar_url} size="sm" />
                              ))}
                              {membros.length > 5 && (
                                <span className="pl-3 text-caption-md-medium text-secondary">
                                  +{membros.length - 5}
                                </span>
                              )}
                            </span>
                          ) : (
                            <span className="text-tertiary">{gere ? "Adicionar pessoas" : "Ninguém"}</span>
                          )
                        }
                      >
                        {() => (
                          <EscolherPessoas
                            pessoas={ativos}
                            marcados={e.membros}
                            onToggle={(id) => void alternar(e, id)}
                          />
                        )}
                      </Suspenso>
                    </td>
                    <td className={td + " text-right"}>
                      <Suspenso
                        rotulo={`Mais configurações de ${e.name}`}
                        align="end"
                        gatilho={<MoreHorizontalOutline className="size-4" />}
                      >
                        {(fechar) => (
                          <div className="w-56">
                            <Opcao
                              titulo="Enviar mensagem para a equipe"
                              disabled={!outros.length}
                              onClick={() => {
                                fechar();
                                void conversar(e);
                              }}
                            />
                            {gere && (
                              <Opcao
                                titulo="Editar ou excluir"
                                onClick={() => {
                                  fechar();
                                  setEditando(e);
                                }}
                              />
                            )}
                          </div>
                        )}
                      </Suspenso>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!equipes.length && !criando && <Vazio>Nenhuma equipe ainda.</Vazio>}
        </div>
      )}
      {editando && (
        <EditarEquipe
          equipe={editando}
          salvando={salvando}
          onClose={() => setEditando(null)}
          onSave={async (body) => {
            if (await fazer(() => acessoService.editarEquipe(ws, editando.id, body), "Equipe salva."))
              setEditando(null);
          }}
          onDelete={async () => {
            if (await fazer(() => acessoService.excluirEquipe(ws, editando.id), "Equipe excluída.")) setEditando(null);
          }}
        />
      )}
    </Tela>
  );
});

type EditarProps = {
  equipe: TEquipe;
  salvando: boolean;
  onClose: () => void;
  onSave: (b: { name: string; handle: string }) => Promise<void>;
  onDelete: () => Promise<void>;
};

function EditarEquipe({ equipe, salvando, onClose, onSave, onDelete }: EditarProps) {
  const [name, setName] = useState(equipe.name);
  const [handle, setHandle] = useState(equipe.handle);
  const [certeza, setCerteza] = useState(false);
  return (
    <Janela titulo="Editar equipe" onClose={onClose}>
      <label className="flex flex-col gap-1 text-body-xs-medium text-secondary">
        Nome
        <input className={inputCls} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="flex flex-col gap-1 text-body-xs-medium text-secondary">
        Identificador
        <input className={inputCls} value={handle} maxLength={80} onChange={(e) => setHandle(e.target.value)} />
      </label>
      {certeza && (
        <p className="text-body-xs-regular text-danger-primary">
          Excluir a equipe tira também o acesso que ela dava a departamentos e quadros. Clique de novo para confirmar.
        </p>
      )}
      <div className="flex items-center gap-2">
        <Btn variant="danger" disabled={salvando} onClick={() => (certeza ? void onDelete() : setCerteza(true))}>
          {certeza ? "Excluir mesmo" : "Excluir"}
        </Btn>
        <span className="flex-1" />
        <Btn variant="ghost" onClick={onClose}>
          Cancelar
        </Btn>
        <Btn
          variant="primary"
          disabled={salvando || !name.trim() || !handle.trim()}
          onClick={() => void onSave({ name, handle })}
        >
          Salvar
        </Btn>
      </div>
    </Janela>
  );
}
