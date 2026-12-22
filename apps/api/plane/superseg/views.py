# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

import logging
import os
from datetime import datetime

import requests
from django.db import transaction
from django.db.models import Count, Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status
from rest_framework.response import Response

from plane.app.permissions import ProjectEntityPermission
from plane.app.views.base import BaseAPIView
from plane.db.models import Issue, IssueComment, Project, ProjectMember

from . import serializers as S
from . import services
from .models import (
    Automation,
    AutomationRun,
    Checklist,
    ChecklistItem,
    CommentAssignment,
    CustomField,
    CustomFieldValue,
    IssueForm,
    IssueSchedule,
    IssueTemplate,
    Recurrence,
    Reminder,
    TimeEntry,
)

log = logging.getLogger("plane.superseg")
ADMIN = 20


def _papel(request, slug, project_id):
    return (
        ProjectMember.objects.filter(workspace__slug=slug, project_id=project_id, member=request.user, is_active=True)
        .values_list("role", flat=True)
        .first()
    )


def _so_admin(request, slug, project_id):
    if getattr(request, "_acesso_concedido", False):
        return None
    if (_papel(request, slug, project_id) or 0) < ADMIN:
        return Response(
            {"error": "Só administradores do projeto podem alterar isso."}, status=status.HTTP_403_FORBIDDEN
        )
    return None


def _issue(slug, project_id, issue_id):
    return get_object_or_404(Issue.issue_objects, pk=issue_id, project_id=project_id, workspace__slug=slug)


def _proj(slug, project_id):
    return get_object_or_404(Project, pk=project_id, workspace__slug=slug)


class Base(BaseAPIView):
    permission_classes = [ProjectEntityPermission]


class ProjetoCrud(Base):
    """Lista/cria (GET/POST) e altera/apaga (PATCH/DELETE com pk) objetos de configuração do projeto."""

    model = None
    serializer = None
    admin_para_escrever = True

    def qs(self, slug, project_id):
        return self.model.objects.filter(project_id=project_id, workspace__slug=slug)

    def get(self, request, slug, project_id, pk=None):
        if pk:
            return Response(self.serializer(get_object_or_404(self.qs(slug, project_id), pk=pk)).data)
        return Response(self.serializer(self.qs(slug, project_id), many=True).data)

    def post(self, request, slug, project_id):
        if self.admin_para_escrever and (r := _so_admin(request, slug, project_id)):
            return r
        s = self.serializer(data=request.data)
        s.is_valid(raise_exception=True)
        s.save(project_id=project_id)
        return Response(s.data, status=status.HTTP_201_CREATED)

    def patch(self, request, slug, project_id, pk):
        if self.admin_para_escrever and (r := _so_admin(request, slug, project_id)):
            return r
        obj = get_object_or_404(self.qs(slug, project_id), pk=pk)
        s = self.serializer(obj, data=request.data, partial=True)
        s.is_valid(raise_exception=True)
        s.save()
        return Response(s.data)

    def delete(self, request, slug, project_id, pk):
        if self.admin_para_escrever and (r := _so_admin(request, slug, project_id)):
            return r
        get_object_or_404(self.qs(slug, project_id), pk=pk).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


# ------------------------------------------------------------------ campos personalizados


class CustomFieldView(ProjetoCrud):
    model = CustomField
    serializer = S.CustomFieldSerializer


class FieldValuesView(Base):
    """GET ?issue=<id> -> valores do card; GET sem issue -> {issue: {field: valor}} dos campos do cartão.
    PUT {issue, field, value} grava um valor."""

    def get(self, request, slug, project_id):
        issue_id = request.GET.get("issue")
        qs = CustomFieldValue.objects.filter(
            project_id=project_id, workspace__slug=slug, issue__deleted_at__isnull=True
        )
        if issue_id:
            return Response(S.CustomFieldValueSerializer(qs.filter(issue_id=issue_id), many=True).data)
        qs = qs.filter(field__show_on_card=True, field__deleted_at__isnull=True)
        mapa = {}
        for iid, fid, val in qs.values_list("issue_id", "field_id", "value"):
            if val not in (None, "", []):
                mapa.setdefault(str(iid), {})[str(fid)] = val
        return Response(mapa)

    def put(self, request, slug, project_id):
        issue = _issue(slug, project_id, request.data.get("issue"))
        campo = get_object_or_404(CustomField, pk=request.data.get("field"), project_id=project_id)
        valor = request.data.get("value")
        obj = CustomFieldValue.objects.filter(issue=issue, field=campo).first()
        if valor in (None, "", []):
            if obj:
                obj.delete()
            return Response({"issue": str(issue.id), "field": str(campo.id), "value": None})
        if not obj:
            obj = CustomFieldValue(issue=issue, field=campo, project_id=project_id)
        obj.value = valor
        obj.save()
        return Response(S.CustomFieldValueSerializer(obj).data)


# ------------------------------------------------------------------ checklist


class ChecklistView(Base):
    def get(self, request, slug, project_id, issue_id):
        qs = Checklist.objects.filter(issue_id=issue_id, project_id=project_id).prefetch_related("items")
        return Response(S.ChecklistSerializer(qs, many=True).data)

    def post(self, request, slug, project_id, issue_id):
        issue = _issue(slug, project_id, issue_id)
        ordem = Checklist.objects.filter(issue=issue).count()
        c = Checklist(
            issue=issue, project_id=project_id, name=request.data.get("name") or "Checklist", sort_order=ordem
        )
        c.save()
        for i, nome in enumerate(request.data.get("items") or []):
            ChecklistItem(checklist=c, project_id=project_id, name=nome, sort_order=i).save()
        return Response(S.ChecklistSerializer(c).data, status=status.HTTP_201_CREATED)


class ChecklistDetailView(Base):
    def patch(self, request, slug, project_id, pk):
        c = get_object_or_404(Checklist, pk=pk, project_id=project_id)
        s = S.ChecklistSerializer(c, data=request.data, partial=True)
        s.is_valid(raise_exception=True)
        s.save()
        return Response(s.data)

    def delete(self, request, slug, project_id, pk):
        get_object_or_404(Checklist, pk=pk, project_id=project_id).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


def _checklist_concluido(issue_id, actor_id):
    total = ChecklistItem.objects.filter(checklist__issue_id=issue_id, checklist__deleted_at__isnull=True)
    if total.exists() and not total.filter(is_done=False).exists():
        from .automations import disparar_async

        transaction.on_commit(lambda: disparar_async("checklist_done", issue_id, actor_id, {}))


class ChecklistItemView(Base):
    def post(self, request, slug, project_id):
        c = get_object_or_404(Checklist, pk=request.data.get("checklist"), project_id=project_id)
        s = S.ChecklistItemSerializer(
            data={**request.data, "sort_order": request.data.get("sort_order", c.items.count())}
        )
        s.is_valid(raise_exception=True)
        s.save(project_id=project_id)
        return Response(s.data, status=status.HTTP_201_CREATED)

    def patch(self, request, slug, project_id, pk):
        it = get_object_or_404(ChecklistItem, pk=pk, project_id=project_id)
        marcou = "is_done" in request.data and bool(request.data["is_done"]) != it.is_done
        s = S.ChecklistItemSerializer(it, data=request.data, partial=True)
        s.is_valid(raise_exception=True)
        if marcou:
            feito = bool(request.data["is_done"])
            s.save(done_at=timezone.now() if feito else None, done_by=request.user if feito else None)
            if feito:
                _checklist_concluido(it.checklist.issue_id, request.user.id)
        else:
            s.save()
        return Response(s.data)

    def delete(self, request, slug, project_id, pk):
        get_object_or_404(ChecklistItem, pk=pk, project_id=project_id).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class ChecklistProgressView(Base):
    """{issue_id: [feitos, total]} para mostrar no cartão do quadro."""

    def get(self, request, slug, project_id):
        linhas = (
            ChecklistItem.objects.filter(project_id=project_id, checklist__deleted_at__isnull=True)
            .values("checklist__issue_id")
            .annotate(total=Count("id"), feitos=Count("id", filter=Q(is_done=True)))
        )
        return Response({str(linha["checklist__issue_id"]): [linha["feitos"], linha["total"]] for linha in linhas})


# ------------------------------------------------------------------ hora, estimativa, lembretes


class ScheduleView(Base):
    def get(self, request, slug, project_id, issue_id):
        s = IssueSchedule.objects.filter(issue_id=issue_id, project_id=project_id).first()
        return Response(
            S.IssueScheduleSerializer(s).data if s else {"start_time": None, "due_time": None, "estimate_minutes": None}
        )

    def put(self, request, slug, project_id, issue_id):
        issue = _issue(slug, project_id, issue_id)
        obj = IssueSchedule.objects.filter(issue=issue).first() or IssueSchedule(issue=issue, project_id=project_id)
        s = S.IssueScheduleSerializer(obj, data=request.data, partial=True)
        s.is_valid(raise_exception=True)
        s.save()
        return Response(s.data)


class ScheduleBoardView(Base):
    def get(self, request, slug, project_id):
        return Response(
            {
                str(s.issue_id): {
                    "start_time": s.start_time,
                    "due_time": s.due_time,
                    "estimate_minutes": s.estimate_minutes,
                }
                for s in IssueSchedule.objects.filter(project_id=project_id)
            }
        )


class ReminderView(Base):
    def get(self, request, slug, project_id, issue_id):
        qs = Reminder.objects.filter(issue_id=issue_id, project_id=project_id)
        return Response(S.ReminderSerializer(qs, many=True).data)

    def post(self, request, slug, project_id, issue_id):
        issue = _issue(slug, project_id, issue_id)
        dados = {**request.data}
        dados.setdefault("user", str(request.user.id))
        s = S.ReminderSerializer(data=dados)
        s.is_valid(raise_exception=True)
        s.save(issue=issue, project_id=project_id)
        return Response(s.data, status=status.HTTP_201_CREATED)


class ReminderDetailView(Base):
    def delete(self, request, slug, project_id, pk):
        get_object_or_404(Reminder, pk=pk, project_id=project_id).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


# ------------------------------------------------------------------ controle de tempo


def _parar(entrada):
    entrada.ended_at = timezone.now()
    entrada.duration_seconds = int((entrada.ended_at - entrada.started_at).total_seconds())
    entrada.save(update_fields=["ended_at", "duration_seconds", "updated_at"])


class TimeEntryView(Base):
    def get(self, request, slug, project_id, issue_id):
        qs = TimeEntry.objects.filter(issue_id=issue_id, project_id=project_id)
        ctx = getattr(request, "_acesso_contexto", None)
        if ctx and not ctx.pode("planilhas_horas"):
            qs = qs.filter(user=request.user)
        total = sum(e.duration_seconds for e in qs if e.ended_at) + sum(
            int((timezone.now() - e.started_at).total_seconds()) for e in qs if not e.ended_at
        )
        return Response({"total_seconds": total, "entries": S.TimeEntrySerializer(qs, many=True).data})

    def post(self, request, slug, project_id, issue_id):
        """Lançamento manual: {minutes, note, date?}."""
        issue = _issue(slug, project_id, issue_id)
        minutos = int(request.data.get("minutes") or 0)
        if minutos <= 0:
            return Response({"error": "Informe os minutos."}, status=status.HTTP_400_BAD_REQUEST)
        fim = timezone.now()
        if request.data.get("date"):
            fim = timezone.make_aware(datetime.fromisoformat(request.data["date"] + "T18:00:00"))
        e = TimeEntry(
            issue=issue,
            project_id=project_id,
            user=request.user,
            started_at=fim - timezone.timedelta(minutes=minutos),
            ended_at=fim,
            duration_seconds=minutos * 60,
            note=request.data.get("note") or "",
        )
        e.save()
        return Response(S.TimeEntrySerializer(e).data, status=status.HTTP_201_CREATED)


class TimeEntryDetailView(Base):
    def patch(self, request, slug, project_id, pk):
        e = get_object_or_404(TimeEntry, pk=pk, project_id=project_id, user=request.user)
        if "minutes" in request.data:
            e.duration_seconds = int(request.data["minutes"]) * 60
        if "note" in request.data:
            e.note = request.data["note"]
        e.save()
        return Response(S.TimeEntrySerializer(e).data)

    def delete(self, request, slug, project_id, pk):
        get_object_or_404(TimeEntry, pk=pk, project_id=project_id, user=request.user).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class TimerView(Base):
    """POST start/stop do cronômetro do usuário neste card (só um cronômetro por pessoa)."""

    def post(self, request, slug, project_id, issue_id, acao):
        issue = _issue(slug, project_id, issue_id)
        for e in TimeEntry.objects.filter(user=request.user, ended_at__isnull=True):
            _parar(e)
        if acao == "start":
            e = TimeEntry(issue=issue, project_id=project_id, user=request.user, started_at=timezone.now())
            e.save()
            return Response(S.TimeEntrySerializer(e).data, status=status.HTTP_201_CREATED)
        return Response({"stopped": True})


class TimeBoardView(Base):
    def get(self, request, slug, project_id):
        tot = {}
        for e in TimeEntry.objects.filter(project_id=project_id).values(
            "issue_id", "duration_seconds", "ended_at", "started_at"
        ):
            seg = e["duration_seconds"] if e["ended_at"] else int((timezone.now() - e["started_at"]).total_seconds())
            tot[str(e["issue_id"])] = tot.get(str(e["issue_id"]), 0) + seg
        return Response(tot)


class MyTimerView(BaseAPIView):
    def get(self, request, slug):
        e = (
            TimeEntry.objects.filter(user=request.user, ended_at__isnull=True, workspace__slug=slug)
            .select_related("issue__project")
            .first()
        )
        if not e:
            return Response(None)
        return Response(
            {
                **S.TimeEntrySerializer(e).data,
                "issue_name": e.issue.name,
                "issue_identifier": f"{e.issue.project.identifier}-{e.issue.sequence_id}",
                "project_id": str(e.project_id),
            }
        )


# ------------------------------------------------------------------ tempo em cada etapa


class TimeInStatusView(Base):
    def get(self, request, slug, project_id, issue_id):
        return Response(services.tempo_em_etapas(_issue(slug, project_id, issue_id)))


# ------------------------------------------------------------------ comentário atribuído


class CommentAssignmentView(Base):
    def get(self, request, slug, project_id, issue_id):
        qs = CommentAssignment.objects.filter(issue_id=issue_id, project_id=project_id)
        return Response(S.CommentAssignmentSerializer(qs, many=True).data)

    def post(self, request, slug, project_id, issue_id):
        issue = _issue(slug, project_id, issue_id)
        com = get_object_or_404(IssueComment, pk=request.data.get("comment"), issue=issue)
        obj = CommentAssignment.all_objects.filter(comment=com).first()
        if obj and obj.deleted_at:
            obj.deleted_at = None
        obj = obj or CommentAssignment(comment=com, issue=issue, project_id=project_id)
        obj.assignee_id = request.data.get("assignee")
        obj.resolved_at = None
        obj.resolved_by = None
        obj.save()
        services.notificar(
            issue,
            obj.assignee_id,
            f"Comentário atribuído a você em {issue.name}",
            request.user.id,
            "comentario_atribuido",
        )
        return Response(S.CommentAssignmentSerializer(obj).data, status=status.HTTP_201_CREATED)


class CommentAssignmentDetailView(Base):
    def patch(self, request, slug, project_id, pk):
        obj = get_object_or_404(CommentAssignment, pk=pk, project_id=project_id)
        if request.data.get("resolved"):
            obj.resolved_at, obj.resolved_by = timezone.now(), request.user
        else:
            obj.resolved_at, obj.resolved_by = None, None
        obj.save()
        return Response(S.CommentAssignmentSerializer(obj).data)

    def delete(self, request, slug, project_id, pk):
        get_object_or_404(CommentAssignment, pk=pk, project_id=project_id).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class MyAssignedCommentsView(BaseAPIView):
    def get(self, request, slug):
        qs = CommentAssignment.objects.filter(
            assignee=request.user, resolved_at__isnull=True, workspace__slug=slug, issue__deleted_at__isnull=True
        ).select_related("issue__project", "comment")
        return Response(
            [
                {
                    **S.CommentAssignmentSerializer(c).data,
                    "issue_name": c.issue.name,
                    "issue_identifier": f"{c.issue.project.identifier}-{c.issue.sequence_id}",
                    "project_id": str(c.project_id),
                    "comment_stripped": (c.comment.comment_stripped or "")[:300],
                }
                for c in qs
            ]
        )


# ------------------------------------------------------------------ recorrência


class RecurrenceView(Base):
    def get(self, request, slug, project_id, issue_id):
        r = Recurrence.objects.filter(issue_id=issue_id, project_id=project_id).first()
        return Response(S.RecurrenceSerializer(r).data if r else None)

    def put(self, request, slug, project_id, issue_id):
        issue = _issue(slug, project_id, issue_id)
        r = Recurrence.objects.filter(issue=issue).first() or Recurrence(issue=issue, project_id=project_id)
        s = S.RecurrenceSerializer(r, data=request.data, partial=True)
        s.is_valid(raise_exception=True)
        r = s.save()
        if r.trigger == "on_schedule" and not r.next_run:
            base = issue.target_date or timezone.localdate()
            if base <= timezone.localdate():
                base = services.proxima_data(r, base)
            r.next_run = timezone.make_aware(datetime.combine(base, datetime.min.time().replace(hour=7)))
            r.save(update_fields=["next_run"])
        return Response(S.RecurrenceSerializer(r).data)

    def delete(self, request, slug, project_id, issue_id):
        Recurrence.objects.filter(issue_id=issue_id, project_id=project_id).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


# ------------------------------------------------------------------ modelos


class TemplateView(ProjetoCrud):
    model = IssueTemplate
    serializer = S.IssueTemplateSerializer
    admin_para_escrever = False

    def post(self, request, slug, project_id):
        dados = dict(request.data)
        if dados.get("from_issue"):
            issue = _issue(slug, project_id, dados["from_issue"])
            dados = {
                "name": dados.get("name") or issue.name,
                "description": dados.get("description", ""),
                "data": services.snapshot(issue),
            }
        s = self.serializer(data=dados)
        s.is_valid(raise_exception=True)
        s.save(project_id=project_id)
        return Response(s.data, status=status.HTTP_201_CREATED)


class TemplateApplyView(Base):
    def post(self, request, slug, project_id, pk):
        tpl = get_object_or_404(IssueTemplate, pk=pk, project_id=project_id)
        dados = dict(tpl.data or {})
        if request.data.get("state_id"):
            dados["state_id"] = request.data["state_id"]
        issue = services.criar_card(_proj(slug, project_id), request.user.id, dados, nome=request.data.get("name"))
        return Response(
            {"id": str(issue.id), "sequence_id": issue.sequence_id, "name": issue.name}, status=status.HTTP_201_CREATED
        )


# ------------------------------------------------------------------ automações


class AutomationView(ProjetoCrud):
    model = Automation
    serializer = S.AutomationSerializer


class AutomationRunsView(Base):
    def get(self, request, slug, project_id, pk):
        qs = AutomationRun.objects.filter(automation_id=pk, project_id=project_id)[:50]
        return Response(S.AutomationRunSerializer(qs, many=True).data)


# ------------------------------------------------------------------ formulários


class FormView(ProjetoCrud):
    model = IssueForm
    serializer = S.IssueFormSerializer


# ------------------------------------------------------------------ IA no card

PROMPTS = {
    "resumir": "Resuma este card em até 5 linhas, em português do Brasil, destacando o que já foi feito e o que falta.",
    "proximos_passos": "Liste os próximos passos práticos para concluir este card, em português do Brasil, em até 6 itens.",  # noqa: E501
    "checklist": "Sugira um checklist de 3 a 10 itens curtos para executar este card, um item por linha, sem numeração.",  # noqa: E501
    "responder": "Escreva uma resposta curta e educada ao cliente sobre o andamento deste card, em português do Brasil.",  # noqa: E501
}


class AIView(Base):
    def post(self, request, slug, project_id, issue_id):
        chave = os.environ.get("ANTHROPIC_API_KEY")
        if not chave:
            return Response(
                {"error": "A IA ainda não foi configurada no servidor (falta ANTHROPIC_API_KEY)."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        issue = _issue(slug, project_id, issue_id)
        acao = request.data.get("action") or "resumir"
        pedido = PROMPTS.get(acao) or (request.data.get("prompt") or PROMPTS["resumir"])
        comentarios = "\n".join(
            f"- {c.actor.display_name if c.actor else ''}: {(c.comment_stripped or '')[:500]}"
            for c in IssueComment.objects.filter(issue=issue).select_related("actor").order_by("created_at")[:40]
        )
        campos = "\n".join(
            f"- {v.field.name}: {v.value}" for v in CustomFieldValue.objects.filter(issue=issue).select_related("field")
        )
        itens = "\n".join(
            f"- [{'x' if i.is_done else ' '}] {i.name}" for i in ChecklistItem.objects.filter(checklist__issue=issue)
        )
        contexto = (
            f"Card: {issue.name}\nEtapa: {issue.state.name if issue.state else ''}\n"
            f"Prazo: {issue.target_date or 'sem prazo'}\nCampos:\n{campos}\n"
            f"Descrição:\n{(issue.description_stripped or '')[:4000]}\nChecklist:\n{itens}\nComentários:\n{comentarios}"
        )
        try:
            r = requests.post(
                "https://api.anthropic.com/v1/messages",
                headers={"x-api-key": chave, "anthropic-version": "2023-06-01", "content-type": "application/json"},
                json={
                    "model": os.environ.get("ANTHROPIC_MODEL", "claude-sonnet-5-6"),
                    "max_tokens": 1024,
                    "system": "Você é o assistente da Super Seg, empresa de segurança e medicina do trabalho. Seja direto.",  # noqa: E501
                    "messages": [{"role": "user", "content": f"{pedido}\n\n{contexto}"}],
                },
                timeout=60,
            )
            r.raise_for_status()
            texto = "".join(b.get("text", "") for b in r.json().get("content", []) if b.get("type") == "text")
        except Exception as e:  # noqa: BLE001
            log.exception("IA falhou")
            return Response({"error": f"A IA não respondeu: {e}"}, status=status.HTTP_502_BAD_GATEWAY)
        return Response({"action": acao, "text": texto})
