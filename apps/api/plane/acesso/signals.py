# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.
from crum import get_current_user
from django.apps import apps
from django.db.models.signals import post_delete, post_save, pre_save
from django.dispatch import receiver

from plane.db.models import WorkspaceMember

from . import servicos as S
from .models import AcessoAplicado, Compartilhamento, DepartamentoAcesso, QuadroAcesso


@receiver(pre_save, sender=WorkspaceMember)
def _guardar_papel(sender, instance, **kwargs):
    instance._acesso_antes = (
        None
        if instance._state.adding
        else WorkspaceMember.all_objects.filter(pk=instance.pk).values("role", "is_active").first()
    )


@receiver(post_save, sender=WorkspaceMember)
def _auditar_membro(sender, instance, created, raw=False, **kwargs):
    """Entrada, saída e troca de papel feitas pelas telas do próprio Plane."""
    if raw or getattr(instance, "_acesso_sem_auditoria", False):
        return
    antes, depois = instance._acesso_antes, {"role": instance.role, "is_active": instance.is_active}
    if not created and (antes is None or antes == depois):
        return
    acao = "pessoa_entrou"
    if not created:
        acao = "papel_alterado"
        if antes["is_active"] != instance.is_active:
            acao = "pessoa_reativada" if instance.is_active else "pessoa_removida"
    autor = get_current_user()
    S.registrar(
        instance.workspace,
        autor,
        acao,
        "pessoa",
        instance.member_id,
        instance.member.display_name or instance.member.email,
        antes,
        depois,
    )
    if not created:
        S.sincronizar_pessoa(instance.workspace, instance.member_id)


def _quadro_entrou(sender, instance, raw=False, **kwargs):
    if raw:
        return
    S.sincronizar_quadro(instance.project)


def _quadro_saiu(sender, instance, **kwargs):
    """Quadro que sai de um departamento privado continua privado, com as mesmas pessoas."""
    dep = DepartamentoAcesso.objects.filter(departamento_id=instance.departamento_id, privado=True).first()
    projeto = instance.project
    if dep:
        ws = projeto.workspace
        for ap in AcessoAplicado.objects.filter(project=projeto):
            Compartilhamento.objects.get_or_create(
                tipo="quadro", item_id=projeto.id, user_id=ap.user_id, defaults={"workspace": ws, "nivel": ap.nivel}
            )
        QuadroAcesso.objects.update_or_create(project=projeto, defaults={"privado": True})
    S.sincronizar_quadro(projeto)


def _departamento_criado(sender, instance, created, raw=False, **kwargs):
    if raw or not created or not S.seguranca(instance.workspace).novos_privados:
        return
    autor = get_current_user()
    DepartamentoAcesso.objects.create(
        workspace=instance.workspace,
        departamento_id=instance.id,
        privado=True,
        dono=autor if autor and not autor.is_anonymous else instance.workspace.owner,
    )


_PD = apps.get_model("superseg", "ProjetoDepartamento")
post_save.connect(_quadro_entrou, sender=_PD)
post_delete.connect(_quadro_saiu, sender=_PD)
post_save.connect(_departamento_criado, sender=apps.get_model("superseg", "Departamento"))
