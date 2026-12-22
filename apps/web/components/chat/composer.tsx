/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useRef, useState } from "react";
import { observer } from "mobx-react";
import useSWR from "swr";
import { AtOutline, CloseOutline, SendOutline, WorkItemsOutline } from "@makeplane/propel/icons";
import { StateGroupIcon } from "@plane/blocks/icons";
import { setToast } from "@plane/blocks/toast";
import { cn } from "@plane/utils";
// components
import { ButtonAvatars } from "@/components/dropdowns/member/avatar";
import useDebounce from "@/hooks/use-debounce";
import type { TChatMessage } from "@/services/chat.service";
import { chatService } from "@/services/chat.service";
// local
import type { TLabels } from "./util";
import { encodeText, errorMessage, splitText, useChatNames, useSummary } from "./util";

type Props = {
  workspaceSlug: string;
  conversationId: string;
  placeholder: string;
  /** Quem pode ser marcado com @ nesta conversa. */
  participantIds: string[];
  replyTo?: TChatMessage | null;
  onCancelReply?: () => void;
  /** Quando presente, a caixa edita esta mensagem em vez de enviar uma nova. */
  editing?: Pick<TChatMessage, "text" | "issues">;
  onCancelEdit?: () => void;
  onSubmit: (text: string) => Promise<void>;
  /** Texto longo: Enter quebra a linha e só o botão envia. */
  multiline?: boolean;
  focusOnOpen?: boolean;
  submitLabel?: string;
  /** Botões a mais, ao lado de Pessoa e Tarefa. */
  tools?: React.ReactNode;
  /** Botões colados ao de enviar. */
  sendTools?: React.ReactNode;
  /** Conteúdo entre o texto e os botões, como fotos e enquete. */
  children?: React.ReactNode;
  /** Permite enviar sem texto, por exemplo quando há fotos. */
  allowEmpty?: boolean;
};

type TTrigger = { kind: "person" | "issue"; query: string; start: number };
type TOption = { key: string; label: string; token: string; node: React.ReactNode };

const normalize = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

const findTrigger = (text: string, caret: number, labels: TLabels): TTrigger | null => {
  const m = text.slice(0, caret).match(/(?:^|[\s(])(@@?)([^\n@]{0,60})$/);
  if (!m) return null;
  const typed = m[1] + m[2];
  // já escolhido: "@Iza Rodrigues " não reabre a lista
  if (Object.keys(labels).some((label) => typed.startsWith(label))) return null;
  return { kind: m[1] === "@@" ? "issue" : "person", query: m[2], start: caret - typed.length };
};

export const Composer = observer(function Composer(props: Props) {
  const { workspaceSlug, conversationId, placeholder, participantIds, replyTo, onCancelReply } = props;
  const {
    editing,
    onCancelEdit,
    onSubmit,
    multiline,
    focusOnOpen = true,
    submitLabel,
    tools,
    sendTools,
    children,
    allowEmpty,
  } = props;
  const { me, personName } = useChatNames();
  const summary = useSummary();
  const box = useRef<HTMLTextAreaElement>(null);

  // Ao editar, os tokens gravados voltam a ser @Nome e @@OS-12
  const [initial] = useState(() => {
    const labels: TLabels = {};
    if (!editing) return { labels, text: "" };
    const text = splitText(editing.text)
      .map((p) => {
        if (p.kind === "text" || p.kind === "link") return p.value;
        const token = p.kind === "person" ? `<@${p.value}>` : `<#${p.value}>`;
        const issue = editing.issues.find((i) => i.id === p.value);
        // tarefa sem acesso fica como está, para não se perder ao salvar
        const label = p.kind === "person" ? `@${personName(p.value)}` : issue ? `@@${issue.identifier}` : token;
        labels[label] = token;
        return label;
      })
      .join("");
    return { labels, text };
  });
  const [text, setText] = useState(initial.text);
  const [labels, setLabels] = useState<TLabels>(initial.labels);
  const [trigger, setTrigger] = useState<TTrigger | null>(null);
  const [active, setActive] = useState(0);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [text]);

  useEffect(() => {
    if (!focusOnOpen) return;
    const el = box.current;
    el?.focus();
    el?.setSelectionRange(el.value.length, el.value.length);
  }, [focusOnOpen, conversationId, replyTo?.id]);

  // ---------- sugestões ----------
  const issueQuery = useDebounce(trigger?.kind === "issue" ? trigger.query.trim() : null, 200);
  const { data: issues, isLoading } = useSWR(
    trigger?.kind === "issue" && issueQuery !== null ? `CHAT_ISSUES_${workspaceSlug}_${issueQuery}` : null,
    () => chatService.searchIssues(workspaceSlug, issueQuery ?? ""),
    { keepPreviousData: true, revalidateOnFocus: false }
  );

  let options: TOption[] = [];
  if (trigger?.kind === "person") {
    const q = normalize(trigger.query);
    options = participantIds
      .filter((id) => id !== me?.id)
      .map((id) => ({ id, name: personName(id) }))
      .filter((p) => normalize(p.name).includes(q))
      .toSorted((a, b) => a.name.localeCompare(b.name, "pt-BR"))
      .slice(0, 8)
      .map(({ id, name }) => ({
        key: id,
        label: `@${name}`,
        token: `<@${id}>`,
        node: (
          <>
            <ButtonAvatars showTooltip userIds={id} size="xs" />
            <span className="truncate">{name}</span>
          </>
        ),
      }));
  } else if (trigger?.kind === "issue") {
    options = (issues ?? []).map((i) => ({
      key: i.id,
      label: `@@${i.identifier}`,
      token: `<#${i.id}>`,
      node: (
        <>
          <StateGroupIcon stateGroup={i.state_group ?? "backlog"} color={i.state_color ?? undefined} />
          <span className="flex-shrink-0 text-tertiary">{i.identifier}</span>
          <span className="truncate">{i.name}</span>
        </>
      ),
    }));
  }
  const listOpen = !!trigger && (options.length > 0 || trigger.kind === "issue");

  const syncTrigger = (value: string, known = labels) => {
    setTrigger(findTrigger(value, box.current?.selectionStart ?? value.length, known));
    setActive(0);
  };

  const replaceRange = (start: number, end: number, insert: string) => {
    const next = text.slice(0, start) + insert + text.slice(end);
    setText(next);
    requestAnimationFrame(() => {
      box.current?.focus();
      box.current?.setSelectionRange(start + insert.length, start + insert.length);
    });
    return next;
  };

  const pick = (option: TOption) => {
    if (!trigger) return;
    let label = option.label;
    // duas pessoas com o mesmo nome: a segunda ganha um número para não trocar uma pela outra
    for (let n = 2; labels[label] && labels[label] !== option.token; n++) label = `${option.label} (${n})`;
    setLabels({ ...labels, [label]: option.token });
    replaceRange(trigger.start, trigger.start + trigger.query.length + (trigger.kind === "issue" ? 2 : 1), `${label} `);
    setTrigger(null);
  };

  const insertMark = (mark: "@" | "@@") => {
    const caret = box.current?.selectionStart ?? text.length;
    const insert = caret > 0 && !/\s/.test(text[caret - 1]) ? ` ${mark}` : mark;
    replaceRange(caret, box.current?.selectionEnd ?? caret, insert);
    setTrigger({
      kind: mark === "@@" ? "issue" : "person",
      query: "",
      start: caret + insert.length - mark.length,
    });
    setActive(0);
  };

  const submit = async () => {
    const encoded = encodeText(text, labels);
    if ((!encoded && !allowEmpty) || sending) return;
    setSending(true);
    // esvazia já no envio: um anexo grande demora, e a pessoa pode começar a próxima mensagem enquanto isso
    if (!editing) {
      setText("");
      setLabels({});
    }
    try {
      await onSubmit(encoded);
    } catch (error) {
      setText((current) => current || text);
      setLabels((current) => ({ ...labels, ...current }));
      setToast({ type: "error", title: "Não foi enviado", message: errorMessage(error) });
    } finally {
      setSending(false);
      requestAnimationFrame(() => box.current?.focus());
    }
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return;
    if (listOpen) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const step = e.key === "ArrowDown" ? 1 : -1;
        if (options.length) setActive((active + step + options.length) % options.length);
        return;
      }
      if ((e.key === "Enter" || e.key === "Tab") && options[active]) {
        e.preventDefault();
        pick(options[active]);
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        setTrigger(null);
        return;
      }
    }
    if (e.key === "Enter" && !e.shiftKey && !multiline) {
      e.preventDefault();
      void submit();
    }
    if (e.key === "Escape") {
      onCancelEdit?.();
      onCancelReply?.();
    }
  };

  const tool =
    "flex h-7 items-center gap-1 rounded-md px-1.5 text-12 text-tertiary hover:bg-layer-2 hover:text-primary";

  return (
    <div className="relative">
      {listOpen && (
        <div
          role="listbox"
          aria-label={trigger.kind === "issue" ? "Tarefas" : "Pessoas"}
          className="shadow-lg absolute bottom-full left-0 z-20 mb-1 max-h-72 w-full max-w-[460px] overflow-y-auto rounded-lg border border-strong bg-surface-1 p-1"
        >
          <div className="px-2 py-1 text-11 font-semibold text-tertiary">
            {trigger.kind === "issue" ? "Marcar tarefa: digite o nome ou o número" : "Marcar pessoa"}
          </div>
          {options.map((o, i) => (
            <button
              key={o.key}
              type="button"
              role="option"
              aria-selected={i === active}
              // mousedown: escolhe antes de a caixa perder o foco
              onMouseDown={(e) => {
                e.preventDefault();
                pick(o);
              }}
              onMouseEnter={() => setActive(i)}
              className={cn("flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-13 text-primary", {
                "bg-layer-2": i === active,
              })}
            >
              {o.node}
            </button>
          ))}
          {!options.length && (
            <div className="px-2 py-1.5 text-13 text-tertiary">
              {isLoading ? "Procurando..." : "Nenhuma tarefa encontrada"}
            </div>
          )}
        </div>
      )}

      <div className="rounded-lg border border-strong bg-surface-1 focus-within:border-accent-strong">
        {replyTo && (
          <div className="flex items-center gap-2 border-b border-subtle px-3 py-1.5 text-12 text-tertiary">
            <span className="min-w-0 flex-1 truncate">
              Respondendo a <b className="text-secondary">{personName(replyTo.sender_id)}</b>:{" "}
              {summary(replyTo.text, replyTo.attachments[0]?.kind)}
            </span>
            <button type="button" aria-label="Cancelar resposta" onClick={onCancelReply}>
              <CloseOutline className="size-3.5" />
            </button>
          </div>
        )}
        <textarea
          ref={box}
          rows={multiline ? 3 : 1}
          value={text}
          maxLength={4000}
          placeholder={placeholder}
          aria-label={placeholder}
          onChange={(e) => {
            setText(e.target.value);
            syncTrigger(e.target.value);
          }}
          onClick={() => syncTrigger(text)}
          onBlur={() => setTrigger(null)}
          onKeyDown={onKeyDown}
          className="block max-h-[180px] w-full resize-none bg-transparent px-3 py-2.5 text-14 leading-5 text-primary outline-none placeholder:text-placeholder"
        />
        {children}
        <div className="flex flex-wrap items-center gap-1 px-1.5 pb-1.5">
          <button type="button" className={tool} title="Marcar pessoa (@)" onClick={() => insertMark("@")}>
            <AtOutline className="size-4" /> Pessoa
          </button>
          <button type="button" className={tool} title="Marcar tarefa (@@)" onClick={() => insertMark("@@")}>
            <WorkItemsOutline className="size-4" /> Tarefa
          </button>
          {tools}
          <span className="flex-1" />
          {editing && (
            <button type="button" className={tool} onClick={onCancelEdit}>
              Cancelar
            </button>
          )}
          {sendTools}
          <button
            type="button"
            aria-label={editing ? "Salvar" : (submitLabel ?? "Enviar")}
            disabled={(!text.trim() && !allowEmpty) || sending}
            onClick={() => void submit()}
            className="flex h-7 items-center gap-1.5 rounded-md bg-accent-primary px-2.5 text-12 font-medium text-on-color disabled:opacity-40"
          >
            {editing ? "Salvar" : (submitLabel ?? <SendOutline className="size-4" />)}
          </button>
        </div>
      </div>
    </div>
  );
});
