/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import type { ComponentProps, ReactNode } from "react";
import { Avatar } from "@makeplane/propel/components/avatar";
import { Popover, PopoverContent, PopoverTrigger } from "@makeplane/propel/components/popover";
import { CloseOutline, TickOutline } from "@makeplane/propel/icons";
import { Breadcrumbs } from "@plane/blocks/breadcrumb";
import { WORKSPACE_SETTINGS } from "@plane/constants";
import { useTranslation } from "@plane/i18n";
import type { TWorkspaceSettingsTabs } from "@plane/types";
import { cn, getFileURL } from "@plane/utils";
import { BreadcrumbLink } from "@/components/common/breadcrumb-link";
import { PageHead } from "@/components/core/page-title";
import { SettingsContentWrapper } from "@/components/settings/content-wrapper";
import { SettingsPageHeader } from "@/components/settings/page-header";
import { WORKSPACE_SETTINGS_ICONS } from "@/components/settings/workspace/sidebar/item-icon";
import { Btn as BtnBase, inputCls } from "../ui";
import type { TNivel } from "./types";

export const campoAuto = cn(inputCls, "w-auto");
export const campoBusca = cn(inputCls, "max-w-xs");

/** O botão neutro ganha contorno, para se destacar no fundo branco das configurações. */
export function Btn(props: ComponentProps<typeof BtnBase>) {
  const neutro = !props.variant || props.variant === "soft";
  return <BtnBase {...props} className={cn({ "border border-subtle": neutro }, props.className)} />;
}

export const NIVEIS: { valor: TNivel; nome: string; descricao: string }[] = [
  { valor: "total", nome: "Total", descricao: "Edita tudo e muda as configurações do quadro." },
  { valor: "editar", nome: "Editar", descricao: "Cria e altera cards." },
  { valor: "comentar", nome: "Comentar", descricao: "Vê tudo e comenta, sem alterar." },
  { valor: "visualizar", nome: "Visualizar", descricao: "Só vê." },
];

/** Casca comum das telas: cabeçalho, título da aba e rolagem. */
export function Tela({ aba, children }: { aba: TWorkspaceSettingsTabs; children: ReactNode }) {
  const { t } = useTranslation();
  const Icone = WORKSPACE_SETTINGS_ICONS[aba];
  const titulo = t(WORKSPACE_SETTINGS[aba].i18n_label);
  return (
    <SettingsContentWrapper
      hugging
      header={
        <SettingsPageHeader
          leftItem={
            <Breadcrumbs>
              <Breadcrumbs.Item
                component={<BreadcrumbLink label={titulo} icon={<Icone className="size-4 text-tertiary" />} />}
              />
            </Breadcrumbs>
          }
        />
      }
    >
      <PageHead title={titulo} />
      {children}
    </SettingsContentWrapper>
  );
}

type FotoProps = {
  nome: string;
  url?: string | null;
  cor?: string;
  size?: "xs" | "sm" | "md" | "lg";
  className?: string;
};

export const iniciais = (nome: string) => {
  const p = nome.trim().split(/\s+/);
  return ((p[0]?.[0] ?? "") + (p.length > 1 ? (p[p.length - 1][0] ?? "") : "")).toUpperCase();
};

export function Foto({ nome, url, size = "md" }: Omit<FotoProps, "cor" | "className">) {
  return <Avatar size={size} alt={nome} fallback={nome[0]?.toUpperCase()} src={url ? getFileURL(url) : undefined} />;
}

export function Selo({ children, tom = "neutro" }: { children: ReactNode; tom?: "neutro" | "aviso" | "destaque" }) {
  return (
    <span
      className={cn("rounded-sm px-1.5 py-0.5 text-caption-sm-medium whitespace-nowrap", {
        "border border-subtle bg-layer-1 text-secondary": tom === "neutro",
        "bg-warning-subtle text-warning-primary": tom === "aviso",
        "bg-accent-subtle text-accent-primary": tom === "destaque",
      })}
    >
      {children}
    </span>
  );
}

type SuspensoProps = {
  rotulo: string;
  gatilho: ReactNode;
  children: (fechar: () => void) => ReactNode;
  disabled?: boolean;
  className?: string;
  align?: "start" | "end";
};

/** Botão que abre um painel com o que vier em children. */
export function Suspenso({ rotulo, gatilho, children, disabled, className, align = "start" }: SuspensoProps) {
  const [aberto, setAberto] = useState(false);
  return (
    <Popover open={aberto} onOpenChange={setAberto}>
      <PopoverTrigger
        render={
          <button
            type="button"
            aria-label={rotulo}
            disabled={disabled}
            className={cn(
              "inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-left text-body-xs-regular text-primary hover:bg-layer-transparent-hover disabled:cursor-default disabled:hover:bg-transparent",
              className
            )}
          >
            {gatilho}
          </button>
        }
      />
      <PopoverContent variant="rich" side="bottom" align={align}>
        {aberto && children(() => setAberto(false))}
      </PopoverContent>
    </Popover>
  );
}

type OpcaoProps = {
  titulo: ReactNode;
  descricao?: string;
  onClick: () => void;
  marcada?: boolean;
  perigo?: boolean;
  disabled?: boolean;
  icone?: ReactNode;
};

export function Opcao({ titulo, descricao, onClick, marcada, perigo, disabled, icone }: OpcaoProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={marcada}
      className={cn(
        "flex w-full items-start gap-2 rounded-md px-2 py-1.5 text-left text-body-xs-regular text-primary hover:bg-layer-transparent-hover disabled:cursor-not-allowed disabled:opacity-50",
        { "text-danger-primary": perigo }
      )}
    >
      {icone}
      <span className="min-w-0 flex-1">
        <span className="block truncate">{titulo}</span>
        {descricao && <span className="block text-caption-sm-regular text-tertiary">{descricao}</span>}
      </span>
      {marcada && <TickOutline className="size-4 shrink-0 text-accent-primary" />}
    </button>
  );
}

type JanelaProps = { titulo: string; onClose: () => void; children: ReactNode; larga?: boolean };

export function Janela({ titulo, onClose, children, larga }: JanelaProps) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={titulo}
      className="fixed inset-0 z-30 grid place-items-center overflow-y-auto bg-black/40 p-4"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
      onKeyDown={(e) => e.key === "Escape" && onClose()}
    >
      <div
        className={cn("shadow-xl flex w-full flex-col gap-4 rounded-lg bg-surface-1 p-5", {
          "max-w-[440px]": !larga,
          "max-w-[620px]": larga,
        })}
      >
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-h5-medium text-primary">{titulo}</h2>
          <button type="button" aria-label="Fechar" onClick={onClose}>
            <CloseOutline className="size-4 text-tertiary" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Vazio({ children }: { children: ReactNode }) {
  return <p className="px-3 py-6 text-center text-body-xs-regular text-tertiary">{children}</p>;
}

/** Situação de carregamento ou de erro de uma tela. */
export function Estado({ erro }: { erro?: unknown }) {
  const msg = (erro as { response?: { data?: { error?: string } } } | undefined)?.response?.data?.error;
  return <Vazio>{erro ? (msg ?? "Não foi possível carregar. Atualize a página.") : "Carregando..."}</Vazio>;
}

export const th = "px-3 py-2 text-left text-caption-md-medium font-medium whitespace-nowrap text-tertiary";
export const td = "px-3 py-2 text-body-xs-regular text-primary";

type EscolherProps = {
  pessoas: { id: string; nome: string; avatar_url: string | null; convidado?: boolean }[];
  marcados: string[];
  onToggle: (id: string) => void;
  extra?: ReactNode;
};

/** Lista de pessoas com busca, para marcar uma ou várias. */
export function EscolherPessoas({ pessoas, marcados, onToggle, extra }: EscolherProps) {
  const [busca, setBusca] = useState("");
  const lista = pessoas.filter((p) => p.nome.toLowerCase().includes(busca.trim().toLowerCase()));
  return (
    <div className="flex w-64 flex-col gap-1">
      <input
        aria-label="Procurar pessoa"
        placeholder="Procurar pessoa"
        value={busca}
        onChange={(e) => setBusca(e.target.value)}
        className="w-full rounded-md border border-subtle bg-surface-1 px-2 py-1 text-body-xs-regular text-primary outline-none focus:border-accent-strong"
      />
      <div className="max-h-60 overflow-y-auto">
        {lista.map((p) => (
          <Opcao
            key={p.id}
            icone={<Foto nome={p.nome} url={p.avatar_url} size="xs" />}
            titulo={
              <>
                {p.nome} {p.convidado && <Selo tom="aviso">Convidado</Selo>}
              </>
            }
            marcada={marcados.includes(p.id)}
            onClick={() => onToggle(p.id)}
          />
        ))}
        {!lista.length && <Vazio>Ninguém encontrado.</Vazio>}
      </div>
      {extra}
    </div>
  );
}
