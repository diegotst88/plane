# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Regras compartilhadas: criar card, modelos, recorrência, notificação, tempo em cada etapa."""

import json
import logging
from datetime import datetime, time, timedelta

from dateutil.relativedelta import relativedelta
from django.core.serializers.json import DjangoJSONEncoder
from django.db import transaction
from django.utils import timezone

from plane.db.models import (
    Issue,
    IssueActivity,
    IssueAssignee,
    IssueComment,
    IssueLabel,
    Notification,
    State,
)

from .models import Checklist, ChecklistItem, CustomFieldValue, IssueSchedule

log = logging.getLogger("plane.superseg")


# ---------------------------------------------------------------- cards


def registrar_atividade(issue, actor_id, dados, tipo="issue.activity.created"):
    try:
        from plane.bgtasks.issue_activities_task import issue_activity

        issue_activity.delay(
            type=tipo,
            requested_data=json.dumps(dados, cls=DjangoJSONEncoder),
            actor_id=str(actor_id),
            issue_id=str(issue.id),
            project_id=str(issue.project_id),
            current_instance=None,
            epoch=int(timezone.now().timestamp()),
            notification=True,
            origin=None,
        )
    except Exception as e:  # noqa: BLE001
        log.warning("atividade não registrada: %s", e)


def snapshot(issue):
    """Tudo o que um modelo/recorrência precisa para recriar o card."""
    sched = IssueSchedule.objects.filter(issue=issue).first()
    return {
        "name": issue.name,
        "description_html": issue.description_html,
        "priority": issue.priority,
        "state_id": str(issue.state_id) if issue.state_id else None,
        "label_ids": [str(x) for x in IssueLabel.objects.filter(issue=issue).values_list("label_id", flat=True)],
        "assignee_ids": [
            str(x) for x in IssueAssignee.objects.filter(issue=issue).values_list("assignee_id", flat=True)
        ],
        "start_date": issue.start_date.isoformat() if issue.start_date else None,
        "target_date": issue.target_date.isoformat() if issue.target_date else None,
        "estimate_minutes": sched.estimate_minutes if sched else None,
        "start_time": sched.start_time.isoformat() if sched and sched.start_time else None,
        "due_time": sched.due_time.isoformat() if sched and sched.due_time else None,
        "custom_fields": {
            str(v.field_id): v.value for v in CustomFieldValue.objects.filter(issue=issue) if v.value is not None
        },
        "checklists": [
            {
                "name": c.name,
                "items": [
                    {"name": i.name, "assignee_id": str(i.assignee_id) if i.assignee_id else None}
                    for i in c.items.all()
                ],
            }
            for c in Checklist.objects.filter(issue=issue).prefetch_related("items")
        ],
        "subtasks": [{"name": s.name} for s in Issue.issue_objects.filter(parent=issue)],
    }


def _data(v):
    if not v:
        return None
    if hasattr(v, "isoformat") and not isinstance(v, str):
        return v
    return datetime.fromisoformat(str(v)).date()


def _hora(v):
    if not v:
        return None
    if isinstance(v, time):
        return v
    return time.fromisoformat(str(v))


def copiar_checklists(origem, issue, actor_id):
    for ordem, cl in enumerate(origem or []):
        novo = Checklist(issue=issue, project_id=issue.project_id, name=cl.get("name") or "Checklist", sort_order=ordem)
        novo.save(created_by_id=actor_id)
        for o2, it in enumerate(cl.get("items") or []):
            nome = it.get("name") if isinstance(it, dict) else str(it)
            if not nome:
                continue
            ChecklistItem(
                checklist=novo,
                project_id=issue.project_id,
                name=nome,
                assignee_id=(it.get("assignee_id") if isinstance(it, dict) else None),
                sort_order=o2,
            ).save(created_by_id=actor_id)


@transaction.atomic
def criar_card(project, actor_id, dados, nome=None, deslocar_dias=None, parent=None):
    """Cria um card a partir de um snapshot/modelo. deslocar_dias move início e prazo."""
    estado = None
    if dados.get("state_id"):
        estado = State.objects.filter(project=project, id=dados["state_id"]).first()
    inicio, prazo = _data(dados.get("start_date")), _data(dados.get("target_date"))
    if deslocar_dias is not None:
        if isinstance(deslocar_dias, relativedelta):
            inicio = inicio + deslocar_dias if inicio else None
            prazo = prazo + deslocar_dias if prazo else None
        else:
            inicio = inicio + timedelta(days=deslocar_dias) if inicio else None
            prazo = prazo + timedelta(days=deslocar_dias) if prazo else None
    if dados.get("due_in_days") is not None and not prazo:
        prazo = timezone.localdate() + timedelta(days=int(dados["due_in_days"]))
    issue = Issue(
        project=project,
        workspace_id=project.workspace_id,
        name=(nome or dados.get("name") or "Novo card")[:255],
        description_html=dados.get("description_html") or "<p></p>",
        priority=dados.get("priority") or "none",
        state=estado,
        start_date=inicio,
        target_date=prazo,
        parent=parent,
    )
    issue.save(created_by_id=actor_id)
    for lid in dados.get("label_ids") or []:
        IssueLabel.objects.create(issue=issue, label_id=lid, project=project, workspace_id=project.workspace_id)
    for uid in dados.get("assignee_ids") or []:
        IssueAssignee.objects.create(issue=issue, assignee_id=uid, project=project, workspace_id=project.workspace_id)
    for fid, valor in (dados.get("custom_fields") or {}).items():
        CustomFieldValue(issue=issue, field_id=fid, project=project, value=valor).save(created_by_id=actor_id)
    if any(dados.get(k) for k in ("estimate_minutes", "start_time", "due_time")):
        IssueSchedule(
            issue=issue,
            project=project,
            estimate_minutes=dados.get("estimate_minutes"),
            start_time=_hora(dados.get("start_time")),
            due_time=_hora(dados.get("due_time")),
        ).save(created_by_id=actor_id)
    copiar_checklists(dados.get("checklists"), issue, actor_id)
    for sub in dados.get("subtasks") or []:
        if sub.get("name"):
            criar_card(project, actor_id, {"name": sub["name"], "state_id": dados.get("state_id")}, parent=issue)
    registrar_atividade(issue, actor_id, {"name": issue.name})
    return issue


def comentar(issue, actor_id, texto_html):
    c = IssueComment(
        issue=issue,
        project_id=issue.project_id,
        workspace_id=issue.workspace_id,
        actor_id=actor_id,
        comment_html=texto_html,
    )
    c.save(created_by_id=actor_id)
    IssueComment.objects.filter(pk=c.pk).update(created_by_id=actor_id)
    return c


def notificar(issue, receiver_id, titulo, actor_id=None, campo="superseg"):
    Notification.objects.create(
        workspace_id=issue.workspace_id,
        project_id=issue.project_id,
        sender="in_app:issue_activities:superseg",
        triggered_by_id=actor_id,
        receiver_id=receiver_id,
        entity_identifier=issue.id,
        entity_name="issue",
        title=titulo,
        message_html=f"<p>{titulo}</p>",
        message_stripped=titulo,
        data={
            "issue": {
                "id": str(issue.id),
                "name": issue.name,
                "identifier": issue.project.identifier,
                "sequence_id": issue.sequence_id,
                "state_name": issue.state.name if issue.state else "",
                "state_group": issue.state.group if issue.state else "",
            },
            "issue_activity": {
                "id": None,
                "verb": "updated",
                "field": campo,
                "actor": str(actor_id) if actor_id else None,
                "new_value": titulo,
                "old_value": "",
                "old_identifier": None,
                "new_identifier": None,
            },
        },
    )
    from django.db import transaction

    from .tasks import enviar_email_aviso

    transaction.on_commit(lambda: enviar_email_aviso.delay(str(receiver_id), str(issue.id), titulo))


# ---------------------------------------------------------------- recorrência


def passo(rec):
    n = max(1, rec.interval or 1)
    return {
        "daily": relativedelta(days=n),
        "weekly": relativedelta(weeks=n),
        "monthly": relativedelta(months=n),
        "yearly": relativedelta(years=n),
    }[rec.frequency]


def proxima_data(rec, a_partir):
    """Próxima data respeitando os dias da semana escolhidos (semanal)."""
    if rec.frequency == "weekly" and rec.weekdays:
        d = a_partir + timedelta(days=1)
        for _ in range(7 * max(1, rec.interval) + 7):
            if d.weekday() in rec.weekdays:
                return d
            d += timedelta(days=1)
    return a_partir + passo(rec)


def repetir(issue, actor_id):
    """Cria a próxima ocorrência e passa a recorrência para ela."""
    from .models import Recurrence

    rec = Recurrence.objects.filter(issue=issue, is_active=True).first()
    if not rec:
        return None
    base = issue.target_date or issue.start_date or timezone.localdate()
    nova = proxima_data(rec, base)
    if rec.ends_at and nova > rec.ends_at:
        rec.is_active = False
        rec.save(update_fields=["is_active"])
        return None
    dados = snapshot(issue)
    # volta para a primeira etapa não concluída
    primeira = (
        State.objects.filter(project_id=issue.project_id, group__in=["backlog", "unstarted"])
        .order_by("sequence")
        .first()
    )
    dados["state_id"] = str(primeira.id) if primeira else None
    desloc = relativedelta(days=(nova - base).days)
    novo = criar_card(issue.project, actor_id, dados, deslocar_dias=desloc)
    Recurrence.objects.filter(pk=rec.pk).update(
        issue=novo, last_run_at=timezone.now(), next_run=timezone.make_aware(datetime.combine(nova, time(7, 0)))
    )
    return novo


# ---------------------------------------------------------------- tempo em cada etapa


def tempo_em_etapas(issue):
    eventos = list(
        IssueActivity.objects.filter(issue=issue, field="state")
        .order_by("created_at")
        .values("created_at", "old_value", "new_value", "old_identifier", "new_identifier")
    )
    nomes = {str(s.id): (s.name, s.color, s.group) for s in State.all_state_objects.filter(project_id=issue.project_id)}
    linha = []
    inicio = issue.created_at
    atual = str(eventos[0]["old_identifier"]) if eventos and eventos[0]["old_identifier"] else str(issue.state_id)
    for ev in eventos:
        linha.append((atual, inicio, ev["created_at"]))
        atual = str(ev["new_identifier"]) if ev["new_identifier"] else atual
        inicio = ev["created_at"]
    linha.append((atual, inicio, None))
    agora = timezone.now()
    total, ordem = {}, []
    for sid, ini, fim in linha:
        seg = ((fim or agora) - ini).total_seconds()
        if sid not in total:
            total[sid] = 0
            ordem.append(sid)
        total[sid] += max(0, seg)
    return [
        {
            "state_id": sid,
            "name": nomes.get(sid, ("(etapa removida)", "#999", ""))[0],
            "color": nomes.get(sid, ("", "#999", ""))[1],
            "seconds": int(total[sid]),
            "current": sid == str(issue.state_id),
        }
        for sid in ordem
    ]
