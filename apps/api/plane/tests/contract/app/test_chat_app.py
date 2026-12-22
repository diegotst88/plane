# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

import pytest
from rest_framework.test import APIClient

from plane.db.models import (
    ChatConversation,
    ChatMember,
    Issue,
    Project,
    ProjectMember,
    State,
    User,
    Workspace,
    WorkspaceMember,
)

BASE = "/api/workspaces/equipe/chat"


@pytest.fixture(autouse=True)
def no_celery(mock_celery):
    return mock_celery


@pytest.fixture
def team(db):
    """Ana (admin), Bia e Caio (membros), Gil (convidado) no mesmo workspace."""
    people = {}
    for name, role in (("ana", 20), ("bia", 15), ("caio", 15), ("gil", 5)):
        people[name] = User.objects.create(email=f"{name}@x.com", username=name, first_name=name.title())
        if name == "ana":
            people["workspace"] = Workspace.objects.create(name="Equipe", slug="equipe", owner=people["ana"])
        WorkspaceMember.objects.create(workspace=people["workspace"], member=people[name], role=role)
    return people


def client(user):
    c = APIClient()
    c.force_authenticate(user=user)
    return c


def open_direct(sender, *others):
    r = client(sender).post(
        f"{BASE}/conversations/", {"type": "direct", "member_ids": [str(o.id) for o in others]}, format="json"
    )
    assert r.status_code == 201, r.data
    return r.data


def send(user, conversation_id, text, **extra):
    return client(user).post(
        f"{BASE}/conversations/{conversation_id}/messages/", {"text": text, **extra}, format="json"
    )


def inbox(user):
    return {c["id"]: c for c in client(user).get(f"{BASE}/conversations/").data}


def make_issue(team, members, name="Laudo NR-12"):
    project = Project.objects.create(name="Ordens", identifier="OS", workspace=team["workspace"])
    for m in members:
        ProjectMember.objects.create(project=project, workspace=team["workspace"], member=m, role=15)
    state = State.objects.create(name="Técnico", group="started", color="#f00", project=project)
    return Issue.objects.create(name=name, project=project, workspace=team["workspace"], state=state)


@pytest.mark.contract
@pytest.mark.django_db
class TestChat:
    def test_team_channel_is_created_once_and_hidden_from_guests(self, team):
        for name in ("ana", "bia"):
            channels = list(inbox(team[name]).values())
            assert [c["name"] for c in channels] == ["Equipe"]
        assert ChatConversation.objects.count() == 1
        assert inbox(team["gil"]) == {}

    def test_direct_conversation_is_reused_and_private(self, team):
        first = open_direct(team["ana"], team["bia"])
        assert open_direct(team["bia"], team["ana"])["id"] == first["id"]
        assert open_direct(team["ana"], team["bia"], team["caio"])["id"] != first["id"]

        url = f"{BASE}/conversations/{first['id']}/messages/"
        assert client(team["caio"]).get(url).status_code == 404
        assert send(team["caio"], first["id"], "oi").status_code == 404
        assert first["id"] not in inbox(team["caio"])

    def test_outsider_has_no_access(self, team):
        stranger = User.objects.create(email="z@x.com", username="z")
        assert client(stranger).get(f"{BASE}/conversations/").status_code == 403
        r = client(team["ana"]).post(
            f"{BASE}/conversations/", {"type": "direct", "member_ids": [str(stranger.id)]}, format="json"
        )
        assert r.status_code == 400

    def test_unread_and_mentions_until_read(self, team):
        c = open_direct(team["ana"], team["bia"])["id"]
        send(team["ana"], c, "bom dia")
        message = send(team["ana"], c, f"<@{team['bia'].id}> viu isso?").data

        mine, hers = inbox(team["ana"])[c], inbox(team["bia"])[c]
        assert (mine["unread_count"], mine["mention_count"]) == (0, 0)
        assert (hers["unread_count"], hers["mention_count"]) == (2, 1)

        send(team["ana"], c, "chegou depois")
        read = client(team["bia"]).post(f"{BASE}/conversations/{c}/read/", {"message_id": message["id"]}, format="json")
        assert read.status_code == 204
        assert inbox(team["bia"])[c]["unread_count"] == 1

    def test_mention_of_someone_outside_the_conversation_is_ignored(self, team):
        c = open_direct(team["ana"], team["bia"])["id"]
        send(team["ana"], c, f"<@{team['caio'].id}> oi")
        assert ChatConversation.objects.get(pk=c).messages.get().mentions == []

    def test_issue_card_only_for_who_can_open_it(self, team):
        issue = make_issue(team, [team["ana"]])
        c = open_direct(team["ana"], team["bia"])["id"]
        card = send(team["ana"], c, f"olha <#{issue.id}>").data["issues"][0]
        assert (card["identifier"], card["name"], card["state_name"]) == (
            f"OS-{issue.sequence_id}",
            "Laudo NR-12",
            "Técnico",
        )
        r = client(team["bia"]).get(f"{BASE}/conversations/{c}/messages/")
        assert r.data["messages"][0]["issues"] == []

    def test_issue_search(self, team):
        issue = make_issue(team, [team["ana"], team["bia"]])
        for query in ("", "laudo", "nr-12", f"os-{issue.sequence_id}"):
            r = client(team["ana"]).get(f"{BASE}/issues/", {"search": query})
            assert [i["id"] for i in r.data] == [str(issue.id)], query
        assert client(team["caio"]).get(f"{BASE}/issues/").data == []

    def test_edit_and_delete_only_own_message(self, team):
        c = open_direct(team["ana"], team["bia"])["id"]
        m = send(team["ana"], c, "erado").data["id"]
        url = f"{BASE}/conversations/{c}/messages/{m}/"
        assert client(team["bia"]).patch(url, {"text": "x"}, format="json").status_code == 404
        assert client(team["bia"]).delete(url).status_code == 404

        edited = client(team["ana"]).patch(url, {"text": "errado"}, format="json").data
        assert edited["text"] == "errado" and edited["edited_at"]

        reply = send(team["bia"], c, "ok", reply_to=m).data
        assert reply["reply_to"]["text"] == "errado"
        assert client(team["ana"]).delete(url).status_code == 204
        left = client(team["bia"]).get(f"{BASE}/conversations/{c}/messages/").data["messages"]
        assert [x["id"] for x in left] == [reply["id"]]
        assert left[0]["reply_to"] is None or left[0]["reply_to"]["text"] is None

    def test_reaction_toggles(self, team):
        c = open_direct(team["ana"], team["bia"])["id"]
        m = send(team["ana"], c, "pronto").data["id"]
        url = f"{BASE}/conversations/{c}/messages/{m}/reactions/"
        on = client(team["bia"]).post(url, {"emoji": "👍"}, format="json").data
        assert on["reactions"] == [{"emoji": "👍", "user_ids": [str(team["bia"].id)]}]
        assert client(team["bia"]).post(url, {"emoji": "👍"}, format="json").data["reactions"] == []

    def test_private_channel(self, team):
        r = client(team["ana"]).post(
            f"{BASE}/conversations/",
            {"type": "channel", "name": "#Financeiro", "is_private": True, "member_ids": [str(team["bia"].id)]},
            format="json",
        )
        c = r.data["id"]
        assert r.data["name"] == "Financeiro"
        assert c in inbox(team["bia"]) and c not in inbox(team["caio"])

        url = f"{BASE}/conversations/{c}/"
        body = {"member_ids": [str(team["caio"].id)]}
        assert client(team["bia"]).patch(url, body, format="json").status_code == 403
        assert client(team["ana"]).patch(url, body, format="json").status_code == 200
        assert c in inbox(team["caio"])
        assert client(team["bia"]).delete(url).status_code == 403
        assert client(team["ana"]).delete(url).status_code == 204
        assert c not in inbox(team["ana"])

    def test_team_channel_cannot_be_deleted(self, team):
        c = next(iter(inbox(team["ana"])))
        assert client(team["ana"]).delete(f"{BASE}/conversations/{c}/").status_code == 403

    def test_pagination(self, team):
        c = open_direct(team["ana"], team["bia"])["id"]
        for i in range(53):
            send(team["ana"], c, f"m{i}")
        url = f"{BASE}/conversations/{c}/messages/"
        page = client(team["bia"]).get(url).data
        assert page["has_more"] and [page["messages"][0]["text"], page["messages"][-1]["text"]] == ["m3", "m52"]
        older = client(team["bia"]).get(url, {"before": page["messages"][0]["created_at"].isoformat()}).data
        assert not older["has_more"] and [m["text"] for m in older["messages"]] == ["m0", "m1", "m2"]

    def test_empty_or_huge_message_is_rejected(self, team):
        c = open_direct(team["ana"], team["bia"])["id"]
        for text in ("", "   ", "a" * 5001, None):
            assert send(team["ana"], c, text).status_code == 400

    def test_removed_member_loses_access(self, team):
        c = open_direct(team["ana"], team["bia"])["id"]
        WorkspaceMember.objects.filter(member=team["bia"]).update(is_active=False)
        assert client(team["bia"]).get(f"{BASE}/conversations/{c}/messages/").status_code == 403
        assert ChatMember.objects.filter(conversation_id=c).count() == 2
