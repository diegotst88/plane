# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

from django.urls import path

from plane.app.views.chat.base import (
    ChatConversationDetailEndpoint,
    ChatConversationsEndpoint,
    ChatFileEndpoint,
    ChatFilesEndpoint,
    ChatIssueSearchEndpoint,
    ChatMessageDetailEndpoint,
    ChatMessagesEndpoint,
    ChatReactionEndpoint,
    ChatReadEndpoint,
)

BASE = "workspaces/<str:slug>/chat"
CONVERSATION = f"{BASE}/conversations/<uuid:conversation_id>"

urlpatterns = [
    path(f"{BASE}/issues/", ChatIssueSearchEndpoint.as_view(), name="chat-issues"),
    path(f"{BASE}/conversations/", ChatConversationsEndpoint.as_view(), name="chat-conversations"),
    path(f"{CONVERSATION}/", ChatConversationDetailEndpoint.as_view(), name="chat-conversation"),
    path(f"{CONVERSATION}/read/", ChatReadEndpoint.as_view(), name="chat-read"),
    path(f"{CONVERSATION}/files/", ChatFilesEndpoint.as_view(), name="chat-files"),
    path(f"{CONVERSATION}/files/<uuid:file_id>/", ChatFileEndpoint.as_view(), name="chat-file"),
    path(f"{CONVERSATION}/messages/", ChatMessagesEndpoint.as_view(), name="chat-messages"),
    path(
        f"{CONVERSATION}/messages/<uuid:message_id>/",
        ChatMessageDetailEndpoint.as_view(),
        name="chat-message",
    ),
    path(
        f"{CONVERSATION}/messages/<uuid:message_id>/reactions/",
        ChatReactionEndpoint.as_view(),
        name="chat-reaction",
    ),
]
