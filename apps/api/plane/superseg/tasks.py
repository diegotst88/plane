# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

from celery import shared_task
from django.core.cache import cache
from django.utils import timezone

from plane.db.models import Issue

from . import automations, services
from .models import Automation, AutomationRun, Recurrence, Reminder


@shared_task
def rodar_automacoes(evento, issue_id, actor_id=None, dados=None):
    issue = Issue.issue_objects.filter(id=issue_id).select_related("project", "state").first()
    if issue:
        automations.disparar(evento, issue, actor_id, dados or {})


@shared_task
def repetir_card(issue_id, actor_id=None):
    issue = Issue.issue_objects.filter(id=issue_id).select_related("project", "state").first()
    if issue:
        services.repetir(issue, actor_id or issue.created_by_id)


@shared_task
def enviar_lembretes():
    agora = timezone.now()
    for r in Reminder.objects.filter(sent_at__isnull=True, remind_at__lte=agora).select_related("issue__project", "issue__state")[:200]:
        titulo = f"Lembrete: {r.issue.name}" + (f" — {r.note}" if r.note else "")
        services.notificar(r.issue, r.user_id, titulo, r.created_by_id, campo="lembrete")
        Reminder.objects.filter(pk=r.pk).update(sent_at=agora)


@shared_task
def recorrencias_agendadas():
    agora = timezone.now()
    for rec in Recurrence.objects.filter(is_active=True, trigger="on_schedule", next_run__lte=agora).select_related("issue__project"):
        services.repetir(rec.issue, rec.created_by_id or rec.issue.created_by_id)


@shared_task
def prazos_vencidos():
    """Dispara 'due_passed' uma vez por card vencido (ainda aberto)."""
    projetos = set(Automation.objects.filter(is_active=True, trigger__type="due_passed").values_list("project_id", flat=True))
    if not projetos:
        return
    hoje = timezone.localdate()
    ja = set(AutomationRun.objects.filter(automation__trigger__type="due_passed").values_list("issue_id", flat=True))
    qs = Issue.issue_objects.filter(project_id__in=projetos, target_date__lt=hoje,
                                    state__group__in=["backlog", "unstarted", "started"]).exclude(id__in=ja)
    for issue in qs.select_related("project", "state")[:500]:
        automations.disparar("due_passed", issue, None, {})
