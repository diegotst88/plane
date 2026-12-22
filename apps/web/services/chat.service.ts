/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { API_BASE_URL } from "@plane/constants";
import { generateFileUploadPayload, getFileMetaDataForUpload } from "@plane/services";
import type { TFileSignedURLResponse, TIssuePriorities, TStateGroups } from "@plane/types";
// services
import { APIService } from "@/services/api.service";
import { FileUploadService } from "@/services/file-upload.service";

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

export type TAttachmentKind = "image" | "audio" | "file";

export type TChatAttachment = {
  id: string;
  name: string;
  type: string;
  kind: TAttachmentKind;
  size: number;
  /** Em segundos, só nos áudios gravados no chat. */
  duration: number | null;
  url: string;
};

export type TChatMessage = {
  id: string;
  sender_id: string;
  text: string;
  created_at: string;
  edited_at: string | null;
  reply_to: { id: string; sender_id: string; text: string | null; attachment: TAttachmentKind | null } | null;
  attachments: TChatAttachment[];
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
  last_message: {
    id: string;
    sender_id: string;
    text: string;
    attachment: TAttachmentKind | null;
    created_at: string;
  } | null;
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

  sendMessage = (slug: string, id: string, data: { text: string; reply_to?: string; file_ids: string[] }) =>
    this.send<TChatMessage>(this.post(this.url(slug, `conversations/${id}/messages/`), data));

  /** Sobe um arquivo para a conversa e devolve o id que vai na mensagem. */
  uploadFile = async (
    slug: string,
    id: string,
    file: File,
    duration: number | undefined,
    onProgress: (bytes: number) => void
  ) => {
    const meta = await getFileMetaDataForUpload(file);
    // webm e mp4 servem para vídeo e áudio: quem gravou só a voz já sabe qual é
    const type = file.type.startsWith("audio/") ? file.type : meta.type;
    const prepared = await this.send<{ id: string; upload_data: TFileSignedURLResponse["upload_data"] }>(
      this.post(this.url(slug, `conversations/${id}/files/`), { ...meta, type, duration })
    );
    // um por arquivo, porque cada serviço só acompanha um envio
    await new FileUploadService().uploadFile(
      prepared.upload_data.url,
      generateFileUploadPayload({ ...prepared, asset_id: prepared.id, asset_url: "" }, file),
      (event) => onProgress(event.loaded)
    );
    return prepared.id;
  };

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
