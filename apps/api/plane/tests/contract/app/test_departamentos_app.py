# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.
"""Criar, renomear e excluir departamento é só para administrador."""

import pytest
from rest_framework.test import APIClient

from plane.acesso.models import DepartamentoAcesso
from plane.db.models import Project, User, Workspace, WorkspaceMember
from plane.superseg.models import Departamento, ProjetoDepartamento

URL = "/api/workspaces/casa/superseg/departamentos/"

pytestmark = [pytest.mark.contract, pytest.mark.django_db]


@pytest.fixture(autouse=True)
def limpo(mock_celery):
    from django.core.cache import cache

    cache.clear()


@pytest.fixture
def casa(db):
    p = {}
    for nome, papel in (("dona", 20), ("ada", 20), ("bia", 15), ("gil", 5)):
        p[nome] = User.objects.create(email=f"{nome}@x.com", username=nome)
        if nome == "dona":
            p["ws"] = Workspace.objects.create(name="Casa", slug="casa", owner=p["dona"])
        WorkspaceMember.objects.create(workspace=p["ws"], member=p[nome], role=papel)
    p["sgi"] = Departamento.objects.create(workspace=p["ws"], name="SGI")
    p["os"] = Project.objects.create(name="OS", identifier="OS", workspace=p["ws"], network=2)
    ProjetoDepartamento.objects.create(project=p["os"], departamento=p["sgi"])
    return p


def cli(user):
    c = APIClient()
    c.force_authenticate(user=user)
    return c


def test_admin_cria_renomeia_e_exclui(casa):
    c, sgi = cli(casa["ada"]), f"{URL}{casa['sgi'].id}/"
    r = c.post(URL, {"name": " Compras "}, format="json")
    assert r.status_code == 201 and "Compras" in [d["name"] for d in r.data]
    r = c.patch(sgi, {"name": "Qualidade"}, format="json")
    assert r.status_code == 200 and "Qualidade" in [d["name"] for d in r.data]
    r = c.delete(sgi)
    assert r.status_code == 200 and [d["name"] for d in r.data] == ["Compras"]


def test_excluir_nao_apaga_os_quadros(casa):
    assert cli(casa["ada"]).delete(f"{URL}{casa['sgi'].id}/").status_code == 200
    assert Project.objects.filter(pk=casa["os"].pk).exists()
    assert not ProjetoDepartamento.objects.filter(project=casa["os"]).exists()


@pytest.mark.parametrize("quem", ["bia", "gil"])
def test_quem_nao_e_admin_nao_mexe(casa, quem):
    c, sgi = cli(casa[quem]), f"{URL}{casa['sgi'].id}/"
    assert c.post(URL, {"name": "X"}, format="json").status_code == 403
    assert c.patch(sgi, {"name": "X"}, format="json").status_code == 403
    assert c.delete(sgi).status_code == 403
    assert list(Departamento.objects.values_list("name", flat=True)) == ["SGI"]


def test_nome_vazio_longo_ou_repetido_e_recusado(casa):
    c = cli(casa["ada"])
    outro = Departamento.objects.create(workspace=casa["ws"], name="Medicina")
    for nome in ("  ", "a" * 121, "sgi"):
        assert c.post(URL, {"name": nome}, format="json").status_code == 400
        assert c.patch(f"{URL}{outro.id}/", {"name": nome}, format="json").status_code == 400
    # só trocar maiúsculas do próprio nome pode
    assert c.patch(f"{URL}{outro.id}/", {"name": "MEDICINA"}, format="json").status_code == 200


def test_departamento_privado_escondido_nao_e_alterado(casa, monkeypatch):
    DepartamentoAcesso.objects.create(
        workspace=casa["ws"], departamento_id=casa["sgi"].id, privado=True, dono=casa["dona"]
    )
    monkeypatch.setattr("plane.acesso.servicos.departamentos_escondidos", lambda user, ws: {casa["sgi"].id})
    c, sgi = cli(casa["ada"]), f"{URL}{casa['sgi'].id}/"
    assert c.patch(sgi, {"name": "X"}, format="json").status_code == 404
    assert c.delete(sgi).status_code == 404
