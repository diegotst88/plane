# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

# Python imports
import hashlib
import re
import uuid

# Django imports
from django.conf import settings
from django.db import IntegrityError, transaction
from django.db.models import Count, F, OuterRef, Q, Subquery
from django.db.models.functions import Coalesce
from django.http import HttpResponseRedirect
from django.utils import timezone
from django.utils.dateparse import parse_datetime

# Third party imports
from rest_framework import status
from rest_framework.response import Response

# Module imports
from plane.app.permissions import ROLE, allow_permission, visible_issue_q
from plane.app.views.base import BaseAPIView
from plane.db.models import (
    ChatConversation,
    ChatMember,
    ChatMessage,
    ChatReaction,
    FileAsset,
    Issue,
    IssueAssignee,
    Workspace,
    WorkspaceMember,
)
from plane.settings.storage import S3Storage
from plane.utils.issue_search import search_issues
from plane.utils.path_validator import sanitize_filename

ALL_ROLES = [ROLE.ADMIN, ROLE.MEMBER, ROLE.GUEST]
DEFAULT_CHANNEL_KEY = "geral"
DEFAULT_CHANNEL_NAME = "Equipe"
PAGE_SIZE = 50
MAX_TEXT = 5000
MAX_FILES = 10
MAX_AUDIO_SECONDS = 24 * 60 * 60
# O gravador do navegador produz webm (Chrome, Edge, Firefox) ou mp4 (Safari)
FILE_TYPES = frozenset([*settings.ATTACHMENT_MIME_TYPES, "audio/webm", "audio/mp4"])
UUID_RE = r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"
MENTION_RE = re.compile(rf"<@({UUID_RE})>")
ISSUE_RE = re.compile(rf"<#({UUID_RE})>")
# Tarefas usadas pela agenda só para guardar configuração
INTERNAL_ISSUE_PREFIX = "Config agenda"


def bad_request(message):
    return Response({"error": message}, status=status.HTTP_400_BAD_REQUEST)


def not_found():
    return Response({"error": "Conversa ou mensagem não encontrada."}, status=status.HTTP_404_NOT_FOUND)


def forbidden():
    return Response({"error": "Você não tem permissão para isso."}, status=status.HTTP_403_FORBIDDEN)


def file_kind(file_type):
    if file_type in settings.INLINE_SAFE_MIME_TYPES:
        return "image"
    return "audio" if file_type.startswith("audio/") else "file"


def serialize_issues(issues):
    issues = list(
        issues.values(
            "id",
            "name",
            "sequence_id",
            "priority",
            "target_date",
            "project_id",
            "project__identifier",
            "state__name",
            "state__group",
            "state__color",
        )
    )
    assignees = {}
    for issue_id, user_id in IssueAssignee.objects.filter(issue_id__in=[i["id"] for i in issues]).values_list(
        "issue_id", "assignee_id"
    ):
        assignees.setdefault(issue_id, []).append(str(user_id))
    return [
        {
            "id": str(i["id"]),
            "name": i["name"],
            "identifier": f"{i['project__identifier']}-{i['sequence_id']}",
            "priority": i["priority"],
            "target_date": i["target_date"],
            "project_id": str(i["project_id"]),
            "state_name": i["state__name"],
            "state_group": i["state__group"],
            "state_color": i["state__color"],
            "assignee_ids": assignees.get(i["id"], []),
        }
        for i in issues
    ]


class ChatBaseEndpoint(BaseAPIView):
    def workspace_member(self, slug):
        return WorkspaceMember.objects.get(workspace__slug=slug, member=self.request.user, is_active=True)

    def conversations(self, slug):
        """Conversas que a pessoa pode ver: as dela e, para quem não é convidado, os canais abertos."""
        visible = Q(
            pk__in=ChatMember.objects.filter(member=self.request.user).values("conversation_id"),
        )
        if self.workspace_member(slug).role > ROLE.GUEST.value:
            visible |= Q(type=ChatConversation.CHANNEL, is_private=False)
        return ChatConversation.objects.filter(visible, workspace__slug=slug)

    def conversation(self, slug, conversation_id):
        return self.conversations(slug).filter(pk=conversation_id).first()

    def participants(self, conversation):
        """Ids de quem participa. Num canal aberto, todos os membros do workspace."""
        active = WorkspaceMember.objects.filter(
            workspace_id=conversation.workspace_id, is_active=True, member__is_bot=False
        )
        ids = {
            str(i)
            for i in ChatMember.objects.filter(
                conversation=conversation, member_id__in=active.values("member_id")
            ).values_list("member_id", flat=True)
        }
        if conversation.type == ChatConversation.CHANNEL and not conversation.is_private:
            ids |= {str(i) for i in active.filter(role__gt=ROLE.GUEST.value).values_list("member_id", flat=True)}
        return ids

    def valid_member_ids(self, slug, raw_ids):
        """Ids que são membros ativos do workspace, ou None se algum não for."""
        if not isinstance(raw_ids, list):
            return None
        try:
            ids = {str(uuid.UUID(str(i))) for i in raw_ids}
        except ValueError:
            return None
        found = WorkspaceMember.objects.filter(
            workspace__slug=slug, member_id__in=ids, is_active=True, member__is_bot=False
        ).count()
        return ids if found == len(ids) else None

    def visible_issues(self, texts):
        """Cards das tarefas citadas nos textos, por id. Cada pessoa só recebe as que ela mesma pode abrir."""
        issue_ids = {i for text in texts for i in ISSUE_RE.findall(text)}
        if not issue_ids:
            return {}
        visible = Issue.objects.filter(
            visible_issue_q(self.request.user),
            pk__in=issue_ids,
            workspace__slug=self.kwargs["slug"],
            is_draft=False,
            project__deleted_at__isnull=True,
        ).values("id")
        return {i["id"]: i for i in serialize_issues(Issue.objects.filter(pk__in=visible))}

    def issues_in(self, text, issues):
        return [issues[i] for i in dict.fromkeys(ISSUE_RE.findall(text)) if i in issues]

    def attachments_of(self, messages):
        """Anexos por id de mensagem, na ordem em que foram enviados."""
        senders = {str(m.id): m for m in messages}
        found = {}
        for asset in FileAsset.objects.filter(
            entity_type=FileAsset.EntityTypeContext.CHAT_ATTACHMENT,
            entity_identifier__in=list(senders),
            is_uploaded=True,
        ):
            message = senders[asset.entity_identifier]
            if asset.created_by_id == message.sender_id and asset.attributes.get("conversation_id") == str(
                message.conversation_id
            ):
                found.setdefault(message.id, []).append(asset)
        return {
            message_id: [
                {
                    "id": str(a.id),
                    "name": a.attributes["name"],
                    "type": a.attributes["type"],
                    "kind": file_kind(a.attributes["type"]),
                    "size": int(a.size),
                    "duration": a.attributes.get("duration"),
                    "url": f"/api/workspaces/{self.kwargs['slug']}/chat/conversations/"
                    f"{a.attributes['conversation_id']}/files/{a.id}/",
                }
                for a in sorted(assets, key=lambda a: a.attributes.get("order", 0))
            ]
            for message_id, assets in found.items()
        }

    def serialize_messages(self, messages):
        issues = self.visible_issues([m.text for m in messages])
        quoted = [m.reply_to for m in messages if m.reply_to_id and m.reply_to.deleted_at is None]
        attachments = self.attachments_of([*messages, *quoted])

        reactions = {}
        for r in ChatReaction.objects.filter(message__in=messages):
            reactions.setdefault(r.message_id, {}).setdefault(r.emoji, []).append(str(r.actor_id))

        return [
            {
                "id": str(m.id),
                "sender_id": str(m.sender_id),
                "text": m.text,
                "created_at": m.created_at,
                "edited_at": m.edited_at,
                "reply_to": (
                    {
                        "id": str(m.reply_to_id),
                        "sender_id": str(m.reply_to.sender_id),
                        "text": m.reply_to.text[:300] if m.reply_to.deleted_at is None else None,
                        "attachment": next((a["kind"] for a in attachments.get(m.reply_to_id, [])), None),
                    }
                    if m.reply_to_id
                    else None
                ),
                "attachments": attachments.get(m.id, []),
                "issues": self.issues_in(m.text, issues),
                "reactions": [{"emoji": e, "user_ids": u} for e, u in reactions.get(m.id, {}).items()],
            }
            for m in messages
        ]

    def clean_text(self, raw, allow_empty=False):
        text = raw.strip() if isinstance(raw, str) else ""
        return text if (text or allow_empty) and len(text) <= MAX_TEXT else None

    def mentions_in(self, text, conversation):
        participants = self.participants(conversation)
        return [i for i in dict.fromkeys(MENTION_RE.findall(text)) if i in participants]


class ChatConversationsEndpoint(ChatBaseEndpoint):
    def ensure_memberships(self, slug):
        """Garante o canal da equipe e uma marca de leitura em cada canal aberto."""
        workspace_member = self.workspace_member(slug)
        if workspace_member.role <= ROLE.GUEST.value:
            return
        workspace_id = workspace_member.workspace_id
        if not ChatConversation.objects.filter(workspace_id=workspace_id, key=DEFAULT_CHANNEL_KEY).exists():
            ChatConversation.objects.bulk_create(
                [
                    ChatConversation(
                        workspace_id=workspace_id,
                        type=ChatConversation.CHANNEL,
                        name=DEFAULT_CHANNEL_NAME,
                        key=DEFAULT_CHANNEL_KEY,
                    )
                ],
                ignore_conflicts=True,
            )
        missing = ChatConversation.objects.filter(
            workspace_id=workspace_id, type=ChatConversation.CHANNEL, is_private=False
        ).exclude(pk__in=ChatMember.objects.filter(member=self.request.user).values("conversation_id"))
        ChatMember.objects.bulk_create(
            [
                ChatMember(
                    conversation=c,
                    member=self.request.user,
                    # Quem entrou depois não recebe o histórico inteiro como não lido
                    last_read_at=max(c.created_at, workspace_member.created_at),
                )
                for c in missing
            ],
            ignore_conflicts=True,
        )

    def serialize(self, slug, only=None):
        user = self.request.user
        unread = (
            ChatMessage.objects.filter(
                conversation_id=OuterRef("conversation_id"), created_at__gt=OuterRef("last_read_at")
            )
            .exclude(sender=user)
            .order_by()
            .values("conversation_id")
            .annotate(total=Count("id"))
            .values("total")
        )
        rows = ChatMember.objects.filter(member=user, conversation__in=self.conversations(slug)).annotate(
            unread=Coalesce(Subquery(unread), 0),
            unread_mentions=Coalesce(Subquery(unread.filter(mentions__contains=[str(user.id)])), 0),
            last_message_id=Subquery(
                ChatMessage.objects.filter(conversation_id=OuterRef("conversation_id"))
                .order_by("-created_at")
                .values("id")[:1]
            ),
        )
        if only:
            rows = rows.filter(conversation_id=only)
        rows = list(rows.select_related("conversation"))
        last_messages = ChatMessage.objects.in_bulk([r.last_message_id for r in rows if r.last_message_id])
        attachments = self.attachments_of(last_messages.values())
        members = {}
        for conversation_id, member_id in ChatMember.objects.filter(
            conversation_id__in=[r.conversation_id for r in rows]
        ).values_list("conversation_id", "member_id"):
            members.setdefault(conversation_id, []).append(str(member_id))

        result = []
        for row in rows:
            c = row.conversation
            last = last_messages.get(row.last_message_id)
            result.append(
                {
                    "id": str(c.id),
                    "type": c.type,
                    "name": c.name,
                    "is_private": c.is_private,
                    "is_default": c.key == DEFAULT_CHANNEL_KEY,
                    "created_by": str(c.created_by_id) if c.created_by_id else None,
                    "member_ids": members.get(c.id, []),
                    "unread_count": row.unread,
                    "mention_count": row.unread_mentions,
                    "last_message": (
                        {
                            "id": str(last.id),
                            "sender_id": str(last.sender_id),
                            "text": last.text[:300],
                            "attachment": next((a["kind"] for a in attachments.get(last.id, [])), None),
                            "created_at": last.created_at,
                        }
                        if last
                        else None
                    ),
                    "last_activity_at": last.created_at if last else c.created_at,
                }
            )
        result.sort(key=lambda c: c["last_activity_at"], reverse=True)
        return result

    @allow_permission(ALL_ROLES, level="WORKSPACE")
    def get(self, request, slug):
        self.ensure_memberships(slug)
        return Response(self.serialize(slug), status=status.HTTP_200_OK)

    @allow_permission(ALL_ROLES, level="WORKSPACE")
    def post(self, request, slug):
        workspace = Workspace.objects.get(slug=slug)
        ids = self.valid_member_ids(slug, request.data.get("member_ids", []))
        if ids is None:
            return bad_request("Alguma das pessoas escolhidas não faz parte da equipe.")
        ids.add(str(request.user.id))

        if request.data.get("type") == ChatConversation.DIRECT:
            if len(ids) < 2:
                return bad_request("Escolha com quem você quer conversar.")
            digest = hashlib.sha256(",".join(sorted(ids)).encode()).hexdigest()[:48]
            fields = {"type": ChatConversation.DIRECT, "is_private": True, "key": f"direta:{digest}"}
        else:
            if self.workspace_member(slug).role <= ROLE.GUEST.value:
                return forbidden()
            name = str(request.data.get("name") or "").strip().lstrip("#").strip()
            if not name or len(name) > 80:
                return bad_request("Dê um nome de até 80 letras para o canal.")
            fields = {
                "type": ChatConversation.CHANNEL,
                "name": name,
                "is_private": request.data.get("is_private") is True,
                "key": f"canal:{uuid.uuid4()}",
            }

        existing = ChatConversation.objects.filter(workspace=workspace, key=fields["key"]).first()
        if existing is None:
            try:
                with transaction.atomic():
                    existing = ChatConversation.objects.create(workspace=workspace, **fields)
                    ChatMember.objects.bulk_create(
                        [ChatMember(conversation=existing, member_id=i, last_read_at=existing.created_at) for i in ids]
                    )
            except IntegrityError:
                # As duas pessoas abriram a mesma conversa ao mesmo tempo
                existing = ChatConversation.objects.get(workspace=workspace, key=fields["key"])
        return Response(self.serialize(slug, only=existing.id)[0], status=status.HTTP_201_CREATED)


class ChatConversationDetailEndpoint(ChatConversationsEndpoint):
    def can_manage(self, slug, conversation):
        return (
            conversation.type == ChatConversation.CHANNEL
            and conversation.key != DEFAULT_CHANNEL_KEY
            and (
                conversation.created_by_id == self.request.user.id
                or self.workspace_member(slug).role == ROLE.ADMIN.value
            )
        )

    @allow_permission(ALL_ROLES, level="WORKSPACE")
    def patch(self, request, slug, conversation_id):
        """Acrescenta pessoas a um canal fechado."""
        conversation = self.conversation(slug, conversation_id)
        if conversation is None:
            return not_found()
        if not self.can_manage(slug, conversation):
            return forbidden()
        ids = self.valid_member_ids(slug, request.data.get("member_ids", []))
        if ids is None:
            return bad_request("Alguma das pessoas escolhidas não faz parte da equipe.")
        ChatMember.objects.bulk_create(
            [ChatMember(conversation=conversation, member_id=i, last_read_at=timezone.now()) for i in ids],
            ignore_conflicts=True,
        )
        return Response(self.serialize(slug, only=conversation.id)[0], status=status.HTTP_200_OK)

    @allow_permission(ALL_ROLES, level="WORKSPACE")
    def delete(self, request, slug, conversation_id):
        conversation = self.conversation(slug, conversation_id)
        if conversation is None:
            return not_found()
        if not self.can_manage(slug, conversation):
            return forbidden()
        conversation.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class ChatReadEndpoint(ChatBaseEndpoint):
    @allow_permission(ALL_ROLES, level="WORKSPACE")
    def post(self, request, slug, conversation_id):
        """Marca como lido até a última mensagem que a pessoa viu, sem engolir as que chegaram depois."""
        conversation = self.conversation(slug, conversation_id)
        message = (
            ChatMessage.objects.filter(conversation=conversation, pk=request.data.get("message_id")).first()
            if conversation
            else None
        )
        if message is None:
            return not_found()
        ChatMember.objects.filter(
            conversation=conversation, member=request.user, last_read_at__lt=message.created_at
        ).update(last_read_at=message.created_at)
        return Response(status=status.HTTP_204_NO_CONTENT)


class ChatMessagesEndpoint(ChatBaseEndpoint):
    def uploaded_files(self, conversation, raw_ids):
        """Anexos que a própria pessoa subiu nesta conversa e ainda não enviou, ou None se algum não servir."""
        if not isinstance(raw_ids, list) or len(raw_ids) > MAX_FILES:
            return None
        try:
            ids = list(dict.fromkeys(uuid.UUID(str(i)) for i in raw_ids))
        except ValueError:
            return None
        if not ids:
            return []
        assets = FileAsset.objects.filter(
            entity_type=FileAsset.EntityTypeContext.CHAT_ATTACHMENT,
            entity_identifier__isnull=True,
            attributes__conversation_id=str(conversation.id),
            created_by=self.request.user,
        ).in_bulk(ids)
        if len(assets) != len(ids):
            return None
        storage = S3Storage()
        for asset in assets.values():
            stored = storage.get_object_metadata(asset.asset.name)
            if stored is None:
                return None
            asset.size = stored["ContentLength"]
        return [assets[i] for i in ids]

    @allow_permission(ALL_ROLES, level="WORKSPACE")
    def get(self, request, slug, conversation_id):
        conversation = self.conversation(slug, conversation_id)
        if conversation is None:
            return not_found()
        messages = ChatMessage.objects.filter(conversation=conversation).select_related("reply_to")
        before = request.query_params.get("before")
        if before:
            moment = parse_datetime(before)
            if moment is None:
                return bad_request("Data inválida.")
            messages = messages.filter(created_at__lt=moment)
        page = list(messages.order_by("-created_at")[: PAGE_SIZE + 1])
        return Response(
            {
                "messages": self.serialize_messages(page[:PAGE_SIZE][::-1]),
                "has_more": len(page) > PAGE_SIZE,
            },
            status=status.HTTP_200_OK,
        )

    @allow_permission(ALL_ROLES, level="WORKSPACE")
    def post(self, request, slug, conversation_id):
        conversation = self.conversation(slug, conversation_id)
        if conversation is None:
            return not_found()
        files = self.uploaded_files(conversation, request.data.get("file_ids", []))
        if files is None:
            return bad_request("Algum dos anexos não chegou inteiro. Tente enviar de novo.")
        text = self.clean_text(request.data.get("text"), allow_empty=bool(files))
        if text is None:
            return bad_request(f"A mensagem precisa ter de 1 a {MAX_TEXT} letras.")
        reply_to = None
        if request.data.get("reply_to"):
            reply_to = ChatMessage.objects.filter(conversation=conversation, pk=request.data["reply_to"]).first()
            if reply_to is None:
                return not_found()
        with transaction.atomic():
            message = ChatMessage.objects.create(
                conversation=conversation,
                sender=request.user,
                text=text,
                mentions=self.mentions_in(text, conversation),
                reply_to=reply_to,
            )
            for order, file in enumerate(files):
                file.entity_identifier = str(message.id)
                file.is_uploaded = True
                file.attributes["order"] = order
                file.save()
        return Response(self.serialize_messages([message])[0], status=status.HTTP_201_CREATED)


class ChatMessageDetailEndpoint(ChatBaseEndpoint):
    def own_message(self, slug, conversation_id, message_id):
        conversation = self.conversation(slug, conversation_id)
        if conversation is None:
            return None
        return (
            ChatMessage.objects.select_related("reply_to", "conversation")
            .filter(conversation=conversation, pk=message_id, sender=self.request.user)
            .first()
        )

    @allow_permission(ALL_ROLES, level="WORKSPACE")
    def patch(self, request, slug, conversation_id, message_id):
        message = self.own_message(slug, conversation_id, message_id)
        if message is None:
            return not_found()
        text = self.clean_text(request.data.get("text"), allow_empty=bool(self.attachments_of([message])))
        if text is None:
            return bad_request(f"A mensagem precisa ter de 1 a {MAX_TEXT} letras.")
        message.text = text
        message.mentions = self.mentions_in(text, message.conversation)
        message.edited_at = timezone.now()
        message.save()
        return Response(self.serialize_messages([message])[0], status=status.HTTP_200_OK)

    @allow_permission(ALL_ROLES, level="WORKSPACE")
    def delete(self, request, slug, conversation_id, message_id):
        message = self.own_message(slug, conversation_id, message_id)
        if message is None:
            return not_found()
        FileAsset.objects.filter(
            entity_type=FileAsset.EntityTypeContext.CHAT_ATTACHMENT, entity_identifier=str(message.id)
        ).update(is_deleted=True, deleted_at=timezone.now())
        message.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class ChatReactionEndpoint(ChatBaseEndpoint):
    @allow_permission(ALL_ROLES, level="WORKSPACE")
    def post(self, request, slug, conversation_id, message_id):
        """Liga ou desliga a reação da pessoa na mensagem."""
        conversation = self.conversation(slug, conversation_id)
        message = (
            ChatMessage.objects.select_related("reply_to").filter(conversation=conversation, pk=message_id).first()
            if conversation
            else None
        )
        if message is None:
            return not_found()
        emoji = request.data.get("emoji")
        if not isinstance(emoji, str) or not 0 < len(emoji) <= 16:
            return bad_request("Reação inválida.")
        mine = ChatReaction.objects.filter(message=message, actor=request.user, emoji=emoji)
        if mine.exists():
            mine.delete()
        else:
            ChatReaction.objects.bulk_create(
                [ChatReaction(message=message, actor=request.user, emoji=emoji)], ignore_conflicts=True
            )
        return Response(self.serialize_messages([message])[0], status=status.HTTP_200_OK)


class ChatFilesEndpoint(ChatBaseEndpoint):
    @allow_permission(ALL_ROLES, level="WORKSPACE")
    def post(self, request, slug, conversation_id):
        """Prepara o envio de um arquivo. Ele só aparece na conversa quando a mensagem é enviada."""
        conversation = self.conversation(slug, conversation_id)
        if conversation is None:
            return not_found()
        name = sanitize_filename(request.data.get("name"))
        size = request.data.get("size")
        file_type = str(request.data.get("type") or "application/octet-stream").split(";")[0].strip().lower()
        duration = request.data.get("duration")
        if not name or not isinstance(size, int) or size <= 0:
            return bad_request("O arquivo está vazio ou sem nome.")
        if size > settings.FILE_SIZE_LIMIT:
            return bad_request(f"O arquivo passa do limite de {settings.FILE_SIZE_LIMIT // (1024 * 1024)} MB.")
        if file_type not in FILE_TYPES:
            return bad_request("Esse tipo de arquivo não é aceito no chat.")
        if not isinstance(duration, (int, float)) or not 0 < duration <= MAX_AUDIO_SECONDS:
            duration = None

        # O nome fica no fim da chave e o banco aceita até 800 letras
        key = f"{conversation.workspace_id}/{uuid.uuid4().hex}-{name[-150:]}"
        asset = FileAsset.objects.create(
            attributes={
                "name": name[-255:],
                "type": file_type,
                "size": size,
                "duration": duration,
                "conversation_id": str(conversation.id),
            },
            asset=key,
            size=size,
            workspace_id=conversation.workspace_id,
            created_by=request.user,
            entity_type=FileAsset.EntityTypeContext.CHAT_ATTACHMENT,
        )
        upload = S3Storage(request=request).generate_presigned_post(
            object_name=key, file_type=file_type, file_size=size
        )
        return Response({"id": str(asset.id), "upload_data": upload}, status=status.HTTP_201_CREATED)


class ChatFileEndpoint(ChatBaseEndpoint):
    @allow_permission(ALL_ROLES, level="WORKSPACE")
    def get(self, request, slug, conversation_id, file_id):
        """Abre o arquivo para quem participa da conversa, por um endereço que vence."""
        conversation = self.conversation(slug, conversation_id)
        asset = (
            FileAsset.objects.filter(
                pk=file_id,
                entity_type=FileAsset.EntityTypeContext.CHAT_ATTACHMENT,
                attributes__conversation_id=str(conversation.id),
                is_uploaded=True,
            ).first()
            if conversation
            else None
        )
        if (
            asset is None
            or not ChatMessage.objects.filter(conversation=conversation, pk=asset.entity_identifier).exists()
        ):
            return not_found()
        download = request.query_params.get("download") == "1"
        url = S3Storage(request=request).generate_presigned_url(
            object_name=asset.asset.name,
            disposition="attachment" if download else "inline",
            filename=asset.attributes["name"],
            content_type=asset.attributes["type"],
        )
        return HttpResponseRedirect(url)


class ChatIssueSearchEndpoint(ChatBaseEndpoint):
    @allow_permission(ALL_ROLES, level="WORKSPACE")
    def get(self, request, slug):
        """Tarefas para o @@: só as que a pessoa pode abrir, das mais recentes para as antigas."""
        query = request.query_params.get("search", "").strip()
        issues = Issue.issue_objects.filter(visible_issue_q(request.user), workspace__slug=slug).exclude(
            name__startswith=INTERNAL_ISSUE_PREFIX
        )
        if query:
            by_identifier = re.fullmatch(r"([^\s-]+)-(\d{1,9})", query)
            if by_identifier:
                # "OS-12" é um número de tarefa, mas "NR-12" é parte do título
                issues = issues.filter(
                    Q(project__identifier__iexact=by_identifier[1], sequence_id=int(by_identifier[2]))
                    | Q(name__icontains=query)
                )
            else:
                issues = search_issues(query, issues)
        found = Issue.objects.filter(pk__in=issues.order_by().values("id"))
        return Response(serialize_issues(found.order_by(F("updated_at").desc())[:8]), status=status.HTTP_200_OK)
