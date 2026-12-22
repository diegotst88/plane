# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

# Django imports
from django.conf import settings
from django.db import models
from django.db.models import Q

# Module imports
from .base import BaseModel


class TeamPost(BaseModel):
    """Post no mural da equipe. O texto usa os mesmos tokens do chat: <@uuid> e <#uuid>."""

    workspace = models.ForeignKey("db.Workspace", on_delete=models.CASCADE, related_name="team_posts")
    author = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="team_posts")
    text = models.TextField(blank=True, default="")
    mentions = models.JSONField(default=list)
    # Ids de FileAsset, na ordem em que as fotos aparecem
    image_ids = models.JSONField(default=list)
    is_pinned = models.BooleanField(default=False)
    edited_at = models.DateTimeField(null=True, blank=True)
    # Só valem quando o post tem opções de enquete
    poll_multiple = models.BooleanField(default=False)
    poll_closes_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        verbose_name = "Team Post"
        verbose_name_plural = "Team Posts"
        db_table = "team_posts"
        ordering = ("-created_at",)
        indexes = [models.Index(fields=["workspace", "-created_at"], name="team_post_ws_created_idx")]


class TeamPostOption(BaseModel):
    post = models.ForeignKey(TeamPost, on_delete=models.CASCADE, related_name="options")
    text = models.CharField(max_length=120)
    position = models.PositiveSmallIntegerField(default=0)

    class Meta:
        verbose_name = "Team Post Option"
        verbose_name_plural = "Team Post Options"
        db_table = "team_post_options"
        ordering = ("position",)


class TeamPostVote(BaseModel):
    option = models.ForeignKey(TeamPostOption, on_delete=models.CASCADE, related_name="votes")
    voter = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="team_post_votes")

    class Meta:
        verbose_name = "Team Post Vote"
        verbose_name_plural = "Team Post Votes"
        db_table = "team_post_votes"
        ordering = ("created_at",)
        constraints = [
            models.UniqueConstraint(
                fields=["option", "voter"],
                condition=Q(deleted_at__isnull=True),
                name="team_post_vote_unique_option_voter",
            )
        ]


class TeamPostComment(BaseModel):
    post = models.ForeignKey(TeamPost, on_delete=models.CASCADE, related_name="comments")
    author = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="team_post_comments")
    text = models.TextField()
    mentions = models.JSONField(default=list)

    class Meta:
        verbose_name = "Team Post Comment"
        verbose_name_plural = "Team Post Comments"
        db_table = "team_post_comments"
        ordering = ("created_at",)
        indexes = [models.Index(fields=["post", "created_at"], name="team_comment_post_created_idx")]


class TeamPostReaction(BaseModel):
    post = models.ForeignKey(TeamPost, on_delete=models.CASCADE, related_name="reactions")
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="team_post_reactions")
    emoji = models.CharField(max_length=16)

    class Meta:
        verbose_name = "Team Post Reaction"
        verbose_name_plural = "Team Post Reactions"
        db_table = "team_post_reactions"
        ordering = ("created_at",)
        constraints = [
            models.UniqueConstraint(
                fields=["post", "actor", "emoji"],
                condition=Q(deleted_at__isnull=True),
                name="team_post_reaction_unique_post_actor_emoji",
            )
        ]


class TeamProfile(BaseModel):
    """Dados de uma pessoa na equipe que o Plane não guarda: cargo, gerente, equipes, presença e leitura do mural."""

    workspace = models.ForeignKey("db.Workspace", on_delete=models.CASCADE, related_name="team_profiles")
    member = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="team_profiles")
    title = models.CharField(max_length=120, blank=True, default="")
    manager = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )
    # Nomes das equipes: ["Financeiro", "Marketing"]
    teams = models.JSONField(default=list)
    feed_seen_at = models.DateTimeField()
    online_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        verbose_name = "Team Profile"
        verbose_name_plural = "Team Profiles"
        db_table = "team_profiles"
        ordering = ("created_at",)
        constraints = [
            models.UniqueConstraint(
                fields=["workspace", "member"],
                condition=Q(deleted_at__isnull=True),
                name="team_profile_unique_workspace_member",
            )
        ]


class TeamPriority(BaseModel):
    """Tarefa que a pessoa deve olhar primeiro, na ordem de "position"."""

    workspace = models.ForeignKey("db.Workspace", on_delete=models.CASCADE, related_name="team_priorities")
    member = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="team_priorities")
    issue = models.ForeignKey("db.Issue", on_delete=models.CASCADE, related_name="team_priorities")
    position = models.PositiveSmallIntegerField(default=0)

    class Meta:
        verbose_name = "Team Priority"
        verbose_name_plural = "Team Priorities"
        db_table = "team_priorities"
        ordering = ("position",)
        constraints = [
            models.UniqueConstraint(
                fields=["member", "issue"],
                condition=Q(deleted_at__isnull=True),
                name="team_priority_unique_member_issue",
            )
        ]


class TeamTimeOff(BaseModel):
    workspace = models.ForeignKey("db.Workspace", on_delete=models.CASCADE, related_name="team_time_off")
    member = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="team_time_off")
    start_date = models.DateField()
    end_date = models.DateField()
    note = models.CharField(max_length=120, blank=True, default="")

    class Meta:
        verbose_name = "Team Time Off"
        verbose_name_plural = "Team Time Off"
        db_table = "team_time_off"
        ordering = ("start_date",)
