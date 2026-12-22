/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { PropertiesOutline } from "@makeplane/propel/icons";
import { useEffect, useState } from "react";
import { observer } from "mobx-react";
import useSWR from "swr";
import { useMember } from "@/hooks/store/use-member";
import { supersegService as api } from "./service";
import type { TCustomField } from "./types";
import { Section, erro, fmtMoeda, inputCls, mascaraCnpj, mascaraTelefone } from "./ui";

type Base = { workspaceSlug: string; projectId: string };

export const useCustomFields = ({ workspaceSlug, projectId }: Base) =>
  useSWR(workspaceSlug && projectId ? ["superseg-fields", projectId] : null, () =>
    api.fields(workspaceSlug, projectId)
  );

type InputProps = Base & {
  field: TCustomField;
  value: unknown;
  disabled?: boolean;
  onSave: (v: unknown) => void;
};

export const CustomFieldInput = observer(function CustomFieldInput(props: InputProps) {
  const { field, value, disabled, onSave, projectId } = props;
  const {
    project: { getProjectMemberIds },
    getUserDetails,
  } = useMember();
  const paraTexto = (v: unknown) => {
    if (v == null) return "";
    if (field.field_type === "money" && typeof v === "number")
      return v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    if (field.field_type === "number" && typeof v === "number") return v.toLocaleString("pt-BR");
    return String(v);
  };
  const [texto, setTexto] = useState<string>(paraTexto(value));
  // oxlint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => setTexto(paraTexto(value)), [value]);

  const salvarTexto = () => {
    let v: unknown = texto.trim();
    if (field.field_type === "number" || field.field_type === "money") {
      const bruto = String(v);
      const limpo = bruto.includes(",") ? bruto.replace(/\./g, "").replace(",", ".") : bruto;
      v = v === "" ? null : Number.isNaN(parseFloat(limpo)) ? null : parseFloat(limpo);
    }
    if ((v ?? "") !== (value ?? "")) onSave(v === "" ? null : v);
    else setTexto(paraTexto(value));
  };

  switch (field.field_type) {
    case "checkbox":
      return (
        <input
          type="checkbox"
          className="size-4"
          checked={Boolean(value)}
          disabled={disabled}
          onChange={(e) => onSave(e.target.checked)}
        />
      );
    case "select":
      return (
        <select
          className={inputCls}
          value={String(value ?? "")}
          disabled={disabled}
          onChange={(e) => onSave(e.target.value || null)}
        >
          <option value="">—</option>
          {field.options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </select>
      );
    case "multi_select": {
      const sel = Array.isArray(value) ? (value as string[]) : [];
      return (
        <div className="flex flex-wrap gap-1">
          {field.options.map((o) => {
            const on = sel.includes(o.id);
            return (
              <button
                key={o.id}
                type="button"
                disabled={disabled}
                onClick={() => onSave(on ? sel.filter((s) => s !== o.id) : [...sel, o.id])}
                className="rounded-full border px-2 py-0.5 text-caption-sm-medium"
                style={{
                  borderColor: o.color || "#8892a6",
                  background: on ? o.color || "var(--ss-data-primary)" : "transparent",
                  color: on ? "#fff" : undefined,
                }}
              >
                {o.name}
              </button>
            );
          })}
        </div>
      );
    }
    case "user": {
      const ids = getProjectMemberIds(projectId, false) ?? [];
      return (
        <select
          className={inputCls}
          value={String(value ?? "")}
          disabled={disabled}
          onChange={(e) => onSave(e.target.value || null)}
        >
          <option value="">—</option>
          {ids.map((id) => (
            <option key={id} value={id}>
              {getUserDetails(id)?.display_name}
            </option>
          ))}
        </select>
      );
    }
    case "date":
      return (
        <input
          type="date"
          className={inputCls}
          value={String(value ?? "")}
          disabled={disabled}
          onChange={(e) => onSave(e.target.value || null)}
        />
      );
    case "long_text":
      return (
        <textarea
          className={inputCls}
          rows={3}
          value={texto}
          disabled={disabled}
          onChange={(e) => setTexto(e.target.value)}
          onBlur={salvarTexto}
        />
      );
    default: {
      const mascara =
        field.field_type === "cnpj" ? mascaraCnpj : field.field_type === "phone" ? mascaraTelefone : (s: string) => s;
      const tipo = { email: "email", url: "url", phone: "tel" }[field.field_type as string] ?? "text";
      return (
        <div className="flex items-center gap-1">
          {field.field_type === "money" && <span className="text-caption-sm-regular text-tertiary">R$</span>}
          <input
            type={tipo}
            inputMode={field.field_type === "number" || field.field_type === "money" ? "decimal" : undefined}
            className={inputCls}
            value={texto}
            disabled={disabled}
            onChange={(e) => setTexto(mascara(e.target.value))}
            onBlur={salvarTexto}
            onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
          />
          {field.field_type === "url" && texto && (
            <a href={texto} target="_blank" rel="noreferrer" className="text-accent-primary">
              ↗
            </a>
          )}
          {field.field_type === "phone" && texto && (
            <a
              href={`https://wa.me/55${texto.replace(/\D/g, "")}`}
              target="_blank"
              rel="noreferrer"
              title="Abrir no WhatsApp"
              className="text-success-primary"
            >
              ✆
            </a>
          )}
        </div>
      );
    }
  }
});

export function valorLegivel(field: TCustomField, value: unknown, nomeUsuario?: (id: string) => string | undefined) {
  if (value == null || value === "") return "";
  switch (field.field_type) {
    case "money":
      return fmtMoeda(value);
    case "checkbox":
      return value ? field.name : "";
    case "select":
      return field.options.find((o) => o.id === value)?.name ?? "";
    case "multi_select":
      return (value as string[])
        .map((id) => field.options.find((o) => o.id === id)?.name)
        .filter(Boolean)
        .join(", ");
    case "user":
      return nomeUsuario?.(String(value)) ?? "";
    case "date":
      return new Date(String(value) + "T12:00:00").toLocaleDateString("pt-BR");
    default:
      return String(value);
  }
}

type SectionProps = Base & { issueId: string; disabled?: boolean };

export const CustomFieldsSection = observer(function CustomFieldsSection(props: SectionProps) {
  const { workspaceSlug, projectId, issueId, disabled } = props;
  const { data: fields } = useCustomFields(props);
  const { data: values, mutate } = useSWR(["superseg-values", issueId], () =>
    api.values(workspaceSlug, projectId, issueId)
  );
  if (!fields?.length) return null;
  const mapa = Object.fromEntries((values ?? []).map((v) => [v.field, v.value]));
  const preenchidos = fields.filter((f) => mapa[f.id] != null && mapa[f.id] !== "").length;

  const salvar = async (field: TCustomField, v: unknown) => {
    try {
      await api.setValue(workspaceSlug, projectId, issueId, field.id, v);
      await mutate();
    } catch (e) {
      erro(e);
    }
  };

  return (
    <Section
      title="Dados da OS"
      icon={PropertiesOutline}
      extra={
        <span className="text-caption-sm-regular text-tertiary">
          {preenchidos}/{fields.length}
        </span>
      }
    >
      <div className="grid grid-cols-1 gap-x-4 gap-y-2 md:grid-cols-2">
        {fields.map((f) => (
          <label
            key={f.id}
            className={f.field_type === "long_text" || f.field_type === "multi_select" ? "md:col-span-2" : ""}
          >
            <span className="mb-0.5 block text-caption-sm-medium text-tertiary">
              {f.name}
              {f.is_required && <span className="text-danger-primary"> *</span>}
            </span>
            <CustomFieldInput
              {...props}
              field={f}
              value={mapa[f.id]}
              disabled={disabled}
              onSave={(v) => void salvar(f, v)}
            />
          </label>
        ))}
      </div>
    </Section>
  );
});
