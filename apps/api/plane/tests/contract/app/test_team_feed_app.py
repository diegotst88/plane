# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

from datetime import timedelta

import pytest
from django.utils import timezone

from plane.db.models import FileAsset, TeamPost
from plane.tests.contract.app.test_chat_app import client, make_issue, no_celery, team  # noqa: F401

BASE = "/api/workspaces/equipe/team-feed"
POSTS = f"{BASE}/posts/"


def publish(user, text="Bom dia, equipe", **extra):
    return client(user).post(POSTS, {"text": text, **extra}, format="json")


def feed(user, **params):
    return client(user).get(POSTS, params).data


def news(user):
    return client(user).get(f"{BASE}/news/").data


def vote(user, post, index):
    option_id = post["poll"]["options"][index]["id"]
    return client(user).post(f"{POSTS}{post['id']}/vote/", {"option_id": option_id}, format="json")


def tally(post):
    return [len(o["voter_ids"]) for o in post["poll"]["options"]]


@pytest.mark.contract
@pytest.mark.django_db
class TestTeamFeed:
    def test_team_sees_posts_and_guests_do_not(self, team):  # noqa: F811
        assert publish(team["bia"]).status_code == 201
        assert [p["text"] for p in feed(team["ana"])["posts"]] == ["Bom dia, equipe"]
        assert client(team["gil"]).get(POSTS).status_code == 403
        assert client(team["gil"]).get(f"{BASE}/news/").status_code == 403
        assert publish(team["gil"]).status_code == 403

    def test_empty_and_too_long_posts_are_refused(self, team):  # noqa: F811
        assert publish(team["ana"], "   ").status_code == 400
        assert publish(team["ana"], "x" * 5001).status_code == 400

    def test_pinned_first_and_only_admin_pins(self, team):  # noqa: F811
        first = publish(team["bia"], "Aviso").data
        publish(team["bia"], "Outro")
        url = f"{POSTS}{first['id']}/"
        assert client(team["bia"]).patch(url, {"is_pinned": True}, format="json").status_code == 403
        assert client(team["ana"]).patch(url, {"is_pinned": True}, format="json").data["is_pinned"] is True
        page = feed(team["caio"], limit=1)
        assert [p["text"] for p in page["posts"]] == ["Aviso"]
        assert page["has_more"] is True
        assert feed(team["caio"])["has_more"] is False

    def test_only_author_edits_and_author_or_admin_deletes(self, team):  # noqa: F811
        post = publish(team["bia"]).data
        url = f"{POSTS}{post['id']}/"
        assert client(team["ana"]).patch(url, {"text": "x"}, format="json").status_code == 403
        assert client(team["bia"]).patch(url, {"text": "Boa tarde"}, format="json").data["edited_at"]
        assert client(team["caio"]).delete(url).status_code == 403
        assert client(team["ana"]).delete(url).status_code == 204
        assert feed(team["bia"])["posts"] == []
        assert client(team["bia"]).get(f"{url}comments/").status_code == 404

    def test_single_choice_vote_moves_and_can_be_removed(self, team):  # noqa: F811
        post = publish(team["ana"], "Almoço?", poll={"options": ["Pizza", "Churrasco"]}).data
        assert tally(vote(team["bia"], post, 0).data) == [1, 0]
        assert tally(vote(team["bia"], post, 1).data) == [0, 1]
        assert tally(vote(team["caio"], post, 1).data) == [0, 2]
        assert tally(vote(team["bia"], post, 1).data) == [0, 1]

    def test_multiple_choice_and_closing(self, team):  # noqa: F811
        post = publish(team["bia"], "Dias?", poll={"options": ["Seg", "Ter", " "], "multiple": True}).data
        vote(team["caio"], post, 0)
        assert tally(vote(team["caio"], post, 1).data) == [1, 1]
        url = f"{POSTS}{post['id']}/"
        assert client(team["caio"]).patch(url, {"close_poll": True}, format="json").status_code == 403
        assert client(team["bia"]).patch(url, {"close_poll": True}, format="json").data["poll"]["closed"] is True
        assert vote(team["ana"], post, 0).status_code == 400

    def test_poll_closes_by_itself(self, team):  # noqa: F811
        future = (timezone.now() + timedelta(days=1)).isoformat()
        post = publish(team["ana"], "?", poll={"options": ["a", "b"], "closes_at": future}).data
        assert post["poll"]["closed"] is False
        TeamPost.objects.update(poll_closes_at=timezone.now() - timedelta(minutes=1))
        assert vote(team["bia"], post, 0).status_code == 400

    @pytest.mark.parametrize(
        "poll",
        [
            {"options": ["só uma"]},
            {"options": ["a", "A"]},
            {"options": [str(i) for i in range(11)]},
            {"options": ["a", "b"], "closes_at": "2020-01-01T00:00:00Z"},
            {"options": ["a", "b"], "closes_at": "ontem"},
            {"options": "ab"},
            ["a", "b"],
        ],
    )
    def test_bad_polls_are_refused(self, team, poll):  # noqa: F811
        assert publish(team["ana"], "?", poll=poll).status_code == 400
        assert TeamPost.objects.count() == 0

    def test_vote_needs_an_option_of_that_post(self, team):  # noqa: F811
        one = publish(team["ana"], "1", poll={"options": ["a", "b"]}).data
        two = publish(team["ana"], "2", poll={"options": ["a", "b"]}).data
        option_id = two["poll"]["options"][0]["id"]
        r = client(team["bia"]).post(f"{POSTS}{one['id']}/vote/", {"option_id": option_id}, format="json")
        assert r.status_code == 400

    def test_reactions_toggle(self, team):  # noqa: F811
        url = f"{POSTS}{publish(team['ana']).data['id']}/reactions/"
        assert client(team["bia"]).post(url, {"emoji": "👏"}, format="json").data["reactions"] == [
            {"emoji": "👏", "user_ids": [str(team["bia"].id)]}
        ]
        assert client(team["bia"]).post(url, {"emoji": "👏"}, format="json").data["reactions"] == []

    def test_comments(self, team):  # noqa: F811
        post = publish(team["ana"]).data
        url = f"{POSTS}{post['id']}/comments/"
        comment = client(team["bia"]).post(url, {"text": "Boa!"}, format="json").data
        assert [c["text"] for c in client(team["caio"]).get(url).data] == ["Boa!"]
        assert feed(team["caio"])["posts"][0]["comment_count"] == 1
        assert client(team["caio"]).delete(f"{url}{comment['id']}/").status_code == 403
        assert client(team["bia"]).delete(f"{url}{comment['id']}/").status_code == 204
        assert feed(team["caio"])["posts"][0]["comment_count"] == 0

    def test_task_card_only_for_who_can_open_it(self, team):  # noqa: F811
        issue = make_issue(team, [team["ana"], team["bia"]])
        publish(team["ana"], f"Vejam <#{issue.id}>")
        assert feed(team["bia"])["posts"][0]["issues"][0]["identifier"].startswith("OS-")
        assert feed(team["caio"])["posts"][0]["issues"] == []

    def test_images_must_be_own_uploads_to_the_feed(self, team):  # noqa: F811
        def asset(owner, **extra):
            fields = {"entity_type": "TEAM_POST", "is_uploaded": True, **extra}
            a = FileAsset.objects.create(workspace=team["workspace"], asset="x/y.png", attributes={}, **fields)
            FileAsset.objects.filter(pk=a.pk).update(created_by=owner)
            return str(a.id)

        good = asset(team["ana"])
        r = publish(team["ana"], "", image_ids=[good])
        assert r.status_code == 201
        assert r.data["images"][0]["url"] == f"/api/assets/v2/workspaces/equipe/{good}/"
        assert publish(team["bia"], "", image_ids=[good]).status_code == 400
        assert publish(team["ana"], "", image_ids=[asset(team["ana"], is_uploaded=False)]).status_code == 400
        assert publish(team["ana"], "", image_ids=[asset(team["ana"], entity_type="USER_AVATAR")]).status_code == 400

    def test_news(self, team):  # noqa: F811
        ana, bia, caio = team["ana"], team["bia"], team["caio"]
        post = publish(ana, f"Parabéns <@{bia.id}>").data
        assert news(ana) == []
        assert news(bia)[0]["mentions_me"] is True
        assert news(caio)[0]["mentions_me"] is False

        client(caio).post(f"{POSTS}{post['id']}/comments/", {"text": "👏"}, format="json")
        assert [n["kind"] for n in news(ana)] == ["comment"]
        assert [n["kind"] for n in news(bia)] == ["post"]

        latest = news(bia)[0]["created_at"]
        r = client(bia).post(f"{BASE}/news/", {"seen_at": latest.isoformat()}, format="json")
        assert r.status_code == 204
        assert news(bia) == []
        client(caio).post(f"{POSTS}{post['id']}/comments/", {"text": f"oi <@{bia.id}>"}, format="json")
        assert [n["kind"] for n in news(bia)] == ["comment"]
