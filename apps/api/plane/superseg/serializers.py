# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

from rest_framework import serializers

from .models import (
    Automation,
    AutomationRun,
    Checklist,
    ChecklistItem,
    CommentAssignment,
    CustomField,
    CustomFieldValue,
    IssueForm,
    IssueSchedule,
    IssueTemplate,
    Recurrence,
    Reminder,
    TimeEntry,
)

SOMENTE_LEITURA = ["id", "workspace", "project", "created_at", "updated_at", "created_by", "updated_by"]


class Base(serializers.ModelSerializer):
    class Meta:
        read_only_fields = SOMENTE_LEITURA


class CustomFieldSerializer(Base):
    class Meta(Base.Meta):
        model = CustomField
        fields = [
            "id",
            "project",
            "name",
            "field_type",
            "description",
            "options",
            "sort_order",
            "show_on_card",
            "is_required",
            "created_at",
        ]


class CustomFieldValueSerializer(Base):
    class Meta(Base.Meta):
        model = CustomFieldValue
        fields = ["id", "issue", "field", "value", "updated_at", "updated_by"]


class ChecklistItemSerializer(Base):
    class Meta(Base.Meta):
        model = ChecklistItem
        fields = [
            "id",
            "checklist",
            "name",
            "is_done",
            "done_at",
            "done_by",
            "assignee",
            "due_date",
            "sort_order",
        ]
        read_only_fields = SOMENTE_LEITURA + ["done_at", "done_by"]


class ChecklistSerializer(Base):
    items = ChecklistItemSerializer(many=True, read_only=True)

    class Meta(Base.Meta):
        model = Checklist
        fields = ["id", "issue", "name", "sort_order", "items"]
        read_only_fields = SOMENTE_LEITURA + ["issue"]


class IssueScheduleSerializer(Base):
    class Meta(Base.Meta):
        model = IssueSchedule
        fields = ["id", "issue", "start_time", "due_time", "estimate_minutes"]
        read_only_fields = SOMENTE_LEITURA + ["issue"]


class ReminderSerializer(Base):
    class Meta(Base.Meta):
        model = Reminder
        fields = ["id", "issue", "user", "remind_at", "note", "sent_at", "created_by"]
        read_only_fields = SOMENTE_LEITURA + ["issue", "sent_at"]


class TimeEntrySerializer(Base):
    class Meta(Base.Meta):
        model = TimeEntry
        fields = ["id", "issue", "user", "started_at", "ended_at", "duration_seconds", "note"]
        read_only_fields = SOMENTE_LEITURA + ["issue", "user"]


class CommentAssignmentSerializer(Base):
    class Meta(Base.Meta):
        model = CommentAssignment
        fields = ["id", "comment", "issue", "assignee", "resolved_at", "resolved_by", "created_by", "created_at"]
        read_only_fields = SOMENTE_LEITURA + ["issue", "resolved_at", "resolved_by"]


class RecurrenceSerializer(Base):
    class Meta(Base.Meta):
        model = Recurrence
        fields = [
            "id",
            "issue",
            "frequency",
            "interval",
            "weekdays",
            "trigger",
            "next_run",
            "is_active",
            "last_run_at",
            "ends_at",
        ]
        read_only_fields = SOMENTE_LEITURA + ["issue", "last_run_at"]


class IssueTemplateSerializer(Base):
    class Meta(Base.Meta):
        model = IssueTemplate
        fields = ["id", "project", "name", "description", "data", "created_by", "created_at"]


class AutomationSerializer(Base):
    class Meta(Base.Meta):
        model = Automation
        fields = [
            "id",
            "project",
            "name",
            "is_active",
            "trigger",
            "conditions",
            "actions",
            "run_count",
            "last_run_at",
        ]
        read_only_fields = SOMENTE_LEITURA + ["run_count", "last_run_at"]


class AutomationRunSerializer(Base):
    class Meta(Base.Meta):
        model = AutomationRun
        fields = ["id", "automation", "issue", "status", "message", "created_at"]


class IssueFormSerializer(Base):
    class Meta(Base.Meta):
        model = IssueForm
        fields = ["id", "project", "name", "description", "token", "is_active", "config", "submissions"]
        read_only_fields = SOMENTE_LEITURA + ["token", "submissions"]
