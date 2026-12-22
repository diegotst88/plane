/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import useSWR from "swr";
import { copyTextToClipboard } from "@plane/utils";
import { erro, inputCls, ok } from "../ui";
import { acessoService } from "./service";
import { Btn } from "./ui";

type CodigoProps = { rotulo: string; botao: string; onEnviar: (codigo: string) => Promise<unknown>; dica?: string };

export function CampoCodigo({ rotulo, botao, onEnviar, dica }: CodigoProps) {
  const [codigo, setCodigo] = useState("");
  const [enviando, setEnviando] = useState(false);
  const enviar = async () => {
    setEnviando(true);
    try {
      await onEnviar(codigo.trim());
    } catch (e) {
      erro(e, "Não foi possível conferir o código.");
      setCodigo("");
    } finally {
      setEnviando(false);
    }
  };
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (codigo.trim() && !enviando) void enviar();
      }}
    >
      <label className="flex flex-col gap-1 text-body-xs-medium text-secondary">
        {rotulo}
        <span className="flex gap-2">
          <input
            className={inputCls + " font-mono w-40"}
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={12}
            value={codigo}
            onChange={(e) => setCodigo(e.target.value)}
          />
          <Btn type="submit" variant="primary" disabled={!codigo.trim() || enviando}>
            {botao}
          </Btn>
        </span>
      </label>
      {dica && <p className="text-caption-md-regular text-tertiary">{dica}</p>}
    </form>
  );
}

/** Passo a passo para ligar: QR, código e os códigos de recuperação. */
export function LigarDoisFatores({ onPronto }: { onPronto: () => void }) {
  const [dados, setDados] = useState<{ segredo: string; uri: string } | null>(null);
  const [codigos, setCodigos] = useState<string[] | null>(null);

  const iniciar = async () => {
    try {
      const r = await acessoService.acaoDoisFatores("iniciar");
      setDados({ segredo: r.segredo ?? "", uri: r.uri ?? "" });
    } catch (e) {
      erro(e);
    }
  };

  if (codigos)
    return (
      <div className="flex flex-col gap-3">
        <p className="text-body-xs-regular text-secondary">
          Pronto. Guarde estes códigos em um lugar seguro. Cada um serve uma vez, se você ficar sem o celular. Eles não
          aparecem de novo.
        </p>
        <pre className="font-mono grid grid-cols-2 gap-1 rounded-md bg-layer-1 p-3 text-body-xs-regular text-primary">
          {codigos.map((c) => (
            <span key={c}>{c}</span>
          ))}
        </pre>
        <div className="flex gap-2">
          <Btn onClick={() => void copyTextToClipboard(codigos.join("\n")).then(() => ok("Códigos copiados."))}>
            Copiar
          </Btn>
          <Btn variant="primary" onClick={onPronto}>
            Já guardei
          </Btn>
        </div>
      </div>
    );
  if (!dados)
    return (
      <Btn variant="primary" onClick={() => void iniciar()} className="self-start">
        Ligar verificação em duas etapas
      </Btn>
    );
  return (
    <div className="flex flex-col gap-3">
      <p className="text-body-xs-regular text-secondary">
        Abra o Google Authenticator, Microsoft Authenticator ou outro aplicativo parecido e aponte para o código.
      </p>
      <span className="self-start rounded-md bg-white p-3">
        <QRCodeSVG value={dados.uri} size={168} title="Código QR para o aplicativo autenticador" />
      </span>
      <p className="text-caption-md-regular text-tertiary">
        Sem câmera? Digite esta chave no aplicativo: <span className="font-mono break-all">{dados.segredo}</span>
      </p>
      <CampoCodigo
        rotulo="Código de 6 números que apareceu no aplicativo"
        botao="Confirmar"
        onEnviar={async (codigo) => {
          const r = await acessoService.acaoDoisFatores("confirmar", codigo);
          setCodigos(r.codigos_recuperacao ?? []);
        }}
      />
    </div>
  );
}

/** Bloco da página Perfil, Segurança. */
export function DoisFatoresPerfil() {
  const { data, mutate } = useSWR("acesso-2fa", () => acessoService.doisFatores());
  const [desligando, setDesligando] = useState(false);
  if (!data) return null;
  return (
    <section className="mb-10 flex flex-col gap-3 border-b border-subtle pb-8">
      <h3 className="text-h5-medium text-primary">Verificação em duas etapas</h3>
      {data.ligado ? (
        <>
          <p className="text-body-xs-regular text-secondary">
            Ligada. Ao entrar, o Plane pede o código do aplicativo no seu celular.
          </p>
          {desligando ? (
            <CampoCodigo
              rotulo="Código do aplicativo, para confirmar"
              botao="Desligar"
              onEnviar={async (codigo) => {
                await acessoService.acaoDoisFatores("desligar", codigo);
                setDesligando(false);
                await mutate();
                ok("Verificação em duas etapas desligada.");
              }}
            />
          ) : (
            <Btn className="self-start" onClick={() => setDesligando(true)}>
              Desligar
            </Btn>
          )}
        </>
      ) : (
        <>
          <p className="text-body-xs-regular text-secondary">
            Além da senha, o Plane pede um código do seu celular. Mesmo com a senha, outra pessoa não entra.
          </p>
          <LigarDoisFatores onPronto={() => void mutate()} />
        </>
      )}
    </section>
  );
}
