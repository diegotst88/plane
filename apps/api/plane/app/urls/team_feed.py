# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

from django.urls import path

from plane.app.views.team_feed.base import (
    TeamFeedNewsEndpoint,
    TeamPostCommentDetailEndpoint,
    TeamPostCommentsEndpoint,
    TeamPostDetailEndpoint,
    TeamPostReactionEndpoint,
    TeamPostsEndpoint,
    TeamPostVoteEndpoint,
)
from plane.app.views.team_feed.people import TeamPeopleEndpoint, TeamPersonEndpoint, TeamTimeOffEndpoint

BASE = "workspaces/<str:slug>/team-feed"
POST = f"{BASE}/posts/<uuid:post_id>"
PERSON = f"{BASE}/people/<uuid:user_id>"

urlpatterns = [
    path(f"{BASE}/news/", TeamFeedNewsEndpoint.as_view(), name="team-feed-news"),
    path(f"{BASE}/posts/", TeamPostsEndpoint.as_view(), name="team-posts"),
    path(f"{POST}/", TeamPostDetailEndpoint.as_view(), name="team-post"),
    path(f"{POST}/vote/", TeamPostVoteEndpoint.as_view(), name="team-post-vote"),
    path(f"{POST}/reactions/", TeamPostReactionEndpoint.as_view(), name="team-post-reaction"),
    path(f"{POST}/comments/", TeamPostCommentsEndpoint.as_view(), name="team-post-comments"),
    path(
        f"{POST}/comments/<uuid:comment_id>/",
        TeamPostCommentDetailEndpoint.as_view(),
        name="team-post-comment",
    ),
    path(f"{BASE}/people/", TeamPeopleEndpoint.as_view(), name="team-people"),
    path(f"{PERSON}/", TeamPersonEndpoint.as_view(), name="team-person"),
    path(f"{PERSON}/time-off/", TeamTimeOffEndpoint.as_view(), name="team-person-time-off"),
    path(f"{PERSON}/time-off/<uuid:time_off_id>/", TeamTimeOffEndpoint.as_view(), name="team-person-time-off-item"),
]
