/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useCallback } from "react";
import useSWR from "swr";
// hooks
import { useMember } from "@/hooks/store/use-member";
import { useUser } from "@/hooks/store/user";
// services
import type { TAttachmentKind, TChatConversation } from "@/services/chat.service";
import { chatService } from "@/services/chat.service";

const CONVERSATIONS_INTERVAL = 6000;

// Continua consultando com a aba em segundo plano, senão o aviso não chega a quem está em outra janela
export const useChatConversations = (workspaceSlug: string | undefined) =>
  useSWR(
    workspaceSlug ? `CHAT_CONVERSATIONS_${workspaceSlug}` : null,
    workspaceSlug ? () => chatService.conversations(workspaceSlug) : null,
    {
      refreshInterval: CONVERSATIONS_INTERVAL,
      refreshWhenHidden: true,
      dedupingInterval: 1000,
      shouldRetryOnError: true,
    }
  );

export const useChatNames = () => {
  const { getUserDetails } = useMember();
  const { data: me } = useUser();

  const personName = (userId: string) => {
    const user = getUserDetails(userId);
    const fullName = `${user?.first_name ?? ""} ${user?.last_name ?? ""}`.trim();
    return fullName || user?.display_name || "Ex-colaborador";
  };

  const conversationName = (c: TChatConversation) => {
    if (c.type === "channel") return c.name;
    return c.member_ids
      .filter((id) => id !== me?.id)
      .map(personName)
      .join(", ");
  };

  return { me, personName, conversationName };
};

// ---------- texto das mensagens ----------
// No servidor, pessoas são <@uuid> e tarefas são <#uuid>. Na caixa de texto aparecem como @Nome e @@OS-12.
const TOKEN = /<([@#])([0-9a-f-]{36})>/g;
const LINK = /(https?:\/\/[^\s<]+[^\s<.,;:!?)\]}'"])/g;

export type TTextPart = { kind: "text" | "link"; value: string } | { kind: "person" | "issue"; value: string };

export const splitText = (text: string): TTextPart[] => {
  const parts: TTextPart[] = [];
  const pushPlain = (plain: string) =>
    plain.split(LINK).forEach((value, i) => {
      if (value) parts.push({ kind: i % 2 ? "link" : "text", value });
    });
  let last = 0;
  for (const m of text.matchAll(TOKEN)) {
    pushPlain(text.slice(last, m.index));
    parts.push({ kind: m[1] === "@" ? "person" : "issue", value: m[2] });
    last = m.index + m[0].length;
  }
  pushPlain(text.slice(last));
  return parts;
};

/** Rótulo visível na caixa de texto → token gravado no servidor. */
export type TLabels = Record<string, string>;

export const encodeText = (visible: string, labels: TLabels) => {
  const known = Object.keys(labels)
    .filter((label) => visible.includes(label))
    .toSorted((a, b) => b.length - a.length)
    .map((label) => label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (!known.length) return visible.trim();
  return visible.replace(new RegExp(`(${known.join("|")})(?![\\p{L}\\p{N}])`, "gu"), (label) => labels[label]).trim();
};

export const usePlainText = () => {
  const { personName } = useChatNames();
  return (text: string) =>
    splitText(text)
      .map((p) => (p.kind === "person" ? `@${personName(p.value)}` : p.kind === "issue" ? "📋 tarefa" : p.value))
      .join("");
};

const ATTACHMENT_LABEL: Record<TAttachmentKind, string> = { image: "📷 Foto", audio: "🎤 Áudio", file: "📎 Arquivo" };

/** Uma linha que resume a mensagem: o texto ou, se não houver, o tipo do anexo. */
export const useSummary = () => {
  const plainText = usePlainText();
  return (text: string, attachment?: TAttachmentKind | null) =>
    plainText(text) || (attachment ? ATTACHMENT_LABEL[attachment] : "");
};

// ---------- datas ----------
/** Segundos como 1:05 */
export const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

export const timeOf = (iso: string) =>
  new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });

export const dayLabel = (iso: string) => {
  const date = new Date(iso);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return "Hoje";
  if (date.toDateString() === yesterday.toDateString()) return "Ontem";
  return date.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" });
};

export const shortWhen = (iso: string) => {
  const date = new Date(iso);
  return date.toDateString() === new Date().toDateString()
    ? timeOf(iso)
    : date.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
};

export const errorMessage = (error: unknown) =>
  (error as { error?: string } | undefined)?.error ?? "Confira sua conexão e tente de novo.";

export const useAutoFocus = <T extends HTMLElement>() => useCallback((el: T | null) => el?.focus(), []);
