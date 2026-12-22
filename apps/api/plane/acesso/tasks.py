# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.
from celery import shared_task
from django.utils import timezone

from plane.db.models import ChatMessage, WorkspaceMember

from .models import Compartilhamento, EquipeMembro, Seguranca, Vinculo


@shared_task
def limpar_retencao():
    """Apaga mensagens vencidas do chat e esquece os acessos guardados de quem saiu há muito tempo."""
    agora = timezone.now()
    for s in Seguranca.objects.all():
        for tipo, dias in (("channel", s.chat_canais_dias), ("direct", s.chat_diretas_dias)):
            if dias:
                ChatMessage.objects.filter(
                    conversation__workspace_id=s.workspace_id,
                    conversation__type=tipo,
                    created_at__lt=agora - timezone.timedelta(days=dias),
                ).delete()
    for v in Vinculo.objects.filter(guardado_ate__lt=agora):
        if not WorkspaceMember.objects.filter(
            workspace_id=v.workspace_id, member_id=v.user_id, is_active=True
        ).exists():
            Compartilhamento.objects.filter(workspace_id=v.workspace_id, user_id=v.user_id).delete(soft=False)
            EquipeMembro.objects.filter(equipe__workspace_id=v.workspace_id, user_id=v.user_id).delete(soft=False)
        v.guardado, v.guardado_ate = None, None
        v.save()
