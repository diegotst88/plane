/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { CheckSquareOutline, CloseOutline, MoreHorizontalOutline } from "@makeplane/propel/icons";
import { useEffect, useState } from "react";
import { observer } from "mobx-react";
import { cn } from "@plane/utils";
import useSWR, { mutate as mutateGlobal } from "swr";
import { useMember } from "@/hooks/store/use-member";
import { supersegService as api } from "./service";
import type { TChecklist, TChecklistItem } from "./types";
import { Btn, Section, erro, inputCls } from "./ui";

type Props = { workspaceSlug: string; projectId: string; issueId: string; disabled?: boolean };

function Barra({ feitos, total }: { feitos: number; total: number }) {
  const pct = total ? Math.round((feitos / total) * 100) : 0;
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-layer-3">
        <div
          className="h-full rounded-full transition-all"
          style={{ width: `${pct}%`, background: pct === 100 ? "var(--ss-data-success)" : "var(--ss-data-primary)" }}
        />
      </div>
      <span className="w-16 text-right text-caption-sm-regular text-tertiary">
        {feitos}/{total} · {pct}%
      </span>
    </div>
  );
}

const Item = observer(function Item(props: Props & { item: TChecklistItem; reload: () => void }) {
  const { item, workspaceSlug, projectId, disabled, reload } = props;
  const {
    project: { getProjectMemberIds },
    getUserDetails,
  } = useMember();
  const [nome, setNome] = useState(item.name);
  const [aberto, setAberto] = useState(false);
  // marca na hora, sem esperar o servidor responder
  const [feito, setFeito] = useState(item.is_done);
  useEffect(() => setFeito(item.is_done), [item.is_done]);
  const upd = async (body: Partial<TChecklistItem>) => {
    try {
      await api.updateItem(workspaceSlug, projectId, item.id, body);
      reload();
    } catch (e) {
      erro(e);
    }
  };
  const resp = item.assignee ? getUserDetails(item.assignee)?.display_name : null;
  return (
    <li className="group rounded-md px-1 py-0.5 hover:bg-layer-transparent-hover">
      <div className="flex items-center gap-2">
        <input
          type="checkbox"
          className="size-4 shrink-0"
          checked={feito}
          disabled={disabled}
          onChange={(e) => {
            setFeito(e.target.checked);
            void upd({ is_done: e.target.checked });
          }}
        />
        <input
          className={`flex-1 bg-transparent text-body-xs-regular outline-none ${feito ? "text-tertiary line-through" : "text-primary"}`}
          value={nome}
          disabled={disabled}
          onChange={(e) => setNome(e.target.value)}
          onBlur={() => nome.trim() && nome !== item.name && void upd({ name: nome.trim() })}
          onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
        />
        {resp && <span className="rounded-full bg-layer-2 px-2 text-caption-sm-regular text-secondary">{resp}</span>}
        {item.due_date && (
          <span className="text-caption-sm-regular text-tertiary">
            {new Date(item.due_date + "T12:00:00").toLocaleDateString("pt-BR")}
          </span>
        )}
        {!disabled && (
          <span className="hidden gap-1 group-hover:flex">
            <Btn variant="ghost" title="Responsável e data" onClick={() => setAberto(!aberto)}>
              <MoreHorizontalOutline className="size-3.5" aria-label="Opções do item" />
            </Btn>
            <Btn
              variant="danger"
              title="Apagar item"
              onClick={() => void api.deleteItem(workspaceSlug, projectId, item.id).then(reload).catch(erro)}
            >
              <CloseOutline className="size-3.5" aria-label="Remover" />
            </Btn>
          </span>
        )}
      </div>
      {aberto && (
        <div className="mt-1 flex flex-wrap gap-2 pl-6">
          <select
            className={cn(inputCls, "w-44")}
            value={item.assignee ?? ""}
            onChange={(e) => void upd({ assignee: e.target.value || null })}
          >
            <option value="">Sem responsável</option>
            {(getProjectMemberIds(projectId, false) ?? []).map((id) => (
              <option key={id} value={id}>
                {getUserDetails(id)?.display_name}
              </option>
            ))}
          </select>
          <input
            type="date"
            className={cn(inputCls, "w-40")}
            value={item.due_date ?? ""}
            onChange={(e) => void upd({ due_date: e.target.value || null })}
          />
        </div>
      )}
    </li>
  );
});

function UmChecklist(props: Props & { lista: TChecklist; reload: () => void }) {
  const { lista, workspaceSlug, projectId, disabled, reload } = props;
  const [novo, setNovo] = useState("");
  const [nome, setNome] = useState(lista.name);
  const feitos = lista.items.filter((i) => i.is_done).length;
  const [esconder, setEsconder] = useState(false);
  const adicionar = async () => {
    const linhas = novo
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
    if (!linhas.length) return;
    try {
      // um de cada vez, para manter a ordem dos itens
      await linhas.reduce<Promise<unknown>>(
        (anterior, l) => anterior.then(() => api.addItem(workspaceSlug, projectId, lista.id, l)),
        Promise.resolve()
      );
      setNovo("");
      reload();
    } catch (e) {
      erro(e);
    }
  };
  const itens = esconder ? lista.items.filter((i) => !i.is_done) : lista.items;
  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-2">
        <input
          className="flex-1 bg-transparent text-body-xs-medium text-primary outline-none"
          value={nome}
          disabled={disabled}
          onChange={(e) => setNome(e.target.value)}
          onBlur={() =>
            nome.trim() &&
            nome !== lista.name &&
            void api.updateChecklist(workspaceSlug, projectId, lista.id, { name: nome.trim() }).then(reload)
          }
        />
        {feitos > 0 && (
          <Btn variant="ghost" onClick={() => setEsconder(!esconder)}>
            {esconder ? "Mostrar concluídos" : "Esconder concluídos"}
          </Btn>
        )}
        {!disabled && (
          <Btn
            variant="danger"
            title="Apagar checklist"
            onClick={() =>
              window.confirm(`Apagar o checklist "${lista.name}"?`) &&
              void api.deleteChecklist(workspaceSlug, projectId, lista.id).then(reload)
            }
          >
            Apagar
          </Btn>
        )}
      </div>
      <Barra feitos={feitos} total={lista.items.length} />
      <ul className="space-y-0.5">
        {itens.map((i) => (
          <Item key={i.id} {...props} item={i} />
        ))}
      </ul>
      {!disabled && (
        <div className="flex gap-2">
          <input
            className={inputCls}
            placeholder="Novo item (Enter para adicionar)"
            value={novo}
            onChange={(e) => setNovo(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && void adicionar()}
            onPaste={(e) => {
              const t = e.clipboardData.getData("text");
              if (t.includes("\n")) {
                e.preventDefault();
                setNovo(t);
              }
            }}
          />
          <Btn onClick={() => void adicionar()}>Adicionar</Btn>
        </div>
      )}
    </div>
  );
}

export function ChecklistsSection(props: Props) {
  const { workspaceSlug, projectId, issueId, disabled } = props;
  const { data, mutate } = useSWR(["superseg-checklists", issueId], () =>
    api.checklists(workspaceSlug, projectId, issueId)
  );
  const reload = () => {
    void mutate();
    void mutateGlobal(["superseg-checklist-progress", projectId]);
  };
  const total = (data ?? []).reduce((s, c) => s + c.items.length, 0);
  const feitos = (data ?? []).reduce((s, c) => s + c.items.filter((i) => i.is_done).length, 0);
  const criar = async () => {
    const nome = window.prompt("Nome do checklist", "Checklist");
    if (!nome) return;
    try {
      await api.createChecklist(workspaceSlug, projectId, issueId, nome);
      reload();
    } catch (e) {
      erro(e);
    }
  };
  return (
    <Section
      title="Checklists"
      icon={CheckSquareOutline}
      defaultOpen={Boolean(data?.length)}
      extra={
        <>
          {total > 0 && (
            <span className="text-caption-sm-regular text-tertiary">
              {feitos}/{total}
            </span>
          )}
          {!disabled && <Btn onClick={() => void criar()}>+ Checklist</Btn>}
        </>
      }
    >
      {data?.length ? (
        <div className="space-y-4">
          {data.map((c) => (
            <UmChecklist key={c.id} {...props} lista={c} reload={reload} />
          ))}
        </div>
      ) : (
        <p className="text-body-xs-regular text-tertiary">
          Nenhum checklist ainda. Crie um para dividir o trabalho em passos.
        </p>
      )}
    </Section>
  );
}
