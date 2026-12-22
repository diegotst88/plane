# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.
from django.urls import path

from . import views as v

A = "workspaces/<str:slug>/acesso/"

urlpatterns = [
    path("users/me/acesso/2fa/", v.DoisFatoresView.as_view()),
    path(A + "eu/", v.EuView.as_view()),
    path(A + "pessoas/", v.PessoasView.as_view()),
    path(A + "pessoas/exportar/", v.PessoasExportarView.as_view()),
    path(A + "pessoas/<uuid:user_id>/", v.PessoaView.as_view()),
    path(A + "pessoas/<uuid:user_id>/link-login/", v.LinkLoginView.as_view()),
    path(A + "pessoas/<uuid:user_id>/zerar-2fa/", v.ZerarDoisFatoresView.as_view()),
    path(A + "transferir/", v.TransferirView.as_view()),
    path(A + "convites/", v.ConvitesView.as_view()),
    path(A + "convites/<uuid:pk>/", v.ConviteView.as_view()),
    path(A + "equipes/", v.EquipesView.as_view()),
    path(A + "equipes/<uuid:pk>/", v.EquipeView.as_view()),
    path(A + "equipes/<uuid:pk>/membros/", v.EquipeMembrosView.as_view()),
    path(A + "matriz/", v.MatrizView.as_view()),
    path(A + "funcoes/", v.FuncoesView.as_view()),
    path(A + "funcoes/<uuid:pk>/", v.FuncaoView.as_view()),
    path(A + "funcoes/<uuid:pk>/permissoes/", v.FuncaoPermissoesView.as_view()),
    path(A + "itens/", v.AcessosView.as_view()),
    path(A + "departamentos/<uuid:pk>/", v.DepartamentoAcessoView.as_view()),
    path(A + "quadros/<uuid:pk>/", v.QuadroAcessoView.as_view()),
    path(A + "compartilhar/", v.CompartilharView.as_view()),
    path(A + "compartilhar/<uuid:pk>/", v.CompartilhamentoView.as_view()),
    path(A + "pedidos/", v.PedidosView.as_view()),
    path(A + "pedidos/<uuid:pk>/", v.PedidoView.as_view()),
    path(A + "seguranca/", v.SegurancaView.as_view()),
    path(A + "auditoria/", v.AuditoriaView.as_view()),
    path(A + "conexoes/", v.ConexoesView.as_view()),
    path(A + "conexoes/desconectar/", v.ConexoesDesconectarView.as_view()),
]
