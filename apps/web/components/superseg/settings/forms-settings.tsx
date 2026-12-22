/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { CloseOutline } from "@makeplane/propel/icons";
import { useState } from "react";
import useSWR from "swr";
import { cn } from "@plane/utils";
import { useCustomFields } from "../custom-fields";
import { supersegService as api } from "../service";
import type { TForm } from "../types";
import { Btn, erro, inputCls, ok } from "../ui";
import { EstadoSelect, MultiEscolha, PRIORIDADES } from "./common";
import type { Ctx } from "./common";

const PADRAO = [
  { key: "name", label: "Assunto", required: true },
  { key: "description", label: "Descreva o pedido", required: false },
  { key: "contact_name", label: "Seu nome", required: true },
  { key: "contact_email", label: "Seu e-mail", required: false },
  { key: "contact_phone", label: "Telefone / WhatsApp", required: false },
];

type Campo = { key: string; label: string; required: boolean };
type Config = {
  fields?: Campo[];
  state_id?: string;
  label_ids?: string[];
  assignee_ids?: string[];
  priority?: string;
  due_in_days?: number | null;
  success_message?: string;
};

function linkPublico(f: TForm) {
  const base = (process.env.VITE_API_BASE_URL || window.location.origin).replace(/\/$/, "");
  return `${base}/api/public/superseg/forms/${f.token}/`;
}

function UmFormulario({ ctx, form, reload }: { ctx: Ctx; form: TForm; reload: () => void }) {
  const { data: custom } = useCustomFields(ctx);
  const [cfg, setCfg] = useState<Config>({ fields: PADRAO, ...(form.config as Config) });
  const [aberto, setAberto] = useState(false);
  const campos = cfg.fields ?? PADRAO;
  const salvar = async (extra: Partial<TForm> = {}) => {
    try {
      await api.updateForm(ctx.workspaceSlug, ctx.projectId, form.id, { config: cfg, ...extra });
      ok("Formulário salvo.");
      reload();
    } catch (e) {
      erro(e);
    }
  };
  const alternarCustom = (id: string, nome: string) => {
    const k = `custom:${id}`;
    setCfg({
      ...cfg,
      fields: campos.some((c) => c.key === k)
        ? campos.filter((c) => c.key !== k)
        : [...campos, { key: k, label: nome, required: false }],
    });
  };
  const link = linkPublico(form);
  return (
    <div className="rounded-md border border-subtle p-3">
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-body-sm-medium text-primary">{form.name}</span>
        <span
          className={cn(
            "rounded-full px-2 text-caption-sm-medium",
            form.is_active ? "bg-success-subtle text-success-primary" : "bg-layer-2 text-tertiary"
          )}
        >
          {form.is_active ? "No ar" : "Desligado"}
        </span>
        <span className="text-caption-sm-regular text-tertiary">{form.submissions} envio(s)</span>
        <span className="ml-auto flex gap-1">
          <Btn onClick={() => void navigator.clipboard.writeText(link).then(() => ok("Link copiado."))}>
            Copiar link
          </Btn>
          <Btn variant="ghost" onClick={() => window.open(link, "_blank")}>
            Abrir
          </Btn>
          <Btn variant="ghost" onClick={() => setAberto(!aberto)}>
            {aberto ? "Fechar" : "Configurar"}
          </Btn>
        </span>
      </div>
      {aberto && (
        <div className="mt-3 space-y-3 text-body-xs-regular">
          <div>
            <div className="mb-1 text-caption-sm-medium text-tertiary">Perguntas do formulário</div>
            {campos.map((c, i) => (
              <div key={c.key} className="mb-1 flex items-center gap-2">
                <input
                  className={cn(inputCls, "w-64")}
                  value={c.label}
                  onChange={(e) =>
                    setCfg({ ...cfg, fields: campos.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) })
                  }
                />
                <label className="flex items-center gap-1 text-caption-sm-regular">
                  <input
                    type="checkbox"
                    checked={c.required}
                    disabled={c.key === "name"}
                    onChange={(e) =>
                      setCfg({
                        ...cfg,
                        fields: campos.map((x, j) => (j === i ? { ...x, required: e.target.checked } : x)),
                      })
                    }
                  />
                  obrigatória
                </label>
                {c.key !== "name" && (
                  <Btn variant="danger" onClick={() => setCfg({ ...cfg, fields: campos.filter((_, j) => j !== i) })}>
                    <CloseOutline className="size-3.5" aria-label="Remover" />
                  </Btn>
                )}
              </div>
            ))}
            {custom?.length ? (
              <div className="mt-2 flex flex-wrap items-center gap-1">
                <span className="text-caption-sm-regular text-tertiary">Perguntar também:</span>
                {custom.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => alternarCustom(f.id, f.name)}
                    className={cn(
                      "rounded-full border border-subtle px-2 py-0.5 text-caption-sm-medium",
                      campos.some((c) => c.key === `custom:${f.id}`) ? "bg-accent-primary text-white" : "text-secondary"
                    )}
                  >
                    {f.name}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-tertiary">O card nasce na etapa</span>
            <EstadoSelect
              {...ctx}
              vazio="Etapa padrão"
              value={cfg.state_id}
              onChange={(v) => setCfg({ ...cfg, state_id: v || undefined })}
            />
            <span className="text-tertiary">com prioridade</span>
            <select
              className={cn(inputCls, "w-32")}
              value={cfg.priority ?? "none"}
              onChange={(e) => setCfg({ ...cfg, priority: e.target.value })}
            >
              {PRIORIDADES.map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
            <span className="text-tertiary">e prazo de</span>
            <input
              className={cn(inputCls, "w-14")}
              inputMode="numeric"
              value={cfg.due_in_days ?? ""}
              onChange={(e) =>
                setCfg({ ...cfg, due_in_days: e.target.value ? parseInt(e.target.value.replace(/\D/g, ""), 10) : null })
              }
            />
            <span className="text-tertiary">dias</span>
          </div>
          <div>
            <div className="mb-1 text-caption-sm-medium text-tertiary">Responsáveis</div>
            <MultiEscolha
              {...ctx}
              tipo="membros"
              value={cfg.assignee_ids ?? []}
              onChange={(v) => setCfg({ ...cfg, assignee_ids: v })}
            />
          </div>
          <div>
            <div className="mb-1 text-caption-sm-medium text-tertiary">Etiquetas</div>
            <MultiEscolha
              {...ctx}
              tipo="etiquetas"
              value={cfg.label_ids ?? []}
              onChange={(v) => setCfg({ ...cfg, label_ids: v })}
            />
          </div>
          <label className="block">
            <span className="mb-1 block text-caption-sm-medium text-tertiary">Mensagem depois de enviar</span>
            <input
              className={inputCls}
              value={cfg.success_message ?? ""}
              placeholder="Recebemos seu pedido. Obrigado!"
              onChange={(e) => setCfg({ ...cfg, success_message: e.target.value })}
            />
          </label>
          <div className="flex gap-2">
            <Btn variant="primary" onClick={() => void salvar()}>
              Salvar
            </Btn>
            <Btn onClick={() => void salvar({ is_active: !form.is_active })}>
              {form.is_active ? "Desligar" : "Ligar"}
            </Btn>
            <Btn
              variant="danger"
              onClick={() =>
                window.confirm(`Apagar o formulário "${form.name}"?`) &&
                void api.deleteForm(ctx.workspaceSlug, ctx.projectId, form.id).then(reload)
              }
            >
              Apagar
            </Btn>
          </div>
        </div>
      )}
    </div>
  );
}

export function FormsSettings(ctx: Ctx) {
  const { data, mutate } = useSWR(["superseg-forms", ctx.projectId], () => api.forms(ctx.workspaceSlug, ctx.projectId));
  const [nome, setNome] = useState("");
  const criar = async () => {
    if (!nome.trim()) return;
    try {
      await api.createForm(ctx.workspaceSlug, ctx.projectId, { name: nome.trim(), config: { fields: PADRAO } });
      setNome("");
      await mutate();
    } catch (e) {
      erro(e);
    }
  };
  return (
    <div className="space-y-2">
      {(data ?? []).map((f) => (
        <UmFormulario key={f.id} ctx={ctx} form={f} reload={() => void mutate()} />
      ))}
      <div className="flex gap-2 rounded-md bg-layer-1 p-3">
        <input
          className={cn(inputCls, "w-72")}
          placeholder="Nome (ex.: Pedido de orçamento)"
          value={nome}
          onChange={(e) => setNome(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && void criar()}
        />
        <Btn variant="primary" onClick={() => void criar()}>
          + Criar formulário
        </Btn>
      </div>
    </div>
  );
}
