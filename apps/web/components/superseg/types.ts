/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

export type TFieldType =
  | "text"
  | "long_text"
  | "number"
  | "money"
  | "date"
  | "select"
  | "multi_select"
  | "checkbox"
  | "phone"
  | "email"
  | "url"
  | "user"
  | "cnpj";

export type TOption = { id: string; name: string; color?: string };

export type TCustomField = {
  id: string;
  name: string;
  field_type: TFieldType;
  description: string;
  options: TOption[];
  sort_order: number;
  show_on_card: boolean;
  is_required: boolean;
};

export type TFieldValue = { id?: string; issue: string; field: string; value: unknown };

export type TChecklistItem = {
  id: string;
  checklist: string;
  name: string;
  is_done: boolean;
  done_at: string | null;
  done_by: string | null;
  assignee: string | null;
  due_date: string | null;
  sort_order: number;
};

export type TChecklist = { id: string; issue: string; name: string; sort_order: number; items: TChecklistItem[] };

export type TSchedule = { start_time: string | null; due_time: string | null; estimate_minutes: number | null };

export type TReminder = { id: string; user: string; remind_at: string; note: string; sent_at: string | null };

export type TTimeEntry = {
  id: string;
  issue: string;
  user: string;
  started_at: string;
  ended_at: string | null;
  duration_seconds: number;
  note: string;
};

export type TTimeInStatus = { state_id: string; name: string; color: string; seconds: number; current: boolean };

export type TCommentAssignment = {
  id: string;
  comment: string;
  issue: string;
  assignee: string;
  resolved_at: string | null;
  resolved_by: string | null;
};

export type TRecurrence = {
  id?: string;
  frequency: "daily" | "weekly" | "monthly" | "yearly";
  interval: number;
  weekdays: number[];
  trigger: "on_complete" | "on_schedule";
  next_run: string | null;
  is_active: boolean;
  ends_at: string | null;
};

export type TTemplate = { id: string; name: string; description: string; data: Record<string, unknown> };

export type TAutomation = {
  id: string;
  name: string;
  is_active: boolean;
  trigger: Record<string, unknown>;
  conditions: Record<string, unknown>[];
  actions: Record<string, unknown>[];
  run_count: number;
  last_run_at: string | null;
};

export type TAutomationRun = { id: string; issue: string | null; status: string; message: string; created_at: string };

export type TForm = {
  id: string;
  name: string;
  description: string;
  token: string;
  is_active: boolean;
  config: Record<string, unknown>;
  submissions: number;
};

export type TInboxItem = {
  comment_id: string;
  motivo: "mencao" | "atribuido" | "resposta";
  created_at: string;
  texto: string;
  autor_id: string | null;
  autor: string;
  autor_avatar: string;
  issue_id: string;
  issue_nome: string;
  issue_ident: string;
  project_id: string;
  etapa: string;
  etapa_cor: string;
};

export type TInbox = {
  responder: TInboxItem[];
  respostas: TInboxItem[];
  feitos: TInboxItem[];
  contagem: { responder: number; respostas: number };
};
