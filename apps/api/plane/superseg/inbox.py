# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Caixa de entrada estilo ClickUp.

- "responder": comentários em que a pessoa foi marcada (@menção) ou que foram atribuídos a ela.
  Saem sozinhos quando ela comenta no card depois, ou quando ela marca "Resolvido".
- "respostas": o que os outros escreveram num card depois de um comentário dela
  (alguém respondeu o que ela perguntou). Sai quando ela marca "Lido" ou comenta de novo.
- "feitos": o que já saiu das duas listas nos últimos 30 dias.
"""

import re
from datetime import timedelta
from html import unescape

from django.db.models import Max, Min
from django.utils import timezone
from rest_framework import status
from rest_framework.response import Response

from plane.app.views.base import BaseAPIView
from plane.db.models import IssueComment, User

from .models import CommentAssignment, InboxDone

JANELA_DIAS = 90
LIMITE = 200


def _comentarios(slug):
    return (
        IssueComment.objects.filter(
            workspace__slug=slug,
            issue__deleted_at__isnull=True,
            issue__archived_at__isnull=True,
            created_at__gte=timezone.now() - timedelta(days=JANELA_DIAS),
        )
        .select_related("issue", "issue__project", "issue__state", "actor")
        .order_by("-created_at")
    )


def _meus_comentarios(slug, user):
    """{issue_id: (primeiro, último)} dos meus comentários nos cards em que comentei."""
    linhas = (
        IssueComment.objects.filter(
            workspace__slug=slug,
            actor=user,
            created_at__gte=timezone.now() - timedelta(days=JANELA_DIAS),
        )
        .values("issue_id")
        .annotate(primeiro=Min("created_at"), ultimo=Max("created_at"))
    )
    return {linha["issue_id"]: (linha["primeiro"], linha["ultimo"]) for linha in linhas}


def montar(slug, user):
    uid = str(user.id)
    meus = _meus_comentarios(slug, user)
    feitos = set(InboxDone.objects.filter(user=user, workspace__slug=slug).values_list("comment_id", flat=True))
    atribuidos = {
        a.comment_id: a
        for a in CommentAssignment.objects.filter(assignee=user, workspace__slug=slug, resolved_at__isnull=True)
    }

    responder, respostas, resolvidos = [], [], []
    mencao = f'entity_identifier="{uid}"'
    qs = _comentarios(slug).exclude(actor=user)
    for c in qs.iterator():
        meu_primeiro, meu_ultimo = meus.get(c.issue_id, (None, None))
        respondi_depois = bool(meu_ultimo and meu_ultimo > c.created_at)
        marcado = mencao in (c.comment_html or "")
        atribuido = c.id in atribuidos
        if marcado or atribuido:
            item = _item(c, "atribuido" if atribuido else "mencao")
            if c.id in feitos or (respondi_depois and not atribuido):
                resolvidos.append(item)
            else:
                responder.append(item)
            continue
        # resposta: alguém escreveu depois de um comentário meu no mesmo card
        if meu_primeiro is not None and meu_primeiro < c.created_at:
            item = _item(c, "resposta")
            if c.id in feitos or respondi_depois:
                resolvidos.append(item)
            else:
                respostas.append(item)
        if len(responder) + len(respostas) + len(resolvidos) >= LIMITE * 3:
            break
    corte = timezone.now() - timedelta(days=30)
    resolvidos = [r for r in resolvidos if r["created_at"] >= corte][:LIMITE]
    return responder[:LIMITE], respostas[:LIMITE], resolvidos


_MENCAO = re.compile(r'<mention-component[^>]*entity_identifier="([^"]+)"[^>]*>(?:</mention-component>)?')
_TAG = re.compile(r"<[^>]+>")


def _texto(c):
    """Texto do comentário com as menções escritas como @Nome."""
    html = c.comment_html or ""
    if "mention-component" not in html:
        return (c.comment_stripped or "").strip()[:400]
    ids = set(_MENCAO.findall(html))
    nomes = dict(User.objects.filter(id__in=ids).values_list("id", "display_name"))
    nomes = {str(k): v for k, v in nomes.items()}
    html = _MENCAO.sub(lambda m: f"@{nomes.get(m.group(1), 'alguém')}", html)
    html = re.sub(r"</p>\s*<p>", "\n", html)
    return unescape(_TAG.sub("", html)).strip()[:400]


def _item(c, motivo):
    iss = c.issue
    return {
        "comment_id": str(c.id),
        "motivo": motivo,
        "created_at": c.created_at,
        "texto": _texto(c),
        "autor_id": str(c.actor_id) if c.actor_id else None,
        "autor": c.actor.display_name if c.actor else "",
        "autor_avatar": c.actor.avatar_url if c.actor and hasattr(c.actor, "avatar_url") else "",
        "issue_id": str(iss.id),
        "issue_nome": iss.name,
        "issue_ident": f"{iss.project.identifier}-{iss.sequence_id}",
        "project_id": str(iss.project_id),
        "etapa": iss.state.name if iss.state else "",
        "etapa_cor": iss.state.color if iss.state else "",
    }


class InboxView(BaseAPIView):
    def get(self, request, slug):
        responder, respostas, resolvidos = montar(slug, request.user)
        aba = request.GET.get("aba")
        if aba == "contagem":
            return Response({"responder": len(responder), "respostas": len(respostas)})
        return Response(
            {
                "responder": responder,
                "respostas": respostas,
                "feitos": resolvidos,
                "contagem": {"responder": len(responder), "respostas": len(respostas)},
            }
        )

    def post(self, request, slug):
        """{comment_ids: [...], feito: true|false} marca/desmarca como resolvido."""
        ids = request.data.get("comment_ids") or []
        feito = request.data.get("feito", True)
        comentarios = IssueComment.objects.filter(workspace__slug=slug, id__in=ids)
        for c in comentarios:
            if feito:
                if not InboxDone.objects.filter(user=request.user, comment=c).exists():
                    InboxDone(user=request.user, comment=c, project_id=c.project_id).save()
                CommentAssignment.objects.filter(comment=c, assignee=request.user, resolved_at__isnull=True).update(
                    resolved_at=timezone.now(), resolved_by=request.user
                )
            else:
                InboxDone.objects.filter(user=request.user, comment=c).delete()
                CommentAssignment.objects.filter(comment=c, assignee=request.user).update(
                    resolved_at=None, resolved_by=None
                )
        return Response({"ok": True}, status=status.HTTP_200_OK)
