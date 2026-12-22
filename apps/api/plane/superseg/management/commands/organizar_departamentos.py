# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Cria os departamentos padrão, põe quadros neles e faz os quadros abrirem em kanban.

Exemplo:
  python manage.py organizar_departamentos --workspace super-seg --quadro "OS=SGI"
"""

from django.core.management.base import BaseCommand, CommandError

from plane.db.models import Project, ProjectUserProperty, Workspace
from plane.superseg.departamentos import criar_padrao
from plane.superseg.models import Departamento, ProjetoDepartamento
from plane.superseg.signals import _kanban


class Command(BaseCommand):
    help = "Cria os departamentos padrão e organiza os quadros dentro deles"

    def add_arguments(self, parser):
        parser.add_argument("--workspace", required=True, help="slug do espaço de trabalho, ex.: super-seg")
        parser.add_argument(
            "--quadro",
            action="append",
            default=[],
            help='IDENTIFICADOR=Departamento, ex.: "OS=SGI" (pode repetir)',
        )
        parser.add_argument(
            "--sem-kanban", action="store_true", help="não troca a visualização atual dos quadros para kanban"
        )

    def handle(self, *args, **o):
        ws = Workspace.objects.filter(slug=o["workspace"]).first()
        if not ws:
            raise CommandError(f"Espaço de trabalho {o['workspace']} não encontrado")
        criar_padrao(ws)
        self.stdout.write(
            "Departamentos: " + ", ".join(Departamento.objects.filter(workspace=ws).values_list("name", flat=True))
        )
        for item in o["quadro"]:
            ident, _, nome = item.partition("=")
            projeto = Project.objects.filter(workspace=ws, identifier=ident.strip().upper()).first()
            dep = Departamento.objects.filter(workspace=ws, name__iexact=nome.strip()).first()
            if not projeto or not dep:
                self.stderr.write(f"Pulei {item}: quadro ou departamento não encontrado")
                continue
            ProjetoDepartamento.all_objects.filter(project=projeto).delete()
            ProjetoDepartamento.objects.create(project=projeto, departamento=dep)
            self.stdout.write(f"{projeto.name} -> {dep.name}")
        if not o["sem_kanban"]:
            n = 0
            for prop in ProjectUserProperty.objects.filter(workspace=ws):
                if (prop.display_filters or {}).get("layout") != "kanban":
                    prop.display_filters = _kanban(prop.display_filters)
                    prop.save(update_fields=["display_filters"])
                    n += 1
            self.stdout.write(f"Quadros trocados para kanban: {n}")
