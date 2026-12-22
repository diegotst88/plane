# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

# Python imports
import uuid
from datetime import timedelta

# Django imports
from django.db import transaction
from django.db.models import Count, Q
from django.utils import timezone
from django.utils.dateparse import parse_datetime

# Third party imports
from rest_framework import status
from rest_framework.response import Response

# Module imports
from plane.app.permissions import ROLE, allow_permission
from plane.app.views.chat.base import MAX_TEXT, MENTION_RE, ChatBaseEndpoint, bad_request, forbidden
from plane.db.models import (
    FileAsset,
    TeamPost,
    TeamPostComment,
    TeamPostOption,
    TeamPostReaction,
    TeamPostVote,
    TeamProfile,
    Workspace,
    WorkspaceMember,
)

# O mural é interno: convidados (clientes, por exemplo) não veem
TEAM_ROLES = [ROLE.ADMIN, ROLE.MEMBER]
DEFAULT_LIMIT = 20
MAX_LIMIT = 200
MAX_IMAGES = 6
MAX_OPTIONS = 10
MAX_OPTION_TEXT = 120
MAX_NEWS = 50
ONLINE_REFRESH = timedelta(minutes=1)


def not_found():
    return Response({"error": "Este post não existe mais."}, status=status.HTTP_404_NOT_FOUND)


def post_closed(post):
    return post.poll_closes_at is not None and post.poll_closes_at <= timezone.now()


class TeamFeedBaseEndpoint(ChatBaseEndpoint):
    def posts(self, slug):
        return TeamPost.objects.filter(workspace__slug=slug)

    def profile(self, workspace_member):
        # Quem nunca abriu o mural começa a contar da entrada na equipe
        return TeamProfile.objects.get_or_create(
            workspace_id=workspace_member.workspace_id,
            member_id=workspace_member.member_id,
            defaults={"feed_seen_at": workspace_member.created_at},
        )[0]

    def is_admin(self, slug):
        return self.workspace_member(slug).role == ROLE.ADMIN.value

    def team_mentions(self, slug, text):
        ids = set(MENTION_RE.findall(text))
        team = WorkspaceMember.objects.filter(
            workspace__slug=slug, member_id__in=ids, is_active=True, member__is_bot=False, role__gt=ROLE.GUEST.value
        )
        return [str(i) for i in team.values_list("member_id", flat=True)]

    def serialize_comments(self, comments):
        issues = self.visible_issues([c.text for c in comments])
        return [
            {
                "id": str(c.id),
                "author_id": str(c.author_id),
                "text": c.text,
                "created_at": c.created_at,
                "issues": self.issues_in(c.text, issues),
            }
            for c in comments
        ]

    def serialize_posts(self, posts):
        issues = self.visible_issues([p.text for p in posts])
        images = {
            str(a.id): a.asset_url
            for a in FileAsset.objects.filter(
                pk__in=[i for p in posts for i in p.image_ids], is_deleted=False
            ).select_related("workspace")
        }
        reactions = {}
        for r in TeamPostReaction.objects.filter(post__in=posts):
            reactions.setdefault(r.post_id, {}).setdefault(r.emoji, []).append(str(r.actor_id))
        votes = {}
        for option_id, voter_id in TeamPostVote.objects.filter(option__post__in=posts).values_list(
            "option_id", "voter_id"
        ):
            votes.setdefault(option_id, []).append(str(voter_id))
        options = {}
        for o in TeamPostOption.objects.filter(post__in=posts):
            options.setdefault(o.post_id, []).append(
                {"id": str(o.id), "text": o.text, "voter_ids": votes.get(o.id, [])}
            )
        comment_counts = dict(
            TeamPostComment.objects.filter(post__in=posts)
            .order_by()
            .values("post_id")
            .annotate(total=Count("id"))
            .values_list("post_id", "total")
        )
        return [
            {
                "id": str(p.id),
                "author_id": str(p.author_id),
                "text": p.text,
                "created_at": p.created_at,
                "edited_at": p.edited_at,
                "is_pinned": p.is_pinned,
                "issues": self.issues_in(p.text, issues),
                "images": [{"id": i, "url": images[i]} for i in p.image_ids if i in images],
                "reactions": [{"emoji": e, "user_ids": u} for e, u in reactions.get(p.id, {}).items()],
                "comment_count": comment_counts.get(p.id, 0),
                "poll": (
                    {
                        "multiple": p.poll_multiple,
                        "closes_at": p.poll_closes_at,
                        "closed": post_closed(p),
                        "options": options[p.id],
                    }
                    if p.id in options
                    else None
                ),
            }
            for p in posts
        ]

    def post_response(self, slug, post_id, code=status.HTTP_200_OK):
        return Response(self.serialize_posts([self.posts(slug).get(pk=post_id)])[0], status=code)


class TeamPostsEndpoint(TeamFeedBaseEndpoint):
    @allow_permission(TEAM_ROLES, level="WORKSPACE")
    def get(self, request, slug):
        """Posts fixados primeiro, depois os mais recentes."""
        try:
            limit = min(max(int(request.query_params.get("limit", DEFAULT_LIMIT)), 1), MAX_LIMIT)
        except ValueError:
            return bad_request("Quantidade inválida.")
        page = list(self.posts(slug).order_by("-is_pinned", "-created_at")[: limit + 1])
        return Response(
            {"posts": self.serialize_posts(page[:limit]), "has_more": len(page) > limit and limit < MAX_LIMIT},
            status=status.HTTP_200_OK,
        )

    def clean_poll(self, raw):
        """Devolve (opções, várias respostas, encerramento) ou uma mensagem de erro."""
        if not isinstance(raw, dict) or not isinstance(raw.get("options"), list):
            return "Enquete inválida."
        options = [o.strip() for o in raw["options"] if isinstance(o, str) and o.strip()]
        if not 2 <= len(options) <= MAX_OPTIONS:
            return f"A enquete precisa ter de 2 a {MAX_OPTIONS} opções."
        if any(len(o) > MAX_OPTION_TEXT for o in options):
            return f"Cada opção pode ter até {MAX_OPTION_TEXT} letras."
        if len({o.casefold() for o in options}) != len(options):
            return "Há opções repetidas na enquete."
        closes_at = None
        if raw.get("closes_at"):
            try:
                closes_at = parse_datetime(str(raw["closes_at"]))
            except ValueError:
                closes_at = None
            if closes_at is None or timezone.is_naive(closes_at):
                return "Data de encerramento inválida."
            if closes_at <= timezone.now():
                return "A data de encerramento precisa estar no futuro."
        return options, raw.get("multiple") is True, closes_at

    def clean_images(self, slug, raw):
        """Só fotos que a própria pessoa enviou para o mural."""
        if not isinstance(raw, list) or len(raw) > MAX_IMAGES:
            return None
        try:
            ids = list(dict.fromkeys(str(uuid.UUID(str(i))) for i in raw))
        except ValueError:
            return None
        found = FileAsset.objects.filter(
            pk__in=ids,
            workspace__slug=slug,
            created_by=self.request.user,
            entity_type=FileAsset.EntityTypeContext.TEAM_POST,
            is_uploaded=True,
            is_deleted=False,
        ).count()
        return ids if found == len(ids) else None

    @allow_permission(TEAM_ROLES, level="WORKSPACE")
    def post(self, request, slug):
        raw_text = request.data.get("text") or ""
        text = self.clean_text(raw_text)
        image_ids = self.clean_images(slug, request.data.get("image_ids") or [])
        if image_ids is None:
            return bad_request(f"Não foi possível usar as fotos. O limite é de {MAX_IMAGES} por post.")
        poll = None
        if request.data.get("poll"):
            poll = self.clean_poll(request.data["poll"])
            if isinstance(poll, str):
                return bad_request(poll)
            if text is None:
                return bad_request("Escreva a pergunta da enquete.")
        if text is None:
            # Uma foto pode ir sem texto, mas um texto longo demais não some em silêncio
            if not image_ids or (isinstance(raw_text, str) and raw_text.strip()):
                return bad_request(f"O post precisa ter de 1 a {MAX_TEXT} letras.")
            text = ""
        with transaction.atomic():
            post = TeamPost.objects.create(
                workspace=Workspace.objects.get(slug=slug),
                author=request.user,
                text=text,
                mentions=self.team_mentions(slug, text),
                image_ids=image_ids,
                poll_multiple=poll[1] if poll else False,
                poll_closes_at=poll[2] if poll else None,
            )
            if poll:
                TeamPostOption.objects.bulk_create(
                    [TeamPostOption(post=post, text=o, position=i) for i, o in enumerate(poll[0])]
                )
        return self.post_response(slug, post.id, status.HTTP_201_CREATED)


class TeamPostDetailEndpoint(TeamFeedBaseEndpoint):
    @allow_permission(TEAM_ROLES, level="WORKSPACE")
    def patch(self, request, slug, post_id):
        """Texto: só quem escreveu. Fixar: administradores. Encerrar enquete: quem escreveu ou administradores."""
        post = self.posts(slug).filter(pk=post_id).first()
        if post is None:
            return not_found()
        mine = post.author_id == request.user.id
        fields = []
        if "text" in request.data:
            if not mine:
                return forbidden()
            text = self.clean_text(request.data["text"])
            if text is None:
                return bad_request(f"O post precisa ter de 1 a {MAX_TEXT} letras.")
            post.text, post.mentions, post.edited_at = text, self.team_mentions(slug, text), timezone.now()
            fields += ["text", "mentions", "edited_at"]
        if "is_pinned" in request.data:
            if not self.is_admin(slug):
                return forbidden()
            post.is_pinned = request.data["is_pinned"] is True
            fields.append("is_pinned")
        if request.data.get("close_poll") is True:
            if not mine and not self.is_admin(slug):
                return forbidden()
            if not post.options.exists():
                return bad_request("Este post não tem enquete.")
            if not post_closed(post):
                post.poll_closes_at = timezone.now()
                fields.append("poll_closes_at")
        if fields:
            post.save(update_fields=[*fields, "updated_at"])
        return self.post_response(slug, post.id)

    @allow_permission(TEAM_ROLES, level="WORKSPACE")
    def delete(self, request, slug, post_id):
        post = self.posts(slug).filter(pk=post_id).first()
        if post is None:
            return not_found()
        if post.author_id != request.user.id and not self.is_admin(slug):
            return forbidden()
        FileAsset.objects.filter(pk__in=post.image_ids).update(is_deleted=True, deleted_at=timezone.now())
        post.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class TeamPostVoteEndpoint(TeamFeedBaseEndpoint):
    @allow_permission(TEAM_ROLES, level="WORKSPACE")
    def post(self, request, slug, post_id):
        """Vota na opção ou retira o voto. Com resposta única, o voto novo substitui o anterior."""
        with transaction.atomic():
            # A trava no post impede dois votos ao mesmo tempo numa enquete de resposta única
            post = self.posts(slug).select_for_update().filter(pk=post_id).first()
            if post is None:
                return not_found()
            option = {str(o.id): o for o in post.options.all()}.get(str(request.data.get("option_id")))
            if option is None:
                return bad_request("Opção inválida.")
            if post_closed(post):
                return bad_request("Esta enquete já foi encerrada.")
            mine = TeamPostVote.objects.filter(option__post=post, voter=request.user)
            had_it = mine.filter(option=option).exists()
            if had_it:
                mine.filter(option=option).delete()
            else:
                if not post.poll_multiple:
                    mine.delete()
                TeamPostVote.objects.create(option=option, voter=request.user)
        return self.post_response(slug, post.id)


class TeamPostReactionEndpoint(TeamFeedBaseEndpoint):
    @allow_permission(TEAM_ROLES, level="WORKSPACE")
    def post(self, request, slug, post_id):
        """Liga ou desliga a reação da pessoa no post."""
        post = self.posts(slug).filter(pk=post_id).first()
        if post is None:
            return not_found()
        emoji = request.data.get("emoji")
        if not isinstance(emoji, str) or not 0 < len(emoji) <= 16:
            return bad_request("Reação inválida.")
        mine = TeamPostReaction.objects.filter(post=post, actor=request.user, emoji=emoji)
        if mine.exists():
            mine.delete()
        else:
            TeamPostReaction.objects.bulk_create(
                [TeamPostReaction(post=post, actor=request.user, emoji=emoji)], ignore_conflicts=True
            )
        return self.post_response(slug, post.id)


class TeamPostCommentsEndpoint(TeamFeedBaseEndpoint):
    @allow_permission(TEAM_ROLES, level="WORKSPACE")
    def get(self, request, slug, post_id):
        post = self.posts(slug).filter(pk=post_id).first()
        if post is None:
            return not_found()
        return Response(self.serialize_comments(list(post.comments.all())), status=status.HTTP_200_OK)

    @allow_permission(TEAM_ROLES, level="WORKSPACE")
    def post(self, request, slug, post_id):
        post = self.posts(slug).filter(pk=post_id).first()
        if post is None:
            return not_found()
        text = self.clean_text(request.data.get("text"))
        if text is None:
            return bad_request(f"O comentário precisa ter de 1 a {MAX_TEXT} letras.")
        comment = TeamPostComment.objects.create(
            post=post, author=request.user, text=text, mentions=self.team_mentions(slug, text)
        )
        return Response(self.serialize_comments([comment])[0], status=status.HTTP_201_CREATED)


class TeamPostCommentDetailEndpoint(TeamFeedBaseEndpoint):
    @allow_permission(TEAM_ROLES, level="WORKSPACE")
    def delete(self, request, slug, post_id, comment_id):
        comment = TeamPostComment.objects.filter(pk=comment_id, post_id=post_id, post__workspace__slug=slug).first()
        if comment is None or not self.posts(slug).filter(pk=post_id).exists():
            return not_found()
        if comment.author_id != request.user.id and not self.is_admin(slug):
            return forbidden()
        comment.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class TeamFeedNewsEndpoint(TeamFeedBaseEndpoint):
    """O que há de novo para a pessoa: posts dos outros, comentários nos posts dela e onde foi marcada."""

    @allow_permission(TEAM_ROLES, level="WORKSPACE")
    def get(self, request, slug):
        me = request.user
        profile = self.profile(self.workspace_member(slug))
        seen_at = profile.feed_seen_at
        # Toda aba aberta do Plane consulta esta rota, então ela também diz quem está on-line
        now = timezone.now()
        if profile.online_at is None or now - profile.online_at > ONLINE_REFRESH:
            TeamProfile.objects.filter(pk=profile.pk).update(online_at=now)
        posts = self.posts(slug).filter(created_at__gt=seen_at).exclude(author=me).order_by("-created_at")[:MAX_NEWS]
        comments = (
            TeamPostComment.objects.filter(post__in=self.posts(slug), created_at__gt=seen_at)
            .filter(Q(post__author=me) | Q(mentions__contains=[str(me.id)]))
            .exclude(author=me)
            .order_by("-created_at")[:MAX_NEWS]
        )
        news = [
            {
                "id": str(item.id),
                "kind": kind,
                "post_id": str(item.id if kind == "post" else item.post_id),
                "author_id": str(item.author_id),
                "text": item.text[:300],
                "mentions_me": str(me.id) in item.mentions,
                "created_at": item.created_at,
            }
            for kind, items in (("post", posts), ("comment", comments))
            for item in items
        ]
        news.sort(key=lambda n: n["created_at"], reverse=True)
        return Response(news[:MAX_NEWS], status=status.HTTP_200_OK)

    @allow_permission(TEAM_ROLES, level="WORKSPACE")
    def post(self, request, slug):
        """Marca como visto até a novidade mais recente que a tela mostrou, sem engolir as que chegaram depois."""
        try:
            seen_at = parse_datetime(str(request.data.get("seen_at")))
        except ValueError:
            seen_at = None
        if seen_at is None or timezone.is_naive(seen_at):
            return bad_request("Data inválida.")
        profile = self.profile(self.workspace_member(slug))
        TeamProfile.objects.filter(pk=profile.pk, feed_seen_at__lt=seen_at).update(
            feed_seen_at=min(seen_at, timezone.now())
        )
        return Response(status=status.HTTP_204_NO_CONTENT)
