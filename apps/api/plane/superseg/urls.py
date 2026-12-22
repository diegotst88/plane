# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

from django.urls import path

from . import views as v
from .dashboard import DashboardView
from .departamentos import DepartamentoDetalheView, DepartamentosView, ProjetoDepartamentoView
from .inbox import InboxView

P = "workspaces/<str:slug>/projects/<uuid:project_id>/superseg/"
IS = P + "issues/<uuid:issue_id>/"

urlpatterns = [
    path(P + "custom-fields/", v.CustomFieldView.as_view()),
    path(P + "custom-fields/<uuid:pk>/", v.CustomFieldView.as_view()),
    path(P + "field-values/", v.FieldValuesView.as_view()),
    path(IS + "checklists/", v.ChecklistView.as_view()),
    path(P + "checklists/<uuid:pk>/", v.ChecklistDetailView.as_view()),
    path(P + "checklist-items/", v.ChecklistItemView.as_view()),
    path(P + "checklist-items/<uuid:pk>/", v.ChecklistItemView.as_view()),
    path(P + "checklist-progress/", v.ChecklistProgressView.as_view()),
    path(IS + "schedule/", v.ScheduleView.as_view()),
    path(P + "schedules/", v.ScheduleBoardView.as_view()),
    path(IS + "reminders/", v.ReminderView.as_view()),
    path(P + "reminders/<uuid:pk>/", v.ReminderDetailView.as_view()),
    path(IS + "time-entries/", v.TimeEntryView.as_view()),
    path(P + "time-entries/<uuid:pk>/", v.TimeEntryDetailView.as_view()),
    path(IS + "timer/<str:acao>/", v.TimerView.as_view()),
    path(P + "time-totals/", v.TimeBoardView.as_view()),
    path(IS + "time-in-status/", v.TimeInStatusView.as_view()),
    path(IS + "comment-assignments/", v.CommentAssignmentView.as_view()),
    path(P + "comment-assignments/<uuid:pk>/", v.CommentAssignmentDetailView.as_view()),
    path(IS + "recurrence/", v.RecurrenceView.as_view()),
    path(P + "templates/", v.TemplateView.as_view()),
    path(P + "templates/<uuid:pk>/", v.TemplateView.as_view()),
    path(P + "templates/<uuid:pk>/apply/", v.TemplateApplyView.as_view()),
    path(P + "automations/", v.AutomationView.as_view()),
    path(P + "automations/<uuid:pk>/", v.AutomationView.as_view()),
    path(P + "automations/<uuid:pk>/runs/", v.AutomationRunsView.as_view()),
    path(P + "forms/", v.FormView.as_view()),
    path(P + "forms/<uuid:pk>/", v.FormView.as_view()),
    path(IS + "ai/", v.AIView.as_view()),
    path("workspaces/<str:slug>/superseg/inbox/", InboxView.as_view()),
    path("workspaces/<str:slug>/superseg/dashboard/", DashboardView.as_view()),
    path("workspaces/<str:slug>/superseg/departamentos/", DepartamentosView.as_view()),
    path("workspaces/<str:slug>/superseg/departamentos/<uuid:pk>/", DepartamentoDetalheView.as_view()),
    path(
        "workspaces/<str:slug>/superseg/departamentos/projeto/<uuid:project_id>/",
        ProjetoDepartamentoView.as_view(),
    ),
    path("workspaces/<str:slug>/superseg/my-timer/", v.MyTimerView.as_view()),
    path("workspaces/<str:slug>/superseg/my-comment-assignments/", v.MyAssignedCommentsView.as_view()),
]
