# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.
from django.core.management.base import BaseCommand

from plane.acesso import catalogo as C
from plane.acesso import servicos as S
from plane.acesso.cores import cor
from plane.acesso.models import Equipe, Funcao
from plane.db.models import Workspace

EQUIPES = [
    "Medicina",
    "Técnico",
    "Financeiro",
    "Comercial",
    "Marketing",
    "Facilities",
    "Super Time",
    "Gestores",
    "eSocial",
]


class Command(BaseCommand):
    help = "Cria as 9 equipes e a função Prestador de serviços do ClickUp. Pode rodar de novo sem duplicar."

    def add_arguments(self, parser):
        parser.add_argument("--workspace", required=True)

    def handle(self, *args, **o):
        ws = Workspace.objects.get(slug=o["workspace"])
        S.garantir_funcoes(ws)
        for nome in EQUIPES:
            if not Equipe.objects.filter(workspace=ws, name__iexact=nome).exists():
                Equipe.objects.create(workspace=ws, name=nome, handle=S.gerar_handle(ws, nome), color=cor(nome))
        if not Funcao.objects.filter(workspace=ws, key="prestador-de-servicos").exists():
            Funcao.objects.create(
                workspace=ws, key="prestador-de-servicos", name="Prestador de serviços", base=C.CONVIDADO
            )
        self.stdout.write(f"Pronto: {Equipe.objects.filter(workspace=ws).count()} equipes em {ws.name}.")
