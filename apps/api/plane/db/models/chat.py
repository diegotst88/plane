# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

# Django imports
from django.conf import settings
from django.db import models
from django.db.models import Q

# Module imports
from .base import BaseModel


class ChatConversation(BaseModel):
    """Canal da equipe ou conversa direta entre duas ou mais pessoas."""

    CHANNEL = "channel"
    DIRECT = "direct"

    workspace = models.ForeignKey("db.Workspace", on_delete=models.CASCADE, related_name="chat_conversations")
    type = models.CharField(max_length=10, choices=((CHANNEL, "Channel"), (DIRECT, "Direct")))
    name = models.CharField(max_length=80, blank=True, default="")
    is_private = models.BooleanField(default=False)
    # Identifica o canal padrão e o grupo exato de pessoas de uma conversa direta, para não haver duplicadas
    key = models.CharField(max_length=64)

    class Meta:
        verbose_name = "Chat Conversation"
        verbose_name_plural = "Chat Conversations"
        db_table = "chat_conversations"
        ordering = ("-created_at",)
        constraints = [
            models.UniqueConstraint(
                fields=["workspace", "key"],
                condition=Q(deleted_at__isnull=True),
                name="chat_conversation_unique_workspace_key",
            )
        ]


class ChatMember(BaseModel):
    """Participante de uma conversa e até onde ele já leu."""

    conversation = models.ForeignKey(ChatConversation, on_delete=models.CASCADE, related_name="members")
    member = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="chat_memberships")
    last_read_at = models.DateTimeField()

    class Meta:
        verbose_name = "Chat Member"
        verbose_name_plural = "Chat Members"
        db_table = "chat_members"
        ordering = ("created_at",)
        constraints = [
            models.UniqueConstraint(
                fields=["conversation", "member"],
                condition=Q(deleted_at__isnull=True),
                name="chat_member_unique_conversation_member",
            )
        ]


class ChatMessage(BaseModel):
    """Mensagem em texto puro. Pessoas são gravadas como <@uuid> e tarefas como <#uuid>."""

    conversation = models.ForeignKey(ChatConversation, on_delete=models.CASCADE, related_name="messages")
    sender = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="chat_messages")
    text = models.TextField()
    mentions = models.JSONField(default=list)
    reply_to = models.ForeignKey("self", on_delete=models.SET_NULL, null=True, blank=True, related_name="replies")
    edited_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        verbose_name = "Chat Message"
        verbose_name_plural = "Chat Messages"
        db_table = "chat_messages"
        ordering = ("-created_at",)
        indexes = [models.Index(fields=["conversation", "-created_at"], name="chat_msg_conv_created_idx")]


class ChatReaction(BaseModel):
    message = models.ForeignKey(ChatMessage, on_delete=models.CASCADE, related_name="reactions")
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="chat_reactions")
    emoji = models.CharField(max_length=16)

    class Meta:
        verbose_name = "Chat Reaction"
        verbose_name_plural = "Chat Reactions"
        db_table = "chat_reactions"
        ordering = ("created_at",)
        constraints = [
            models.UniqueConstraint(
                fields=["message", "actor", "emoji"],
                condition=Q(deleted_at__isnull=True),
                name="chat_reaction_unique_message_actor_emoji",
            )
        ]
