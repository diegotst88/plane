/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { Fragment, useState } from "react";
import { useSearchParams } from "next/navigation";
import useSWR, { mutate as mutateGlobal } from "swr";
import { LockOutline, MoreHorizontalOutline } from "@makeplane/propel/icons";
import { Switch } from "@makeplane/propel/components/switch";
import { cn } from "@plane/utils";
import { SettingsHeading } from "@/components/settings/heading";
import { erro, inputCls, ok } from "../ui";
import { acessoService } from "./service";
import type { TBase, TColuna, TMatriz, TPermissao } from "./types";
import { Btn, campoAuto, campoBusca, Estado, Janela, Opcao, Selo, Suspenso, td, Tela, th, Vazio } from "./ui";

const NOMES: Record<string, string> = {
  sim: "Sim",
  nao: "Não",
  so_criados: "Somente se criado",
  todos: "Todos os modelos",
};
const nomeValor = (v: string) => NOMES[v] ?? v;
const ligaDesliga = (p: TPermissao) => p.opcoes.length === 2 && p.opcoes.includes("sim") && p.opcoes.includes("nao");

export function MatrizTela({ ws }: { ws: string }) {
  const { data, error, mutate } = useSWR(["acesso-matriz", ws], () => acessoService.matriz(ws));
  const abrirNova = useSearchParams().get("nova") === "1";
  const [busca, setBusca] = useState("");
  const [fechados, setFechados] = useState<string[]>([]);
  const [ocupada, setOcupada] = useState<string | null>(null);
  const [nova, setNova] = useState(abrirNova);
  const [renomear, setRenomear] = useState<TColuna | null>(null);
  const [excluir, setExcluir] = useState<TColuna | null>(null);

  const salvar = async (acao: () => Promise<TMatriz>, chave: string, msg?: string) => {
    setOcupada(chave);
    try {
      await mutate(await acao(), { revalidate: false });
      void mutateGlobal(["acesso-eu", ws]);
      void mutateGlobal(["acesso-funcoes", ws]);
      if (msg) ok(msg);
      return true;
    } catch (e) {
      erro(e);
      return false;
    } finally {
      setOcupada(null);
    }
  };

  const mudar = (f: TColuna, mudancas: Record<string, string>, chave: string) =>
    salvar(() => acessoService.mudarPermissoes(ws, f.id, mudancas), chave);

  const termo = busca.trim().toLowerCase();
  const permissoes = (data?.permissoes ?? []).filter((p) => `${p.label} ${p.descricao}`.toLowerCase().includes(termo));

  return (
    <Tela aba="permissoes">
      <SettingsHeading
        className="pb-4"
        title="Funções e permissões"
        description="O que cada função pode fazer. Cada clique já salva."
        control={
          data?.pode_criar_funcoes && (
            <Btn variant="primary" onClick={() => setNova(true)}>
              Nova função
            </Btn>
          )
        }
      />
      <div className="flex flex-wrap items-center gap-3 pb-3">
        <input
          aria-label="Procurar permissão"
          className={campoBusca}
          placeholder="Procurar permissão"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
        />
        <span className="flex items-center gap-1 text-caption-md-regular text-tertiary">
          <LockOutline className="size-3.5" /> valor fixo
        </span>
        <span className="text-caption-md-regular text-tertiary">
          As marcadas com <Selo>Ainda não existe no Plane</Selo> ficam guardadas, mas não mudam nada por enquanto.
        </span>
      </div>
      {!data ? (
        <Estado erro={error} />
      ) : (
        <div className="max-h-[70vh] overflow-auto rounded-lg border border-subtle">
          <table className="w-full min-w-[860px]">
            <thead className="sticky top-0 z-[2] bg-layer-1">
              <tr className="border-b border-subtle">
                <th className={th + " min-w-72"}>Permissão</th>
                {data.funcoes.map((f) => (
                  <th key={f.id} className={th + " text-center"}>
                    <span className="inline-flex items-center gap-1 text-primary">
                      {f.name}
                      {!f.is_system && data.pode_criar_funcoes && (
                        <Suspenso
                          rotulo={`Opções da função ${f.name}`}
                          align="end"
                          gatilho={<MoreHorizontalOutline className="size-3.5" />}
                        >
                          {(fechar) => (
                            <div className="w-40">
                              <Opcao
                                titulo="Renomear"
                                onClick={() => {
                                  fechar();
                                  setRenomear(f);
                                }}
                              />
                              <Opcao
                                titulo="Excluir"
                                perigo
                                onClick={() => {
                                  fechar();
                                  setExcluir(f);
                                }}
                              />
                            </div>
                          )}
                        </Suspenso>
                      )}
                    </span>
                    <span className="block text-caption-sm-regular">
                      {f.pessoas} {f.pessoas === 1 ? "pessoa" : "pessoas"}
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.grupos.map((g) => {
                const linhas = permissoes.filter((p) => p.grupo === g.key);
                if (!linhas.length) return null;
                const aberto = !!termo || !fechados.includes(g.key);
                return (
                  <Fragment key={g.key}>
                    <tr className="border-b border-subtle bg-layer-1/60">
                      <td className={td}>
                        <button
                          type="button"
                          className="flex items-center gap-2 text-body-xs-medium text-primary"
                          aria-expanded={aberto}
                          onClick={() =>
                            setFechados(
                              fechados.includes(g.key) ? fechados.filter((k) => k !== g.key) : [...fechados, g.key]
                            )
                          }
                        >
                          <span className="w-3 text-tertiary">{aberto ? "▾" : "▸"}</span>
                          {g.label} <span className="text-tertiary">({linhas.length})</span>
                        </button>
                      </td>
                      {data.funcoes.map((f) => (
                        <td key={f.id} className={td + " text-center"}>
                          <CelulaGrupo
                            f={f}
                            linhas={linhas}
                            edita={data.pode_editar && !ocupada}
                            onMudar={(m) => void mudar(f, m, `${f.id}-${g.key}`)}
                          />
                        </td>
                      ))}
                    </tr>
                    {aberto &&
                      linhas.map((p) => (
                        <tr key={p.key} className="border-b border-subtle last:border-0">
                          <td className={td + " pl-8"}>
                            <span className="flex flex-wrap items-center gap-2">
                              {p.label} {!p.aplicada && <Selo>Ainda não existe no Plane</Selo>}
                            </span>
                            {p.descricao && (
                              <span className="block text-caption-md-regular text-tertiary">{p.descricao}</span>
                            )}
                          </td>
                          {data.funcoes.map((f) => (
                            <td key={f.id} className={td + " text-center"}>
                              <Celula
                                p={p}
                                f={f}
                                edita={data.pode_editar}
                                ocupada={ocupada === `${f.id}-${p.key}`}
                                onMudar={(v) => void mudar(f, { [p.key]: v }, `${f.id}-${p.key}`)}
                              />
                            </td>
                          ))}
                        </tr>
                      ))}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
          {!permissoes.length && <Vazio>Nenhuma permissão com esse nome.</Vazio>}
        </div>
      )}
      {nova && data?.pode_criar_funcoes && (
        <NovaFuncao
          onClose={() => setNova(false)}
          onSave={async (nome, base) => {
            if (await salvar(() => acessoService.criarFuncao(ws, nome, base), "nova", "Função criada.")) setNova(false);
          }}
        />
      )}
      {renomear && (
        <Renomear
          f={renomear}
          onClose={() => setRenomear(null)}
          onSave={async (nome) => {
            if (await salvar(() => acessoService.renomearFuncao(ws, renomear.id, nome), "nome", "Função salva."))
              setRenomear(null);
          }}
        />
      )}
      {excluir && (
        <Janela titulo={`Excluir a função ${excluir.name}?`} onClose={() => setExcluir(null)}>
          <p className="text-body-xs-regular text-secondary">
            {excluir.pessoas
              ? `As ${excluir.pessoas} pessoas com esta função voltam para a função de origem dela.`
              : "Ninguém está usando esta função."}
          </p>
          <div className="flex justify-end gap-2">
            <Btn variant="ghost" onClick={() => setExcluir(null)}>
              Cancelar
            </Btn>
            <Btn
              variant="danger"
              onClick={() =>
                void salvar(() => acessoService.excluirFuncao(ws, excluir.id), "excluir", "Função excluída.").then(
                  (deu) => deu && setExcluir(null)
                )
              }
            >
              Excluir
            </Btn>
          </div>
        </Janela>
      )}
    </Tela>
  );
}

type CelulaProps = {
  p: TPermissao;
  f: TColuna;
  edita: boolean;
  ocupada: boolean;
  onMudar: (v: string) => void;
};

function Celula({ p, f, edita, ocupada, onMudar }: CelulaProps) {
  const { valor, travada } = f.celulas[p.key];
  const nome = `${p.label}: ${f.name}`;
  if (travada)
    return (
      <span
        className="inline-flex items-center gap-1 text-tertiary"
        title="Valor fixo para esta função"
        aria-label={`${nome}, ${nomeValor(valor)}, valor fixo`}
      >
        <LockOutline className="size-3" /> {nomeValor(valor)}
      </span>
    );
  if (ligaDesliga(p))
    return (
      <span className={cn("inline-flex", { "opacity-60": !p.aplicada })}>
        <Switch
          size="md"
          aria-label={nome}
          checked={valor === "sim"}
          disabled={!edita || ocupada}
          onCheckedChange={(on) => onMudar(on ? "sim" : "nao")}
        />
      </span>
    );
  return (
    <select
      aria-label={nome}
      className={cn(campoAuto, { "opacity-60": !p.aplicada })}
      value={valor}
      disabled={!edita || ocupada}
      onChange={(e) => onMudar(e.target.value)}
    >
      {p.opcoes.map((o) => (
        <option key={o} value={o}>
          {nomeValor(o)}
        </option>
      ))}
    </select>
  );
}

type GrupoProps = {
  f: TColuna;
  linhas: TPermissao[];
  edita: boolean;
  onMudar: (m: Record<string, string>) => void;
};

/** Resumo do grupo na coluna: Sim, Não ou Misto. Troca de uma vez as que são de ligar e desligar. */
function CelulaGrupo({ f, linhas, edita, onMudar }: GrupoProps) {
  const ligadas = linhas.filter((p) => f.celulas[p.key].valor !== "nao").length;
  const texto = ligadas === linhas.length ? "Sim" : ligadas ? "Misto" : "Não";
  const livres = linhas.filter((p) => ligaDesliga(p) && !f.celulas[p.key].travada);
  if (!edita || !livres.length) return <span className="text-caption-md-medium text-tertiary">{texto}</span>;
  const todas = (v: string) => Object.fromEntries(livres.map((p) => [p.key, v]));
  return (
    <Suspenso rotulo={`Grupo inteiro para ${f.name}`} className="text-caption-md-medium" gatilho={<>{texto} ▾</>}>
      {(fechar) => (
        <div className="w-52">
          {[
            ["sim", "Ligar todas"],
            ["nao", "Desligar todas"],
          ].map(([v, n]) => (
            <Opcao
              key={v}
              titulo={n}
              descricao="As de valor fixo não mudam."
              onClick={() => {
                fechar();
                onMudar(todas(v));
              }}
            />
          ))}
        </div>
      )}
    </Suspenso>
  );
}

const BASES: [TBase, string, string][] = [
  ["admin", "Administrador", "Pode receber qualquer permissão de administrador."],
  ["member", "Membro", "Vê os quadros abertos e trabalha neles."],
  ["guest", "Convidado", "Só vê o que for compartilhado. Boa para prestador de serviços."],
];

function NovaFuncao({ onClose, onSave }: { onClose: () => void; onSave: (n: string, b: TBase) => Promise<void> }) {
  const [nome, setNome] = useState("");
  const [base, setBase] = useState<TBase>("member");
  return (
    <Janela titulo="Nova função" onClose={onClose}>
      <label className="flex flex-col gap-1 text-body-xs-medium text-secondary">
        Nome
        <input
          className={inputCls}
          maxLength={80}
          placeholder="Por exemplo: Supervisor de campo"
          value={nome}
          onChange={(e) => setNome(e.target.value)}
        />
      </label>
      <fieldset>
        <legend className="pb-1 text-body-xs-medium text-secondary">Partir de</legend>
        {BASES.map(([b, n, d]) => (
          <Opcao key={b} titulo={n} descricao={d} marcada={b === base} onClick={() => setBase(b)} />
        ))}
      </fieldset>
      <p className="text-caption-md-regular text-tertiary">
        A função nasce com as mesmas permissões da escolhida, e depois você ajusta na tabela.
      </p>
      <div className="flex justify-end gap-2">
        <Btn variant="ghost" onClick={onClose}>
          Cancelar
        </Btn>
        <Btn variant="primary" disabled={!nome.trim()} onClick={() => void onSave(nome.trim(), base)}>
          Criar
        </Btn>
      </div>
    </Janela>
  );
}

type RenomearProps = { f: TColuna; onClose: () => void; onSave: (n: string) => Promise<void> };

function Renomear({ f, onClose, onSave }: RenomearProps) {
  const [nome, setNome] = useState(f.name);
  return (
    <Janela titulo="Renomear função" onClose={onClose}>
      <input
        aria-label="Nome da função"
        className={inputCls}
        maxLength={80}
        value={nome}
        onChange={(e) => setNome(e.target.value)}
      />
      <div className="flex justify-end gap-2">
        <Btn variant="ghost" onClick={onClose}>
          Cancelar
        </Btn>
        <Btn variant="primary" disabled={!nome.trim()} onClick={() => void onSave(nome.trim())}>
          Salvar
        </Btn>
      </div>
    </Janela>
  );
}
