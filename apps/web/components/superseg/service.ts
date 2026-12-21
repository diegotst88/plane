/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { API_BASE_URL } from "@plane/constants";
import { APIService } from "@/services/api.service";
import type {
  TAutomation,
  TAutomationRun,
  TChecklist,
  TChecklistItem,
  TCommentAssignment,
  TCustomField,
  TFieldValue,
  TForm,
  TInbox,
  TRecurrence,
  TReminder,
  TSchedule,
  TTemplate,
  TTimeEntry,
  TTimeInStatus,
} from "./types";

class SupersegService extends APIService {
  constructor() {
    super(API_BASE_URL);
  }

  private p(ws: string, pid: string) {
    return `/api/workspaces/${ws}/projects/${pid}/superseg/`;
  }

  private i(ws: string, pid: string, iid: string) {
    return `${this.p(ws, pid)}issues/${iid}/`;
  }

  private async d<T>(promise: Promise<{ data: T }>): Promise<T> {
    const { data } = await promise;
    return data;
  }

  // campos
  fields = (ws: string, pid: string) => this.d<TCustomField[]>(this.get(this.p(ws, pid) + "custom-fields/"));
  createField = (ws: string, pid: string, body: Partial<TCustomField>) =>
    this.d<TCustomField>(this.post(this.p(ws, pid) + "custom-fields/", body));
  updateField = (ws: string, pid: string, id: string, body: Partial<TCustomField>) =>
    this.d<TCustomField>(this.patch(this.p(ws, pid) + `custom-fields/${id}/`, body));
  deleteField = (ws: string, pid: string, id: string) => this.delete(this.p(ws, pid) + `custom-fields/${id}/`);
  values = (ws: string, pid: string, iid: string) =>
    this.d<TFieldValue[]>(this.get(this.p(ws, pid) + "field-values/", { params: { issue: iid } }));
  boardValues = (ws: string, pid: string) =>
    this.d<Record<string, Record<string, unknown>>>(this.get(this.p(ws, pid) + "field-values/"));
  setValue = (ws: string, pid: string, iid: string, field: string, value: unknown) =>
    this.d<TFieldValue>(this.put(this.p(ws, pid) + "field-values/", { issue: iid, field, value }));

  // checklist
  checklists = (ws: string, pid: string, iid: string) =>
    this.d<TChecklist[]>(this.get(this.i(ws, pid, iid) + "checklists/"));
  createChecklist = (ws: string, pid: string, iid: string, name: string, items: string[] = []) =>
    this.d<TChecklist>(this.post(this.i(ws, pid, iid) + "checklists/", { name, items }));
  updateChecklist = (ws: string, pid: string, id: string, body: Partial<TChecklist>) =>
    this.patch(this.p(ws, pid) + `checklists/${id}/`, body);
  deleteChecklist = (ws: string, pid: string, id: string) => this.delete(this.p(ws, pid) + `checklists/${id}/`);
  addItem = (ws: string, pid: string, checklist: string, name: string) =>
    this.d<TChecklistItem>(this.post(this.p(ws, pid) + "checklist-items/", { checklist, name }));
  updateItem = (ws: string, pid: string, id: string, body: Partial<TChecklistItem>) =>
    this.d<TChecklistItem>(this.patch(this.p(ws, pid) + `checklist-items/${id}/`, body));
  deleteItem = (ws: string, pid: string, id: string) => this.delete(this.p(ws, pid) + `checklist-items/${id}/`);
  checklistProgress = (ws: string, pid: string) =>
    this.d<Record<string, [number, number]>>(this.get(this.p(ws, pid) + "checklist-progress/"));

  // hora, estimativa e lembretes
  schedule = (ws: string, pid: string, iid: string) => this.d<TSchedule>(this.get(this.i(ws, pid, iid) + "schedule/"));
  setSchedule = (ws: string, pid: string, iid: string, body: Partial<TSchedule>) =>
    this.d<TSchedule>(this.put(this.i(ws, pid, iid) + "schedule/", body));
  boardSchedules = (ws: string, pid: string) =>
    this.d<Record<string, TSchedule>>(this.get(this.p(ws, pid) + "schedules/"));
  reminders = (ws: string, pid: string, iid: string) =>
    this.d<TReminder[]>(this.get(this.i(ws, pid, iid) + "reminders/"));
  addReminder = (ws: string, pid: string, iid: string, body: { remind_at: string; note: string; user?: string }) =>
    this.d<TReminder>(this.post(this.i(ws, pid, iid) + "reminders/", body));
  deleteReminder = (ws: string, pid: string, id: string) => this.delete(this.p(ws, pid) + `reminders/${id}/`);

  // tempo
  timeEntries = (ws: string, pid: string, iid: string) =>
    this.d<{ total_seconds: number; entries: TTimeEntry[] }>(this.get(this.i(ws, pid, iid) + "time-entries/"));
  addTime = (ws: string, pid: string, iid: string, minutes: number, note: string, date?: string) =>
    this.d<TTimeEntry>(this.post(this.i(ws, pid, iid) + "time-entries/", { minutes, note, date }));
  deleteTime = (ws: string, pid: string, id: string) => this.delete(this.p(ws, pid) + `time-entries/${id}/`);
  timer = (ws: string, pid: string, iid: string, acao: "start" | "stop") =>
    this.post(this.i(ws, pid, iid) + `timer/${acao}/`);
  timeTotals = (ws: string, pid: string) => this.d<Record<string, number>>(this.get(this.p(ws, pid) + "time-totals/"));
  myTimer = (ws: string) =>
    this.d<(TTimeEntry & { issue_name: string; issue_identifier: string; project_id: string }) | null>(
      this.get(`/api/workspaces/${ws}/superseg/my-timer/`)
    );
  timeInStatus = (ws: string, pid: string, iid: string) =>
    this.d<TTimeInStatus[]>(this.get(this.i(ws, pid, iid) + "time-in-status/"));

  // comentário atribuído
  commentAssignments = (ws: string, pid: string, iid: string) =>
    this.d<TCommentAssignment[]>(this.get(this.i(ws, pid, iid) + "comment-assignments/"));
  assignComment = (ws: string, pid: string, iid: string, comment: string, assignee: string) =>
    this.d<TCommentAssignment>(this.post(this.i(ws, pid, iid) + "comment-assignments/", { comment, assignee }));
  resolveAssignment = (ws: string, pid: string, id: string, resolved: boolean) =>
    this.d<TCommentAssignment>(this.patch(this.p(ws, pid) + `comment-assignments/${id}/`, { resolved }));
  removeAssignment = (ws: string, pid: string, id: string) =>
    this.delete(this.p(ws, pid) + `comment-assignments/${id}/`);
  myAssignedComments = (ws: string) =>
    this.d<
      (TCommentAssignment & {
        issue_name: string;
        issue_identifier: string;
        project_id: string;
        comment_stripped: string;
      })[]
    >(this.get(`/api/workspaces/${ws}/superseg/my-comment-assignments/`));

  // recorrência
  recurrence = (ws: string, pid: string, iid: string) =>
    this.d<TRecurrence | null>(this.get(this.i(ws, pid, iid) + "recurrence/"));
  setRecurrence = (ws: string, pid: string, iid: string, body: Partial<TRecurrence>) =>
    this.d<TRecurrence>(this.put(this.i(ws, pid, iid) + "recurrence/", body));
  deleteRecurrence = (ws: string, pid: string, iid: string) => this.delete(this.i(ws, pid, iid) + "recurrence/");

  // modelos
  templates = (ws: string, pid: string) => this.d<TTemplate[]>(this.get(this.p(ws, pid) + "templates/"));
  saveTemplate = (ws: string, pid: string, from_issue: string, name: string) =>
    this.d<TTemplate>(this.post(this.p(ws, pid) + "templates/", { from_issue, name }));
  updateTemplate = (ws: string, pid: string, id: string, body: Partial<TTemplate>) =>
    this.d<TTemplate>(this.patch(this.p(ws, pid) + `templates/${id}/`, body));
  deleteTemplate = (ws: string, pid: string, id: string) => this.delete(this.p(ws, pid) + `templates/${id}/`);
  applyTemplate = (ws: string, pid: string, id: string, body: { name?: string; state_id?: string }) =>
    this.d<{ id: string; sequence_id: number; name: string }>(
      this.post(this.p(ws, pid) + `templates/${id}/apply/`, body)
    );

  // automações
  automations = (ws: string, pid: string) => this.d<TAutomation[]>(this.get(this.p(ws, pid) + "automations/"));
  createAutomation = (ws: string, pid: string, body: Partial<TAutomation>) =>
    this.d<TAutomation>(this.post(this.p(ws, pid) + "automations/", body));
  updateAutomation = (ws: string, pid: string, id: string, body: Partial<TAutomation>) =>
    this.d<TAutomation>(this.patch(this.p(ws, pid) + `automations/${id}/`, body));
  deleteAutomation = (ws: string, pid: string, id: string) => this.delete(this.p(ws, pid) + `automations/${id}/`);
  automationRuns = (ws: string, pid: string, id: string) =>
    this.d<TAutomationRun[]>(this.get(this.p(ws, pid) + `automations/${id}/runs/`));

  // formulários
  forms = (ws: string, pid: string) => this.d<TForm[]>(this.get(this.p(ws, pid) + "forms/"));
  createForm = (ws: string, pid: string, body: Partial<TForm>) =>
    this.d<TForm>(this.post(this.p(ws, pid) + "forms/", body));
  updateForm = (ws: string, pid: string, id: string, body: Partial<TForm>) =>
    this.d<TForm>(this.patch(this.p(ws, pid) + `forms/${id}/`, body));
  deleteForm = (ws: string, pid: string, id: string) => this.delete(this.p(ws, pid) + `forms/${id}/`);

  // caixa de entrada
  inbox = (ws: string) => this.d<TInbox>(this.get(`/api/workspaces/${ws}/superseg/inbox/`));
  inboxCount = (ws: string) =>
    this.d<{ responder: number; respostas: number }>(
      this.get(`/api/workspaces/${ws}/superseg/inbox/`, { params: { aba: "contagem" } })
    );
  inboxDone = (ws: string, comment_ids: string[], feito = true) =>
    this.post(`/api/workspaces/${ws}/superseg/inbox/`, { comment_ids, feito });
  reply = (ws: string, pid: string, iid: string, html: string) =>
    this.post(`/api/workspaces/${ws}/projects/${pid}/issues/${iid}/comments/`, { comment_html: html });

  // IA
  ai = (ws: string, pid: string, iid: string, action: string) =>
    this.d<{ action: string; text: string }>(this.post(this.i(ws, pid, iid) + "ai/", { action }));
}

export const supersegService = new SupersegService();
