/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import useSWR from "swr";
import { SettingsHeading } from "@/components/settings/heading";
import { erro, fmtDataHora, ok } from "../ui";
import { acessoService } from "./service";
import { Btn, campoAuto, campoBusca, Estado, Foto, Janela, Selo, td, Tela, th, Vazio } from "./ui";

export function ConexoesTela({ ws }: { ws: string }) {
  const { data, error, mutate } = useSWR(["acesso-conexoes", ws], () => acessoService.conexoes(ws));
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState("todas");
  const [marcadas, setMarcadas] = useState<string[]>([]);
  const [confirmar, setConfirmar] = useState<string[] | null>(null);
  const todas = data ?? [];
  const lista = todas.filter(
    (c) =>
      `${c.app} ${c.conta} ${c.dono?.nome ?? ""}`.toLowerCase().includes(busca.trim().toLowerCase()) &&
      (filtro === "todas" ||
        filtro === c.escopo ||
        (filtro === "conectadas" && c.conectada) ||
        (filtro === "desconectadas" && !c.conectada))
  );
  const ligadas = lista.filter((c) => c.conectada).map((c) => c.id);
  const escolhidas = marcadas.filter((id) => ligadas.includes(id));
  const conta = (e: string) => todas.filter((c) => c.escopo === e && c.conectada).length;

  const desconectar = async (ids: string[]) => {
    try {
      await mutate(await acessoService.desconectar(ws, ids), { revalidate: false });
      setMarcadas([]);
      setConfirmar(null);
      ok(ids.length === 1 ? "Conexão desligada." : `${ids.length} conexões desligadas.`);
    } catch (e) {
      erro(e);
    }
  };

  return (
    <Tela aba="conexoes">
      <SettingsHeading
        className="pb-4"
        title="Conexões"
        description={`${conta("workspace")} do espaço de trabalho e ${conta("pessoal")} ${conta("pessoal") === 1 ? "pessoal" : "pessoais"} em uso.`}
      />
      <div className="flex flex-wrap items-center gap-2 pb-3">
        <input
          aria-label="Procurar conexão"
          className={campoBusca}
          placeholder="Procurar aplicativo, conta ou pessoa"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
        />
        <select
          aria-label="Filtrar conexões"
          className={campoAuto}
          value={filtro}
          onChange={(e) => setFiltro(e.target.value)}
        >
          <option value="todas">Todas</option>
          <option value="workspace">Do espaço de trabalho</option>
          <option value="pessoal">Pessoais</option>
          <option value="conectadas">Conectadas</option>
          <option value="desconectadas">Desconectadas</option>
        </select>
        {escolhidas.length > 0 && (
          <Btn variant="danger" onClick={() => setConfirmar(escolhidas)}>
            Desconectar {escolhidas.length}
          </Btn>
        )}
      </div>
      {!data ? (
        <Estado erro={error} />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-subtle">
          <table className="w-full min-w-[900px]">
            <thead className="border-b border-subtle bg-layer-1">
              <tr>
                <th className={th}>
                  <input
                    type="checkbox"
                    aria-label="Marcar todas"
                    disabled={!ligadas.length}
                    checked={ligadas.length > 0 && escolhidas.length === ligadas.length}
                    onChange={(e) => setMarcadas(e.target.checked ? ligadas : [])}
                  />
                </th>
                {["Aplicativo", "Proprietário", "Conexão", "Tipo", "Situação", "Sincronização", "Itens"].map((n) => (
                  <th key={n} className={th}>
                    {n}
                  </th>
                ))}
                <th className={th}>
                  <span className="sr-only">Desconectar</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-subtle">
              {lista.map((c) => (
                <tr key={c.id}>
                  <td className={td}>
                    <input
                      type="checkbox"
                      aria-label={`Marcar ${c.app} ${c.conta}`}
                      disabled={!c.conectada}
                      checked={escolhidas.includes(c.id)}
                      onChange={(e) =>
                        setMarcadas(e.target.checked ? [...marcadas, c.id] : marcadas.filter((m) => m !== c.id))
                      }
                    />
                  </td>
                  <td className={td}>
                    {c.app}
                    <span className="block max-w-64 truncate text-caption-md-regular text-tertiary">{c.conta}</span>
                  </td>
                  <td className={td}>
                    {c.dono && (
                      <span className="flex items-center gap-2">
                        <Foto nome={c.dono.nome} url={c.dono.avatar_url} size="xs" /> {c.dono.nome}
                      </span>
                    )}
                  </td>
                  <td className={td + " text-secondary"}>
                    {c.escopo === "workspace" ? "Espaço de trabalho" : "Pessoal"}
                  </td>
                  <td className={td + " text-secondary"}>{c.nativa ? "Nativa" : "Externa"}</td>
                  <td className={td}>
                    <Selo tom={c.conectada ? "destaque" : "neutro"}>{c.conectada ? "Conectada" : "Desconectada"}</Selo>
                  </td>
                  <td className={td + " whitespace-nowrap text-secondary"}>
                    {fmtDataHora(c.ultima_sincronizacao) || "Sem registro"}
                  </td>
                  <td className={td + " text-secondary"}>{c.itens?.toLocaleString("pt-BR")}</td>
                  <td className={td + " text-right"}>
                    {c.conectada && (
                      <Btn variant="danger" onClick={() => setConfirmar([c.id])}>
                        Desconectar
                      </Btn>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!lista.length && (
            <Vazio>
              {todas.length
                ? "Nenhuma conexão com esse filtro."
                : "Nenhuma conexão ainda. Webhooks e sistemas que avisam o Plane, como a agenda, aparecem aqui."}
            </Vazio>
          )}
        </div>
      )}
      {confirmar && (
        <Janela titulo="Desconectar?" onClose={() => setConfirmar(null)}>
          <p className="text-body-xs-regular text-secondary">
            O Plane para de falar com{" "}
            {confirmar.length === 1 ? "este aplicativo" : `estes ${confirmar.length} aplicativos`}. Os dados que já
            estão aqui ficam.
          </p>
          <div className="flex justify-end gap-2">
            <Btn variant="ghost" onClick={() => setConfirmar(null)}>
              Cancelar
            </Btn>
            <Btn variant="danger" onClick={() => void desconectar(confirmar)}>
              Desconectar
            </Btn>
          </div>
        </Janela>
      )}
    </Tela>
  );
}
