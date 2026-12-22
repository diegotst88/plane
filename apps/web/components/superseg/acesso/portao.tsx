/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect } from "react";
import type { ReactNode } from "react";
import { observer } from "mobx-react";
import { API_BASE_URL } from "@plane/constants";
import { LogoSpinner } from "@/components/common/logo-spinner";
import { useUser, useUserPermissions } from "@/hooks/store/user";

import { CampoCodigo, LigarDoisFatores } from "./dois-fatores";
import { acessoService, useEu } from "./service";
import { Btn } from "./ui";

/**
 * Antes de abrir o espaço de trabalho, confere as exigências de segurança. Enquanto faltar o código ou o
 * Google, o servidor recusa tudo, então a tela mostra só o passo que falta.
 */
export const PortaoAcesso = observer(function PortaoAcesso({ ws, children }: { ws: string; children: ReactNode }) {
  const { eu, isLoading, mutate } = useEu(ws);
  const { signOut } = useUser();
  const { definirSoLeitura } = useUserPermissions();

  useEffect(() => {
    if (!eu) return;
    const ids = Object.entries(eu.niveis).flatMap(([id, n]) => (n === "visualizar" || n === "comentar" ? id : []));
    definirSoLeitura(ws, eu.apenas_exibicao ? ["*"] : ids);
  }, [eu, ws, definirSoLeitura]);

  if (isLoading && !eu)
    return (
      <div className="grid size-full place-items-center">
        <LogoSpinner />
      </div>
    );
  // sem resposta (não é membro, servidor antigo): a tela seguinte já sabe mostrar o que houve
  if (!eu || (!eu.sso_pendente && !eu.dois_fatores.pendente)) return <>{children}</>;

  const entrarComGoogle = `${API_BASE_URL}/auth/google/?next_path=${encodeURIComponent(`/${ws}/`)}`;
  return (
    <div className="grid size-full place-items-center overflow-y-auto bg-surface-2 p-4">
      <div className="flex w-full max-w-md flex-col gap-4 rounded-lg border border-subtle bg-surface-1 p-6">
        {eu.sso_pendente ? (
          <>
            <h1 className="text-h4-medium text-primary">Entre com o Google</h1>
            <p className="text-body-xs-regular text-secondary">
              Este espaço de trabalho só aceita quem entra com a conta do Google.
            </p>
            <a
              href={entrarComGoogle}
              className="self-start rounded-md bg-accent-primary px-3 py-1.5 text-body-xs-medium text-on-color"
            >
              Entrar com o Google
            </a>
          </>
        ) : eu.dois_fatores.ligado ? (
          <>
            <h1 className="text-h4-medium text-primary">Confirme que é você</h1>
            <CampoCodigo
              rotulo="Código do aplicativo autenticador"
              botao="Entrar"
              dica="Sem o celular? Use um dos códigos de recuperação ou peça a um administrador para zerar a verificação."
              onEnviar={async (codigo) => {
                await acessoService.acaoDoisFatores("verificar", codigo);
                await mutate();
              }}
            />
          </>
        ) : (
          <>
            <h1 className="text-h4-medium text-primary">Falta proteger a sua conta</h1>
            <p className="text-body-xs-regular text-secondary">
              Este espaço de trabalho exige verificação em duas etapas. Leva um minuto e só é preciso configurar uma
              vez.
            </p>
            <LigarDoisFatores onPronto={() => void mutate()} />
          </>
        )}
        <Btn variant="ghost" className="self-start" onClick={() => void signOut()}>
          Sair da conta
        </Btn>
      </div>
    </div>
  );
});
