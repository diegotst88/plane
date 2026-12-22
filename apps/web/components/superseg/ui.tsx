/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import type { ComponentType, ReactNode } from "react";
import { ChevronRightOutline } from "@makeplane/propel/icons";
import { setToast } from "@plane/blocks/toast";
import { cn } from "@plane/utils";

export const inputCls =
  "w-full rounded-md border border-subtle bg-surface-1 px-2 py-1 text-body-xs-regular text-primary outline-none transition-colors focus:border-accent-strong disabled:opacity-60";

type BtnProps = {
  children: ReactNode;
  onClick?: () => void;
  variant?: "primary" | "ghost" | "danger" | "soft";
  disabled?: boolean;
  title?: string;
  className?: string;
  type?: "button" | "submit";
};

export function Btn({ children, onClick, variant = "soft", disabled, title, className, type = "button" }: BtnProps) {
  return (
    <button
      type={type}
      title={title}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "inline-flex items-center gap-1 rounded-md px-2 py-1 text-body-xs-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50",
        {
          "bg-accent-primary text-on-color hover:bg-accent-primary-hover active:bg-accent-primary-active":
            variant === "primary",
          "text-secondary hover:bg-layer-transparent-hover": variant === "ghost",
          "text-danger-primary hover:bg-danger-subtle": variant === "danger",
          "border border-subtle bg-layer-2 text-primary hover:bg-layer-2-hover": variant === "soft",
        },
        className
      )}
    >
      {children}
    </button>
  );
}

type SectionProps = {
  title: string;
  icon?: ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
  extra?: ReactNode;
  children: ReactNode;
  defaultOpen?: boolean;
};

export function Section({ title, icon: SectionIcon, extra, children, defaultOpen = true }: SectionProps) {
  const [escolha, setOpen] = useState<boolean | null>(null);
  const open = escolha ?? defaultOpen;
  return (
    <div className="rounded-lg border border-subtle bg-surface-1">
      <div className="flex items-center justify-between gap-2 px-3 py-2">
        <button
          type="button"
          className="flex min-w-0 flex-1 items-center gap-2 text-left text-body-sm-medium text-primary"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          <ChevronRightOutline
            className={cn("size-3.5 shrink-0 text-tertiary transition-transform", { "rotate-90": open })}
            aria-hidden
          />
          {SectionIcon && <SectionIcon className="size-4 shrink-0 text-tertiary" aria-hidden />}
          <span className="truncate">{title}</span>
        </button>
        {extra && <div className="flex shrink-0 items-center gap-1">{extra}</div>}
      </div>
      {open && <div className="border-t border-subtle px-3 py-3">{children}</div>}
    </div>
  );
}

export function erro(e: unknown, padrao = "Não foi possível salvar.") {
  const resp = (e as { response?: { data?: { error?: string; detail?: string } } })?.response?.data;
  setToast({ type: "error", title: "Erro", message: resp?.error || resp?.detail || padrao });
}

export function ok(message: string) {
  setToast({ type: "success", title: "Pronto", message });
}

export function fmtDuracao(seg: number) {
  const h = Math.floor(seg / 3600);
  const m = Math.floor((seg % 3600) / 60);
  if (h && m) return `${h}h ${m}min`;
  if (h) return `${h}h`;
  if (m) return `${m}min`;
  return `${seg}s`;
}

export function fmtDuracaoLonga(seg: number) {
  const d = Math.floor(seg / 86400);
  if (d >= 1) return `${d}d ${Math.floor((seg % 86400) / 3600)}h`;
  return fmtDuracao(seg);
}

export function fmtMoeda(v: unknown) {
  const n = typeof v === "number" ? v : parseFloat(String(v ?? "").replace(",", "."));
  if (Number.isNaN(n)) return String(v ?? "");
  return n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export function fmtDataHora(iso: string | null | undefined) {
  if (!iso) return "";
  return new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}

export function mascaraCnpj(v: string) {
  const d = v.replace(/\D/g, "").slice(0, 14);
  return d
    .replace(/^(\d{2})(\d)/, "$1.$2")
    .replace(/^(\d{2})\.(\d{3})(\d)/, "$1.$2.$3")
    .replace(/\.(\d{3})(\d)/, ".$1/$2")
    .replace(/(\d{4})(\d)/, "$1-$2");
}

export function mascaraTelefone(v: string) {
  const d = v.replace(/\D/g, "").slice(0, 11);
  if (d.length <= 10) return d.replace(/^(\d{2})(\d)/, "($1) $2").replace(/(\d{4})(\d)/, "$1-$2");
  return d.replace(/^(\d{2})(\d)/, "($1) $2").replace(/(\d{5})(\d)/, "$1-$2");
}
