# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

from crum import get_current_user
from django.db import transaction
from django.db.models.signals import post_save, pre_save
from django.dispatch import receiver

from plane.db.models import Issue, ProjectUserProperty, State


def _ator():
    u = get_current_user()
    return u.id if u and not u.is_anonymous else None


@receiver(pre_save, sender=Issue)
def guardar_anterior(sender, instance, **kwargs):
    if instance.pk and not instance._state.adding:
        ant = Issue.all_objects.filter(pk=instance.pk).values("state_id", "priority").first()
        instance._superseg_anterior = ant
    else:
        instance._superseg_anterior = None


@receiver(post_save, sender=Issue)
def depois_de_salvar(sender, instance, created, **kwargs):
    from . import automations
    from .tasks import repetir_card

    if kwargs.get("raw"):
        return
    ator = _ator()
    ant = getattr(instance, "_superseg_anterior", None)
    eventos = []
    if created:
        eventos.append(("created", {}))
    elif ant:
        if ant["state_id"] != instance.state_id:
            eventos.append(("state_changed", {"from": ant["state_id"], "to": instance.state_id}))
            grupo = State.all_state_objects.filter(id=instance.state_id).values_list("group", flat=True).first()
            if grupo == "completed" and not automations.em_execucao():
                from .models import Recurrence

                if Recurrence.objects.filter(issue_id=instance.id, is_active=True, trigger="on_complete").exists():
                    transaction.on_commit(lambda: repetir_card.delay(str(instance.id), str(ator) if ator else None))
        if ant["priority"] != instance.priority:
            eventos.append(("priority_changed", {"to": instance.priority}))
    if automations.em_execucao():
        return
    for ev, dados in eventos:
        transaction.on_commit(lambda ev=ev, dados=dados: automations.disparar_async(ev, instance.id, ator, dados))


def _kanban(df):
    df = dict(df or {})
    df["layout"] = "kanban"
    if not df.get("group_by"):
        df["group_by"] = "state"
    return df


@receiver(pre_save, sender=ProjectUserProperty)
def quadro_abre_em_kanban(sender, instance, **kwargs):
    """Todo quadro abre na visualização de quadro (kanban) na primeira vez de cada pessoa."""
    if instance._state.adding and not kwargs.get("raw"):
        instance.display_filters = _kanban(instance.display_filters)
