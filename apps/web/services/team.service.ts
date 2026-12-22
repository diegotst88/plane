/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { API_BASE_URL } from "@plane/constants";
// services
import { APIService } from "@/services/api.service";
import type { TChatIssue, TReaction } from "@/services/chat.service";

export type TTeamPoll = {
  multiple: boolean;
  closes_at: string | null;
  closed: boolean;
  options: { id: string; text: string; voter_ids: string[] }[];
};

export type TTeamPost = {
  id: string;
  author_id: string;
  text: string;
  created_at: string;
  edited_at: string | null;
  is_pinned: boolean;
  issues: TChatIssue[];
  images: { id: string; url: string }[];
  reactions: TReaction[];
  comment_count: number;
  poll: TTeamPoll | null;
};

export type TTeamComment = {
  id: string;
  author_id: string;
  text: string;
  created_at: string;
  issues: TChatIssue[];
};

export type TNewPost = {
  text: string;
  image_ids: string[];
  poll?: { options: string[]; multiple: boolean; closes_at: string | null };
};

export type TTeamNews = {
  id: string;
  kind: "post" | "comment";
  post_id: string;
  author_id: string;
  text: string;
  mentions_me: boolean;
  created_at: string;
};

export type TTimeOff = { id: string; start_date: string; end_date: string; note: string };

/** Tarefa em que a pessoa está agora: pelo cronômetro ligado ou pela última ação. */
export type TDoingNow = { issue: TChatIssue; since: string; timer: boolean };

type TPersonBase = {
  user_id: string;
  role: number;
  title: string;
  manager_id: string | null;
  teams: string[];
  online: boolean;
  online_at: string | null;
  time_off: TTimeOff | null;
  now: TDoingNow | null;
};

export type TTeamPersonRow = TPersonBase & {
  open_count: number;
  doing_count: number;
  overdue_count: number;
  done_count: number;
};

export type TTaskGroup = "overdue" | "doing" | "todo" | "done";

type TIssueRef = { issue_id: string; project_id: string; issue_name: string; issue_identifier: string };
export type TPersonActivity = TIssueRef & {
  id: string;
  verb: string;
  field: string | null;
  new_value: string;
  created_at: string;
};
export type TPersonComment = TIssueRef & { id: string; author_id: string; text: string; created_at: string };

export type TTeamPerson = TPersonBase & {
  email: string | null;
  can_edit: boolean;
  can_manage: boolean;
  can_manage_teams: boolean;
  upcoming_time_off: TTimeOff[];
  tasks: Record<TTaskGroup, { count: number; items: TChatIssue[] }>;
  priorities: TChatIssue[];
  focus: { items: { issue: TChatIssue; percent: number }[]; others_count: number };
  activity: TPersonActivity[];
  comments_to_answer: TPersonComment[];
  comments_written: TPersonComment[];
};

export type TPersonChanges = Partial<{
  title: string;
  manager_id: string | null;
  teams: string[];
  priority_ids: string[];
}>;

// Dia no computador de quem está olhando. O servidor pode já ter virado o dia
const today = () => new Date().toLocaleDateString("en-CA");

class TeamService extends APIService {
  constructor() {
    super(API_BASE_URL);
  }

  private async send<T>(request: Promise<{ data: T }>): Promise<T> {
    try {
      return (await request).data;
    } catch (error) {
      throw (error as { response?: { data?: unknown } })?.response?.data ?? error;
    }
  }

  private url = (slug: string, path: string) => `/api/workspaces/${slug}/team-feed/${path}`;

  news = (slug: string) => this.send<TTeamNews[]>(this.get(this.url(slug, "news/")));

  markSeen = (slug: string, seen_at: string) => this.send<void>(this.post(this.url(slug, "news/"), { seen_at }));

  posts = (slug: string, limit: number) =>
    this.send<{ posts: TTeamPost[]; has_more: boolean }>(this.get(this.url(slug, "posts/"), { params: { limit } }));

  publish = (slug: string, data: TNewPost) => this.send<TTeamPost>(this.post(this.url(slug, "posts/"), data));

  updatePost = (slug: string, id: string, data: { text?: string; is_pinned?: boolean; close_poll?: true }) =>
    this.send<TTeamPost>(this.patch(this.url(slug, `posts/${id}/`), data));

  deletePost = (slug: string, id: string) => this.send<void>(this.delete(this.url(slug, `posts/${id}/`)));

  vote = (slug: string, id: string, option_id: string) =>
    this.send<TTeamPost>(this.post(this.url(slug, `posts/${id}/vote/`), { option_id }));

  react = (slug: string, id: string, emoji: string) =>
    this.send<TTeamPost>(this.post(this.url(slug, `posts/${id}/reactions/`), { emoji }));

  comments = (slug: string, id: string) => this.send<TTeamComment[]>(this.get(this.url(slug, `posts/${id}/comments/`)));

  addComment = (slug: string, id: string, text: string) =>
    this.send<TTeamComment>(this.post(this.url(slug, `posts/${id}/comments/`), { text }));

  deleteComment = (slug: string, id: string, commentId: string) =>
    this.send<void>(this.delete(this.url(slug, `posts/${id}/comments/${commentId}/`)));

  people = (slug: string) =>
    this.send<TTeamPersonRow[]>(this.get(this.url(slug, "people/"), { params: { today: today() } }));

  person = (slug: string, userId: string) =>
    this.send<TTeamPerson>(this.get(this.url(slug, `people/${userId}/`), { params: { today: today() } }));

  updatePerson = (slug: string, userId: string, data: TPersonChanges) =>
    this.send<TTeamPerson>(this.patch(this.url(slug, `people/${userId}/`), data, { params: { today: today() } }));

  addTimeOff = (slug: string, userId: string, data: Omit<TTimeOff, "id">) =>
    this.send<TTimeOff>(this.post(this.url(slug, `people/${userId}/time-off/`), data));

  deleteTimeOff = (slug: string, userId: string, id: string) =>
    this.send<void>(this.delete(this.url(slug, `people/${userId}/time-off/${id}/`)));
}

export const teamService = new TeamService();
