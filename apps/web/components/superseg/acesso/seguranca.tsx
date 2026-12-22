/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import type { ReactNode } from "react";
import useSWR, { mutate as mutateGlobal } from "swr";
import { Switch } from "@makeplane/propel/components/switch";
import { cn } from "@plane/utils";
import { SettingsHeading } from "@/components/settings/heading";
import { erro, ok } from "../ui";
import { AuditoriaLista } from "./auditoria";
import { acessoService, useEu } from "./service";
import type { TSeguranca } from "./types";
import { campoAuto, Estado, Selo, Tela } from "./ui";

type Aba = "geral" | "avancado" | "auditoria";
type Mudar = (m: Partial<TSeguranca>) => void;
type Grupo = { s: TSeguranca; mudar: Mudar; ocupado: boolean; dono: boolean };

const DIAS: [number, string][] = [
  [0, "Guardar para sempre"],
  [30, "30 dias"],
  [90, "90 dias"],
  [180, "6 meses"],
  [365, "1 ano"],
  [730, "2 anos"],
];

export function SegurancaTela({ ws }: { ws: string }) {
  const { eu, pode } = useEu(ws);
  const { data: s, error, mutate } = useSWR(["acesso-seguranca", ws], () => acessoService.seguranca(ws));
  const [aba, setAba] = useState<Aba>("geral");
  const [ocupado, setOcupado] = useState(false);

  const mudar: Mudar = (m) => {
    setOcupado(true);
    acessoService
      .mudarSeguranca(ws, m)
      .then(async (novo) => {
        await mutate(novo, { revalidate: false });
        ok("Configuração salva.");
        return mutateGlobal(["acesso-eu", ws]);
      })
      .catch((e: unknown) => erro(e))
      .finally(() => setOcupado(false));
  };

  const abas: [Aba, string][] = [
    ["geral", "Geral"],
    ["avancado", "Avançado"],
  ];
  if (pode("auditoria")) abas.push(["auditoria", "Registro de auditoria"]);
  const grupo = s && { s, mudar, ocupado, dono: !!eu?.proprietario };

  return (
    <Tela aba="seguranca">
      <SettingsHeading
        className="pb-4"
        title="Segurança"
        description="Como as pessoas entram, por quanto tempo ficam e o que pode sair daqui."
      />
      <div role="tablist" className="mb-5 flex gap-1 border-b border-subtle">
        {abas.map(([k, n]) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={aba === k}
            onClick={() => setAba(k)}
            className={cn("border-b-2 px-3 py-2 text-body-xs-medium", {
              "border-accent-strong text-primary": aba === k,
              "border-transparent text-tertiary": aba !== k,
            })}
          >
            {n}
          </button>
        ))}
      </div>
      {aba === "auditoria" ? (
        <AuditoriaLista ws={ws} />
      ) : !grupo ? (
        <Estado erro={error} />
      ) : (
        <div className="flex max-w-3xl flex-col gap-8">
          {aba === "geral" ? <Geral {...grupo} /> : <Avancado {...grupo} />}
        </div>
      )}
    </Tela>
  );
}

function Geral({ s, mudar, ocupado }: Grupo) {
  return (
    <>
      <Bloco titulo="Verificação em duas etapas">
        <Linha
          titulo="Exigir o código do aplicativo autenticador"
          descricao={`${s.com_dois_fatores} de ${s.pessoas} pessoas já usam. Cada pessoa liga a dela em Perfil, Segurança.`}
        >
          <select
            aria-label="Exigir verificação em duas etapas"
            className={campoAuto}
            disabled={ocupado}
            value={s.dois_fatores}
            onChange={(e) => mudar({ dois_fatores: e.target.value as TSeguranca["dois_fatores"] })}
          >
            <option value="nao">Não exigir</option>
            <option value="terceiro_login">De todos, até o terceiro login</option>
            <option value="nao_sso">Já, de quem não entra pelo Google</option>
            <option value="todos">Já, de todos</option>
          </select>
        </Linha>
      </Bloco>
      <Bloco titulo="Login único">
        <Linha titulo="Exigir entrar com o Google" descricao="Quem entrar com senha é levado a entrar com o Google.">
          <Chave
            nome="Exigir Google"
            valor={s.sso === "google"}
            ocupado={ocupado}
            on={(v) => mudar({ sso: v ? "google" : "" })}
          />
        </Linha>
        <Futuro titulo="Microsoft, Okta e SAML" />
      </Bloco>
      <Bloco titulo="Compartilhamento público">
        <Linha
          titulo="Bloquear links públicos"
          descricao="Ninguém publica quadros ou páginas, e os já publicados saem do ar."
        >
          <Chave
            nome="Bloquear links públicos"
            valor={s.bloquear_publico}
            ocupado={ocupado}
            on={(v) => mudar({ bloquear_publico: v })}
          />
        </Linha>
        <Linha
          titulo="Links públicos só para quem é daqui"
          descricao="O link só abre para quem entrou com a conta do espaço de trabalho."
        >
          <Chave
            nome="Links públicos só para quem é daqui"
            valor={s.publico_exige_login}
            ocupado={ocupado || s.bloquear_publico}
            on={(v) => mudar({ publico_exige_login: v })}
          />
        </Linha>
        <Linha
          titulo="Formulários só para quem é daqui"
          descricao="Clientes de fora deixam de conseguir preencher os formulários."
        >
          <Chave
            nome="Formulários só para quem é daqui"
            valor={s.formularios_autenticados}
            ocupado={ocupado}
            on={(v) => mudar({ formularios_autenticados: v })}
          />
        </Linha>
      </Bloco>
      <Bloco titulo="Pedidos de acesso">
        <Linha titulo="Deixar pedir acesso" descricao="Quem abre um quadro privado vê um botão para pedir entrada.">
          <Chave
            nome="Deixar pedir acesso"
            valor={s.pedir_acesso}
            ocupado={ocupado}
            on={(v) => mudar({ pedir_acesso: v })}
          />
        </Linha>
        <Linha titulo="Deixar pedir edição" descricao="Quem só vê ou comenta pode pedir para editar.">
          <Chave
            nome="Deixar pedir edição"
            valor={s.pedir_edicao}
            ocupado={ocupado}
            on={(v) => mudar({ pedir_edicao: v })}
          />
        </Linha>
      </Bloco>
    </>
  );
}

function Avancado({ s, mudar, ocupado, dono }: Grupo) {
  const escolha = (nome: string, campo: keyof TSeguranca, opcoes: [number, string][]) => {
    const atual = s[campo] as number;
    const lista = opcoes.some(([v]) => v === atual) ? opcoes : [...opcoes, [atual, String(atual)] as [number, string]];
    return (
      <select
        aria-label={nome}
        className={campoAuto}
        disabled={ocupado}
        value={atual}
        onChange={(e) => mudar({ [campo]: Number(e.target.value) })}
      >
        {lista.map(([v, n]) => (
          <option key={v} value={v}>
            {n}
          </option>
        ))}
      </select>
    );
  };
  return (
    <>
      <Bloco titulo="Sessão">
        <Linha titulo="Duração máxima" descricao="Depois desse tempo a pessoa precisa entrar de novo.">
          {escolha("Duração máxima", "sessao_horas", [
            [0, "Padrão do Plane"],
            [8, "8 horas"],
            [24, "1 dia"],
            [168, "7 dias"],
            [720, "30 dias"],
          ])}
        </Linha>
        <Linha titulo="Sair por inatividade" descricao="Conta o tempo sem usar o Plane.">
          {escolha("Sair por inatividade", "inatividade_minutos", [
            [0, "Nunca"],
            [30, "30 minutos"],
            [60, "1 hora"],
            [240, "4 horas"],
            [1440, "1 dia"],
          ])}
        </Linha>
      </Bloco>
      <Bloco titulo="Guarda de dados">
        <Linha titulo="Mensagens dos canais" descricao="Mensagens mais antigas são apagadas de vez, toda madrugada.">
          {escolha("Mensagens dos canais", "chat_canais_dias", DIAS)}
        </Linha>
        <Linha titulo="Mensagens diretas" descricao="Mesma regra, para conversas entre pessoas.">
          {escolha("Mensagens diretas", "chat_diretas_dias", DIAS)}
        </Linha>
        <Linha
          titulo="Acessos de quem foi removido"
          descricao="Se a pessoa voltar nesse prazo, volta com os quadros de antes."
        >
          {escolha("Acessos de quem foi removido", "retencao_permissoes_dias", [
            [30, "30 dias"],
            [60, "60 dias"],
            [90, "90 dias"],
          ])}
        </Linha>
      </Bloco>
      <Bloco titulo="Departamentos privados">
        <Linha titulo="Novos departamentos já nascem privados">
          <Chave
            nome="Novos departamentos já nascem privados"
            valor={s.novos_privados}
            ocupado={ocupado}
            on={(v) => mudar({ novos_privados: v })}
          />
        </Linha>
        <Linha
          titulo="Administradores gerenciam departamentos privados"
          descricao={
            dono
              ? "Desligado, um administrador só vê os privados de que participa."
              : "Só o proprietário pode mudar esta opção."
          }
        >
          <Chave
            nome="Administradores gerenciam departamentos privados"
            valor={s.admins_gerenciam_privados}
            ocupado={ocupado || !dono}
            on={(v) => mudar({ admins_gerenciam_privados: v })}
          />
        </Linha>
      </Bloco>
      <Bloco titulo="Outros recursos do ClickUp">
        <Linha titulo="Anexos privados" descricao="No Plane os anexos dos cards já exigem login. Não há o que ligar.">
          <Selo>Sempre ligado</Selo>
        </Linha>
        <Futuro titulo="Acesso por MCP" />
        <Futuro titulo="Acesso externo entre empresas" />
        <Futuro titulo="Campos personalizados privados" />
        <Futuro titulo="Recursos experimentais" />
      </Bloco>
    </>
  );
}

function Bloco({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section>
      <h4 className="pb-2 text-body-sm-medium text-primary">{titulo}</h4>
      <div className="divide-y divide-subtle rounded-lg border border-subtle">{children}</div>
    </section>
  );
}

function Linha({ titulo, descricao, children }: { titulo: string; descricao?: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 px-4 py-3">
      <div className="min-w-0">
        <p className="text-body-xs-medium text-primary">{titulo}</p>
        {descricao && <p className="text-caption-md-regular text-tertiary">{descricao}</p>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

function Futuro({ titulo }: { titulo: string }) {
  return (
    <div className="flex items-center justify-between gap-4 px-4 py-3 opacity-60">
      <p className="text-body-xs-medium text-secondary">{titulo}</p>
      <Selo>Ainda não existe no Plane</Selo>
    </div>
  );
}

type ChaveProps = { nome: string; valor: boolean; ocupado: boolean; on: (v: boolean) => void };

function Chave({ nome, valor, ocupado, on }: ChaveProps) {
  return <Switch size="md" aria-label={nome} checked={valor} disabled={ocupado} onCheckedChange={(v) => on(v)} />;
}
