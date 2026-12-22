/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

// Painel lateral de uma pessoa: o que está fazendo, tarefas, atrasadas, comentários, prioridades e folgas.

import { useState } from "react";
import { observer } from "mobx-react";
import { useRouter } from "next/navigation";
import useSWR, { useSWRConfig } from "swr";
import { Avatar } from "@makeplane/propel/components/avatar";
import {
  AddOutline,
  ChatOutline,
  ClockOutline,
  CloseOutline,
  MailOutline,
  MembersOutline,
  UserCogOutline,
} from "@makeplane/propel/icons";
import { StateGroupIcon } from "@plane/blocks/icons";
import { cn, getFileURL } from "@plane/utils";
// components
import { useAutoFocus, useChatNames } from "@/components/chat/util";
import { useMember } from "@/hooks/store/use-member";
import useDebounce from "@/hooks/use-debounce";
import type { TChatIssue } from "@/services/chat.service";
import { chatService } from "@/services/chat.service";
import type { TPersonActivity, TPersonChanges, TPersonComment, TTaskGroup, TTeamPerson } from "@/services/team.service";
import { teamService } from "@/services/team.service";
// local
import { OnlineDot, peopleKey } from "./people";
import type { TOpenIssue } from "./root";
import { ago, attempt, plural, shortDate } from "./util";

const PERSON_INTERVAL = 30000;

type Props = { workspaceSlug: string; userId: string; onOpenIssue: TOpenIssue; onClose: () => void };
type TTab = "atividade" | "tarefas" | "comentarios";

const field =
  "w-full rounded-md border border-strong bg-surface-1 px-2 py-1 text-13 text-primary outline-none placeholder:text-placeholder focus:border-accent-strong";

export const PersonPanel = observer(function PersonPanel({ workspaceSlug, userId, onOpenIssue, onClose }: Props) {
  const { me, personName } = useChatNames();
  const { getUserDetails } = useMember();
  const router = useRouter();
  const { mutate: mutateAny } = useSWRConfig();
  const [tab, setTab] = useState<TTab>("atividade");
  const { data, error, mutate } = useSWR(
    `TEAM_PERSON_${workspaceSlug}_${userId}`,
    () => teamService.person(workspaceSlug, userId),
    { refreshInterval: PERSON_INTERVAL }
  );

  // a linha da pessoa na lista mostra os mesmos dados
  const refreshList = () => void mutateAny(peopleKey(workspaceSlug));

  const save = (changes: TPersonChanges) =>
    attempt(
      teamService
        .updatePerson(workspaceSlug, userId, changes)
        .then((person) => mutate(person, { revalidate: false }))
        .then(refreshList)
    );

  const talk = () =>
    attempt(
      chatService
        .createConversation(workspaceSlug, { type: "direct", member_ids: [userId] })
        .then((c) => router.push(`/${workspaceSlug}/chat?c=${c.id}`))
    );

  const openCount = data ? data.tasks.overdue.count + data.tasks.doing.count + data.tasks.todo.count : 0;
  const tabs: [TTab, string][] = [
    ["atividade", "Atividade"],
    ["tarefas", `Tarefas (${openCount})`],
    ["comentarios", `Comentários (${data?.comments_to_answer.length ?? 0})`],
  ];

  return (
    <aside
      aria-label={`Perfil de ${personName(userId)}`}
      className="absolute inset-0 z-20 flex h-full w-full flex-col overflow-hidden border-l border-subtle bg-surface-1 md:static md:w-[380px] md:flex-shrink-0"
    >
      <header className="flex items-start gap-3 p-4">
        <Avatar
          src={getFileURL(getUserDetails(userId)?.avatar_url ?? "")}
          alt={getUserDetails(userId)?.display_name}
          size="xl"
        />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-16 font-semibold text-primary">{personName(userId)}</h2>
          {data && (
            <>
              <EditableText
                value={data.title}
                placeholder="Adicionar descrição"
                fallback={data.role === 20 ? "Administrador" : "Membro"}
                canEdit={data.can_edit}
                onSave={(title) => save({ title })}
              />
              <p className="mt-0.5 flex items-center gap-1.5 text-12 text-tertiary">
                <OnlineDot online={data.online} />
                {data.online ? "On-line" : data.online_at ? `Off-line, visto ${ago(data.online_at)}` : "Off-line"}
              </p>
            </>
          )}
          {me && me.id !== userId && (
            <button
              type="button"
              onClick={() => void talk()}
              className="mt-2 flex items-center gap-1.5 rounded-md border border-subtle px-2 py-1 text-12 text-secondary hover:bg-layer-1"
            >
              <ChatOutline className="size-3.5" /> Conversar
            </button>
          )}
        </div>
        <button type="button" aria-label="Fechar perfil" onClick={onClose}>
          <CloseOutline className="size-4 text-tertiary" />
        </button>
      </header>

      <div role="tablist" className="flex flex-shrink-0 gap-4 border-b border-subtle px-4">
        {tabs.map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={cn("border-b-2 py-2 text-12 font-medium", {
              "border-accent-strong text-primary": tab === key,
              "border-transparent text-tertiary hover:text-secondary": tab !== key,
            })}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        {!data ? (
          <p className="text-13 text-tertiary">{error ? "Não foi possível abrir este perfil." : "Carregando..."}</p>
        ) : tab === "atividade" ? (
          <Overview
            workspaceSlug={workspaceSlug}
            person={data}
            onSave={save}
            onRefresh={() => {
              void mutate();
              refreshList();
            }}
            onOpenIssue={onOpenIssue}
          />
        ) : tab === "tarefas" ? (
          <Tasks person={data} onOpenIssue={onOpenIssue} />
        ) : (
          <Comments person={data} onOpenIssue={onOpenIssue} />
        )}
      </div>
    </aside>
  );
});

// ---------- Atividade ----------
type OverviewProps = {
  workspaceSlug: string;
  person: TTeamPerson;
  onSave: (changes: TPersonChanges) => Promise<boolean>;
  onRefresh: () => void;
  onOpenIssue: TOpenIssue;
};

const Overview = observer(function Overview(props: OverviewProps) {
  const { workspaceSlug, person, onSave, onRefresh, onOpenIssue } = props;
  const { personName } = useChatNames();
  const {
    workspace: { workspaceMemberIds },
  } = useMember();
  const [adding, setAdding] = useState(false);
  const row = "flex items-center gap-2.5 text-13 text-secondary";
  const icon = "size-4 flex-shrink-0 text-tertiary";

  return (
    <div className="flex flex-col gap-5">
      <TimeOff workspaceSlug={workspaceSlug} person={person} onChanged={onRefresh} />

      <div className="flex flex-col gap-2.5">
        {person.email && (
          <a href={`mailto:${person.email}`} className={cn(row, "hover:underline")}>
            <MailOutline className={icon} /> <span className="truncate">{person.email}</span>
          </a>
        )}
        <div className={row}>
          <UserCogOutline className={icon} />
          {person.can_manage ? (
            <select
              aria-label="Gerente"
              value={person.manager_id ?? ""}
              onChange={(e) => void onSave({ manager_id: e.target.value || null })}
              className={field}
            >
              <option value="">Selecione o gerente</option>
              {(workspaceMemberIds ?? [])
                .filter((id) => id !== person.user_id)
                .map((id) => (
                  <option key={id} value={id}>
                    {personName(id)}
                  </option>
                ))}
            </select>
          ) : (
            <span>{person.manager_id ? `Gerente: ${personName(person.manager_id)}` : "Sem gerente definido"}</span>
          )}
        </div>
        <div className={row}>
          <MembersOutline className={icon} />
          <EditableText
            value={person.teams.join(", ")}
            placeholder="Equipes, separadas por vírgula"
            fallback="Sem equipe"
            // um nome com vírgula seria partido em dois ao salvar; esse se muda na tela de equipes
            canEdit={person.can_manage_teams && !person.teams.some((t) => t.includes(","))}
            onSave={(text) => onSave({ teams: text.split(",") })}
          />
        </div>
      </div>

      {person.now && (
        <Section title="Trabalhando agora" note={`Cronômetro ligado ${ago(person.now.since)}`}>
          <IssueRow issue={person.now.issue} onOpen={onOpenIssue} />
        </Section>
      )}

      <Section
        title="Prioridades"
        action={
          person.can_edit && !adding ? (
            <button
              type="button"
              onClick={() => setAdding(true)}
              className="flex items-center gap-1 text-12 text-tertiary hover:text-primary"
            >
              <AddOutline className="size-3.5" /> Adicionar
            </button>
          ) : null
        }
      >
        {person.priorities.map((issue) => (
          <IssueRow
            key={issue.id}
            issue={issue}
            onOpen={onOpenIssue}
            onRemove={
              person.can_edit
                ? () => void onSave({ priority_ids: person.priorities.map((i) => i.id).filter((i) => i !== issue.id) })
                : undefined
            }
          />
        ))}
        {adding ? (
          <IssuePicker
            workspaceSlug={workspaceSlug}
            suggestions={[...person.tasks.overdue.items, ...person.tasks.doing.items]}
            chosenIds={person.priorities.map((i) => i.id)}
            onClose={() => setAdding(false)}
            onPick={async (issue) => {
              if (await onSave({ priority_ids: [...person.priorities.map((i) => i.id), issue.id] })) setAdding(false);
            }}
          />
        ) : (
          !person.priorities.length && <Empty>Nenhuma tarefa marcada como prioridade.</Empty>
        )}
      </Section>

      <Section title="Concentrando-se em" note="Últimas 24 horas">
        {person.focus.items.map(({ issue, percent }) => (
          <button
            key={issue.id}
            type="button"
            title="Parte das ações da pessoa nas últimas 24 horas que foi nesta tarefa"
            onClick={() => onOpenIssue(issue)}
            className="relative flex w-full items-center gap-2 overflow-hidden rounded-md px-2 py-1.5 text-left text-13 hover:bg-layer-1"
          >
            <span
              className="absolute inset-y-0.5 right-0 rounded-md bg-(--ss-data-success)/15"
              style={{ width: `${percent}%` }}
            />
            <span className="relative flex min-w-0 flex-1 items-center gap-2">
              <StateGroupIcon stateGroup={issue.state_group ?? "backlog"} color={issue.state_color ?? undefined} />
              <span className="truncate text-primary">{issue.name}</span>
            </span>
            <span className="relative text-12 font-medium text-secondary">{percent}%</span>
          </button>
        ))}
        {person.focus.others_count > 0 && (
          <p className="px-2 text-12 text-tertiary">E mais {plural(person.focus.others_count, "tarefa", "tarefas")}</p>
        )}
        {!person.focus.items.length && <Empty>Nenhuma ação em tarefas nas últimas 24 horas.</Empty>}
      </Section>

      <Section title="O que fez por último">
        {person.activity.map((a) => (
          <button
            key={a.id}
            type="button"
            onClick={() => onOpenIssue({ id: a.issue_id, project_id: a.project_id })}
            className="block w-full rounded-md px-2 py-1 text-left text-12 text-secondary hover:bg-layer-1"
          >
            {describe(a)} <span className="font-medium text-primary">{a.issue_identifier}</span> {a.issue_name}
            <span className="ml-1 text-11 text-tertiary">{ago(a.created_at)}</span>
          </button>
        ))}
        {!person.activity.length && <Empty>Nenhuma ação registrada.</Empty>}
      </Section>
    </div>
  );
});

const PRIORITY: Record<string, string> = {
  urgent: "urgente",
  high: "alta",
  medium: "média",
  low: "baixa",
  none: "nenhuma",
};

const describe = (a: TPersonActivity) => {
  if (a.field === "comment") return a.verb === "deleted" ? "Apagou um comentário em" : "Comentou em";
  if (!a.field || a.field === "issue") return a.verb === "created" ? "Criou" : "Alterou";
  if (a.field === "state") return `Mudou a etapa para ${a.new_value || "outra"} em`;
  if (a.field === "target_date")
    return /^\d{4}-\d{2}-\d{2}$/.test(a.new_value)
      ? `Mudou o prazo para ${shortDate(a.new_value)} em`
      : "Mudou o prazo em";
  if (a.field === "priority") return `Mudou a prioridade para ${PRIORITY[a.new_value] ?? "outra"} em`;
  if (a.field === "assignees") return "Mudou os responsáveis em";
  if (a.field === "name") return "Mudou o nome de";
  if (a.field === "description") return "Editou a descrição de";
  if (a.field === "labels") return "Mudou as etiquetas em";
  if (a.field === "attachment") return "Mexeu nos anexos de";
  return "Alterou";
};

// ---------- Folga ----------
type TimeOffProps = { workspaceSlug: string; person: TTeamPerson; onChanged: () => void };

function TimeOff({ workspaceSlug, person, onChanged }: TimeOffProps) {
  const [form, setForm] = useState<{ start_date: string; end_date: string; note: string } | null>(null);

  const save = async () => {
    if (!form?.start_date) return;
    const data = { ...form, end_date: form.end_date || form.start_date };
    if (await attempt(teamService.addTimeOff(workspaceSlug, person.user_id, data))) {
      setForm(null);
      onChanged();
    }
  };

  return (
    <div className="flex flex-col gap-1.5">
      {person.upcoming_time_off.map((t) => (
        <div key={t.id} className="flex items-center gap-2 rounded-md bg-layer-1 px-2 py-1.5 text-12 text-secondary">
          <span className="min-w-0 flex-1">
            🌴 {t.note || "Folga"}: {shortDate(t.start_date)}
            {t.end_date !== t.start_date && ` a ${shortDate(t.end_date)}`}
          </span>
          {person.can_edit && (
            <button
              type="button"
              aria-label="Tirar folga"
              onClick={async () => {
                if (await attempt(teamService.deleteTimeOff(workspaceSlug, person.user_id, t.id))) onChanged();
              }}
            >
              <CloseOutline className="size-3.5 text-tertiary" />
            </button>
          )}
        </div>
      ))}
      {person.can_edit && !form && (
        <button
          type="button"
          onClick={() => setForm({ start_date: "", end_date: "", note: "" })}
          className="flex items-center gap-1.5 self-start text-13 font-medium text-secondary hover:text-primary"
        >
          <AddOutline className="size-4" /> Adicionar folga
        </button>
      )}
      {form && (
        <form
          className="flex flex-col gap-2 rounded-md border border-subtle p-2.5 text-12 text-secondary"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <div className="flex gap-2">
            <label className="flex-1">
              De
              <input
                type="date"
                required
                value={form.start_date}
                onChange={(e) => setForm({ ...form, start_date: e.target.value })}
                className={field}
              />
            </label>
            <label className="flex-1">
              Até
              <input
                type="date"
                min={form.start_date}
                value={form.end_date}
                onChange={(e) => setForm({ ...form, end_date: e.target.value })}
                className={field}
              />
            </label>
          </div>
          <input
            value={form.note}
            maxLength={120}
            placeholder="Motivo, por exemplo: Férias"
            aria-label="Motivo"
            onChange={(e) => setForm({ ...form, note: e.target.value })}
            className={field}
          />
          <div className="flex justify-end gap-3">
            <button type="button" onClick={() => setForm(null)}>
              Cancelar
            </button>
            <button type="submit" className="rounded-md bg-accent-primary px-2.5 py-1 font-medium text-on-color">
              Salvar folga
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

// ---------- Tarefas ----------
const GROUPS: [TTaskGroup, string][] = [
  ["overdue", "Em atraso"],
  ["doing", "Fazendo"],
  ["todo", "A fazer"],
  ["done", "Entregues nos últimos 7 dias"],
];

function Tasks({ person, onOpenIssue }: { person: TTeamPerson; onOpenIssue: TOpenIssue }) {
  return (
    <div className="flex flex-col gap-5">
      {GROUPS.map(([key, label]) => {
        const { count, items } = person.tasks[key];
        return (
          <Section key={key} title={`${label} (${count})`} danger={key === "overdue" && count > 0}>
            {items.map((issue) => (
              <IssueRow key={issue.id} issue={issue} onOpen={onOpenIssue} late={key === "overdue"} />
            ))}
            {count > items.length && (
              <p className="px-2 text-12 text-tertiary">Mostrando as primeiras {items.length}.</p>
            )}
            {!count && <Empty>Nenhuma.</Empty>}
          </Section>
        );
      })}
    </div>
  );
}

// ---------- Comentários ----------
const Comments = observer(function Comments({ person, onOpenIssue }: { person: TTeamPerson; onOpenIssue: TOpenIssue }) {
  const { personName } = useChatNames();
  const list = (comments: TPersonComment[], showAuthor: boolean) =>
    comments.map((c) => (
      <button
        key={c.id}
        type="button"
        onClick={() => onOpenIssue({ id: c.issue_id, project_id: c.project_id })}
        className="block w-full rounded-md border border-subtle p-2.5 text-left hover:bg-layer-1"
      >
        <span className="block truncate text-11 text-tertiary">
          {c.issue_identifier} {c.issue_name}
        </span>
        <span className="my-0.5 line-clamp-3 block text-13 break-words text-primary">{c.text || "(sem texto)"}</span>
        <span className="text-11 text-tertiary">
          {showAuthor && `${personName(c.author_id)}, `}
          {ago(c.created_at)}
        </span>
      </button>
    ));
  return (
    <div className="flex flex-col gap-5">
      <Section title={`Esperando resposta (${person.comments_to_answer.length})`}>
        {list(person.comments_to_answer, true)}
        {!person.comments_to_answer.length && <Empty>Nenhum comentário atribuído esperando resposta.</Empty>}
      </Section>
      <Section title="Últimos comentários que escreveu">
        {list(person.comments_written, false)}
        {!person.comments_written.length && <Empty>Nenhum comentário.</Empty>}
      </Section>
    </div>
  );
});

// ---------- peças ----------
type SectionProps = {
  title: string;
  note?: string;
  danger?: boolean;
  action?: React.ReactNode;
  children: React.ReactNode;
};

function Section({ title, note, danger, action, children }: SectionProps) {
  return (
    <section>
      <div className="mb-1.5 flex items-center gap-2">
        <h3 className={cn("text-13 font-semibold", danger ? "text-danger-primary" : "text-primary")}>{title}</h3>
        {note && <span className="text-11 text-tertiary">{note}</span>}
        <span className="flex-1" />
        {action}
      </div>
      <div className="flex flex-col gap-1">{children}</div>
    </section>
  );
}

const Empty = ({ children }: { children: React.ReactNode }) => <p className="px-2 text-12 text-tertiary">{children}</p>;

type IssueRowProps = { issue: TChatIssue; onOpen: TOpenIssue; onRemove?: () => void; late?: boolean };

function IssueRow({ issue, onOpen, onRemove, late }: IssueRowProps) {
  return (
    <div className="flex items-center gap-1 rounded-md hover:bg-layer-1">
      <button type="button" onClick={() => onOpen(issue)} className="min-w-0 flex-1 px-2 py-1.5 text-left">
        <span className="flex items-center gap-2 text-13 text-primary">
          <StateGroupIcon stateGroup={issue.state_group ?? "backlog"} color={issue.state_color ?? undefined} />
          <span className="truncate">{issue.name}</span>
        </span>
        <span className="flex gap-2 pl-6 text-11 text-tertiary">
          <span>{issue.identifier}</span>
          <span className="truncate">{issue.state_name}</span>
          {issue.target_date && (
            <span className={cn("ml-auto flex flex-shrink-0 items-center gap-1", { "text-danger-primary": late })}>
              <ClockOutline className="size-3" /> {shortDate(issue.target_date)}
            </span>
          )}
        </span>
      </button>
      {onRemove && (
        <button type="button" aria-label={`Tirar ${issue.name}`} className="p-1.5" onClick={onRemove}>
          <CloseOutline className="size-3.5 text-tertiary" />
        </button>
      )}
    </div>
  );
}

type IssuePickerProps = {
  workspaceSlug: string;
  suggestions: TChatIssue[];
  chosenIds: string[];
  onPick: (issue: TChatIssue) => Promise<void>;
  onClose: () => void;
};

function IssuePicker({ workspaceSlug, suggestions, chosenIds, onPick, onClose }: IssuePickerProps) {
  const focus = useAutoFocus<HTMLInputElement>();
  const [text, setText] = useState("");
  const query = useDebounce(text.trim(), 200);
  const { data: found } = useSWR(
    query ? `CHAT_ISSUES_${workspaceSlug}_${query}` : null,
    () => chatService.searchIssues(workspaceSlug, query),
    { keepPreviousData: true, revalidateOnFocus: false }
  );
  const options = (query ? (found ?? []) : suggestions.slice(0, 8)).filter((i) => !chosenIds.includes(i.id));
  return (
    <div className="rounded-md border border-subtle p-2">
      <div className="mb-1 flex items-center gap-2">
        <input
          ref={focus}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === "Escape" && onClose()}
          placeholder="Procurar tarefa pelo nome ou número"
          className={field}
        />
        <button type="button" aria-label="Fechar busca" onClick={onClose}>
          <CloseOutline className="size-3.5 text-tertiary" />
        </button>
      </div>
      {options.map((issue) => (
        <IssueRow key={issue.id} issue={issue} onOpen={() => void onPick(issue)} />
      ))}
      {!options.length && <Empty>{query ? "Nenhuma tarefa encontrada." : "Digite para procurar."}</Empty>}
    </div>
  );
}

type EditableTextProps = {
  value: string;
  placeholder: string;
  /** Mostrado quando está vazio e a pessoa não pode editar. */
  fallback: string;
  canEdit: boolean;
  onSave: (text: string) => Promise<boolean>;
};

function EditableText({ value, placeholder, fallback, canEdit, onSave }: EditableTextProps) {
  const focus = useAutoFocus<HTMLInputElement>();
  const [draft, setDraft] = useState<string | null>(null);
  if (!canEdit) return <span className="truncate text-13 text-secondary">{value || fallback}</span>;
  if (draft === null)
    return (
      <button
        type="button"
        onClick={() => setDraft(value)}
        className={cn("block max-w-full text-left text-13 hover:underline", value ? "text-secondary" : "text-tertiary")}
      >
        {value || placeholder}
      </button>
    );
  const save = async () => {
    if (draft.trim() === value || (await onSave(draft))) setDraft(null);
  };
  return (
    <input
      ref={focus}
      value={draft}
      placeholder={placeholder}
      aria-label={placeholder}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => void save()}
      onKeyDown={(e) => {
        if (e.key === "Enter") void save();
        if (e.key === "Escape") setDraft(null);
      }}
      className={field}
    />
  );
}
