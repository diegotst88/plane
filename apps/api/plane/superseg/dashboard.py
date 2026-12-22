# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Painel da Super Seg: números das OS de um projeto num período."""

from collections import defaultdict
from datetime import date, datetime, timedelta

from django.db.models import Count
from django.utils import timezone
from rest_framework.response import Response

from plane.app.views.base import BaseAPIView
from plane.db.models import Issue, IssueActivity, IssueAssignee, Project, State, User

from .models import CustomField, CustomFieldValue, TimeEntry


def _data(txt, padrao):
    try:
        return date.fromisoformat(txt) if txt else padrao
    except ValueError:
        return padrao


def _num(v):
    try:
        return float(v)
    except (TypeError, ValueError):
        return 0.0


class DashboardView(BaseAPIView):
    def get(self, request, slug):
        hoje = timezone.localdate()
        inicio = _data(request.GET.get("inicio"), hoje - timedelta(days=30))
        fim = _data(request.GET.get("fim"), hoje)
        projetos = Project.objects.filter(
            workspace__slug=slug, project_projectmember__member=request.user, project_projectmember__is_active=True
        ).distinct()
        pid = request.GET.get("projeto")
        if pid:
            projetos = projetos.filter(id=pid)
        pids = list(projetos.values_list("id", flat=True))
        issues = Issue.issue_objects.filter(project_id__in=pids)
        abertas = issues.filter(state__group__in=["backlog", "unstarted", "started"])
        ini_dt = timezone.make_aware(datetime.combine(inicio, datetime.min.time()))
        fim_dt = timezone.make_aware(datetime.combine(fim, datetime.max.time()))

        # campo de valor (dinheiro) e campos de lista usados para agrupar
        campos = list(CustomField.objects.filter(project_id__in=pids))
        campo_valor = [c.id for c in campos if c.field_type == "money" and "budget" not in c.name.lower()]
        valores = defaultdict(float)
        for iid, v in CustomFieldValue.objects.filter(field_id__in=campo_valor, issue__in=issues).values_list(
            "issue_id", "value"
        ):
            valores[iid] += _num(v)

        # por etapa (abertas e total), com valor
        etapas = []
        for st in State.objects.filter(project_id__in=pids).order_by("project_id", "sequence"):
            ids = list(issues.filter(state=st).values_list("id", flat=True))
            if not ids and st.group in ("completed", "cancelled"):
                continue
            etapas.append(
                {
                    "id": str(st.id),
                    "nome": st.name,
                    "cor": st.color,
                    "grupo": st.group,
                    "qtd": len(ids),
                    "valor": round(sum(valores.get(i, 0) for i in ids), 2),
                }
            )

        # agrupamentos por campos de lista (vendedora, departamento, tipo de cliente...)
        grupos = {}
        nomes_usuarios = {
            str(k): v
            for k, v in User.objects.filter(member_project__project_id__in=pids).values_list("id", "display_name")
        }
        abertas_ids = set(abertas.values_list("id", flat=True))
        for c in campos:
            if c.field_type not in ("select", "multi_select", "user"):
                continue
            nomes = {o.get("id"): o.get("name") for o in c.options or []}
            cores = {o.get("id"): o.get("color") for o in c.options or []}
            agg = defaultdict(lambda: {"qtd": 0, "abertas": 0, "valor": 0.0, "cor": None})
            for iid, v in CustomFieldValue.objects.filter(field=c, issue__in=issues).values_list("issue_id", "value"):
                for op in v if isinstance(v, list) else [v]:
                    if c.field_type == "user":
                        nome = nomes_usuarios.get(str(op))
                    else:
                        nome = nomes.get(op)
                    if not nome:
                        continue
                    g = agg[nome]
                    g["qtd"] += 1
                    g["abertas"] += 1 if iid in abertas_ids else 0
                    g["valor"] += valores.get(iid, 0)
                    g["cor"] = cores.get(op)
            if agg:
                grupos[c.name] = sorted(
                    [{"nome": k, **v, "valor": round(v["valor"], 2)} for k, v in agg.items()], key=lambda x: -x["qtd"]
                )[:15]

        # atrasadas
        atrasadas_qs = abertas.filter(target_date__lt=hoje).select_related("project", "state").order_by("target_date")
        atrasadas = [
            {
                "id": str(i.id),
                "ident": f"{i.project.identifier}-{i.sequence_id}",
                "nome": i.name,
                "prazo": i.target_date,
                "dias": (hoje - i.target_date).days,
                "etapa": i.state.name if i.state else "",
            }
            for i in atrasadas_qs[:15]
        ]
        por_resp = (
            IssueAssignee.objects.filter(issue__in=atrasadas_qs)
            .values("assignee__display_name")
            .annotate(qtd=Count("id"))
            .order_by("-qtd")[:10]
        )

        # criadas x concluídas por semana (12 semanas)
        semanas = []
        seg = hoje - timedelta(days=hoje.weekday())
        for k in range(11, -1, -1):
            a = seg - timedelta(weeks=k)
            b = a + timedelta(days=7)
            semanas.append(
                {
                    "semana": a.isoformat(),
                    "criadas": issues.filter(created_at__date__gte=a, created_at__date__lt=b).count(),
                    "concluidas": issues.filter(completed_at__date__gte=a, completed_at__date__lt=b).count(),
                }
            )

        # horas lançadas no período, por pessoa
        horas = defaultdict(int)
        entradas = TimeEntry.objects.filter(project_id__in=pids, started_at__gte=ini_dt, started_at__lte=fim_dt)
        ctx = getattr(request, "_acesso_contexto", None)
        if ctx and not ctx.pode("planilhas_horas"):
            entradas = entradas.filter(user=request.user)
        for nome, seg_, ini, fim_e in entradas.values_list(
            "user__display_name", "duration_seconds", "started_at", "ended_at"
        ):
            horas[nome] += seg_ if fim_e else int((timezone.now() - ini).total_seconds())

        # tempo médio em cada etapa, pelas mudanças de etapa do período
        mudancas = (
            IssueActivity.objects.filter(
                project_id__in=pids, field="state", created_at__gte=ini_dt - timedelta(days=180), created_at__lte=fim_dt
            )
            .order_by("issue_id", "created_at")
            .values_list("issue_id", "created_at", "old_identifier", "new_identifier")
        )
        criado = dict(issues.values_list("id", "created_at"))
        nomes_etapa = {str(s.id): (s.name, s.color) for s in State.all_state_objects.filter(project_id__in=pids)}
        soma, conta = defaultdict(float), defaultdict(int)
        anterior = {}
        for iid, quando, old, _new in mudancas:
            desde = anterior.get(iid) or criado.get(iid)
            if desde and old and ini_dt <= quando <= fim_dt:
                soma[str(old)] += (quando - desde).total_seconds()
                conta[str(old)] += 1
            anterior[iid] = quando
        tempo_medio = sorted(
            [
                {
                    "nome": nomes_etapa.get(k, ("(removida)", "#999"))[0],
                    "cor": nomes_etapa.get(k, ("", "#999"))[1],
                    "media_segundos": int(soma[k] / conta[k]),
                    "passagens": conta[k],
                }
                for k in soma
                if conta[k]
            ],
            key=lambda x: -x["media_segundos"],
        )

        return Response(
            {
                "periodo": {"inicio": inicio, "fim": fim},
                "projetos": [{"id": str(p.id), "nome": p.name} for p in projetos],
                "kpis": {
                    "abertas": abertas.count(),
                    "atrasadas": atrasadas_qs.count(),
                    "criadas_periodo": issues.filter(created_at__gte=ini_dt, created_at__lte=fim_dt).count(),
                    "concluidas_periodo": issues.filter(completed_at__gte=ini_dt, completed_at__lte=fim_dt).count(),
                    "valor_aberto": round(sum(valores.get(i, 0) for i in abertas_ids), 2),
                    "valor_concluido_periodo": round(
                        sum(
                            valores.get(i, 0)
                            for i in issues.filter(completed_at__gte=ini_dt, completed_at__lte=fim_dt).values_list(
                                "id", flat=True
                            )
                        ),
                        2,
                    ),
                    "horas_periodo": round(sum(horas.values()) / 3600, 1),
                },
                "etapas": etapas,
                "grupos": grupos,
                "atrasadas": atrasadas,
                "atrasadas_por_responsavel": [{"nome": r["assignee__display_name"], "qtd": r["qtd"]} for r in por_resp],
                "semanas": semanas,
                "horas": sorted(
                    [{"nome": k, "horas": round(v / 3600, 1)} for k, v in horas.items()], key=lambda x: -x["horas"]
                ),
                "tempo_medio": tempo_medio,
            }
        )
