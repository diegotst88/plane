# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Motor de automações: QUANDO <gatilho> [E condições] ENTÃO <ações>.

Gatilhos (trigger.type):
  created                       card criado
  state_changed  {from?, to?}   mudou de etapa (ids das etapas; vazio = qualquer)
  priority_changed {to?}
  checklist_done                todos os itens do checklist marcados
  due_passed                    prazo venceu (verificado 1x por hora)

Condições (lista, todas precisam valer):
  {field: "label", op: "has"|"not_has", value: label_id}
  {field: "priority", op: "eq"|"neq", value}
  {field: "assignee", op: "has"|"empty", value?}
  {field: "custom_field", field_id, op: "eq"|"neq"|"empty"|"not_empty", value?}

Ações (lista, em ordem):
  set_state {state_id} · set_priority {value} · set_assignees {user_ids} · add_assignees {user_ids}
  remove_assignees · add_labels {label_ids} · remove_labels {label_ids} · add_comment {text}
  set_due_in_days {days} · set_custom_field {field_id, value} · apply_template_checklists {template_id}
  copy_to_project {project_id, state_id?} · notify {user_ids, text} · webhook {url}
"""

import json
import logging
import threading
from datetime import timedelta
from html import escape

import requests
from django.utils import timezone

from plane.db.models import IssueAssignee, IssueLabel, Project, State

from .models import Automation, AutomationRun, CustomFieldValue, IssueTemplate
from . import services

log = logging.getLogger("plane.superseg")
_local = threading.local()


def em_execucao():
    return getattr(_local, "ativo", False)


def _confere(issue, cond):
    campo, op, valor = cond.get("field"), cond.get("op"), cond.get("value")
    if campo == "label":
        tem = IssueLabel.objects.filter(issue=issue, label_id=valor).exists()
        return tem if op == "has" else not tem
    if campo == "priority":
        return (issue.priority == valor) if op == "eq" else (issue.priority != valor)
    if campo == "assignee":
        qs = IssueAssignee.objects.filter(issue=issue)
        if op == "empty":
            return not qs.exists()
        return qs.filter(assignee_id=valor).exists()
    if campo == "custom_field":
        v = (
            CustomFieldValue.objects.filter(issue=issue, field_id=cond.get("field_id"))
            .values_list("value", flat=True)
            .first()
        )
        vazio = v in (None, "", [], False)
        return {
            "eq": v == valor or (isinstance(v, list) and valor in v),
            "neq": v != valor,
            "empty": vazio,
            "not_empty": not vazio,
        }.get(op, False)
    return True


def _bate_gatilho(auto, evento, dados):
    t = auto.trigger or {}
    if t.get("type") != evento:
        return False
    if evento == "state_changed":
        if t.get("to") and str(t["to"]) != str(dados.get("to")):
            return False
        if t.get("from") and str(t["from"]) != str(dados.get("from")):
            return False
    if evento == "priority_changed" and t.get("to") and t["to"] != dados.get("to"):
        return False
    return True


def _acao(issue, a, actor_id):
    tipo = a.get("type")
    pid, wid = issue.project_id, issue.workspace_id
    if tipo == "set_state":
        st = State.objects.filter(project_id=pid, id=a.get("state_id")).first()
        if st:
            issue.state = st
            issue.save()
        return f"etapa → {st.name if st else '?'}"
    if tipo == "set_priority":
        issue.priority = a.get("value") or "none"
        issue.save()
        return f"prioridade → {issue.priority}"
    if tipo in ("set_assignees", "remove_assignees"):
        IssueAssignee.objects.filter(issue=issue).delete()
    if tipo in ("set_assignees", "add_assignees"):
        for uid in a.get("user_ids") or []:
            IssueAssignee.objects.get_or_create(issue=issue, assignee_id=uid, project_id=pid, workspace_id=wid)
        return "responsáveis atualizados"
    if tipo == "remove_assignees":
        return "responsáveis removidos"
    if tipo == "add_labels":
        for lid in a.get("label_ids") or []:
            IssueLabel.objects.get_or_create(issue=issue, label_id=lid, project_id=pid, workspace_id=wid)
        return "etiquetas adicionadas"
    if tipo == "remove_labels":
        IssueLabel.objects.filter(issue=issue, label_id__in=a.get("label_ids") or []).delete()
        return "etiquetas removidas"
    if tipo == "add_comment":
        texto = "".join(f"<p>{escape(linha)}</p>" for linha in (a.get("text") or "").split("\n"))
        services.comentar(issue, actor_id, texto or "<p></p>")
        return "comentário adicionado"
    if tipo == "set_due_in_days":
        issue.target_date = timezone.localdate() + timedelta(days=int(a.get("days") or 0))
        issue.save()
        return f"prazo → {issue.target_date:%d/%m/%Y}"
    if tipo == "set_custom_field":
        obj, _ = CustomFieldValue.objects.get_or_create(
            issue=issue, field_id=a.get("field_id"), defaults={"project_id": pid}
        )
        obj.value = a.get("value")
        obj.save()
        return "campo atualizado"
    if tipo == "apply_template_checklists":
        tpl = IssueTemplate.objects.filter(id=a.get("template_id"), project_id=pid).first()
        if tpl:
            services.copiar_checklists((tpl.data or {}).get("checklists"), issue, actor_id)
        return "checklist do modelo aplicado"
    if tipo == "copy_to_project":
        destino = Project.objects.filter(id=a.get("project_id"), workspace_id=wid).first()
        if not destino:
            return "projeto de destino não encontrado"
        dados = services.snapshot(issue)
        dados["state_id"] = a.get("state_id")
        dados["label_ids"] = []  # etiquetas são por projeto
        dados["custom_fields"] = {}
        novo = services.criar_card(destino, actor_id, dados)
        return f"copiado para {destino.identifier}-{novo.sequence_id}"
    if tipo == "notify":
        for uid in a.get("user_ids") or []:
            services.notificar(issue, uid, a.get("text") or f"Automação no card {issue.name}", actor_id)
        return "aviso enviado"
    if tipo == "webhook":
        corpo = {
            "evento": "automacao",
            "card": {
                "id": str(issue.id),
                "nome": issue.name,
                "numero": f"{issue.project.identifier}-{issue.sequence_id}",
                "etapa": issue.state.name if issue.state else None,
                "projeto": str(issue.project_id),
                "campos": {str(v.field_id): v.value for v in CustomFieldValue.objects.filter(issue=issue)},
            },
        }
        r = requests.post(a.get("url"), json=corpo, timeout=15)
        return f"webhook {r.status_code}"
    return f"ação desconhecida: {tipo}"


def disparar(evento, issue, actor_id=None, dados=None):
    """Roda as automações ativas do projeto que batem com o evento."""
    if em_execucao():
        return
    autos = [
        a
        for a in Automation.objects.filter(project_id=issue.project_id, is_active=True)
        if _bate_gatilho(a, evento, dados or {})
    ]
    if not autos:
        return
    _local.ativo = True
    try:
        for auto in autos:
            issue.refresh_from_db()
            if not all(_confere(issue, c) for c in (auto.conditions or [])):
                continue
            msgs, status = [], "ok"
            for a in auto.actions or []:
                try:
                    msgs.append(_acao(issue, a, actor_id or auto.created_by_id))
                except Exception as e:  # noqa: BLE001
                    status = "erro"
                    msgs.append(f"{a.get('type')}: {e}")
                    log.exception("automação %s falhou", auto.id)
            AutomationRun.objects.create(
                automation=auto, issue=issue, project_id=issue.project_id, status=status, message="; ".join(msgs)
            )
            Automation.objects.filter(pk=auto.pk).update(run_count=auto.run_count + 1, last_run_at=timezone.now())
    finally:
        _local.ativo = False


def disparar_async(evento, issue_id, actor_id=None, dados=None):
    from .tasks import rodar_automacoes

    rodar_automacoes.delay(
        evento, str(issue_id), str(actor_id) if actor_id else None, json.loads(json.dumps(dados or {}, default=str))
    )
