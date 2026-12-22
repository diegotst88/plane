# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Pessoas, funções, equipes, compartilhamento, segurança, auditoria e conexões do espaço de trabalho."""

from django.conf import settings
from django.db import models
from django.db.models import Q

from plane.db.models import BaseModel

U = settings.AUTH_USER_MODEL


class Nivel(models.TextChoices):
    TOTAL = "total", "Total"
    EDITAR = "editar", "Editar"
    COMENTAR = "comentar", "Comentar"
    VISUALIZAR = "visualizar", "Visualizar"


ORDEM_NIVEL = {Nivel.VISUALIZAR: 1, Nivel.COMENTAR: 2, Nivel.EDITAR: 3, Nivel.TOTAL: 4}


def _unico(campos, nome):
    return models.UniqueConstraint(fields=campos, condition=Q(deleted_at__isnull=True), name=nome)


class Funcao(BaseModel):
    workspace = models.ForeignKey("db.Workspace", on_delete=models.CASCADE, related_name="acesso_funcoes")
    key = models.CharField(max_length=60)
    name = models.CharField(max_length=80)
    base = models.CharField(max_length=20)
    is_system = models.BooleanField(default=False)

    class Meta:
        db_table = "acesso_funcoes"
        ordering = ("created_at",)
        constraints = [_unico(["workspace", "key"], "acesso_funcao_unica")]


class PermissaoFuncao(BaseModel):
    """Só o que foi mudado em relação ao valor de fábrica do catálogo."""

    funcao = models.ForeignKey(Funcao, on_delete=models.CASCADE, related_name="permissoes")
    chave = models.CharField(max_length=60)
    valor = models.CharField(max_length=20)

    class Meta:
        db_table = "acesso_permissoes_funcao"
        constraints = [_unico(["funcao", "chave"], "acesso_permissao_funcao_unica")]


class Vinculo(BaseModel):
    """O que o WorkspaceMember do Plane não guarda: função, apenas exibição, quem convidou."""

    workspace = models.ForeignKey("db.Workspace", on_delete=models.CASCADE, related_name="acesso_vinculos")
    user = models.ForeignKey(U, on_delete=models.CASCADE, related_name="acesso_vinculos")
    funcao = models.ForeignKey(Funcao, on_delete=models.SET_NULL, null=True, related_name="vinculos")
    apenas_exibicao = models.BooleanField(default=False)
    convidado_por = models.ForeignKey(U, on_delete=models.SET_NULL, null=True, related_name="+")
    ultima_atividade = models.DateTimeField(null=True, blank=True)
    # Ao remover alguém: {"projetos": [{"id", "role"}], "equipes": [ids]} até ``guardado_ate``
    guardado = models.JSONField(null=True, blank=True)
    guardado_ate = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "acesso_vinculos"
        constraints = [_unico(["workspace", "user"], "acesso_vinculo_unico")]


class ConviteFuncao(BaseModel):
    """Função escolhida no convite, aplicada quando a pessoa entra."""

    workspace = models.ForeignKey("db.Workspace", on_delete=models.CASCADE, related_name="acesso_convites")
    email = models.CharField(max_length=255)
    funcao = models.ForeignKey(Funcao, on_delete=models.CASCADE, related_name="convites")
    apenas_exibicao = models.BooleanField(default=False)
    convidado_por = models.ForeignKey(U, on_delete=models.SET_NULL, null=True, related_name="+")

    class Meta:
        db_table = "acesso_convites_funcao"
        constraints = [_unico(["workspace", "email"], "acesso_convite_unico")]


class Equipe(BaseModel):
    workspace = models.ForeignKey("db.Workspace", on_delete=models.CASCADE, related_name="acesso_equipes")
    name = models.CharField(max_length=80)
    handle = models.CharField(max_length=80)
    color = models.CharField(max_length=20, default="#14234b")

    class Meta:
        db_table = "acesso_equipes"
        ordering = ("name",)
        constraints = [
            _unico(["workspace", "handle"], "acesso_equipe_handle_unico"),
            _unico(["workspace", "name"], "acesso_equipe_nome_unico"),
        ]


class EquipeMembro(BaseModel):
    equipe = models.ForeignKey(Equipe, on_delete=models.CASCADE, related_name="membros")
    user = models.ForeignKey(U, on_delete=models.CASCADE, related_name="acesso_equipes")

    class Meta:
        db_table = "acesso_equipe_membros"
        constraints = [_unico(["equipe", "user"], "acesso_equipe_membro_unico")]


class DepartamentoAcesso(BaseModel):
    """Privacidade de um departamento (plane.superseg.models.Departamento)."""

    workspace = models.ForeignKey("db.Workspace", on_delete=models.CASCADE, related_name="acesso_departamentos")
    departamento_id = models.UUIDField(unique=True)
    privado = models.BooleanField(default=False)
    dono = models.ForeignKey(U, on_delete=models.SET_NULL, null=True, related_name="+")

    class Meta:
        db_table = "acesso_departamentos"


class QuadroAcesso(BaseModel):
    """Privacidade própria de um quadro e a rede que ele tinha antes de ficar privado."""

    project = models.OneToOneField("db.Project", on_delete=models.CASCADE, related_name="acesso_quadro")
    privado = models.BooleanField(default=False)
    # Preenchido enquanto o quadro está fechado por este sistema
    network_anterior = models.PositiveSmallIntegerField(null=True, blank=True)

    class Meta:
        db_table = "acesso_quadros"


class Compartilhamento(BaseModel):
    class Tipo(models.TextChoices):
        DEPARTAMENTO = "departamento", "Departamento"
        QUADRO = "quadro", "Quadro"

    workspace = models.ForeignKey("db.Workspace", on_delete=models.CASCADE, related_name="acesso_compartilhamentos")
    tipo = models.CharField(max_length=20, choices=Tipo.choices)
    item_id = models.UUIDField(db_index=True)
    user = models.ForeignKey(U, on_delete=models.CASCADE, null=True, related_name="acesso_compartilhamentos")
    equipe = models.ForeignKey(Equipe, on_delete=models.CASCADE, null=True, related_name="compartilhamentos")
    nivel = models.CharField(max_length=20, choices=Nivel.choices, default=Nivel.EDITAR)

    class Meta:
        db_table = "acesso_compartilhamentos"
        constraints = [
            _unico(["tipo", "item_id", "user"], "acesso_compart_user_unico"),
            _unico(["tipo", "item_id", "equipe"], "acesso_compart_equipe_unico"),
            models.CheckConstraint(
                condition=Q(user__isnull=False, equipe__isnull=True) | Q(user__isnull=True, equipe__isnull=False),
                name="acesso_compart_um_sujeito",
            ),
        ]


class AcessoAplicado(BaseModel):
    """Entrada de ProjectMember que o compartilhamento criou ou ajustou, com o nível em vigor."""

    project = models.ForeignKey("db.Project", on_delete=models.CASCADE, related_name="acesso_aplicados")
    user = models.ForeignKey(U, on_delete=models.CASCADE, related_name="acesso_aplicados")
    nivel = models.CharField(max_length=20, choices=Nivel.choices)
    # Papel que a pessoa já tinha no quadro; nulo = entrou pelo compartilhamento
    papel_anterior = models.PositiveSmallIntegerField(null=True, blank=True)

    class Meta:
        db_table = "acesso_aplicados"
        constraints = [_unico(["project", "user"], "acesso_aplicado_unico")]


class PedidoAcesso(BaseModel):
    class Status(models.TextChoices):
        PENDENTE = "pendente", "Pendente"
        APROVADO = "aprovado", "Aprovado"
        NEGADO = "negado", "Negado"

    workspace = models.ForeignKey("db.Workspace", on_delete=models.CASCADE, related_name="acesso_pedidos")
    project = models.ForeignKey("db.Project", on_delete=models.CASCADE, related_name="acesso_pedidos")
    user = models.ForeignKey(U, on_delete=models.CASCADE, related_name="acesso_pedidos")
    nivel = models.CharField(max_length=20, choices=Nivel.choices, default=Nivel.VISUALIZAR)
    mensagem = models.TextField(blank=True, default="")
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.PENDENTE)
    respondido_por = models.ForeignKey(U, on_delete=models.SET_NULL, null=True, related_name="+")

    class Meta:
        db_table = "acesso_pedidos"
        ordering = ("-created_at",)


class Seguranca(BaseModel):
    class DoisFatores(models.TextChoices):
        NAO = "nao", "Não exigir"
        TERCEIRO_LOGIN = "terceiro_login", "Exigir de todos até o terceiro login"
        NAO_SSO = "nao_sso", "Exigir já de quem não entra por SSO"
        TODOS = "todos", "Exigir já de todos"

    workspace = models.OneToOneField("db.Workspace", on_delete=models.CASCADE, related_name="acesso_seguranca")
    dois_fatores = models.CharField(max_length=20, choices=DoisFatores.choices, default=DoisFatores.NAO)
    sso = models.CharField(max_length=20, blank=True, default="")  # "" = não exigir; "google"
    sessao_horas = models.PositiveIntegerField(default=0)  # 0 = padrão do Plane
    inatividade_minutos = models.PositiveIntegerField(default=0)
    chat_canais_dias = models.PositiveIntegerField(default=0)  # 0 = guardar para sempre
    chat_diretas_dias = models.PositiveIntegerField(default=0)
    retencao_permissoes_dias = models.PositiveIntegerField(default=30)
    publico_exige_login = models.BooleanField(default=False)
    bloquear_publico = models.BooleanField(default=False)
    formularios_autenticados = models.BooleanField(default=False)
    pedir_acesso = models.BooleanField(default=True)
    pedir_edicao = models.BooleanField(default=True)
    novos_privados = models.BooleanField(default=False)
    admins_gerenciam_privados = models.BooleanField(default=True)

    class Meta:
        db_table = "acesso_seguranca"


class SegundoFator(BaseModel):
    user = models.OneToOneField(U, on_delete=models.CASCADE, related_name="acesso_segundo_fator")
    segredo = models.TextField()  # cifrado
    confirmado = models.BooleanField(default=False)
    ultimo_passo = models.BigIntegerField(default=0)  # impede reusar o mesmo código
    recuperacao = models.JSONField(default=list)  # hashes dos códigos de recuperação

    class Meta:
        db_table = "acesso_segundo_fator"


class LoginContado(models.Model):
    """Quantas vezes a pessoa entrou sem segundo fator (regra do terceiro login)."""

    user = models.OneToOneField(U, on_delete=models.CASCADE, primary_key=True, related_name="+")
    total = models.PositiveIntegerField(default=0)

    class Meta:
        db_table = "acesso_logins_contados"


class Auditoria(BaseModel):
    workspace = models.ForeignKey("db.Workspace", on_delete=models.CASCADE, related_name="acesso_auditoria")
    autor = models.ForeignKey(U, on_delete=models.SET_NULL, null=True, related_name="+")
    acao = models.CharField(max_length=60, db_index=True)
    alvo_tipo = models.CharField(max_length=40)
    alvo_id = models.CharField(max_length=64, blank=True, default="")
    alvo_nome = models.CharField(max_length=255, blank=True, default="")
    antes = models.JSONField(null=True, blank=True)
    depois = models.JSONField(null=True, blank=True)

    class Meta:
        db_table = "acesso_auditoria"
        ordering = ("-created_at",)
        indexes = [models.Index(fields=["workspace", "-created_at"], name="acesso_aud_ws_data")]


class Conexao(BaseModel):
    class Escopo(models.TextChoices):
        PESSOAL = "pessoal", "Pessoal"
        WORKSPACE = "workspace", "Espaço de trabalho"

    workspace = models.ForeignKey("db.Workspace", on_delete=models.CASCADE, related_name="acesso_conexoes")
    app = models.CharField(max_length=80)
    conta_externa = models.CharField(max_length=255, blank=True, default="")
    dono = models.ForeignKey(U, on_delete=models.SET_NULL, null=True, related_name="acesso_conexoes")
    escopo = models.CharField(max_length=20, choices=Escopo.choices, default=Escopo.PESSOAL)
    conectada = models.BooleanField(default=True)
    ultima_sincronizacao = models.DateTimeField(null=True, blank=True)
    itens_indexados = models.PositiveIntegerField(default=0)

    class Meta:
        db_table = "acesso_conexoes"
        ordering = ("app",)
        constraints = [_unico(["workspace", "app", "conta_externa", "dono"], "acesso_conexao_unica")]
