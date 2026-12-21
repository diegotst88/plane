# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

import logging

from celery import shared_task
from django.utils import timezone

from plane.db.models import Issue

from . import automations, services
from .models import Automation, AutomationRun, Recurrence, Reminder

log = logging.getLogger("plane.superseg")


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
    for r in Reminder.objects.filter(sent_at__isnull=True, remind_at__lte=agora).select_related(
        "issue__project", "issue__state"
    )[:200]:
        titulo = f"Lembrete: {r.issue.name}" + (f" — {r.note}" if r.note else "")
        services.notificar(r.issue, r.user_id, titulo, r.created_by_id, campo="lembrete")
        Reminder.objects.filter(pk=r.pk).update(sent_at=agora)


@shared_task
def recorrencias_agendadas():
    agora = timezone.now()
    for rec in Recurrence.objects.filter(is_active=True, trigger="on_schedule", next_run__lte=agora).select_related(
        "issue__project"
    ):
        services.repetir(rec.issue, rec.created_by_id or rec.issue.created_by_id)


@shared_task
def prazos_vencidos():
    """Dispara 'due_passed' uma vez por card vencido (ainda aberto)."""
    projetos = set(
        Automation.objects.filter(is_active=True, trigger__type="due_passed").values_list("project_id", flat=True)
    )
    if not projetos:
        return
    hoje = timezone.localdate()
    ja = set(AutomationRun.objects.filter(automation__trigger__type="due_passed").values_list("issue_id", flat=True))
    qs = Issue.issue_objects.filter(
        project_id__in=projetos, target_date__lt=hoje, state__group__in=["backlog", "unstarted", "started"]
    ).exclude(id__in=ja)
    for issue in qs.select_related("project", "state")[:500]:
        automations.disparar("due_passed", issue, None, {})


@shared_task
def enviar_email_aviso(receiver_id, issue_id, titulo):
    """Manda por e-mail os avisos da Super Seg (lembrete, comentário atribuído, automação).

    Só envia se o SMTP estiver configurado no painel de administração (god-mode > E-mail)
    e se a pessoa não desligou "mudanças de propriedades" nas preferências de e-mail.
    """
    import os
    from html import escape

    from django.core.mail import EmailMultiAlternatives, get_connection

    from plane.db.models import Issue, User, UserNotificationPreference
    from plane.license.utils.instance_value import get_email_configuration

    try:
        host, usuario, senha, porta, tls, ssl, remetente = get_email_configuration()
        if not host:
            return "smtp-nao-configurado"
        user = User.objects.filter(id=receiver_id, is_active=True).first()
        issue = Issue.all_objects.filter(id=issue_id).select_related("project", "workspace", "state").first()
        if not user or not user.email or not issue:
            return "sem-destino"
        pref = UserNotificationPreference.objects.filter(user=user).first()
        if pref and not pref.property_change:
            return "desligado-pelo-usuario"
        web = os.environ.get("WEB_URL", "").rstrip("/")
        link = f"{web}/{issue.workspace.slug}/browse/{issue.project.identifier}-{issue.sequence_id}/"
        ident = f"{issue.project.identifier}-{issue.sequence_id}"
        html = (
            '<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;padding:24px;'
            'border:1px solid #e3e7ef;border-radius:12px">'
            f'<p style="color:#5a6478;margin:0 0 4px">{escape(ident)} · {escape(issue.project.name)}</p>'
            f'<h2 style="color:#14234b;margin:0 0 12px">{escape(issue.name)}</h2>'
            f'<p style="font-size:15px;color:#1d2433">{escape(titulo)}</p>'
            f'<p style="color:#5a6478">Etapa: {escape(issue.state.name if issue.state else "")}</p>'
            f'<p><a href="{link}" style="background:#14234b;color:#fff;padding:10px 18px;border-radius:8px;'
            'text-decoration:none">Abrir o card</a></p></div>'
        )
        conexao = get_connection(
            host=host,
            port=int(porta),
            username=usuario,
            password=senha,
            use_tls=tls == "1",
            use_ssl=ssl == "1",
        )
        msg = EmailMultiAlternatives(
            subject=f"[{ident}] {titulo}"[:150],
            body=f"{titulo}\n\n{issue.name}\n{link}",
            from_email=remetente,
            to=[user.email],
            connection=conexao,
        )
        msg.attach_alternative(html, "text/html")
        msg.send()
        return "enviado"
    except Exception as e:  # noqa: BLE001
        log.exception("Falha ao mandar e-mail de aviso: %s", e)
        return "erro"
