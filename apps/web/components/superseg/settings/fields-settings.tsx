/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { CloseOutline } from "@makeplane/propel/icons";
import { useState } from "react";
import { cn } from "@plane/utils";
import { useCustomFields } from "../custom-fields";
import { supersegService as api } from "../service";
import type { TCustomField, TFieldType, TOption } from "../types";
import { Btn, erro, inputCls, ok } from "../ui";
import type { Ctx } from "./common";

export const TIPOS: [TFieldType, string][] = [
  ["text", "Texto curto"],
  ["long_text", "Texto longo"],
  ["number", "Número"],
  ["money", "Dinheiro (R$)"],
  ["date", "Data"],
  ["select", "Lista (uma opção)"],
  ["multi_select", "Lista (várias opções)"],
  ["checkbox", "Caixa de marcar"],
  ["phone", "Telefone / WhatsApp"],
  ["email", "E-mail"],
  ["url", "Link"],
  ["user", "Pessoa da equipe"],
  ["cnpj", "CNPJ"],
];

const CORES = ["#3f76ff", "#16a34a", "#f59e0b", "#dc2626", "#9333ea", "#0891b2", "#db2777", "#65a30d", "#64748b"];

function OpcoesEditor({ value, onChange }: { value: TOption[]; onChange: (v: TOption[]) => void }) {
  const [nova, setNova] = useState("");
  const add = () => {
    const nome = nova.trim();
    if (!nome) return;
    onChange([
      ...value,
      { id: Math.random().toString(36).slice(2, 10), name: nome, color: CORES[value.length % CORES.length] },
    ]);
    setNova("");
  };
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap gap-1">
        {value.map((o, i) => (
          <span
            key={o.id}
            className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-caption-sm-medium text-white"
            style={{ background: o.color }}
          >
            <input
              type="color"
              className="size-3 cursor-pointer border-0 bg-transparent p-0"
              value={o.color}
              onChange={(e) => onChange(value.map((x, j) => (j === i ? { ...x, color: e.target.value } : x)))}
            />
            {o.name}
            <button type="button" onClick={() => onChange(value.filter((_, j) => j !== i))}>
              <CloseOutline className="size-3.5" aria-label="Remover" />
            </button>
          </span>
        ))}
      </div>
      <div className="flex gap-1">
        <input
          className={cn(inputCls, "w-48")}
          placeholder="Nova opção"
          value={nova}
          onChange={(e) => setNova(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && add()}
        />
        <Btn onClick={add}>Adicionar opção</Btn>
      </div>
    </div>
  );
}

function LinhaCampo({ ctx, campo, reload }: { ctx: Ctx; campo: TCustomField; reload: () => void }) {
  const [nome, setNome] = useState(campo.name);
  const upd = async (body: Partial<TCustomField>) => {
    try {
      await api.updateField(ctx.workspaceSlug, ctx.projectId, campo.id, body);
      reload();
    } catch (e) {
      erro(e);
    }
  };
  const temOpcoes = campo.field_type === "select" || campo.field_type === "multi_select";
  return (
    <div className="rounded-md border border-subtle p-3">
      <div className="flex flex-wrap items-center gap-3">
        <input
          className={cn(inputCls, "w-56 font-medium")}
          value={nome}
          onChange={(e) => setNome(e.target.value)}
          onBlur={() => nome.trim() && nome !== campo.name && void upd({ name: nome.trim() })}
        />
        <span className="text-caption-sm-regular text-tertiary">
          {TIPOS.find((t) => t[0] === campo.field_type)?.[1]}
        </span>
        <label className="flex items-center gap-1 text-caption-sm-regular text-secondary">
          <input
            type="checkbox"
            checked={campo.show_on_card}
            onChange={(e) => void upd({ show_on_card: e.target.checked })}
          />
          Mostrar no cartão do quadro
        </label>
        <label className="flex items-center gap-1 text-caption-sm-regular text-secondary">
          <input
            type="checkbox"
            checked={campo.is_required}
            onChange={(e) => void upd({ is_required: e.target.checked })}
          />
          Obrigatório
        </label>
        <span className="ml-auto flex gap-1">
          <Btn variant="ghost" title="Subir" onClick={() => void upd({ sort_order: campo.sort_order - 1.5 })}>
            ↑
          </Btn>
          <Btn
            variant="danger"
            onClick={() =>
              window.confirm(`Apagar o campo "${campo.name}"? Os valores preenchidos nos cards também somem.`) &&
              void api.deleteField(ctx.workspaceSlug, ctx.projectId, campo.id).then(reload)
            }
          >
            Apagar
          </Btn>
        </span>
      </div>
      {temOpcoes && (
        <div className="mt-2">
          <OpcoesEditor value={campo.options ?? []} onChange={(v) => void upd({ options: v })} />
        </div>
      )}
    </div>
  );
}

export function FieldsSettings(ctx: Ctx) {
  const { data, mutate } = useCustomFields(ctx);
  const [nome, setNome] = useState("");
  const [tipo, setTipo] = useState<TFieldType>("text");
  const reload = () => void mutate();
  const criar = async () => {
    if (!nome.trim()) return;
    try {
      await api.createField(ctx.workspaceSlug, ctx.projectId, {
        name: nome.trim(),
        field_type: tipo,
        sort_order: (data?.length ?? 0) + 1,
        options: [],
      });
      setNome("");
      ok("Campo criado. Ele já aparece em todos os cards deste projeto.");
      reload();
    } catch (e) {
      erro(e);
    }
  };
  return (
    <div className="space-y-3">
      {(data ?? []).map((c) => (
        <LinhaCampo key={c.id + c.sort_order} ctx={ctx} campo={c} reload={reload} />
      ))}
      <div className="flex flex-wrap items-center gap-2 rounded-md bg-layer-1 p-3">
        <input
          className={cn(inputCls, "w-64")}
          placeholder="Nome do campo (ex.: CNPJ, Valor, Vendedora)"
          value={nome}
          onChange={(e) => setNome(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && void criar()}
        />
        <select className={cn(inputCls, "w-52")} value={tipo} onChange={(e) => setTipo(e.target.value as TFieldType)}>
          {TIPOS.map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <Btn variant="primary" onClick={() => void criar()}>
          + Criar campo
        </Btn>
      </div>
    </div>
  );
}
