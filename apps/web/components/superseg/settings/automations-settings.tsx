/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { CloseOutline, TickOutline } from "@makeplane/propel/icons";
import { useState } from "react";
import { observer } from "mobx-react";
import useSWR from "swr";
import { cn } from "@plane/utils";
import { useProject } from "@/hooks/store/use-project";
import { useCustomFields } from "../custom-fields";
import { supersegService as api } from "../service";
import type { TAutomation } from "../types";
import { Btn, erro, fmtDataHora, inputCls, ok } from "../ui";
import { EstadoSelect, MultiEscolha, PRIORIDADES, useProjetoDados } from "./common";
import type { Ctx } from "./common";
import { useTemplates } from "./templates-settings";

type Obj = Record<string, unknown>;

const novaChave = () => Math.random().toString(36).slice(2, 10);
const comChave = (lista: Obj[]) => lista.map((x) => ({ ...x, _k: x._k ?? novaChave() }));

const GATILHOS: [string, string][] = [
  ["created", "Um card for criado"],
  ["state_changed", "Um card mudar de etapa"],
  ["priority_changed", "A prioridade mudar"],
  ["checklist_done", "Todo o checklist for concluído"],
  ["due_passed", "O prazo vencer"],
];

const ACOES: [string, string][] = [
  ["set_state", "Mover para a etapa"],
  ["set_priority", "Mudar a prioridade"],
  ["add_assignees", "Adicionar responsáveis"],
  ["set_assignees", "Trocar os responsáveis por"],
  ["remove_assignees", "Tirar todos os responsáveis"],
  ["add_labels", "Adicionar etiquetas"],
  ["remove_labels", "Tirar etiquetas"],
  ["add_comment", "Escrever um comentário"],
  ["set_due_in_days", "Definir prazo para daqui a N dias"],
  ["set_custom_field", "Preencher um campo"],
  ["apply_template_checklists", "Colocar o checklist de um modelo"],
  ["copy_to_project", "Copiar o card para outro projeto"],
  ["notify", "Avisar pessoas"],
  ["webhook", "Chamar um webhook (n8n, Make…)"],
];

const CONDICOES: [string, string][] = [
  ["label:has", "Tem a etiqueta"],
  ["label:not_has", "Não tem a etiqueta"],
  ["priority:eq", "Prioridade é"],
  ["assignee:empty", "Está sem responsável"],
  ["assignee:has", "Tem o responsável"],
  ["custom_field:not_empty", "Campo preenchido"],
  ["custom_field:empty", "Campo vazio"],
  ["custom_field:eq", "Campo igual a"],
];

const Acao = observer(function Acao({ ctx, a, set }: { ctx: Ctx; a: Obj; set: (a: Obj) => void }) {
  const { etiquetas } = useProjetoDados(ctx);
  const { data: campos } = useCustomFields(ctx);
  const { data: modelos } = useTemplates(ctx);
  const { workspaceProjectIds, getProjectById } = useProject();
  const tipo = String(a.type);
  const s = (k: string) => (a[k] as string) ?? "";
  const arr = (k: string) => (a[k] as string[]) ?? [];
  switch (tipo) {
    case "set_state":
      return (
        <EstadoSelect
          {...ctx}
          vazio="Escolha a etapa"
          value={s("state_id")}
          onChange={(v) => set({ ...a, state_id: v })}
        />
      );
    case "set_priority":
      return (
        <select
          className={cn(inputCls, "w-36")}
          value={s("value")}
          onChange={(e) => set({ ...a, value: e.target.value })}
        >
          {PRIORIDADES.map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      );
    case "add_assignees":
    case "set_assignees":
    case "notify":
      return (
        <div className="flex-1 space-y-1">
          <MultiEscolha {...ctx} tipo="membros" value={arr("user_ids")} onChange={(v) => set({ ...a, user_ids: v })} />
          {tipo === "notify" && (
            <input
              className={inputCls}
              placeholder="Mensagem do aviso"
              value={s("text")}
              onChange={(e) => set({ ...a, text: e.target.value })}
            />
          )}
        </div>
      );
    case "add_labels":
    case "remove_labels":
      return (
        <div className="flex-1">
          <MultiEscolha
            {...ctx}
            tipo="etiquetas"
            value={arr("label_ids")}
            onChange={(v) => set({ ...a, label_ids: v })}
          />
          {!etiquetas.length && <span className="text-tertiary">O projeto não tem etiquetas.</span>}
        </div>
      );
    case "add_comment":
      return (
        <textarea
          className={cn(inputCls, "flex-1")}
          rows={2}
          value={s("text")}
          onChange={(e) => set({ ...a, text: e.target.value })}
        />
      );
    case "set_due_in_days":
      return (
        <input
          className={cn(inputCls, "w-20")}
          inputMode="numeric"
          value={s("days")}
          onChange={(e) => set({ ...a, days: parseInt(e.target.value.replace(/\D/g, "") || "0", 10) })}
        />
      );
    case "set_custom_field":
      return (
        <span className="flex flex-1 gap-1">
          <select
            className={cn(inputCls, "w-44")}
            value={s("field_id")}
            onChange={(e) => set({ ...a, field_id: e.target.value })}
          >
            <option value="">Campo…</option>
            {(campos ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          {(() => {
            const c = campos?.find((x) => x.id === a.field_id);
            if (c?.field_type === "select")
              return (
                <select
                  className={cn(inputCls, "w-44")}
                  value={s("value")}
                  onChange={(e) => set({ ...a, value: e.target.value })}
                >
                  <option value="">—</option>
                  {c.options.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
                </select>
              );
            return (
              <input
                className={cn(inputCls, "flex-1")}
                placeholder="Valor"
                value={s("value")}
                onChange={(e) => set({ ...a, value: e.target.value })}
              />
            );
          })()}
        </span>
      );
    case "apply_template_checklists":
      return (
        <select
          className={cn(inputCls, "w-56")}
          value={s("template_id")}
          onChange={(e) => set({ ...a, template_id: e.target.value })}
        >
          <option value="">Modelo…</option>
          {(modelos ?? []).map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
      );
    case "copy_to_project":
      return (
        <select
          className={cn(inputCls, "w-56")}
          value={s("project_id")}
          onChange={(e) => set({ ...a, project_id: e.target.value })}
        >
          <option value="">Projeto…</option>
          {(workspaceProjectIds ?? [])
            .filter((id) => id !== ctx.projectId)
            .map((id) => (
              <option key={id} value={id}>
                {getProjectById(id)?.name}
              </option>
            ))}
        </select>
      );
    case "webhook":
      return (
        <input
          className={cn(inputCls, "flex-1")}
          placeholder="https://…"
          value={s("url")}
          onChange={(e) => set({ ...a, url: e.target.value })}
        />
      );
    default:
      return null;
  }
});

const Condicao = observer(function Condicao({ ctx, c, set }: { ctx: Ctx; c: Obj; set: (c: Obj) => void }) {
  const { etiquetas, membros } = useProjetoDados(ctx);
  const { data: campos } = useCustomFields(ctx);
  const chave = `${c.field}:${c.op}`;
  const v = (c.value as string) ?? "";
  if (c.field === "label")
    return (
      <select className={cn(inputCls, "w-48")} value={v} onChange={(e) => set({ ...c, value: e.target.value })}>
        <option value="">Etiqueta…</option>
        {etiquetas.map((l) => (
          <option key={l.id} value={l.id}>
            {l.name}
          </option>
        ))}
      </select>
    );
  if (chave === "priority:eq")
    return (
      <select className={cn(inputCls, "w-36")} value={v} onChange={(e) => set({ ...c, value: e.target.value })}>
        {PRIORIDADES.map(([k, n]) => (
          <option key={k} value={k}>
            {n}
          </option>
        ))}
      </select>
    );
  if (chave === "assignee:has")
    return (
      <select className={cn(inputCls, "w-48")} value={v} onChange={(e) => set({ ...c, value: e.target.value })}>
        <option value="">Pessoa…</option>
        {membros.map((m) => (
          <option key={m.id} value={m.id}>
            {m.nome}
          </option>
        ))}
      </select>
    );
  if (c.field === "custom_field")
    return (
      <span className="flex gap-1">
        <select
          className={cn(inputCls, "w-44")}
          value={(c.field_id as string) ?? ""}
          onChange={(e) => set({ ...c, field_id: e.target.value })}
        >
          <option value="">Campo…</option>
          {(campos ?? []).map((f) => (
            <option key={f.id} value={f.id}>
              {f.name}
            </option>
          ))}
        </select>
        {c.op === "eq" && (
          <input className={cn(inputCls, "w-40")} value={v} onChange={(e) => set({ ...c, value: e.target.value })} />
        )}
      </span>
    );
  return null;
});

function Editor({
  ctx,
  inicial,
  onSalvo,
  onCancelar,
}: {
  ctx: Ctx;
  inicial?: TAutomation;
  onSalvo: () => void;
  onCancelar: () => void;
}) {
  const [nome, setNome] = useState(inicial?.name ?? "");
  const [gatilho, setGatilho] = useState<Obj>(inicial?.trigger ?? { type: "state_changed" });
  const [conds, setConds] = useState<Obj[]>(comChave(inicial?.conditions ?? []));
  const [acoes, setAcoes] = useState<Obj[]>(comChave(inicial?.actions ?? [{ type: "add_comment", text: "" }]));
  const salvar = async () => {
    if (!nome.trim()) return erro(null, "Dê um nome para a automação.");
    const body = { name: nome.trim(), trigger: gatilho, conditions: conds, actions: acoes };
    try {
      if (inicial) await api.updateAutomation(ctx.workspaceSlug, ctx.projectId, inicial.id, body);
      else await api.createAutomation(ctx.workspaceSlug, ctx.projectId, { ...body, is_active: true });
      ok("Automação salva.");
      onSalvo();
    } catch (e) {
      erro(e);
    }
  };
  return (
    <div className="space-y-3 rounded-md border border-accent-strong p-3 text-body-xs-regular">
      <input
        className={cn(inputCls, "w-80 font-medium")}
        placeholder="Nome (ex.: OS aprovada vai para o técnico)"
        value={nome}
        onChange={(e) => setNome(e.target.value)}
      />
      <div className="flex flex-wrap items-center gap-2">
        <span className="w-16 font-semibold text-accent-primary">QUANDO</span>
        <select
          className={cn(inputCls, "w-64")}
          value={String(gatilho.type)}
          onChange={(e) => setGatilho({ type: e.target.value })}
        >
          {GATILHOS.map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        {gatilho.type === "state_changed" && (
          <>
            <span className="text-tertiary">de</span>
            <EstadoSelect
              {...ctx}
              value={gatilho.from as string}
              onChange={(v) => setGatilho({ ...gatilho, from: v || undefined })}
            />
            <span className="text-tertiary">para</span>
            <EstadoSelect
              {...ctx}
              value={gatilho.to as string}
              onChange={(v) => setGatilho({ ...gatilho, to: v || undefined })}
            />
          </>
        )}
        {gatilho.type === "priority_changed" && (
          <select
            className={cn(inputCls, "w-36")}
            value={(gatilho.to as string) ?? ""}
            onChange={(e) => setGatilho({ ...gatilho, to: e.target.value || undefined })}
          >
            <option value="">para qualquer</option>
            {PRIORIDADES.map(([k, v]) => (
              <option key={k} value={k}>
                para {v}
              </option>
            ))}
          </select>
        )}
      </div>
      {conds.map((c, i) => (
        <div key={String(c._k)} className="flex flex-wrap items-center gap-2">
          <span className="w-16 font-semibold text-accent-primary">{i === 0 ? "E SE" : "E"}</span>
          <select
            className={cn(inputCls, "w-48")}
            value={`${c.field}:${c.op}`}
            onChange={(e) => {
              const [field, op] = e.target.value.split(":");
              setConds(conds.map((x, j) => (j === i ? { field, op, _k: x._k } : x)));
            }}
          >
            {CONDICOES.map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          <Condicao ctx={ctx} c={c} set={(n) => setConds(conds.map((x, j) => (j === i ? n : x)))} />
          <Btn variant="danger" onClick={() => setConds(conds.filter((_, j) => j !== i))}>
            <CloseOutline className="size-3.5" aria-label="Remover" />
          </Btn>
        </div>
      ))}
      <Btn variant="ghost" onClick={() => setConds([...conds, { field: "label", op: "has", _k: novaChave() }])}>
        + Condição
      </Btn>
      {acoes.map((a, i) => (
        <div key={String(a._k)} className="flex flex-wrap items-start gap-2">
          <span className="w-16 pt-1 font-semibold text-success-primary">{i === 0 ? "ENTÃO" : "E"}</span>
          <select
            className={cn(inputCls, "w-64")}
            value={String(a.type)}
            onChange={(e) => setAcoes(acoes.map((x, j) => (j === i ? { type: e.target.value, _k: x._k } : x)))}
          >
            {ACOES.map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          <Acao ctx={ctx} a={a} set={(n) => setAcoes(acoes.map((x, j) => (j === i ? n : x)))} />
          {acoes.length > 1 && (
            <Btn variant="danger" onClick={() => setAcoes(acoes.filter((_, j) => j !== i))}>
              <CloseOutline className="size-3.5" aria-label="Remover" />
            </Btn>
          )}
        </div>
      ))}
      <Btn variant="ghost" onClick={() => setAcoes([...acoes, { type: "add_comment", text: "", _k: novaChave() }])}>
        + Ação
      </Btn>
      <div className="flex gap-2 border-t border-subtle pt-3">
        <Btn variant="primary" onClick={() => void salvar()}>
          Salvar automação
        </Btn>
        <Btn variant="ghost" onClick={onCancelar}>
          Cancelar
        </Btn>
      </div>
    </div>
  );
}

function Historico({ ctx, id }: { ctx: Ctx; id: string }) {
  const { data } = useSWR(["superseg-auto-runs", id], () => api.automationRuns(ctx.workspaceSlug, ctx.projectId, id));
  if (!data?.length) return <p className="text-caption-sm-regular text-tertiary">Ainda não rodou.</p>;
  return (
    <ul className="max-h-40 space-y-0.5 overflow-y-auto text-caption-sm-regular">
      {data.map((r) => (
        <li key={r.id} className="flex gap-2">
          <span className="w-28 text-tertiary">{fmtDataHora(r.created_at)}</span>
          <span className={r.status === "ok" ? "text-success-primary" : "text-danger-primary"}>
            {r.status === "ok" ? (
              <TickOutline className="size-3.5" aria-label="Funcionou" />
            ) : (
              <CloseOutline className="size-3.5" aria-label="Falhou" />
            )}
          </span>
          <span className="truncate text-secondary">{r.message}</span>
        </li>
      ))}
    </ul>
  );
}

export function AutomationsSettings(ctx: Ctx) {
  const { data, mutate } = useSWR(["superseg-automations", ctx.projectId], () =>
    api.automations(ctx.workspaceSlug, ctx.projectId)
  );
  const [editando, setEditando] = useState<string | null>(null);
  const [hist, setHist] = useState<string | null>(null);
  const fechar = () => {
    setEditando(null);
    void mutate();
  };
  return (
    <div className="space-y-2">
      {(data ?? []).map((a) =>
        editando === a.id ? (
          <Editor key={a.id} ctx={ctx} inicial={a} onSalvo={fechar} onCancelar={() => setEditando(null)} />
        ) : (
          <div key={a.id} className="rounded-md border border-subtle p-3">
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-1" aria-label="Automação ligada">
                <input
                  type="checkbox"
                  aria-label="Automação ligada"
                  checked={a.is_active}
                  onChange={(e) =>
                    void api
                      .updateAutomation(ctx.workspaceSlug, ctx.projectId, a.id, { is_active: e.target.checked })
                      .then(() => mutate())
                  }
                />
              </label>
              <span className={cn("text-body-sm-medium", a.is_active ? "text-primary" : "text-tertiary")}>
                {a.name}
              </span>
              <span className="text-caption-sm-regular text-tertiary">
                {GATILHOS.find((g) => g[0] === a.trigger.type)?.[1]} →{" "}
                {a.actions.map((x) => ACOES.find((y) => y[0] === x.type)?.[1]).join(", ")}
              </span>
              <span className="ml-auto flex gap-1 text-caption-sm-regular text-tertiary">
                {a.run_count} execução(ões)
                <Btn variant="ghost" onClick={() => setHist(hist === a.id ? null : a.id)}>
                  Histórico
                </Btn>
                <Btn variant="ghost" onClick={() => setEditando(a.id)}>
                  Editar
                </Btn>
                <Btn
                  variant="danger"
                  onClick={() =>
                    window.confirm(`Apagar a automação "${a.name}"?`) &&
                    void api.deleteAutomation(ctx.workspaceSlug, ctx.projectId, a.id).then(() => mutate())
                  }
                >
                  Apagar
                </Btn>
              </span>
            </div>
            {hist === a.id && (
              <div className="mt-2">
                <Historico ctx={ctx} id={a.id} />
              </div>
            )}
          </div>
        )
      )}
      {editando === "nova" ? (
        <Editor ctx={ctx} onSalvo={fechar} onCancelar={() => setEditando(null)} />
      ) : (
        <Btn variant="primary" onClick={() => setEditando("nova")}>
          + Nova automação
        </Btn>
      )}
    </div>
  );
}
