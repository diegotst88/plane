# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.
import time

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from plane.acesso import catalogo as C
from plane.acesso import dois_fatores as F
from plane.acesso import servicos as S
from plane.acesso.models import AcessoAplicado, Auditoria, Conexao, Equipe, Funcao, Seguranca, SegundoFator, Vinculo
from plane.db.models import (
    APIToken,
    Issue,
    Label,
    Project,
    ProjectMember,
    State,
    User,
    Webhook,
    Workspace,
    WorkspaceMember,
    WorkspaceMemberInvite,
)
from plane.superseg.models import Departamento, ProjetoDepartamento

W = "/api/workspaces/casa"
A = f"{W}/acesso"

pytestmark = [pytest.mark.contract, pytest.mark.django_db]


@pytest.fixture(autouse=True)
def limpo(mock_celery):
    from django.core.cache import cache

    cache.clear()
    return mock_celery


@pytest.fixture
def casa(db):
    """Dona (proprietária), ada (admin), bia e caio (membros), gil (convidado)."""
    p = {}
    for nome, papel in (("dona", 20), ("ada", 20), ("bia", 15), ("caio", 15), ("gil", 5)):
        p[nome] = User.objects.create(email=f"{nome}@x.com", username=nome, first_name=nome.title())
        if nome == "dona":
            p["ws"] = Workspace.objects.create(name="Casa", slug="casa", owner=p["dona"])
        WorkspaceMember.objects.create(workspace=p["ws"], member=p[nome], role=papel)
    p["dep"] = Departamento.objects.create(workspace=p["ws"], name="Comercial")
    for nome in ("os", "vendas"):
        q = Project.objects.create(name=nome, identifier=nome.upper(), workspace=p["ws"], network=2)
        State.objects.create(name="A fazer", color="#000", project=q, group="backlog", default=True)
        p[nome] = q
    ProjectMember.objects.create(project=p["os"], workspace=p["ws"], member=p["dona"], role=20)
    ProjectMember.objects.create(project=p["os"], workspace=p["ws"], member=p["bia"], role=15)
    ProjetoDepartamento.objects.create(project=p["os"], departamento=p["dep"])
    return p


def cli(user):
    c = APIClient()
    c.force_authenticate(user=user)
    return c


def funcao(casa, key):
    return S.garantir_funcoes(casa["ws"])[key]


def mudar(casa, key, **mudancas):
    r = cli(casa["dona"]).patch(
        f"{A}/funcoes/{funcao(casa, key).id}/permissoes/", {"mudancas": mudancas}, format="json"
    )
    assert r.status_code == 200, r.data
    return r


def compartilhar(casa, item, nivel, tipo="quadro", **quem):
    quem = {k: str(v.id) for k, v in quem.items()}
    return cli(casa["dona"]).post(
        f"{A}/compartilhar/", {"tipo": tipo, "item_id": str(item.id), "nivel": nivel, **quem}, format="json"
    )


def papel(quadro, user):
    return (
        ProjectMember.objects.filter(project=quadro, member=user, is_active=True).values_list("role", flat=True).first()
    )


class TestCatalogo:
    def test_sao_46_permissoes_com_valor_e_trava_para_as_4_funcoes(self):
        assert len(C.PERMISSOES) == 46 == len(C.POR_CHAVE)
        for p in C.PERMISSOES:
            assert set(p["padrao"]) == set(p["travada"]) == set(C.COLUNAS)
            assert set(p["padrao"].values()) <= set(p["opcoes"])

    def test_ia_desligada_derruba_as_outras(self):
        v = S.permissoes_da_funcao(C.MEMBRO, True, {"habilitar_ia": "nao"})
        assert all(v[k] == "nao" for k in C.CHAVES_IA)

    def test_base_e_o_teto(self):
        v = S.permissoes_da_funcao(C.CONVIDADO, False, {"criar_espacos": "sim", "funcoes_personalizadas": "sim"})
        assert v["criar_espacos"] == v["funcoes_personalizadas"] == "nao"

    def test_quem_gerencia_funcoes_recebe_o_resto_do_espaco(self):
        v = S.permissoes_da_funcao(C.ADMIN, False, {"funcoes_personalizadas": "sim", "tokens_api": "nao"})
        assert all(v[k] == "sim" for k in C.CHAVES_WORKSPACE)


class TestFuncoes:
    def test_padrao_vem_do_papel_do_plane(self, casa):
        for nome, base in (("dona", "owner"), ("ada", "admin"), ("bia", "member"), ("gil", "guest")):
            r = cli(casa[nome]).get(f"{A}/eu/")
            assert r.status_code == 200 and r.data["funcao"]["base"] == base

    def test_troca_de_funcao_muda_o_papel_e_audita(self, casa):
        lim = funcao(casa, C.LIMITADO)
        r = cli(casa["ada"]).patch(f"{A}/pessoas/{casa['bia'].id}/", {"funcao_id": str(lim.id)}, format="json")
        assert r.status_code == 200, r.data
        assert WorkspaceMember.objects.get(member=casa["bia"]).role == 5
        assert cli(casa["bia"]).get(f"{A}/eu/").data["funcao"]["base"] == C.LIMITADO
        assert papel(casa["os"], casa["bia"]) == 15
        a = Auditoria.objects.get(acao="funcao_alterada")
        assert (a.autor, a.antes, a.depois) == (casa["ada"], {"funcao": "Membro"}, {"funcao": "Membro limitado"})

    def test_membro_limitado_so_ve_o_que_foi_compartilhado(self, casa):
        lim = funcao(casa, C.LIMITADO)
        cli(casa["ada"]).patch(f"{A}/pessoas/{casa['caio'].id}/", {"funcao_id": str(lim.id)}, format="json")
        assert cli(casa["caio"]).get(f"{W}/projects/").data == [] or not list(
            cli(casa["caio"]).get(f"{W}/projects/").data
        )
        compartilhar(casa, casa["vendas"], "editar", user_id=casa["caio"])
        assert [str(p["id"]) for p in cli(casa["caio"]).get(f"{W}/projects/").data] == [str(casa["vendas"].id)]

    def test_nao_mexe_em_si_no_proprietario_nem_acima(self, casa):
        adm = {"funcao_id": str(funcao(casa, C.ADMIN).id)}
        assert cli(casa["ada"]).patch(f"{A}/pessoas/{casa['ada'].id}/", adm, format="json").status_code == 400
        assert cli(casa["ada"]).delete(f"{A}/pessoas/{casa['dona'].id}/").status_code == 403
        assert cli(casa["bia"]).patch(f"{A}/pessoas/{casa['caio'].id}/", adm, format="json").status_code == 403
        mudar(casa, C.MEMBRO, gerenciar_usuarios="sim")
        assert cli(casa["bia"]).patch(f"{A}/pessoas/{casa['caio'].id}/", adm, format="json").status_code == 403
        assert cli(casa["bia"]).delete(f"{A}/pessoas/{casa['ada'].id}/").status_code == 403
        assert cli(casa["bia"]).delete(f"{A}/pessoas/{casa['caio'].id}/").status_code == 200

    def test_rotas_do_plane_tambem_protegem_o_proprietario(self, casa):
        m = WorkspaceMember.objects.get(member=casa["dona"])
        assert cli(casa["ada"]).delete(f"{W}/members/{m.id}/").status_code == 403
        assert cli(casa["ada"]).patch(f"{W}/members/{m.id}/", {"role": 5}, format="json").status_code == 403
        assert cli(casa["ada"]).delete(f"{W}/").status_code == 403
        assert cli(casa["dona"]).post(f"{W}/members/leave/").status_code == 403

    def test_remover_guarda_acessos_e_reativar_devolve(self, casa):
        c, url = cli(casa["ada"]), f"{A}/pessoas/{casa['bia'].id}/"
        assert c.delete(url).status_code == 200
        assert papel(casa["os"], casa["bia"]) is None
        assert cli(casa["bia"]).get(f"{A}/eu/").status_code == 403
        assert c.patch(url, {"ativo": True}, format="json").status_code == 200
        assert papel(casa["os"], casa["bia"]) == 15

    def test_reativar_depois_do_prazo_nao_devolve(self, casa):
        from plane.acesso.tasks import limpar_retencao

        c, url = cli(casa["ada"]), f"{A}/pessoas/{casa['bia'].id}/"
        c.delete(url)
        Vinculo.objects.filter(user=casa["bia"]).update(guardado_ate=timezone.now() - timezone.timedelta(days=1))
        limpar_retencao()
        c.patch(url, {"ativo": True}, format="json")
        assert papel(casa["os"], casa["bia"]) is None

    def test_transferir_propriedade(self, casa):
        d = {"user_id": str(casa["bia"].id)}
        assert cli(casa["ada"]).post(f"{A}/transferir/", d, format="json").status_code == 403
        assert cli(casa["dona"]).post(f"{A}/transferir/", d, format="json").status_code == 200
        assert cli(casa["bia"]).get(f"{A}/eu/").data["proprietario"]
        assert cli(casa["dona"]).get(f"{A}/eu/").data["funcao"]["base"] == C.ADMIN

    def test_personalizada_copia_a_base_e_so_quem_pode_cria(self, casa):
        mudar(casa, C.CONVIDADO, tokens_api="nao")
        d = {"name": "Prestador", "base": C.CONVIDADO}
        assert cli(casa["ada"]).post(f"{A}/funcoes/", d, format="json").status_code == 403
        r = cli(casa["dona"]).post(f"{A}/funcoes/", d, format="json")
        col = next(f for f in r.data["funcoes"] if f["name"] == "Prestador")
        assert col["celulas"]["tokens_api"] == {"valor": "nao", "travada": False}
        assert col["celulas"]["criar_espacos"]["travada"]
        assert (
            cli(casa["dona"]).post(f"{A}/funcoes/", {"name": "X", "base": C.LIMITADO}, format="json").status_code == 400
        )
        cli(casa["dona"]).patch(f"{A}/pessoas/{casa['gil'].id}/", {"funcao_id": col["id"]}, format="json")
        assert cli(casa["gil"]).get(f"{A}/eu/").data["funcao"]["name"] == "Prestador"
        assert cli(casa["dona"]).delete(f"{A}/funcoes/{col['id']}/").status_code == 200
        assert cli(casa["gil"]).get(f"{A}/eu/").data["funcao"]["base"] == C.CONVIDADO

    def test_funcao_do_sistema_nao_pode_ser_excluida(self, casa):
        assert cli(casa["dona"]).delete(f"{A}/funcoes/{funcao(casa, C.MEMBRO).id}/").status_code == 400


class TestMatriz:
    def test_celula_travada_recusa(self, casa):
        url = f"{A}/funcoes/{funcao(casa, C.CONVIDADO).id}/permissoes/"
        r = cli(casa["dona"]).patch(url, {"mudancas": {"convidar_membros": "sim"}}, format="json")
        assert r.status_code == 409

    def test_admin_nao_se_da_auditoria(self, casa):
        url = f"{A}/funcoes/{funcao(casa, C.ADMIN).id}/permissoes/"
        assert cli(casa["ada"]).patch(url, {"mudancas": {"auditoria": "sim"}}, format="json").status_code == 403
        assert cli(casa["ada"]).get(f"{A}/auditoria/").status_code == 403
        mudar(casa, C.ADMIN, auditoria="sim")
        assert cli(casa["ada"]).get(f"{A}/auditoria/").status_code == 200

    def test_membro_nao_edita_a_matriz_e_convidado_nao_ve(self, casa):
        url = f"{A}/funcoes/{funcao(casa, C.MEMBRO).id}/permissoes/"
        assert cli(casa["bia"]).patch(url, {"mudancas": {"tokens_api": "nao"}}, format="json").status_code == 403
        assert cli(casa["bia"]).get(f"{A}/matriz/").status_code == 200
        assert cli(casa["gil"]).get(f"{A}/matriz/").status_code == 403

    def test_etapas_liga_e_desliga_para_membro(self, casa):
        url = f"{W}/projects/{casa['os'].id}/states/"
        novo = {"name": "Nova", "color": "#111111", "group": "started"}
        assert cli(casa["bia"]).post(url, novo, format="json").status_code == 200
        assert cli(casa["caio"]).post(url, novo, format="json").status_code == 403, "caio não participa do quadro"
        mudar(casa, C.MEMBRO, editar_status="nao")
        assert cli(casa["bia"]).post(url, {**novo, "name": "Outra"}, format="json").status_code == 403
        assert cli(casa["bia"]).get(url).status_code == 200

    def test_etiquetas(self, casa):
        url = f"{W}/projects/{casa['os'].id}/issue-labels/"
        assert cli(casa["bia"]).post(url, {"name": "a"}, format="json").status_code == 201
        lab = Label.objects.get(name="a")
        mudar(casa, C.MEMBRO, excluir_itens="nao")
        assert cli(casa["bia"]).delete(f"{url}{lab.id}/").status_code == 403
        mudar(casa, C.MEMBRO, excluir_itens="sim", gerenciar_tags="nao")
        assert cli(casa["bia"]).delete(f"{url}{lab.id}/").status_code == 403
        mudar(casa, C.MEMBRO, gerenciar_tags="sim")
        assert cli(casa["bia"]).delete(f"{url}{lab.id}/").status_code == 204

    def test_excluir_sim_so_criados_e_nao(self, casa):
        def card(dono):
            i = Issue.objects.create(name="x", project=casa["os"], workspace=casa["ws"])
            Issue.objects.filter(pk=i.pk).update(created_by=dono)
            return f"{W}/projects/{casa['os'].id}/issues/{i.id}/"

        bia = cli(casa["bia"])
        assert bia.delete(card(casa["dona"])).status_code == 204
        mudar(casa, C.MEMBRO, excluir_itens="so_criados")
        assert bia.delete(card(casa["dona"])).status_code == 403
        assert bia.delete(card(casa["bia"])).status_code == 204
        mudar(casa, C.MEMBRO, excluir_itens="nao")
        assert bia.delete(card(casa["bia"])).status_code == 403

    def test_membro_nao_exclui_quadro_inteiro(self, casa):
        assert cli(casa["bia"]).delete(f"{W}/projects/{casa['os'].id}/").status_code == 403

    def test_criar_quadro_segue_a_matriz(self, casa):
        d = {"name": "Novo", "identifier": "NOVO"}
        mudar(casa, C.MEMBRO, criar_espacos="nao")
        assert cli(casa["bia"]).post(f"{W}/projects/", d, format="json").status_code == 403
        assert cli(casa["gil"]).post(f"{W}/projects/", d, format="json").status_code == 403
        mudar(casa, C.MEMBRO, criar_espacos="sim")
        assert cli(casa["bia"]).post(f"{W}/projects/", d, format="json").status_code == 201

    def test_webhooks_para_membro_quando_ligado(self, casa):
        assert cli(casa["bia"]).get(f"{W}/webhooks/").status_code == 403
        mudar(casa, C.MEMBRO, integracoes_workspace="sim")
        assert cli(casa["bia"]).get(f"{W}/webhooks/").status_code == 200

    def test_token_de_api_segue_a_matriz(self, casa):
        t = APIToken.objects.create(user=casa["bia"], label="t", token="tok-1")
        c = APIClient()
        c.credentials(HTTP_X_API_KEY=t.token)
        assert c.get("/api/v1/workspaces/casa/projects/").status_code == 200
        mudar(casa, C.MEMBRO, tokens_api="nao")
        assert c.get("/api/v1/workspaces/casa/projects/").status_code == 403
        assert cli(casa["bia"]).post("/api/users/api-tokens/", {"label": "x"}, format="json").status_code == 403

    def test_token_nao_fura_a_exclusao(self, casa):
        t = APIToken.objects.create(user=casa["bia"], label="t", token="tok-2")
        i = Issue.objects.create(name="x", project=casa["os"], workspace=casa["ws"], created_by=casa["bia"])
        mudar(casa, C.MEMBRO, excluir_itens="nao")
        c = APIClient()
        c.credentials(HTTP_X_API_KEY=t.token)
        assert c.delete(f"/api/v1/workspaces/casa/projects/{casa['os'].id}/work-items/{i.id}/").status_code == 403


class TestConvites:
    def test_convite_leva_a_funcao_ate_a_entrada(self, casa):
        lim = funcao(casa, C.LIMITADO)
        d = {"emails": ["Nova@x.com"], "funcao_id": str(lim.id)}
        r = cli(casa["bia"]).post(f"{A}/convites/", d, format="json")
        assert r.status_code == 201 and "invitation_id" in r.data["convites"][0]["link"]
        lista = cli(casa["ada"]).get(f"{A}/pessoas/").data
        assert next(p for p in lista if p["email"] == "nova@x.com")["status"] == "pendente"
        nova = User.objects.create(email="nova@x.com", username="nova")
        inv = WorkspaceMemberInvite.objects.get(email="nova@x.com")
        r = cli(nova).post(f"{W}/invitations/{inv.id}/join/", {"token": inv.token, "accepted": True}, format="json")
        assert r.status_code == 200, r.data
        assert cli(nova).get(f"{A}/eu/").data["funcao"]["base"] == C.LIMITADO

    def test_quem_convida_quem(self, casa):
        def convida(quem, key, email):
            d = {"emails": [email], "funcao_id": str(funcao(casa, key).id)}
            return cli(casa[quem]).post(f"{A}/convites/", d, format="json").status_code

        assert convida("bia", C.MEMBRO, "a@x.com") == 201
        assert convida("bia", C.ADMIN, "b@x.com") == 403
        assert convida("gil", C.CONVIDADO, "c@x.com") == 403
        mudar(casa, C.MEMBRO, convidar_convidados="nao")
        assert convida("bia", C.CONVIDADO, "d@x.com") == 403
        r = cli(casa["bia"]).post(f"{W}/invitations/", {"emails": [{"email": "e@x.com", "role": 5}]}, format="json")
        assert r.status_code == 403


class TestEquipes:
    def test_ciclo_completo(self, casa):
        c = cli(casa["ada"])
        r = c.post(f"{A}/equipes/", {"name": "Técnico de Campo"}, format="json")
        assert r.data[0]["handle"] == "tecnico-de-campo"
        assert c.post(f"{A}/equipes/", {"name": "técnico de campo"}, format="json").status_code == 400
        eid = r.data[0]["id"]
        r = c.put(f"{A}/equipes/{eid}/membros/", {"user_ids": [str(casa["bia"].id)]}, format="json")
        assert r.data[0]["membros"] == [str(casa["bia"].id)]
        fora = User.objects.create(email="fora@x.com", username="fora")
        assert c.put(f"{A}/equipes/{eid}/membros/", {"user_ids": [str(fora.id)]}, format="json").status_code == 400
        assert c.patch(f"{A}/equipes/{eid}/", {"handle": "Com Espaço"}, format="json").status_code == 400
        assert c.patch(f"{A}/equipes/{eid}/", {"handle": "campo"}, format="json").data[0]["handle"] == "campo"
        assert cli(casa["bia"]).post(f"{A}/equipes/", {"name": "X"}, format="json").status_code == 403
        assert c.delete(f"{A}/equipes/{eid}/").data == []

    def test_equipe_da_acesso_e_tira(self, casa):
        e = Equipe.objects.create(workspace=casa["ws"], name="V", handle="v")
        assert compartilhar(casa, casa["vendas"], "editar", equipe_id=e).status_code == 201
        assert papel(casa["vendas"], casa["caio"]) is None
        url = f"{A}/equipes/{e.id}/membros/"
        cli(casa["ada"]).put(url, {"user_ids": [str(casa["caio"].id)]}, format="json")
        assert papel(casa["vendas"], casa["caio"]) == 15
        cli(casa["ada"]).put(url, {"user_ids": []}, format="json")
        assert papel(casa["vendas"], casa["caio"]) is None

    def test_excluir_equipe_tira_o_acesso(self, casa):
        e = Equipe.objects.create(workspace=casa["ws"], name="V", handle="v")
        S.definir_equipes_da_pessoa(casa["ws"], casa["caio"].id, ["V"])
        compartilhar(casa, casa["vendas"], "editar", equipe_id=e)
        assert papel(casa["vendas"], casa["caio"]) == 15
        cli(casa["ada"]).delete(f"{A}/equipes/{e.id}/")
        assert papel(casa["vendas"], casa["caio"]) is None


class TestContêineres:
    def fechar(self, casa, quem="dona"):
        return cli(casa[quem]).patch(f"{A}/departamentos/{casa['dep'].id}/", {"privado": True}, format="json")

    def test_fechar_mantem_quem_ja_esta_e_esconde_dos_outros(self, casa):
        assert self.fechar(casa).status_code == 200
        casa["os"].refresh_from_db()
        assert casa["os"].network == 0
        assert papel(casa["os"], casa["bia"]) == 15 and papel(casa["os"], casa["dona"]) == 20
        ids = [str(p["id"]) for p in cli(casa["caio"]).get(f"{W}/projects/").data]
        assert ids == [str(casa["vendas"].id)]
        assert cli(casa["caio"]).get(f"{W}/superseg/departamentos/").data == []
        assert len(cli(casa["bia"]).get(f"{W}/superseg/departamentos/").data) == 1

    def test_reabrir_devolve_como_era(self, casa):
        self.fechar(casa)
        cli(casa["dona"]).patch(f"{A}/departamentos/{casa['dep'].id}/", {"privado": False}, format="json")
        casa["os"].refresh_from_db()
        assert casa["os"].network == 2 and papel(casa["os"], casa["bia"]) == 15

    def test_tirar_da_lista_tira_do_quadro(self, casa):
        self.fechar(casa)
        dep = cli(casa["dona"]).get(f"{A}/itens/").data["departamentos"][0]
        c = next(c for c in dep["compartilhado"] if c["user_id"] == str(casa["bia"].id))
        assert cli(casa["dona"]).delete(f"{A}/compartilhar/{c['id']}/").status_code == 200
        assert papel(casa["os"], casa["bia"]) is None
        assert cli(casa["bia"]).get(f"{W}/projects/{casa['os'].id}/issues/").status_code == 403

    def test_sair_do_departamento_privado_nao_expoe_o_quadro(self, casa):
        self.fechar(casa)
        r = cli(casa["dona"]).put(
            f"{W}/superseg/departamentos/projeto/{casa['os'].id}/", {"departamento_id": None}, format="json"
        )
        assert r.status_code == 200
        casa["os"].refresh_from_db()
        assert casa["os"].network == 0 and papel(casa["os"], casa["bia"]) == 15

    def test_estranho_nao_move_quadro_de_departamento(self, casa):
        self.fechar(casa)
        url = f"{W}/superseg/departamentos/projeto/{casa['os'].id}/"
        assert cli(casa["caio"]).put(url, {"departamento_id": None}, format="json").status_code == 403
        url = f"{W}/superseg/departamentos/projeto/{casa['vendas'].id}/"
        r = cli(casa["caio"]).put(url, {"departamento_id": str(casa["dep"].id)}, format="json")
        assert r.status_code == 403

    def test_convidado_nao_entra_em_departamento(self, casa):
        assert compartilhar(casa, casa["dep"], "editar", "departamento", user_id=casa["gil"]).status_code == 400
        e = Equipe.objects.create(workspace=casa["ws"], name="V", handle="v")
        S.definir_equipes_da_pessoa(casa["ws"], casa["gil"].id, ["V"])
        compartilhar(casa, casa["dep"], "editar", "departamento", equipe_id=e)
        assert papel(casa["os"], casa["gil"]) is None
        compartilhar(casa, casa["os"], "total", user_id=casa["gil"])
        assert papel(casa["os"], casa["gil"]) == 15

    def test_o_quadro_vale_mais_que_o_departamento(self, casa):
        compartilhar(casa, casa["dep"], "total", "departamento", user_id=casa["caio"])
        assert papel(casa["os"], casa["caio"]) == 20
        compartilhar(casa, casa["os"], "visualizar", user_id=casa["caio"])
        assert AcessoAplicado.objects.get(project=casa["os"], user=casa["caio"]).nivel == "visualizar"

    def test_niveis_visualizar_e_comentar(self, casa):
        i = Issue.objects.create(name="x", project=casa["os"], workspace=casa["ws"])
        card = f"{W}/projects/{casa['os'].id}/issues/{i.id}/"
        coment = {"comment_html": "<p>oi</p>"}
        caio = cli(casa["caio"])
        compartilhar(casa, casa["os"], "visualizar", user_id=casa["caio"])
        assert caio.get(card).status_code == 200
        r = caio.patch(card, {"name": "y"}, format="json")
        assert r.status_code == 403 and r.data["code"] == "SO_VISUALIZAR"
        assert caio.post(f"{card}comments/", coment, format="json").status_code == 403
        compartilhar(casa, casa["os"], "comentar", user_id=casa["caio"])
        assert caio.post(f"{card}comments/", coment, format="json").status_code == 201
        assert caio.patch(card, {"name": "y"}, format="json").status_code == 403
        compartilhar(casa, casa["os"], "editar", user_id=casa["caio"])
        assert caio.patch(card, {"name": "y"}, format="json").status_code == 204

    def test_so_ver_vale_no_quadro_inteiro(self, casa):
        cli(casa["ada"]).patch(f"{A}/pessoas/{casa['gil'].id}/", {"apenas_exibicao": True}, format="json")
        compartilhar(casa, casa["os"], "editar", user_id=casa["gil"])
        r = cli(casa["gil"]).post(f"{W}/projects/{casa['os'].id}/issues/", {"name": "z"}, format="json")
        assert r.status_code == 403 and r.data["code"] == "SO_VISUALIZAR"

    def test_admin_de_fora_quando_a_gestao_esta_desligada(self, casa):
        self.fechar(casa)
        assert cli(casa["ada"]).get(f"{W}/projects/").data
        r = cli(casa["ada"]).patch(f"{A}/seguranca/", {"admins_gerenciam_privados": False}, format="json")
        assert r.status_code == 403
        cli(casa["dona"]).patch(f"{A}/seguranca/", {"admins_gerenciam_privados": False}, format="json")
        ids = [str(p["id"]) for p in cli(casa["ada"]).get(f"{W}/projects/").data]
        assert ids == [str(casa["vendas"].id)]
        r = cli(casa["ada"]).post(
            "/api/users/me/workspaces/casa/projects/invitations/", {"project_ids": [str(casa["os"].id)]}, format="json"
        )
        assert r.status_code == 403
        url = f"{A}/departamentos/{casa['dep'].id}/"
        assert cli(casa["ada"]).patch(url, {"privado": False}, format="json").status_code == 403

    def test_novos_departamentos_privados(self, casa):
        cli(casa["dona"]).patch(f"{A}/seguranca/", {"novos_privados": True}, format="json")
        r = cli(casa["ada"]).post(f"{W}/superseg/departamentos/", {"name": "Jurídico"}, format="json")
        assert r.status_code == 201
        assert [d["name"] for d in cli(casa["bia"]).get(f"{W}/superseg/departamentos/").data] == ["Comercial"]

    def test_pedido_de_acesso(self, casa):
        d = {"project_id": str(casa["vendas"].id), "mensagem": "preciso"}
        assert cli(casa["caio"]).post(f"{A}/pedidos/", d, format="json").status_code == 201
        assert cli(casa["caio"]).post(f"{A}/pedidos/", d, format="json").status_code == 400
        assert cli(casa["bia"]).get(f"{A}/pedidos/").data == []
        p = cli(casa["ada"]).get(f"{A}/pedidos/").data[0]
        assert cli(casa["caio"]).patch(f"{A}/pedidos/{p['id']}/", {"aprovar": True}, format="json").status_code == 403
        assert cli(casa["ada"]).patch(f"{A}/pedidos/{p['id']}/", {"aprovar": True}, format="json").status_code == 200
        assert papel(casa["vendas"], casa["caio"]) == 15
        cli(casa["dona"]).patch(f"{A}/seguranca/", {"pedir_edicao": False}, format="json")
        assert cli(casa["caio"]).post(f"{A}/pedidos/", d, format="json").status_code == 403


class TestSeguranca:
    def entrar(self, user):
        c = APIClient()
        c.force_login(user)
        return c

    def test_so_admin_e_valores_validos(self, casa):
        assert cli(casa["bia"]).get(f"{A}/seguranca/").status_code == 403
        c = cli(casa["ada"])
        assert c.patch(f"{A}/seguranca/", {"retencao_permissoes_dias": 10}, format="json").status_code == 400
        assert c.patch(f"{A}/seguranca/", {"inatividade_minutos": 1}, format="json").status_code == 400
        assert c.patch(f"{A}/seguranca/", {"sso": "google"}, format="json").status_code == 400
        assert c.patch(f"{A}/seguranca/", {"sessao_horas": 8}, format="json").status_code == 200
        a = Auditoria.objects.get(acao="seguranca_alterada")
        assert (a.antes, a.depois) == ({"sessao_horas": 0}, {"sessao_horas": 8})

    def test_segundo_fator_de_ponta_a_ponta(self, casa):
        Seguranca.objects.create(workspace=casa["ws"], dois_fatores="todos")
        c = self.entrar(casa["bia"])
        r = c.get(f"{W}/projects/")
        assert r.status_code == 403 and r.data["code"] == "2FA_OBRIGATORIO"
        assert c.get(f"{A}/eu/").data["dois_fatores"]["pendente"]
        url = "/api/users/me/acesso/2fa/"
        segredo = c.post(url, {"acao": "iniciar"}, format="json").data["segredo"]
        agora = int(time.time()) // 30
        assert c.post(url, {"acao": "confirmar", "codigo": "000"}, format="json").status_code == 400
        r = c.post(url, {"acao": "confirmar", "codigo": F.codigo(segredo, agora)}, format="json")
        assert r.status_code == 200 and len(r.data["codigos_recuperacao"]) == 8
        assert c.get(f"{W}/projects/").status_code == 200

        outra = self.entrar(casa["bia"])
        assert outra.get(f"{W}/projects/").data["code"] == "2FA_PENDENTE"
        assert outra.post("/api/users/api-tokens/", {"label": "x"}, format="json").status_code == 403
        assert outra.post(url, {"acao": "iniciar"}, format="json").status_code == 400
        # o mesmo código não vale duas vezes; o de recuperação vale uma
        assert (
            outra.post(url, {"acao": "verificar", "codigo": F.codigo(segredo, agora)}, format="json").status_code == 400
        )
        rec = r.data["codigos_recuperacao"][0]
        assert outra.post(url, {"acao": "verificar", "codigo": rec}, format="json").status_code == 200
        assert outra.get(f"{W}/projects/").status_code == 200
        terceira = self.entrar(casa["bia"])
        assert terceira.post(url, {"acao": "verificar", "codigo": rec}, format="json").status_code == 400

    def test_segundo_fator_trava_depois_de_cinco_erros(self, casa):
        c = self.entrar(casa["bia"])
        url = "/api/users/me/acesso/2fa/"
        c.post(url, {"acao": "iniciar"}, format="json")
        for _ in range(5):
            c.post(url, {"acao": "confirmar", "codigo": "123"}, format="json")
        assert c.post(url, {"acao": "confirmar", "codigo": "123"}, format="json").status_code == 429

    def test_totp_confere_com_a_rfc(self):
        import base64

        assert F.codigo(base64.b32encode(b"12345678901234567890").decode(), 59 // 30) == "287082"

    def test_admin_zera_o_segundo_fator(self, casa):
        F.iniciar(casa["bia"])
        SegundoFator.objects.update(confirmado=True)
        assert cli(casa["bia"]).post(f"{A}/pessoas/{casa['bia'].id}/zerar-2fa/").status_code == 403
        assert cli(casa["ada"]).post(f"{A}/pessoas/{casa['bia'].id}/zerar-2fa/").status_code == 200
        assert not F.ligado(casa["bia"])

    def test_sso_obrigatorio(self, casa):
        Seguranca.objects.create(workspace=casa["ws"], sso="google")
        assert cli(casa["bia"]).get(f"{W}/projects/").data["code"] == "SSO_OBRIGATORIO"
        User.objects.filter(pk=casa["bia"].pk).update(last_login_medium="google")
        casa["bia"].refresh_from_db()
        assert cli(casa["bia"]).get(f"{W}/projects/").status_code == 200

    def test_sessao_vence(self, casa):
        Seguranca.objects.create(workspace=casa["ws"], sessao_horas=1, inatividade_minutos=10)
        for chave, atras in (("acesso_inicio", 3700), ("acesso_visto", 700)):
            c = self.entrar(casa["bia"])
            assert c.get(f"{W}/projects/").status_code == 200
            s = c.session
            s[chave] = int(time.time()) - atras
            s.save()
            assert c.get(f"{W}/projects/").status_code == 401
            assert c.get("/api/users/me/").status_code == 401

    def test_bloquear_publico(self, casa):
        cli(casa["dona"]).patch(f"{A}/seguranca/", {"bloquear_publico": True}, format="json")
        r = cli(casa["dona"]).post(f"{W}/projects/{casa['os'].id}/project-deploy-boards/", {}, format="json")
        assert r.status_code == 403 and r.data["code"] == "PUBLICO_BLOQUEADO"

    def test_publico_exige_login(self, casa):
        from plane.db.models import DeployBoard

        b = DeployBoard.objects.create(
            entity_name="project", entity_identifier=casa["os"].id, project=casa["os"], workspace=casa["ws"]
        )
        url = f"/api/public/anchor/{b.anchor}/settings/"
        assert APIClient().get(url).status_code == 200
        Seguranca.objects.create(workspace=casa["ws"], publico_exige_login=True)
        assert APIClient().get(url).status_code == 401
        assert self.entrar(casa["bia"]).get(url).status_code == 200


class TestConexoes:
    def test_registro_listagem_e_desconexao(self, casa):
        c, url = cli(casa["bia"]), f"{A}/conexoes/"
        d = {"app": "Google Agenda", "conta": "bia@x.com", "itens": 3}
        assert c.post(url, d, format="json").status_code == 201
        assert c.post(url, {**d, "escopo": "workspace"}, format="json").status_code == 403
        assert cli(casa["caio"]).get(url).data == []
        assert cli(casa["gil"]).get(url).status_code == 403
        wh = Webhook.objects.create(workspace=casa["ws"], url="https://a.com/x", created_by=casa["dona"])
        todas = cli(casa["ada"]).get(url).data
        assert {x["app"] for x in todas} == {"Google Agenda", "Webhook"}
        ids = [x["id"] for x in todas]
        assert cli(casa["caio"]).post(f"{url}desconectar/", {"ids": ids}, format="json").status_code == 404
        r = cli(casa["ada"]).post(f"{url}desconectar/", {"ids": ids}, format="json")
        assert not any(x["conectada"] for x in r.data)
        wh.refresh_from_db()
        assert not wh.is_active and not Conexao.objects.get().conectada
        assert c.post(url, d, format="json").data["code"] == "DESCONECTADA"


def test_comando_inicial_pode_repetir(casa):
    from django.core.management import call_command

    for _ in range(2):
        call_command("acesso_inicial", workspace="casa")
    assert Equipe.objects.count() == 9
    assert Funcao.objects.filter(name="Prestador de serviços").count() == 1
