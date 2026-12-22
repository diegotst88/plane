# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.
"""Autorização central: toda rota da API passa por aqui antes da verificação do próprio Plane.

Ordem: pessoa ativa, política do espaço de trabalho, função (matriz), nível no quadro.
"""

import re
import time

from django.contrib.auth import logout
from django.utils import timezone
from rest_framework.exceptions import APIException

from plane.db.models import (
    Cycle,
    DraftIssue,
    Issue,
    IssueView,
    Label,
    Module,
    Page,
    Project,
    ProjectMember,
    State,
    WorkspaceMember,
    WorkspaceMemberInvite,
)

from . import catalogo as C
from . import dois_fatores as F
from . import servicos as S
from .models import AcessoAplicado, Nivel, Vinculo

SEGUROS = ("GET", "HEAD", "OPTIONS")
RAIZ = "workspaces/<str:slug>/"
P = r"^projects/<uuid:project_id>/"
ESCRITA = ("POST", "PUT", "PATCH", "DELETE")


class Negado(APIException):
    status_code = 403

    def __init__(self, mensagem, codigo, status=403, **extra):
        self.status_code = status
        super().__init__({"error": mensagem, "code": codigo, **extra})


# (métodos, rota, permissão, libera): ``libera`` = a permissão ligada dispensa o papel que o Plane exigiria.
# Mesmo assim a pessoa precisa participar do quadro como membro.
REGRAS = [
    (("POST",), r"^projects/$", "criar_espacos", True),
    (ESCRITA, r"^superseg/departamentos/(?!projeto)", "criar_espacos", False),
    (ESCRITA, P + r"states/", "editar_status", True),
    (ESCRITA, P + r"(issue-labels|labels|bulk-create-labels)/", "gerenciar_tags", True),
    (ESCRITA, P + r"superseg/automations/", "compartilhar_automacoes", True),
    (("POST",), P + r"superseg/custom-fields/", "criar_campos", True),
    (("PUT", "PATCH"), P + r"superseg/custom-fields/", "editar_campos", True),
    (("DELETE",), P + r"superseg/custom-fields/", "gerenciar_campos", True),
    (("POST",), P + r"views/$", "criar_visualizacoes", False),
    (("POST",), r"^views/$", "criar_visualizacoes", False),
    (("GET", "POST"), r"^export-issues/", "exportar_visualizacoes", True),
    (("POST",), r"^(export-analytics/|user-activity/<uuid:user_id>/export/)", "exportar_visualizacoes", False),
    (SEGUROS + ESCRITA, r"^(webhooks|webhook-logs)/", "integracoes_workspace", True),
    (("POST",), r"(^|/)ai-assistant/$|/ai/$", "ia_tarefas", False),
]
REGRAS = [(m, re.compile(r), k, e) for m, r, k, e in REGRAS]

# Rotas de exclusão que também dependem de "Excluir itens": (rota, modelo, parâmetro, libera)
EXCLUSOES = [
    (P + r"(issues|work-items)/<uuid:pk>/$", Issue, "pk", True),
    (P + r"cycles/<uuid:pk>/$", Cycle, "pk", True),
    (P + r"modules/<uuid:pk>/$", Module, "pk", True),
    (P + r"bulk-delete-issues/$", None, None, False),
    (P + r"views/<uuid:pk>/$", IssueView, "pk", False),
    (r"^views/<uuid:pk>/$", IssueView, "pk", False),
    (P + r"pages/<uuid:page_id>/$", Page, "page_id", False),
    (P + r"states/<uuid:pk>/$", State, "pk", True),
    (P + r"states/<uuid:state_id>/$", State, "state_id", True),
    (P + r"(issue-labels|labels)/<uuid:pk>/$", Label, "pk", True),
    (P + r"superseg/custom-fields/<uuid:pk>/$", None, None, True),
    (r"^projects/<uuid:pk>/$", Project, "pk", False),
]
EXCLUSOES = [(re.compile(r), m, k, e) for r, m, k, e in EXCLUSOES]

# O que é só da própria pessoa continua liberado para quem apenas visualiza
PESSOAL = re.compile(
    r"user-properties|user-favorite|favorite-|user-views|recent-visits|subscribe|preferences|quick-links|stickies"
    r"|members/leave|notifications|^acesso/|/read/|my-timer|user-filters|workspace-views|project-views"
)
COMENTARIO = re.compile(r"/comments/|/reactions/")
PUBLICAR = re.compile(P + r"project-deploy-boards/")


def _rota(request):
    m = getattr(request, "resolver_match", None) or getattr(request._request, "resolver_match", None)
    rota = m.route if m else ""
    return rota, (rota.split(RAIZ, 1)[1] if RAIZ in rota else None)


def _por_token(request):
    return bool(getattr(request._request, "api_key_authenticated", False))


def _sessao(request, seg):
    """Duração máxima e inatividade da sessão."""
    sessao = getattr(request, "session", None)
    if sessao is None or not sessao.session_key:
        return
    agora = int(time.time())
    inicio, visto = sessao.get("acesso_inicio"), sessao.get("acesso_visto")
    if inicio is None:
        sessao["acesso_inicio"] = inicio = agora
    venceu = seg.sessao_horas and agora - inicio > seg.sessao_horas * 3600
    parada = seg.inatividade_minutos and visto and agora - visto > seg.inatividade_minutos * 60
    if venceu or parada:
        logout(request._request)
        raise Negado("Sua sessão terminou. Entre de novo.", "SESSAO_EXPIRADA", status=401)
    if visto is None or agora - visto >= 60:
        sessao["acesso_visto"] = agora


def _segundo_fator(request, seg):
    sessao = getattr(request, "session", None)
    if sessao is not None and sessao.get(F.SESSAO_OK) == str(request.user.id):
        return
    if F.ligado(request.user):
        raise Negado("Digite o código do seu aplicativo autenticador.", "2FA_PENDENTE")
    if seg and F.exigido(request.user, seg):
        raise Negado("Este espaço de trabalho exige verificação em duas etapas.", "2FA_OBRIGATORIO")


def _atividade(ctx):
    limite = timezone.now() - timezone.timedelta(minutes=5)
    v = Vinculo.objects.filter(workspace=ctx.workspace, user_id=ctx.membro.member_id)
    if not v.filter(ultima_atividade__gt=limite).exists():
        v.update(ultima_atividade=timezone.now())


def _quadro_da_rota(view, request, rota):
    pid = view.kwargs.get("project_id")
    if not pid and rota.startswith("projects/<uuid:pk>/"):
        pid = view.kwargs.get("pk")
    if not pid and rota.startswith("draft-to-issue/") and isinstance(request.data, dict):
        pid = (
            request.data.get("project_id")
            or DraftIssue.objects.filter(pk=view.kwargs.get("draft_id")).values_list("project_id", flat=True).first()
        )
    return pid


def _nivel_no_quadro(ctx, user, project_id):
    if ctx.proprietario or not project_id:
        return None
    return AcessoAplicado.objects.filter(user=user, project_id=project_id).values_list("nivel", flat=True).first()


def _checar_nivel(ctx, request, rota, project_id):
    if request.method in SEGUROS or PESSOAL.search(rota):
        return
    nivel = Nivel.VISUALIZAR if ctx.apenas_exibicao else _nivel_no_quadro(ctx, request.user, project_id)
    if nivel == Nivel.VISUALIZAR:
        raise Negado("Você só pode visualizar aqui.", "SO_VISUALIZAR", nivel=nivel)
    if nivel == Nivel.COMENTAR and not COMENTARIO.search(rota):
        raise Negado("Você pode ver e comentar, mas não alterar.", "SO_COMENTAR", nivel=nivel)


def _checar_pessoas(ctx, view, request, rota):
    """Rotas do próprio Plane que mexem em pessoas, convites e no espaço de trabalho."""
    if request.method in SEGUROS:
        return
    if rota == "" and request.method == "DELETE" and not ctx.proprietario:
        raise Negado("Só o proprietário pode excluir o espaço de trabalho.", "SO_PROPRIETARIO")
    if rota == "members/leave/" and ctx.proprietario:
        raise Negado("Transfira a propriedade do espaço de trabalho antes de sair.", "PROPRIETARIO")
    if rota == "members/<uuid:pk>/":
        _exigir(ctx, "gerenciar_usuarios")
        alvo = WorkspaceMember.objects.filter(pk=view.kwargs.get("pk")).values_list("member_id", flat=True).first()
        # mexer em si mesmo já é recusado pelo próprio Plane, com a mensagem certa
        if alvo == ctx.workspace.owner_id and alvo != request.user.id:
            raise Negado("O proprietário não pode ser alterado nem removido.", "PROPRIETARIO")
    if rota == "invitations/<uuid:pk>/":
        # o Plane já limita ao papel de quem mexe; aqui vale a mesma permissão de quem pode convidar
        atual = WorkspaceMemberInvite.objects.filter(workspace=ctx.workspace, pk=view.kwargs.get("pk"))
        papel = atual.values_list("role", flat=True).first()
        novo = request.data.get("role", papel) if isinstance(request.data, dict) else papel
        externo = str(papel) == str(novo) == "5"
        _exigir(ctx, "convidar_convidados" if externo else "convidar_membros")
    if rota == "invitations/" and request.method == "POST":
        lista = request.data.get("emails") if isinstance(request.data, dict) else None
        for e in lista if isinstance(lista, list) else []:
            interno = isinstance(e, dict) and str(e.get("role", 5)) != "5"
            _exigir(ctx, "convidar_membros" if interno else "convidar_convidados")


def _exigir(ctx, chave):
    if not ctx.pode(chave):
        raise Negado("Sua função não permite fazer isso.", "SEM_PERMISSAO", permissao=chave)


def _excluir(ctx, view, request, rota):
    """None = não é exclusão de item; senão, se a permissão dispensa o papel do Plane."""
    if rota.endswith("bulk-delete-issues/"):
        pass
    elif request.method != "DELETE":
        return None
    for padrao, modelo, param, libera in EXCLUSOES:
        if not padrao.search(rota):
            continue
        valor = ctx.valor("excluir_itens")
        _exigir(ctx, "excluir_itens")
        if valor == C.SO_CRIADOS:
            if modelo is None and param is None and "bulk" in rota:
                ids = request.data.get("issue_ids", []) if isinstance(request.data, dict) else []
                alheio = Issue.objects.filter(pk__in=ids).exclude(created_by=request.user).exists()
            else:
                alheio = bool(modelo) and not modelo.objects.filter(
                    pk=view.kwargs.get(param), created_by=request.user
                ).exists()  # fmt: skip
            if alheio:
                raise Negado("Você só pode excluir o que você mesmo criou.", "SO_CRIADOS", permissao="excluir_itens")
        return libera
    return None


def _participa(ctx, user, project_id):
    papel = (
        ProjectMember.objects.filter(member=user, project_id=project_id, workspace=ctx.workspace, is_active=True)
        .values_list("role", flat=True)
        .first()
    )
    return bool(papel and (papel >= 15 or ctx.membro.role == 20))


def aplicar(view, request):
    """Levanta ``Negado`` se a rota não pode ser usada; devolve True se a matriz já autorizou por completo."""
    user = request.user
    rota_completa, rota = _rota(request)
    if user is None or not user.is_authenticated or not rota_completa:
        return False
    token = _por_token(request)

    if rota is None:
        if "acesso/2fa" in rota_completa or token:
            return False
        if request.method not in SEGUROS or "api-tokens" in rota_completa:
            _segundo_fator(request, None)
        if "users/api-tokens/" in rota_completa and request.method != "DELETE":
            _tokens(user)
        return False

    ctx = S.contexto(user, view.kwargs.get("slug"))
    if ctx is None:
        return False  # quem não é membro ativo é recusado pela verificação do Plane
    request._acesso_contexto = ctx
    seg = S.seguranca(ctx.workspace)

    if token:
        _exigir(ctx, "tokens_api")
    else:
        _sessao(request, seg)
        if rota != "acesso/eu/":
            if seg.sso and user.last_login_medium != seg.sso:
                raise Negado("Este espaço de trabalho exige entrar com o Google.", "SSO_OBRIGATORIO", provedor=seg.sso)
            _segundo_fator(request, seg)
        _atividade(ctx)

    _checar_pessoas(ctx, view, request, rota)
    project_id = _quadro_da_rota(view, request, rota)
    _checar_nivel(ctx, request, rota, project_id)

    if rota == "projects/invitations/" and request.method == "POST" and isinstance(request.data, dict):
        ids = request.data.get("project_ids") or []
        if S.quadros_escondidos(user, ctx.workspace.slug).filter(id__in=ids).exists():
            raise Negado("Este quadro é privado. Peça acesso ao responsável.", "QUADRO_PRIVADO")

    if seg.bloquear_publico and request.method == "POST" and PUBLICAR.search(rota):
        raise Negado("O compartilhamento público está bloqueado neste espaço de trabalho.", "PUBLICO_BLOQUEADO")

    liberado = None
    for metodos, padrao, chave, libera in REGRAS:
        if request.method in metodos and padrao.search(rota):
            _exigir(ctx, chave)
            liberado = libera
            break
    exclusao = _excluir(ctx, view, request, rota)
    if exclusao is not None:
        # Exclusão de quadro, página e visualização continua dependendo do papel que o Plane exige
        liberado = exclusao if liberado is None else (liberado and exclusao)

    if not liberado or token:
        return False
    if project_id and not _participa(ctx, user, project_id):
        return False
    request._acesso_concedido = True
    return True


def _tokens(user):
    membros = WorkspaceMember.objects.filter(member=user, is_active=True).select_related("workspace", "member")
    contextos = [S.contexto_do_membro(m) for m in membros]
    if contextos and not any(c.pode("tokens_api") for c in contextos):
        raise Negado("Sua função não permite usar tokens de API.", "SEM_PERMISSAO", permissao="tokens_api")


def concedido(request):
    """A matriz já autorizou esta chamada, então o papel do Plane não precisa ser conferido de novo."""
    return bool(getattr(request, "_acesso_concedido", False))


def _membro_verificado(request, workspace):
    """Pessoa logada, membro ativo e com o segundo fator em dia (para páginas fora da API do app)."""
    user = request.user
    if user.is_anonymous or not WorkspaceMember.objects.filter(
        member=user, workspace=workspace, is_active=True
    ).exists():  # fmt: skip
        return False
    return not F.ligado(user) or request.session.get(F.SESSAO_OK) == str(user.id)


def checar_publico(request, board):
    if board and S.seguranca(board.workspace).publico_exige_login and not _membro_verificado(request, board.workspace):
        raise Negado("Entre no Plane para ver este quadro.", "LOGIN_OBRIGATORIO", status=401)


def formulario_liberado(request, form):
    ws = form.project.workspace
    return not S.seguranca(ws).formularios_autenticados or _membro_verificado(request, ws)
