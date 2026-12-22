# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

from datetime import timedelta

import pytest
from django.utils import timezone

from plane.db.models import Issue, IssueActivity, IssueAssignee, IssueComment, State
from plane.superseg.models import CommentAssignment, TimeEntry
from plane.acesso import servicos
from plane.acesso.models import Equipe, Funcao, PermissaoFuncao
from plane.tests.contract.app.test_chat_app import client, make_issue, no_celery, team  # noqa: F401

BASE = "/api/workspaces/equipe/team-feed/people/"


def people(viewer):
    return {p["user_id"]: p for p in client(viewer).get(BASE).data}


def person(viewer, user):
    return client(viewer).get(f"{BASE}{user.id}/").data


def change(viewer, user, **data):
    return client(viewer).patch(f"{BASE}{user.id}/", data, format="json")


@pytest.fixture
def work(team):  # noqa: F811
    """Bia tem uma tarefa atrasada, uma em andamento, uma a fazer e uma entregue. Caio não entra no projeto."""
    late = make_issue(team, [team["ana"], team["bia"]], name="Atrasada")
    project = late.project
    today = timezone.localdate()
    states = {
        g: State.objects.create(name=g, group=g, color="#0f0", project=project) for g in ("unstarted", "completed")
    }
    Issue.objects.filter(pk=late.pk).update(target_date=today - timedelta(days=2))
    fields = {"project": project, "workspace": team["workspace"]}
    made = {
        "late": late,
        "doing": Issue.objects.create(name="Fazendo", state=late.state, target_date=today, **fields),
        "todo": Issue.objects.create(name="A fazer", state=states["unstarted"], **fields),
        "done": Issue.objects.create(name="Entregue", state=states["completed"], **fields),
    }
    Issue.objects.filter(pk=made["done"].pk).update(completed_at=timezone.now(), target_date=today - timedelta(days=9))
    for issue in made.values():
        IssueAssignee.objects.create(issue=issue, assignee=team["bia"], **fields)
    return made


def act(user, issue, times=1):
    for _ in range(times):
        IssueActivity.objects.create(
            issue=issue, project=issue.project, workspace=issue.workspace, actor=user, verb="updated", field="name"
        )


@pytest.mark.contract
@pytest.mark.django_db
class TestTeamPeople:
    def test_counts_and_guests(self, team, work):  # noqa: F811
        rows = people(team["ana"])
        assert set(rows) == {str(team[n].id) for n in ("ana", "bia", "caio")}
        bia = rows[str(team["bia"].id)]
        counts = [bia[k] for k in ("open_count", "doing_count", "overdue_count", "done_count")]
        assert counts == [3, 2, 1, 1]
        assert client(team["gil"]).get(BASE).status_code == 403

    def test_viewer_only_counts_tasks_they_can_open(self, team, work):  # noqa: F811
        act(team["bia"], work["doing"])
        assert people(team["caio"])[str(team["bia"].id)]["open_count"] == 0
        seen = person(team["caio"], team["bia"])
        assert all(g["count"] == 0 and g["items"] == [] for g in seen["tasks"].values())
        assert seen["activity"] == [] and seen["focus"]["items"] == []

    def test_task_groups_do_not_repeat(self, team, work):  # noqa: F811
        tasks = person(team["ana"], team["bia"])["tasks"]
        assert {k: [i["name"] for i in g["items"]] for k, g in tasks.items()} == {
            "overdue": ["Atrasada"],
            "doing": ["Fazendo"],
            "todo": ["A fazer"],
            "done": ["Entregue"],
        }

    def test_today_follows_the_viewer_clock(self, team, work):  # noqa: F811
        tomorrow = (timezone.localdate() + timedelta(days=1)).isoformat()
        url = f"{BASE}{team['bia'].id}/"
        assert client(team["ana"]).get(url, {"today": tomorrow}).data["tasks"]["overdue"]["count"] == 2
        assert client(team["ana"]).get(url, {"today": "2050-01-01"}).data["tasks"]["overdue"]["count"] == 1

    def test_focus_and_doing_now(self, team, work):  # noqa: F811
        act(team["bia"], work["doing"], 3)
        act(team["bia"], work["late"])
        IssueActivity.objects.filter(issue=work["late"]).update(created_at=timezone.now() - timedelta(hours=2))
        act(team["bia"], work["todo"])
        IssueActivity.objects.filter(issue=work["todo"]).update(created_at=timezone.now() - timedelta(days=2))
        focus = person(team["ana"], team["bia"])["focus"]
        assert [(f["issue"]["name"], f["percent"]) for f in focus["items"]] == [("Fazendo", 75), ("Atrasada", 25)]

        doing = people(team["ana"])[str(team["bia"].id)]["now"]
        assert (doing["issue"]["name"], doing["timer"]) == ("Fazendo", False)
        TimeEntry.objects.create(
            issue=work["todo"], project=work["todo"].project, user=team["bia"], started_at=timezone.now()
        )
        doing = people(team["ana"])[str(team["bia"].id)]["now"]
        assert (doing["issue"]["name"], doing["timer"]) == ("A fazer", True)

    def test_comments(self, team, work):  # noqa: F811
        issue = work["doing"]
        fields = {"issue": issue, "project": issue.project, "workspace": issue.workspace}
        asked = IssueComment.objects.create(comment_html="<p>Pode ver?</p>", actor=team["ana"], **fields)
        IssueComment.objects.create(comment_html="<p>Feito</p>", actor=team["bia"], **fields)
        pending = CommentAssignment.objects.create(
            comment=asked, issue=issue, project=issue.project, assignee=team["bia"]
        )
        seen = person(team["ana"], team["bia"])
        assert [c["text"] for c in seen["comments_to_answer"]] == ["Pode ver?"]
        assert [c["text"] for c in seen["comments_written"]] == ["Feito"]
        CommentAssignment.objects.filter(pk=pending.pk).update(resolved_at=timezone.now())
        assert person(team["ana"], team["bia"])["comments_to_answer"] == []

    def test_who_can_change_what(self, team, work):  # noqa: F811
        ana, bia, caio = team["ana"], team["bia"], team["caio"]
        assert change(caio, bia, title="x").status_code == 403
        assert change(bia, bia, title="Técnica").data["title"] == "Técnica"
        assert change(bia, bia, teams=["Financeiro"]).status_code == 403
        assert change(bia, bia, manager_id=str(caio.id)).status_code == 403
        done = change(ana, bia, teams=["Financeiro", " financeiro ", "Marketing"], manager_id=str(caio.id)).data
        assert sorted(done["teams"], key=str.casefold) == ["financeiro", "Marketing"]
        assert done["manager_id"] == str(caio.id)
        # agora Caio é gerente da Bia
        assert change(caio, bia, title="Técnica 2").status_code == 200
        assert change(ana, bia, manager_id=str(bia.id)).status_code == 400

    def test_teams_are_the_ones_that_grant_access(self, team, work):  # noqa: F811
        ana, bia, caio = team["ana"], team["bia"], team["caio"]
        change(ana, bia, teams=["Técnico"])
        equipe = Equipe.objects.get(workspace=team["workspace"], name="Técnico")
        assert list(equipe.membros.values_list("user_id", flat=True)) == [bia.id]
        assert people(caio)[str(bia.id)]["teams"] == ["Técnico"]

        # quem recebe a permissão de gerenciar equipes muda as equipes, e só elas
        assert person(caio, bia)["can_manage_teams"] is False
        contexto = servicos.contexto(caio, "equipe")
        funcao = Funcao.objects.get(workspace=team["workspace"], key=contexto.funcao_key)
        PermissaoFuncao.objects.create(funcao=funcao, chave="gerenciar_equipes", valor="sim")
        assert person(caio, bia)["can_manage_teams"] is True
        assert change(caio, bia, teams=[]).data["teams"] == []
        assert change(caio, bia, teams=["Técnico"], title="x").status_code == 403
        assert not equipe.membros.exists()

    def test_priorities(self, team, work):  # noqa: F811
        ids = [str(work["todo"].id), str(work["late"].id)]
        assert [i["id"] for i in change(team["bia"], team["bia"], priority_ids=ids).data["priorities"]] == ids
        assert [i["id"] for i in change(team["bia"], team["bia"], priority_ids=ids[::-1]).data["priorities"]] == ids[
            ::-1
        ]
        # quem não abre a tarefa não a vê na lista nem consegue pôr
        assert person(team["caio"], team["bia"])["priorities"] == []
        assert change(team["caio"], team["caio"], priority_ids=ids).status_code == 400

    def test_time_off(self, team):  # noqa: F811
        bia = team["bia"]
        url = f"{BASE}{bia.id}/time-off/"
        today = timezone.localdate()
        body = {"start_date": today.isoformat(), "end_date": (today + timedelta(days=3)).isoformat(), "note": "Férias"}
        assert client(team["caio"]).post(url, body, format="json").status_code == 403
        made = client(bia).post(url, body, format="json")
        assert made.status_code == 201
        assert people(team["ana"])[str(bia.id)]["time_off"]["note"] == "Férias"
        backwards = {**body, "end_date": (today - timedelta(days=1)).isoformat()}
        assert client(bia).post(url, backwards, format="json").status_code == 400
        assert client(bia).delete(f"{url}{made.data['id']}/").status_code == 204
        assert people(team["ana"])[str(bia.id)]["time_off"] is None

    def test_online_comes_from_having_plane_open(self, team):  # noqa: F811
        assert people(team["ana"])[str(team["bia"].id)]["online"] is False
        client(team["bia"]).get("/api/workspaces/equipe/team-feed/news/")
        assert people(team["ana"])[str(team["bia"].id)]["online"] is True
