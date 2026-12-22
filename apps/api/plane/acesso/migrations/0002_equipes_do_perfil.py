# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.
import re
import unicodedata

from django.db import migrations

CORES = ["#14234b", "#0f766e", "#b45309", "#9d174d", "#4338ca", "#15803d", "#b91c1c", "#0369a1", "#6d28d9", "#4d7c0f"]


def copiar(apps, schema_editor):
    """Os nomes de equipe digitados no perfil das pessoas viram equipes de verdade."""
    Perfil = apps.get_model("db", "TeamProfile")
    Equipe = apps.get_model("acesso", "Equipe")
    Membro = apps.get_model("acesso", "EquipeMembro")
    for p in Perfil.objects.filter(deleted_at__isnull=True):
        for nome in p.teams or []:
            nome = str(nome).strip()[:80]
            if not nome:
                continue
            e = Equipe.objects.filter(workspace_id=p.workspace_id, name__iexact=nome).first()
            if e is None:
                base = unicodedata.normalize("NFKD", nome).encode("ascii", "ignore").decode().lower()
                base = re.sub(r"[^a-z0-9]+", "-", base).strip("-")[:70] or "equipe"
                handle, n = base, 2
                while Equipe.objects.filter(workspace_id=p.workspace_id, handle=handle).exists():
                    handle, n = f"{base}-{n}", n + 1
                e = Equipe.objects.create(
                    workspace_id=p.workspace_id,
                    name=nome,
                    handle=handle,
                    color=CORES[sum(ord(c) for c in nome) % len(CORES)],
                )
            Membro.objects.get_or_create(equipe=e, user_id=p.member_id)


class Migration(migrations.Migration):
    dependencies = [("acesso", "0001_inicial"), ("db", "0130_team")]
    operations = [migrations.RunPython(copiar, migrations.RunPython.noop)]
