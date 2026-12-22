# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Departamentos: primeiro nível do menu, com os quadros (projetos) dentro."""

from rest_framework import status
from rest_framework.response import Response

from plane.app.permissions import ROLE, allow_permission
from plane.app.views.base import BaseAPIView
from plane.db.models import Project, ProjectMember, Workspace

from .models import Departamento, ProjetoDepartamento

PADRAO = [
    ("SGI", "#3f76ff"),
    ("Financeiro", "#16a34a"),
    ("Comercial", "#f59e0b"),
    ("Medicina", "#ec4899"),
    ("Jurídico", "#6b7280"),
    ("Recursos Humanos", "#8b5cf6"),
    ("Técnico", "#0ea5e9"),
    ("Facilities", "#84cc16"),
]


def criar_padrao(workspace):
    """Cria os departamentos que faltam, na ordem padrão. Não mexe nos que existem."""
    existentes = set(Departamento.objects.filter(workspace=workspace).values_list("name", flat=True))
    for i, (nome, cor) in enumerate(PADRAO):
        if nome not in existentes:
            Departamento.objects.create(workspace=workspace, name=nome, color=cor, sort_order=(i + 1) * 1000)


def _dados(ws, user):
    from plane.acesso.servicos import departamentos_escondidos

    deps = list(Departamento.objects.filter(workspace=ws).exclude(id__in=departamentos_escondidos(user, ws)))
    ligacoes = ProjetoDepartamento.objects.filter(departamento__workspace=ws).values_list(
        "departamento_id", "project_id"
    )
    por_dep = {}
    for d, p in ligacoes:
        por_dep.setdefault(d, []).append(str(p))
    return [
        {
            "id": str(d.id),
            "name": d.name,
            "color": d.color,
            "sort_order": d.sort_order,
            "project_ids": por_dep.get(d.id, []),
        }
        for d in deps
    ]


def _pode_mover(user, slug, projeto, destino):
    """Mover muda quem enxerga: é preciso estar no quadro e cuidar dos departamentos privados envolvidos."""
    from plane.acesso import servicos as S
    from plane.acesso.models import DepartamentoAcesso

    ctx = S.contexto(user, slug)
    participa = ProjectMember.objects.filter(project=projeto, member=user, is_active=True, role__gte=15).exists()
    if not (participa or S.pode_gerir_quadro(ctx, projeto.id)):
        return False
    envolvidos = [d for d in (S.departamento_do_quadro(projeto.id), destino) if d]
    privados = DepartamentoAcesso.objects.filter(departamento_id__in=envolvidos, privado=True)
    return all(S.pode_gerir_departamento(ctx, d) for d in privados.values_list("departamento_id", flat=True))


def _nome_valido(ws, nome, ignorar=None):
    """Devolve (nome limpo, erro)."""
    nome = str(nome or "").strip()
    if not nome:
        return nome, "Dê um nome ao departamento."
    if len(nome) > 120:
        return nome, "O nome pode ter no máximo 120 letras."
    if Departamento.objects.filter(workspace=ws, name__iexact=nome).exclude(pk=ignorar).exists():
        return nome, "Já existe um departamento com esse nome."
    return nome, None


def _departamento_visivel(user, slug, pk):
    """Um departamento privado que a pessoa não enxerga responde como inexistente, também para admin."""
    from plane.acesso.servicos import departamentos_escondidos

    ws = Workspace.objects.get(slug=slug)
    return Departamento.objects.exclude(id__in=departamentos_escondidos(user, ws)).get(workspace=ws, pk=pk)


class DepartamentosView(BaseAPIView):
    @allow_permission([ROLE.ADMIN, ROLE.MEMBER, ROLE.GUEST], level="WORKSPACE")
    def get(self, request, slug):
        ws = Workspace.objects.get(slug=slug)
        return Response(_dados(ws, request.user))

    @allow_permission([ROLE.ADMIN], level="WORKSPACE")
    def post(self, request, slug):
        ws = Workspace.objects.get(slug=slug)
        if request.data.get("padrao"):
            criar_padrao(ws)
            return Response(_dados(ws, request.user), status=status.HTTP_201_CREATED)
        nome, erro = _nome_valido(ws, request.data.get("name"))
        if erro:
            return Response({"error": erro}, status=status.HTTP_400_BAD_REQUEST)
        ultimo = Departamento.objects.filter(workspace=ws).order_by("-sort_order").first()
        Departamento.objects.create(
            workspace=ws,
            name=nome,
            color=request.data.get("color") or "#3f76ff",
            sort_order=(ultimo.sort_order + 1000) if ultimo else 1000,
        )
        return Response(_dados(ws, request.user), status=status.HTTP_201_CREATED)


class DepartamentoDetalheView(BaseAPIView):
    @allow_permission([ROLE.ADMIN], level="WORKSPACE")
    def patch(self, request, slug, pk):
        d = _departamento_visivel(request.user, slug, pk)
        if "name" in request.data:
            d.name, erro = _nome_valido(d.workspace, request.data["name"], ignorar=d.pk)
            if erro:
                return Response({"error": erro}, status=status.HTTP_400_BAD_REQUEST)
        for campo in ("color", "sort_order"):
            if campo in request.data:
                setattr(d, campo, request.data[campo])
        d.save()
        return Response(_dados(d.workspace, request.user))

    @allow_permission([ROLE.ADMIN], level="WORKSPACE")
    def delete(self, request, slug, pk):
        d = _departamento_visivel(request.user, slug, pk)
        ws = d.workspace
        # os quadros não são apagados: só saem do departamento
        ProjetoDepartamento.all_objects.filter(departamento=d).delete()
        d.delete(soft=False)
        return Response(_dados(ws, request.user))


class ProjetoDepartamentoView(BaseAPIView):
    """Põe um quadro num departamento (ou tira, com departamento_id vazio)."""

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER], level="WORKSPACE")
    def put(self, request, slug, project_id):
        projeto = Project.objects.get(workspace__slug=slug, pk=project_id)
        dep_id = request.data.get("departamento_id")
        if not _pode_mover(request.user, slug, projeto, dep_id):
            return Response(
                {"error": "Você não pode mover este quadro. Peça a quem cuida do quadro ou do departamento."},
                status=status.HTTP_403_FORBIDDEN,
            )
        ProjetoDepartamento.all_objects.filter(project=projeto).delete()
        if dep_id:
            dep = Departamento.objects.get(workspace__slug=slug, pk=dep_id)
            ProjetoDepartamento.objects.create(project=projeto, departamento=dep)
        return Response(_dados(projeto.workspace, request.user))
