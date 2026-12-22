/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { API_BASE_URL } from "@plane/constants";
import type { TIssuePriorities, TStateGroups } from "@plane/types";
// services
import { APIService } from "@/services/api.service";

export type TChatIssue = {
  id: string;
  name: string;
  identifier: string;
  priority: TIssuePriorities;
  target_date: string | null;
  project_id: string;
  state_name: string | null;
  state_group: TStateGroups | null;
  state_color: string | null;
  assignee_ids: string[];
};

export type TReaction = { emoji: string; user_ids: string[] };

export type TChatMessage = {
  id: string;
  sender_id: string;
  text: string;
  created_at: string;
  edited_at: string | null;
  reply_to: { id: string; sender_id: string; text: string | null } | null;
  issues: TChatIssue[];
  reactions: TReaction[];
};

export type TChatConversation = {
  id: string;
  type: "channel" | "direct";
  name: string;
  is_private: boolean;
  is_default: boolean;
  created_by: string | null;
  member_ids: string[];
  unread_count: number;
  mention_count: number;
  last_message: { id: string; sender_id: string; text: string; created_at: string } | null;
  last_activity_at: string;
};

export type TNewConversation = {
  type: TChatConversation["type"];
  member_ids: string[];
  name?: string;
  is_private?: boolean;
};

class ChatService extends APIService {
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

  private url = (slug: string, path: string) => `/api/workspaces/${slug}/chat/${path}`;

  conversations = (slug: string) => this.send<TChatConversation[]>(this.get(this.url(slug, "conversations/")));

  createConversation = (slug: string, data: TNewConversation) =>
    this.send<TChatConversation>(this.post(this.url(slug, "conversations/"), data));

  addMembers = (slug: string, id: string, member_ids: string[]) =>
    this.send<TChatConversation>(this.patch(this.url(slug, `conversations/${id}/`), { member_ids }));

  deleteConversation = (slug: string, id: string) =>
    this.send<void>(this.delete(this.url(slug, `conversations/${id}/`)));

  messages = (slug: string, id: string, before?: string) =>
    this.send<{ messages: TChatMessage[]; has_more: boolean }>(
      this.get(this.url(slug, `conversations/${id}/messages/`), { params: before ? { before } : {} })
    );

  sendMessage = (slug: string, id: string, text: string, reply_to?: string) =>
    this.send<TChatMessage>(this.post(this.url(slug, `conversations/${id}/messages/`), { text, reply_to }));

  editMessage = (slug: string, id: string, messageId: string, text: string) =>
    this.send<TChatMessage>(this.patch(this.url(slug, `conversations/${id}/messages/${messageId}/`), { text }));

  deleteMessage = (slug: string, id: string, messageId: string) =>
    this.send<void>(this.delete(this.url(slug, `conversations/${id}/messages/${messageId}/`)));

  react = (slug: string, id: string, messageId: string, emoji: string) =>
    this.send<TChatMessage>(
      this.post(this.url(slug, `conversations/${id}/messages/${messageId}/reactions/`), { emoji })
    );

  markRead = (slug: string, id: string, message_id: string) =>
    this.send<void>(this.post(this.url(slug, `conversations/${id}/read/`), { message_id }));

  searchIssues = (slug: string, search: string) =>
    this.send<TChatIssue[]>(this.get(this.url(slug, "issues/"), { params: { search } }));
}

export const chatService = new ChatService();
