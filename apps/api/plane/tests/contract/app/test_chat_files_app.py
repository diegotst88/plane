# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

from unittest.mock import patch

import pytest

from plane.db.models import FileAsset

from .test_chat_app import BASE, client, no_celery, open_direct, send, team  # noqa: F401


@pytest.fixture(autouse=True)
def storage():
    """Armazenamento de mentira: tudo que foi preparado conta como recebido, a menos que o teste mude."""
    with patch("plane.app.views.chat.base.S3Storage") as fake:
        fake.return_value.generate_presigned_post.return_value = {"url": "http://s3/", "fields": {}}
        fake.return_value.generate_presigned_url.return_value = "http://s3/assinado"
        fake.return_value.get_object_metadata.return_value = {"ContentLength": 1234}
        yield fake.return_value


def upload(user, conversation_id, name="laudo.pdf", type="application/pdf", size=2000, **extra):
    return client(user).post(
        f"{BASE}/conversations/{conversation_id}/files/",
        {"name": name, "type": type, "size": size, **extra},
        format="json",
    )


def send_file(user, conversation_id, text="", **file):
    file_id = upload(user, conversation_id, **file).data["id"]
    r = send(user, conversation_id, text, file_ids=[file_id])
    assert r.status_code == 201, r.data
    return r.data


def test_audio_without_text_reaches_the_other_person(team):  # noqa: F811
    c = open_direct(team["ana"], team["bia"])
    message = send_file(team["ana"], c["id"], name="audio.webm", type="audio/webm;codecs=opus", duration=7.4)
    [audio] = message["attachments"]
    assert (audio["kind"], audio["type"], audio["duration"], audio["size"]) == ("audio", "audio/webm", 7.4, 1234)

    [seen] = client(team["bia"]).get(f"{BASE}/conversations/{c['id']}/messages/").data["messages"]
    assert seen["attachments"] == message["attachments"]
    row = next(i for i in client(team["bia"]).get(f"{BASE}/conversations/").data if i["id"] == c["id"])
    assert row["last_message"]["attachment"] == "audio"
    assert row["unread_count"] == 1

    answer = send(team["bia"], c["id"], "ouvi", reply_to=message["id"]).data
    assert answer["reply_to"]["attachment"] == "audio"


def test_only_participants_open_the_file(team, storage):  # noqa: F811
    c = open_direct(team["ana"], team["bia"])
    [file] = send_file(team["ana"], c["id"], "segue")["attachments"]
    r = client(team["bia"]).get(file["url"])
    assert (r.status_code, r["Location"]) == (302, "http://s3/assinado")
    # nem outro membro, nem quem administra o workspace fora da conversa
    assert client(team["caio"]).get(file["url"]).status_code == 404
    other = open_direct(team["bia"], team["caio"])
    [secret] = send_file(team["bia"], other["id"])["attachments"]
    assert client(team["ana"]).get(secret["url"]).status_code == 404
    # o arquivo não abre pelo endereço de outra conversa
    mixed = secret["url"].replace(other["id"], c["id"])
    assert client(team["ana"]).get(mixed).status_code == 404


def test_generic_asset_routes_do_not_serve_chat_files(team):  # noqa: F811
    c = open_direct(team["ana"], team["bia"])
    [file] = send_file(team["ana"], c["id"])["attachments"]
    url = f"/api/assets/v2/workspaces/equipe/{file['id']}/"
    for user in ("ana", "caio"):
        assert client(team[user]).get(url).status_code in (403, 404)
        assert client(team[user]).patch(url, {}, format="json").status_code in (403, 404)
        assert client(team[user]).delete(url).status_code in (403, 404)
        assert client(team[user]).get(f"/api/assets/v2/workspaces/equipe/download/{file['id']}/").status_code != 302
    assert client(team["bia"]).get(file["url"]).status_code == 302


def test_cannot_send_files_of_others_or_twice(team, storage):  # noqa: F811
    c = open_direct(team["ana"], team["bia"])
    elsewhere = open_direct(team["ana"], team["caio"])
    file_id = upload(team["ana"], c["id"]).data["id"]
    assert send(team["bia"], c["id"], "", file_ids=[file_id]).status_code == 400
    assert send(team["ana"], elsewhere["id"], "", file_ids=[file_id]).status_code == 400
    storage.get_object_metadata.return_value = None
    assert send(team["ana"], c["id"], "", file_ids=[file_id]).status_code == 400
    storage.get_object_metadata.return_value = {"ContentLength": 10}
    assert send(team["ana"], c["id"], "", file_ids=[file_id]).status_code == 201
    assert send(team["ana"], c["id"], "", file_ids=[file_id]).status_code == 400
    assert send(team["ana"], c["id"], "", file_ids=["x"]).status_code == 400
    assert send(team["ana"], c["id"], "", file_ids=[]).status_code == 400


def test_refuses_bad_files(team, settings):  # noqa: F811
    c = open_direct(team["ana"], team["bia"])
    assert upload(team["ana"], c["id"], size=settings.FILE_SIZE_LIMIT + 1).status_code == 400
    assert upload(team["ana"], c["id"], size=0).status_code == 400
    assert upload(team["ana"], c["id"], name="a.html", type="text/html").status_code == 400
    assert upload(team["ana"], c["id"], name="").status_code == 400
    assert upload(team["caio"], c["id"]).status_code == 404


def test_edit_and_delete_message_with_file(team):  # noqa: F811
    c = open_direct(team["ana"], team["bia"])
    message = send_file(team["ana"], c["id"], "segue o laudo")
    url = f"{BASE}/conversations/{c['id']}/messages/{message['id']}/"
    r = client(team["ana"]).patch(url, {"text": ""}, format="json")
    assert (r.status_code, r.data["text"], len(r.data["attachments"])) == (200, "", 1)
    assert client(team["ana"]).delete(url).status_code == 204
    assert client(team["bia"]).get(message["attachments"][0]["url"]).status_code == 404
    assert not FileAsset.objects.filter(pk=message["attachments"][0]["id"]).exists()
