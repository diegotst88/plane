/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import useSWR from "swr";
import { erro, inputCls, ok } from "../ui";
import { acessoService, useEu } from "./service";
import { Btn } from "./ui";

type Props = { ws: string; projectId: string };

function usePedir({ ws, projectId }: Props) {
  const { data, mutate } = useSWR(["acesso-pedidos", ws], () => acessoService.pedidos(ws));
  const pendente = (data ?? []).some((p) => p.project_id === projectId && p.status === "pendente" && !p.pode_responder);
  const pedir = async (mensagem: string) => {
    try {
      await acessoService.pedir(ws, projectId, mensagem);
      await mutate();
      ok("Pedido enviado. Quem cuida do quadro vai responder.");
    } catch (e) {
      erro(e, "Não foi possível enviar o pedido.");
    }
  };
  return { pendente, pedir };
}

/** Na tela de "sem acesso" de um quadro privado. */
export function PedirAcesso(props: Props) {
  const { eu } = useEu(props.ws);
  const { pendente, pedir } = usePedir(props);
  const [mensagem, setMensagem] = useState("");
  if (!eu?.pedir_acesso) return null;
  if (pendente) return <p className="text-body-xs-regular text-secondary">Você já pediu acesso. Aguarde a resposta.</p>;
  return (
    <div className="flex w-full max-w-sm flex-col gap-2">
      <input
        aria-label="Mensagem do pedido"
        className={inputCls}
        maxLength={500}
        placeholder="Por que você precisa? (opcional)"
        value={mensagem}
        onChange={(e) => setMensagem(e.target.value)}
      />
      <Btn variant="primary" className="self-center" onClick={() => void pedir(mensagem)}>
        Pedir acesso
      </Btn>
    </div>
  );
}

/** Faixa no topo do quadro para quem só vê ou só comenta. */
export function FaixaSoLeitura(props: Props) {
  const { eu } = useEu(props.ws);
  const { pendente, pedir } = usePedir(props);
  const nivel = eu?.apenas_exibicao ? "visualizar" : eu?.niveis[props.projectId];
  if (nivel !== "visualizar" && nivel !== "comentar") return null;
  return (
    <div className="flex shrink-0 items-center justify-center gap-2 border-b border-subtle bg-layer-1 px-3 py-1 text-caption-md-regular text-secondary">
      {nivel === "comentar" ? "Aqui você pode ver e comentar, mas não alterar." : "Aqui você só visualiza."}
      {eu?.pedir_edicao &&
        !eu.apenas_exibicao &&
        (pendente ? (
          <span className="text-tertiary">Pedido de edição enviado.</span>
        ) : (
          <Btn variant="ghost" onClick={() => void pedir("")}>
            Pedir para editar
          </Btn>
        ))}
    </div>
  );
}
