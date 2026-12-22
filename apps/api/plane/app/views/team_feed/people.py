# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

# Python imports
import uuid
from datetime import date, timedelta

# Django imports
from django.db import transaction
from django.db.models import Count, F, Max, Q
from django.utils import timezone

# Third party imports
from rest_framework import status
from rest_framework.response import Response

# Module imports
from plane.acesso import servicos as acesso
from plane.app.permissions import ROLE, allow_permission, visible_issue_q
from plane.app.views.chat.base import INTERNAL_ISSUE_PREFIX, bad_request, forbidden, serialize_issues
from plane.app.views.team_feed.base import TEAM_ROLES, TeamFeedBaseEndpoint
from plane.db.models import (
    Issue,
    IssueActivity,
    IssueAssignee,
    IssueComment,
    TeamPriority,
    TeamProfile,
    TeamTimeOff,
    WorkspaceMember,
)
from plane.superseg.models import CommentAssignment, TimeEntry

ONLINE_FOR = timedelta(minutes=3)
FOCUS_WINDOW = timedelta(hours=24)
FOCUS_ITEMS = 5
DONE_WINDOW = timedelta(days=7)
MAX_TASKS = 100
MAX_RECENT = 20
MAX_PRIORITIES = 10
MAX_TEAMS = 50
CLOSED_GROUPS = ("completed", "cancelled")
OPEN = ~Q(state__group__in=CLOSED_GROUPS)
DOING = Q(state__group="started")


class TeamPeopleBaseEndpoint(TeamFeedBaseEndpoint):
    def today(self):
        """Dia de hoje para quem está olhando. O servidor pode já ter virado o dia em UTC."""
        local = timezone.localdate()
        try:
            asked = date.fromisoformat(self.request.query_params.get("today", ""))
        except ValueError:
            return local
        return asked if abs((asked - local).days) <= 1 else local

    def visible_issue_objects(self, slug):
        """Tarefas que quem está olhando pode abrir. Os números de cada pessoa saem só delas."""
        visible = (
            Issue.issue_objects.filter(visible_issue_q(self.request.user), workspace__slug=slug)
            .exclude(name__startswith=INTERNAL_ISSUE_PREFIX)
            .order_by()
            .values("id")
        )
        return Issue.objects.filter(pk__in=visible)

    def person(self, slug, user_id):
        return (
            WorkspaceMember.objects.select_related("member")
            .filter(
                workspace__slug=slug,
                member_id=user_id,
                is_active=True,
                member__is_bot=False,
                role__gt=ROLE.GUEST.value,
            )
            .first()
        )

    def can_edit(self, slug, member_id, profile=None):
        """A própria pessoa, o gerente dela e os administradores."""
        me = self.request.user.id
        return member_id == me or (profile is not None and profile.manager_id == me) or self.is_admin(slug)

    def can_manage_teams(self, slug):
        """As equipes dão acesso a quadros e departamentos, então vale a permissão da função da pessoa."""
        return acesso.contexto(self.request.user, slug).pode("gerenciar_equipes")

    def running_timers(self, issues, user_ids):
        """Cronômetro ligado de cada pessoa: {pessoa: (tarefa, início)}."""
        rows = TimeEntry.objects.filter(user_id__in=user_ids, ended_at__isnull=True, issue__in=issues).order_by(
            "started_at"
        )
        return {
            user_id: (issue_id, started_at)
            for user_id, issue_id, started_at in rows.values_list("user_id", "issue_id", "started_at")
        }

    def base_fields(self, member, profile, teams, off, now):
        online_at = profile.online_at if profile else None
        return {
            "user_id": str(member.member_id),
            "role": member.role,
            "title": profile.title if profile else "",
            "manager_id": str(profile.manager_id) if profile and profile.manager_id else None,
            "teams": teams,
            "online": online_at is not None and now - online_at <= ONLINE_FOR,
            "online_at": online_at,
            "time_off": off,
        }


def serialize_time_off(row):
    return {"id": str(row.id), "start_date": row.start_date, "end_date": row.end_date, "note": row.note}


class TeamPeopleEndpoint(TeamPeopleBaseEndpoint):
    @allow_permission(TEAM_ROLES, level="WORKSPACE")
    def get(self, request, slug):
        """Uma linha por pessoa: o que está fazendo, quantas tarefas tem e quantas estão em atraso."""
        now, today = timezone.now(), self.today()
        members = list(
            WorkspaceMember.objects.filter(
                workspace__slug=slug, is_active=True, member__is_bot=False, role__gt=ROLE.GUEST.value
            )
        )
        user_ids = [m.member_id for m in members]
        profiles = {p.member_id: p for p in TeamProfile.objects.filter(workspace__slug=slug, member_id__in=user_ids)}
        teams = acesso.nomes_das_equipes(members[0].workspace_id, user_ids)
        off = {}
        for row in TeamTimeOff.objects.filter(
            workspace__slug=slug, member_id__in=user_ids, start_date__lte=today, end_date__gte=today
        ):
            off.setdefault(row.member_id, serialize_time_off(row))

        issues = self.visible_issue_objects(slug)
        assigned = IssueAssignee.objects.filter(assignee_id__in=user_ids, issue__in=issues)
        counts = {
            row["assignee_id"]: row
            for row in assigned.order_by()
            .values("assignee_id")
            .annotate(
                open=Count("issue_id", filter=~Q(issue__state__group__in=CLOSED_GROUPS), distinct=True),
                doing=Count("issue_id", filter=Q(issue__state__group="started"), distinct=True),
                overdue=Count(
                    "issue_id",
                    filter=~Q(issue__state__group__in=CLOSED_GROUPS) & Q(issue__target_date__lt=today),
                    distinct=True,
                ),
                done=Count(
                    "issue_id",
                    filter=Q(issue__state__group="completed", issue__completed_at__gte=now - DONE_WINDOW),
                    distinct=True,
                ),
            )
        }
        # "Fazendo agora": o cronômetro ligado ou, sem ele, a última tarefa em que a pessoa mexeu nas 24 horas
        timers = self.running_timers(issues, user_ids)
        current = {u: {"issue_id": i, "since": s, "timer": True} for u, (i, s) in timers.items()}
        latest = (
            IssueActivity.objects.filter(actor_id__in=user_ids, issue__in=issues, created_at__gte=now - FOCUS_WINDOW)
            .order_by("actor_id", "-created_at")
            .distinct("actor_id")
        )
        for user_id, issue_id, moment in latest.values_list("actor_id", "issue_id", "created_at"):
            current.setdefault(user_id, {"issue_id": issue_id, "since": moment, "timer": False})
        cards = {i["id"]: i for i in serialize_issues(issues.filter(pk__in=[c["issue_id"] for c in current.values()]))}

        people = []
        for m in members:
            count = counts.get(m.member_id, {})
            doing_now = current.get(m.member_id)
            card = cards.get(str(doing_now["issue_id"])) if doing_now else None
            people.append(
                {
                    **self.base_fields(
                        m, profiles.get(m.member_id), teams.get(m.member_id, []), off.get(m.member_id), now
                    ),
                    "open_count": count.get("open", 0),
                    "doing_count": count.get("doing", 0),
                    "overdue_count": count.get("overdue", 0),
                    "done_count": count.get("done", 0),
                    "now": {"issue": card, "since": doing_now["since"], "timer": doing_now["timer"]} if card else None,
                }
            )
        return Response(people, status=status.HTTP_200_OK)


class TeamPersonEndpoint(TeamPeopleBaseEndpoint):
    def detail(self, slug, member):
        now, today = timezone.now(), self.today()
        user_id = member.member_id
        profile = self.profile(member)
        time_off = [
            serialize_time_off(t)
            for t in TeamTimeOff.objects.filter(workspace__slug=slug, member_id=user_id, end_date__gte=today)
        ]
        current_off = next((t for t in time_off if t["start_date"] <= today), None)

        issues = self.visible_issue_objects(slug)
        mine = issues.filter(
            pk__in=IssueAssignee.objects.filter(assignee_id=user_id, issue__in=issues).values("issue_id")
        )
        by_due = (F("target_date").asc(nulls_last=True), "-updated_at")
        late = OPEN & Q(target_date__lt=today)
        groups = {
            "overdue": mine.filter(late).order_by(*by_due),
            "doing": mine.filter(DOING).exclude(late).order_by(*by_due),
            "todo": mine.filter(OPEN).exclude(late).exclude(DOING).order_by(*by_due),
            "done": mine.filter(state__group="completed", completed_at__gte=now - DONE_WINDOW).order_by(
                "-completed_at"
            ),
        }
        tasks = {
            name: {"count": found.count(), "items": serialize_issues(found[:MAX_TASKS])}
            for name, found in groups.items()
        }

        actions = IssueActivity.objects.filter(actor_id=user_id, issue__in=issues)
        # Foco: em quais tarefas ficaram as ações das últimas 24 horas
        focus = list(
            actions.filter(created_at__gte=now - FOCUS_WINDOW)
            .order_by()
            .values("issue_id")
            .annotate(total=Count("id"), last=Max("created_at"))
            .order_by("-total", "-last")
        )
        activity = list(actions.select_related("issue__project").order_by("-created_at")[:MAX_RECENT])
        priorities = list(
            TeamPriority.objects.filter(workspace__slug=slug, member_id=user_id, issue__in=issues).values_list(
                "issue_id", flat=True
            )
        )
        timer = self.running_timers(issues, [user_id]).get(user_id)
        wanted = {f["issue_id"] for f in focus[:FOCUS_ITEMS]} | set(priorities) | ({timer[0]} if timer else set())
        cards = {i["id"]: i for i in serialize_issues(issues.filter(pk__in=wanted))}
        total = sum(f["total"] for f in focus)

        assigned_comments = CommentAssignment.objects.filter(
            assignee_id=user_id, resolved_at__isnull=True, issue__in=issues, comment__deleted_at__isnull=True
        ).select_related("comment", "issue__project")
        written = IssueComment.objects.filter(actor_id=user_id, issue__in=issues).select_related("issue__project")

        teams = acesso.nomes_das_equipes(member.workspace_id, [user_id]).get(user_id, [])
        return {
            **self.base_fields(member, profile, teams, current_off, now),
            "email": member.member.email,
            "can_edit": self.can_edit(slug, user_id, profile),
            "can_manage": self.is_admin(slug),
            "can_manage_teams": self.can_manage_teams(slug),
            "upcoming_time_off": time_off,
            "now": {"issue": cards[str(timer[0])], "since": timer[1], "timer": True} if timer else None,
            "tasks": tasks,
            "priorities": [cards[str(i)] for i in priorities if str(i) in cards],
            "focus": {
                "items": [
                    {"issue": cards[str(f["issue_id"])], "percent": round(100 * f["total"] / total)}
                    for f in focus[:FOCUS_ITEMS]
                    if str(f["issue_id"]) in cards
                ],
                "others_count": max(len(focus) - FOCUS_ITEMS, 0),
            },
            "activity": [
                {
                    "id": str(a.id),
                    "verb": a.verb,
                    "field": a.field,
                    "new_value": (a.new_value or "")[:120] if a.field != "comment" else "",
                    "created_at": a.created_at,
                    **issue_ref(a.issue),
                }
                for a in activity
            ],
            "comments_to_answer": [
                {**comment_ref(c.comment), "author_id": str(c.comment.actor_id), **issue_ref(c.issue)}
                for c in assigned_comments.order_by("-created_at")[:MAX_RECENT]
            ],
            "comments_written": [
                {**comment_ref(c), "author_id": str(user_id), **issue_ref(c.issue)}
                for c in written.order_by("-created_at")[:MAX_RECENT]
            ],
        }

    @allow_permission(TEAM_ROLES, level="WORKSPACE")
    def get(self, request, slug, user_id):
        member = self.person(slug, user_id)
        if member is None:
            return person_not_found()
        return Response(self.detail(slug, member), status=status.HTTP_200_OK)

    @allow_permission(TEAM_ROLES, level="WORKSPACE")
    def patch(self, request, slug, user_id):
        """Cargo e prioridades: a pessoa, o gerente ou administradores. Gerente: só administradores.

        Equipes: quem tem a permissão de gerenciar equipes.
        """
        member = self.person(slug, user_id)
        if member is None:
            return person_not_found()
        profile = self.profile(member)
        if set(request.data) != {"teams"} and not self.can_edit(slug, member.member_id, profile):
            return forbidden()
        if "teams" in request.data and not self.can_manage_teams(slug):
            return forbidden()
        if "manager_id" in request.data and not self.is_admin(slug):
            return forbidden()

        if "title" in request.data:
            title = str(request.data["title"] or "").strip()
            if len(title) > 120:
                return bad_request("A descrição pode ter até 120 letras.")
            profile.title = title
        if "manager_id" in request.data:
            manager_id = request.data["manager_id"]
            if manager_id:
                ids = self.valid_member_ids(slug, [manager_id])
                if not ids or str(member.member_id) in ids:
                    return bad_request("Escolha outra pessoa da equipe como gerente.")
                profile.manager_id = ids.pop()
            else:
                profile.manager_id = None
        teams = None
        if "teams" in request.data:
            raw = request.data["teams"]
            if not isinstance(raw, list) or not all(isinstance(t, str) for t in raw):
                return bad_request("Equipes inválidas.")
            teams = list({t.strip().casefold(): t.strip() for t in raw if t.strip()}.values())
            if len(teams) > MAX_TEAMS or any(len(t) > 80 for t in teams):
                return bad_request(f"São até {MAX_TEAMS} equipes, com nomes de até 80 letras.")

        priority_ids = None
        if "priority_ids" in request.data:
            raw = request.data["priority_ids"]
            if not isinstance(raw, list) or len(raw) > MAX_PRIORITIES:
                return bad_request(f"São até {MAX_PRIORITIES} prioridades.")
            try:
                priority_ids = list(dict.fromkeys(uuid.UUID(str(i)) for i in raw))
            except ValueError:
                return bad_request("Tarefa inválida.")
            if self.visible_issue_objects(slug).filter(pk__in=priority_ids).count() != len(priority_ids):
                return bad_request("Alguma das tarefas não existe ou você não tem acesso a ela.")

        with transaction.atomic():
            profile.save()
            if teams is not None:
                acesso.definir_equipes_da_pessoa(member.workspace, member.member_id, teams, request.user)
            if priority_ids is not None:
                # Só troca o que quem edita consegue ver; o resto continua na lista da pessoa
                TeamPriority.objects.filter(
                    workspace__slug=slug, member_id=member.member_id, issue__in=self.visible_issue_objects(slug)
                ).delete()
                TeamPriority.objects.bulk_create(
                    [
                        TeamPriority(
                            workspace_id=member.workspace_id, member_id=member.member_id, issue_id=i, position=n
                        )
                        for n, i in enumerate(priority_ids)
                    ]
                )
        return Response(self.detail(slug, member), status=status.HTTP_200_OK)


class TeamTimeOffEndpoint(TeamPeopleBaseEndpoint):
    @allow_permission(TEAM_ROLES, level="WORKSPACE")
    def post(self, request, slug, user_id):
        member = self.person(slug, user_id)
        if member is None:
            return person_not_found()
        if not self.can_edit(slug, member.member_id, self.profile(member)):
            return forbidden()
        try:
            start = date.fromisoformat(str(request.data.get("start_date")))
            end = date.fromisoformat(str(request.data.get("end_date") or start))
        except ValueError:
            return bad_request("Data inválida.")
        if end < start:
            return bad_request("O fim da folga precisa ser depois do início.")
        row = TeamTimeOff.objects.create(
            workspace_id=member.workspace_id,
            member_id=member.member_id,
            start_date=start,
            end_date=end,
            note=str(request.data.get("note") or "").strip()[:120],
        )
        return Response(serialize_time_off(row), status=status.HTTP_201_CREATED)

    @allow_permission(TEAM_ROLES, level="WORKSPACE")
    def delete(self, request, slug, user_id, time_off_id):
        member = self.person(slug, user_id)
        if member is None:
            return person_not_found()
        if not self.can_edit(slug, member.member_id, self.profile(member)):
            return forbidden()
        TeamTimeOff.objects.filter(workspace__slug=slug, member_id=member.member_id, pk=time_off_id).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


def person_not_found():
    return Response({"error": "Pessoa não encontrada na equipe."}, status=status.HTTP_404_NOT_FOUND)


def issue_ref(issue):
    return {
        "issue_id": str(issue.id),
        "project_id": str(issue.project_id),
        "issue_name": issue.name,
        "issue_identifier": f"{issue.project.identifier}-{issue.sequence_id}",
    }


def comment_ref(comment):
    return {"id": str(comment.id), "text": comment.comment_stripped[:300], "created_at": comment.created_at}
