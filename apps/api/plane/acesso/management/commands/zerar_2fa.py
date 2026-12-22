# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.
from django.core.management.base import BaseCommand

from plane.acesso.models import Seguranca, SegundoFator
from plane.db.models import User


class Command(BaseCommand):
    help = "Desliga a verificação em duas etapas de uma pessoa que perdeu o celular e os códigos de recuperação."

    def add_arguments(self, parser):
        parser.add_argument("email")
        parser.add_argument("--desobrigar", action="store_true", help="Também deixa de exigir 2FA e SSO de todos.")

    def handle(self, *args, **o):
        user = User.objects.get(email=o["email"].lower())
        SegundoFator.all_objects.filter(user=user).delete()
        if o["desobrigar"]:
            Seguranca.objects.all().update(dois_fatores="nao", sso="")
        self.stdout.write("Pronto.")
