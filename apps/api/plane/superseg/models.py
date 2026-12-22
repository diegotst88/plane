# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Recursos de card que a Super Seg usava no ClickUp e o Plane gratuito não tem."""

import secrets

from django.conf import settings
from django.db import models
from django.db.models import Q

from plane.db.models.base import BaseModel
from plane.db.models.project import ProjectBaseModel


def _unico(campos, nome):
    return models.UniqueConstraint(fields=campos, condition=Q(deleted_at__isnull=True), name=nome)


class CustomField(ProjectBaseModel):
    """Campo personalizado de um projeto (CNPJ, valor comercial, vendedora...)."""

    class Tipo(models.TextChoices):
        TEXT = "text", "Texto"
        LONG_TEXT = "long_text", "Texto longo"
        NUMBER = "number", "Número"
        MONEY = "money", "Dinheiro"
        DATE = "date", "Data"
        SELECT = "select", "Lista de opções"
        MULTI_SELECT = "multi_select", "Várias opções"
        CHECKBOX = "checkbox", "Caixa de seleção"
        PHONE = "phone", "Telefone"
        EMAIL = "email", "E-mail"
        URL = "url", "Link"
        USER = "user", "Pessoa"
        CNPJ = "cnpj", "CNPJ/CPF"

    name = models.CharField(max_length=255)
    field_type = models.CharField(max_length=30, choices=Tipo.choices, default=Tipo.TEXT)
    description = models.TextField(blank=True, default="")
    options = models.JSONField(default=list, blank=True)  # [{"id": "...", "name": "...", "color": "#..."}]
    sort_order = models.FloatField(default=65535)
    show_on_card = models.BooleanField(default=False)
    is_required = models.BooleanField(default=False)
    external_id = models.CharField(max_length=255, null=True, blank=True)

    class Meta:
        db_table = "superseg_custom_fields"
        ordering = ("sort_order", "created_at")
        constraints = [_unico(["project", "name"], "superseg_custom_field_unico")]


class CustomFieldValue(ProjectBaseModel):
    issue = models.ForeignKey("db.Issue", on_delete=models.CASCADE, related_name="superseg_field_values")
    field = models.ForeignKey(CustomField, on_delete=models.CASCADE, related_name="values")
    value = models.JSONField(null=True, blank=True)

    class Meta:
        db_table = "superseg_custom_field_values"
        constraints = [_unico(["issue", "field"], "superseg_custom_field_value_unico")]


class Checklist(ProjectBaseModel):
    issue = models.ForeignKey("db.Issue", on_delete=models.CASCADE, related_name="superseg_checklists")
    name = models.CharField(max_length=255, default="Checklist")
    sort_order = models.FloatField(default=65535)

    class Meta:
        db_table = "superseg_checklists"
        ordering = ("sort_order", "created_at")


class ChecklistItem(ProjectBaseModel):
    checklist = models.ForeignKey(Checklist, on_delete=models.CASCADE, related_name="items")
    name = models.TextField()
    is_done = models.BooleanField(default=False)
    done_at = models.DateTimeField(null=True, blank=True)
    done_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )
    assignee = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )
    due_date = models.DateField(null=True, blank=True)
    sort_order = models.FloatField(default=65535)

    class Meta:
        db_table = "superseg_checklist_items"
        ordering = ("sort_order", "created_at")


class IssueSchedule(ProjectBaseModel):
    """Hora de início/prazo e estimativa em minutos (o Plane só guarda a data)."""

    issue = models.OneToOneField("db.Issue", on_delete=models.CASCADE, related_name="superseg_schedule")
    start_time = models.TimeField(null=True, blank=True)
    due_time = models.TimeField(null=True, blank=True)
    estimate_minutes = models.PositiveIntegerField(null=True, blank=True)

    class Meta:
        db_table = "superseg_issue_schedules"


class Reminder(ProjectBaseModel):
    issue = models.ForeignKey("db.Issue", on_delete=models.CASCADE, related_name="superseg_reminders")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="+")
    remind_at = models.DateTimeField()
    note = models.TextField(blank=True, default="")
    sent_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "superseg_reminders"
        ordering = ("remind_at",)
        indexes = [models.Index(fields=["sent_at", "remind_at"], name="superseg_reminder_due_idx")]


class TimeEntry(ProjectBaseModel):
    issue = models.ForeignKey("db.Issue", on_delete=models.CASCADE, related_name="superseg_time_entries")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="+")
    started_at = models.DateTimeField()
    ended_at = models.DateTimeField(null=True, blank=True)  # vazio = cronômetro rodando
    duration_seconds = models.PositiveIntegerField(default=0)
    note = models.TextField(blank=True, default="")

    class Meta:
        db_table = "superseg_time_entries"
        ordering = ("-started_at",)


class CommentAssignment(ProjectBaseModel):
    comment = models.OneToOneField("db.IssueComment", on_delete=models.CASCADE, related_name="superseg_assignment")
    issue = models.ForeignKey("db.Issue", on_delete=models.CASCADE, related_name="superseg_comment_assignments")
    assignee = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="+")
    resolved_at = models.DateTimeField(null=True, blank=True)
    resolved_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )

    class Meta:
        db_table = "superseg_comment_assignments"


class Recurrence(ProjectBaseModel):
    class Frequencia(models.TextChoices):
        DAILY = "daily", "Diária"
        WEEKLY = "weekly", "Semanal"
        MONTHLY = "monthly", "Mensal"
        YEARLY = "yearly", "Anual"

    class Gatilho(models.TextChoices):
        ON_COMPLETE = "on_complete", "Ao concluir"
        ON_SCHEDULE = "on_schedule", "Na data"

    issue = models.OneToOneField("db.Issue", on_delete=models.CASCADE, related_name="superseg_recurrence")
    frequency = models.CharField(max_length=20, choices=Frequencia.choices, default=Frequencia.MONTHLY)
    interval = models.PositiveIntegerField(default=1)
    weekdays = models.JSONField(default=list, blank=True)  # 0=segunda ... 6=domingo
    trigger = models.CharField(max_length=20, choices=Gatilho.choices, default=Gatilho.ON_COMPLETE)
    next_run = models.DateTimeField(null=True, blank=True)
    is_active = models.BooleanField(default=True)
    last_run_at = models.DateTimeField(null=True, blank=True)
    ends_at = models.DateField(null=True, blank=True)

    class Meta:
        db_table = "superseg_recurrences"


class IssueTemplate(ProjectBaseModel):
    name = models.CharField(max_length=255)
    description = models.TextField(blank=True, default="")
    data = models.JSONField(default=dict)

    class Meta:
        db_table = "superseg_issue_templates"
        ordering = ("name",)


class Automation(ProjectBaseModel):
    """Quando <gatilho> então <ações>. Gatilho e ações em JSON (ver automations.py)."""

    name = models.CharField(max_length=255)
    is_active = models.BooleanField(default=True)
    trigger = models.JSONField(default=dict)
    conditions = models.JSONField(default=list, blank=True)
    actions = models.JSONField(default=list)
    run_count = models.PositiveIntegerField(default=0)
    last_run_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "superseg_automations"
        ordering = ("created_at",)


class AutomationRun(ProjectBaseModel):
    automation = models.ForeignKey(Automation, on_delete=models.CASCADE, related_name="runs")
    issue = models.ForeignKey("db.Issue", on_delete=models.CASCADE, related_name="+", null=True)
    status = models.CharField(max_length=20, default="ok")
    message = models.TextField(blank=True, default="")

    class Meta:
        db_table = "superseg_automation_runs"
        ordering = ("-created_at",)


def _token():
    return secrets.token_urlsafe(16)


class IssueForm(ProjectBaseModel):
    """Formulário público que cria um card no projeto."""

    name = models.CharField(max_length=255)
    description = models.TextField(blank=True, default="")
    token = models.CharField(max_length=64, unique=True, default=_token)
    is_active = models.BooleanField(default=True)
    config = models.JSONField(default=dict)
    submissions = models.PositiveIntegerField(default=0)

    class Meta:
        db_table = "superseg_issue_forms"
        ordering = ("created_at",)


class InboxDone(ProjectBaseModel):
    """Item da Caixa de entrada / Respostas que a pessoa já marcou como resolvido."""

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="+")
    comment = models.ForeignKey("db.IssueComment", on_delete=models.CASCADE, related_name="+")

    class Meta:
        db_table = "superseg_inbox_done"
        constraints = [
            models.UniqueConstraint(
                fields=["user", "comment"],
                condition=models.Q(deleted_at__isnull=True),
                name="superseg_inbox_done_unico",
            )
        ]


class Departamento(BaseModel):
    """Primeiro nível do menu (como o Espaço do ClickUp): agrupa os quadros (projetos)."""

    workspace = models.ForeignKey("db.Workspace", on_delete=models.CASCADE, related_name="+")
    name = models.CharField(max_length=120)
    color = models.CharField(max_length=20, default="#3f76ff")
    sort_order = models.FloatField(default=65535)

    class Meta:
        db_table = "superseg_departamentos"
        ordering = ("sort_order", "name")
        constraints = [
            models.UniqueConstraint(
                fields=["workspace", "name"],
                condition=models.Q(deleted_at__isnull=True),
                name="superseg_departamento_nome_unico",
            )
        ]


class ProjetoDepartamento(BaseModel):
    """Em qual departamento cada quadro (projeto) fica."""

    project = models.OneToOneField("db.Project", on_delete=models.CASCADE, related_name="superseg_departamento")
    departamento = models.ForeignKey(Departamento, on_delete=models.CASCADE, related_name="projetos")

    class Meta:
        db_table = "superseg_projeto_departamento"
