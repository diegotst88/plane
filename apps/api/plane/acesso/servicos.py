# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.
"""Regras: qual é a função da pessoa, o que ela pode e em que quadros ela entra."""

import re
import unicodedata
from dataclasses import dataclass, field

from django.apps import apps
from django.db import IntegrityError, transaction
from django.db.models import Q
from django.utils import timezone

from plane.db.models import Project, ProjectMember, ProjectUserProperty, Workspace, WorkspaceMember

from . import catalogo as C
from .models import (
    ORDEM_NIVEL,
    AcessoAplicado,
    Auditoria,
    Compartilhamento,
    ConviteFuncao,
    DepartamentoAcesso,
    Equipe,
    EquipeMembro,
    Funcao,
    Nivel,
    PermissaoFuncao,
    QuadroAcesso,
    Seguranca,
    Vinculo,
)

RANK = {C.CONVIDADO: 1, C.LIMITADO: 2, C.MEMBRO: 3, C.ADMIN: 4, C.PROPRIETARIO: 5}
POR_NATIVO = {20: C.ADMIN, 15: C.MEMBRO, 5: C.CONVIDADO}


# ------------------------------------------------------------------ funções


def garantir_funcoes(workspace):
    """As cinco funções de sistema do espaço de trabalho, criadas na primeira vez que alguém precisa delas."""
    atuais = {f.key: f for f in Funcao.objects.filter(workspace=workspace, is_system=True)}
    for f in C.FUNCOES:
        if f["key"] in atuais:
            continue
        try:
            with transaction.atomic():
                atuais[f["key"]] = Funcao.objects.create(
                    workspace=workspace, key=f["key"], name=f["name"], base=f["key"], is_system=True
                )
        except IntegrityError:
            atuais[f["key"]] = Funcao.objects.get(workspace=workspace, key=f["key"])
    return atuais


def permissoes_da_funcao(base, is_system, mudancas):
    """Valor efetivo de cada permissão. ``mudancas``: {chave: valor} gravadas para a função."""
    if base == C.PROPRIETARIO:
        return {p["key"]: p["opcoes"][-1] for p in C.PERMISSOES}
    valores = {}
    for p in C.PERMISSOES:
        k = p["key"]
        valor = C.padrao(k, base)
        if k in mudancas and not C.travada(k, base, is_system):
            valor = mudancas[k]
        valores[k] = valor
    if valores["funcoes_personalizadas"] == C.SIM:
        for k in C.CHAVES_WORKSPACE:
            valores[k] = C.SIM
    if valores["habilitar_ia"] == C.NAO:
        for k in C.CHAVES_IA:
            valores[k] = C.NAO
    return valores


# ------------------------------------------------------------------ pessoa


@dataclass
class Contexto:
    membro: WorkspaceMember
    workspace: Workspace
    funcao_key: str
    funcao_nome: str
    base: str
    proprietario: bool = False
    apenas_exibicao: bool = False
    permissoes: dict = field(default_factory=dict)

    def valor(self, chave):
        return self.permissoes.get(chave, C.NAO)

    def pode(self, chave):
        return self.valor(chave) != C.NAO


def funcao_de(membro, vinculo, funcoes, proprietario_id):
    """Função em vigor. Se o papel do Plane mudou por fora, ele manda e a função guardada é ignorada."""
    if membro.member_id == proprietario_id and membro.role == 20:
        return funcoes[C.PROPRIETARIO]
    f = vinculo.funcao if vinculo else None
    if f and f.deleted_at is None and f.base != C.PROPRIETARIO and C.NATIVO[f.base] == membro.role:
        return f
    return funcoes[POR_NATIVO.get(membro.role, C.CONVIDADO)]


def garantir_vinculo(membro):
    """Vínculo da pessoa; na primeira vez aplica a função escolhida no convite."""
    v = Vinculo.objects.filter(workspace_id=membro.workspace_id, user_id=membro.member_id).select_related("funcao")
    vinculo = v.first()
    if vinculo:
        return vinculo
    convite = (
        ConviteFuncao.objects.filter(workspace_id=membro.workspace_id, email__iexact=membro.member.email)
        .select_related("funcao")
        .first()
    )
    try:
        with transaction.atomic():
            vinculo = Vinculo.objects.create(
                workspace_id=membro.workspace_id,
                user_id=membro.member_id,
                funcao=convite.funcao if convite else None,
                apenas_exibicao=convite.apenas_exibicao if convite else False,
                convidado_por_id=convite.convidado_por_id if convite else None,
            )
            if convite:
                convite.delete(soft=False)
        return vinculo
    except IntegrityError:
        return v.first()


def contexto(user, slug):
    """Função e permissões da pessoa no espaço de trabalho; None se ela não é membro ativo."""
    if user is None or user.is_anonymous:
        return None
    membro = (
        WorkspaceMember.objects.filter(member=user, workspace__slug=slug, is_active=True)
        .select_related("workspace", "member")
        .first()
    )
    if not membro:
        return None
    return contexto_do_membro(membro)


def contexto_do_membro(membro):
    ws = membro.workspace
    vinculo = garantir_vinculo(membro)
    funcoes = garantir_funcoes(ws)
    f = funcao_de(membro, vinculo, funcoes, ws.owner_id)
    mudancas = dict(PermissaoFuncao.objects.filter(funcao=f).values_list("chave", "valor"))
    return Contexto(
        membro=membro,
        workspace=ws,
        funcao_key=f.key,
        funcao_nome=f.name,
        base=f.base,
        proprietario=f.base == C.PROPRIETARIO,
        apenas_exibicao=bool(vinculo.apenas_exibicao and f.base == C.CONVIDADO),
        permissoes=permissoes_da_funcao(f.base, f.is_system, mudancas),
    )


def seguranca(workspace):
    return Seguranca.objects.filter(workspace=workspace).first() or Seguranca(workspace=workspace)


# ------------------------------------------------------------------ auditoria


def registrar(workspace, autor, acao, alvo_tipo, alvo_id="", alvo_nome="", antes=None, depois=None):
    return Auditoria.objects.create(
        workspace=workspace,
        autor=autor if autor and not autor.is_anonymous else None,
        acao=acao,
        alvo_tipo=alvo_tipo,
        alvo_id=str(alvo_id or ""),
        alvo_nome=(alvo_nome or "")[:255],
        antes=antes,
        depois=depois,
    )


# ------------------------------------------------------------------ equipes


def gerar_handle(workspace, nome, exceto=None):
    base = unicodedata.normalize("NFKD", nome).encode("ascii", "ignore").decode().lower()
    base = re.sub(r"[^a-z0-9]+", "-", base).strip("-")[:70] or "equipe"
    usados = Equipe.objects.filter(workspace=workspace)
    if exceto:
        usados = usados.exclude(pk=exceto)
    usados = set(usados.values_list("handle", flat=True))
    handle, n = base, 2
    while handle in usados:
        handle, n = f"{base}-{n}", n + 1
    return handle


# ------------------------------------------------------------------ departamentos e quadros


def modelo_departamento():
    try:
        return apps.get_model("superseg", "Departamento")
    except LookupError:
        return None


def modelo_projeto_departamento():
    try:
        return apps.get_model("superseg", "ProjetoDepartamento")
    except LookupError:
        return None


def departamento_do_quadro(project_id):
    M = modelo_projeto_departamento()
    return M.objects.filter(project_id=project_id).values_list("departamento_id", flat=True).first() if M else None


def quadros_do_departamento(departamento_id):
    M = modelo_projeto_departamento()
    ids = M.objects.filter(departamento_id=departamento_id).values_list("project_id", flat=True) if M else []
    return Project.objects.filter(id__in=list(ids))


def _niveis(tipo, item_id):
    """({user: nível} direto, {user: maior nível} pelas equipes)."""
    diretos, equipes = {}, {}
    for c in Compartilhamento.objects.filter(tipo=tipo, item_id=item_id):
        if c.user_id:
            diretos[c.user_id] = c.nivel
        else:
            equipes[c.equipe_id] = c.nivel
    por_equipe = {}
    for m in EquipeMembro.objects.filter(equipe_id__in=equipes, equipe__deleted_at__isnull=True):
        nivel, atual = equipes[m.equipe_id], por_equipe.get(m.user_id)
        if atual is None or ORDEM_NIVEL[nivel] > ORDEM_NIVEL[atual]:
            por_equipe[m.user_id] = nivel
    return diretos, por_equipe


def quadro_privado(project_id, departamento_id=None):
    departamento_id = departamento_id or departamento_do_quadro(project_id)
    return (
        QuadroAcesso.objects.filter(project_id=project_id, privado=True).exists()
        or DepartamentoAcesso.objects.filter(departamento_id=departamento_id, privado=True).exists()
    )


def _bases_ativas(workspace):
    """{user_id: função-base} de quem está ativo no espaço de trabalho."""
    funcoes = garantir_funcoes(workspace)
    vinculos = {v.user_id: v for v in Vinculo.objects.filter(workspace=workspace).select_related("funcao")}
    return {
        m.member_id: funcao_de(m, vinculos.get(m.member_id), funcoes, workspace.owner_id).base
        for m in WorkspaceMember.objects.filter(workspace=workspace, is_active=True)
    }


@transaction.atomic
def sincronizar_quadro(project, bases=None):
    """Transforma os compartilhamentos (do quadro e do departamento) em participação real no quadro.

    O item vale mais que o pai, e o direto vale mais que o da equipe. Quem entrou no quadro pelas telas
    do próprio Plane não é mexido, a não ser que receba um compartilhamento direto.
    """
    bases = _bases_ativas(project.workspace) if bases is None else bases
    dep = departamento_do_quadro(project.id)
    privado = quadro_privado(project.id, dep)
    q_dir, q_eq = _niveis("quadro", project.id)
    d_dir, d_eq = _niveis("departamento", dep) if dep else ({}, {})
    dono = DepartamentoAcesso.objects.filter(departamento_id=dep).values_list("dono_id", flat=True).first()
    if dono:
        d_dir[dono] = Nivel.TOTAL

    desejado = {}  # user: (nível, é direto)
    for origem, direto, do_departamento in (
        (d_eq, False, True),
        (d_dir, True, True),
        (q_eq, False, False),
        (q_dir, True, False),
    ):  # noqa: E501
        for uid, nivel in origem.items():
            base = bases.get(uid)
            if base is None or (do_departamento and base == C.CONVIDADO):
                continue
            desejado[uid] = (nivel, direto)

    rede, _ = QuadroAcesso.objects.get_or_create(project=project)
    if privado and rede.network_anterior is None:
        rede.network_anterior = project.network
        rede.save()
        Project.objects.filter(pk=project.pk).update(network=0)
    elif not privado and rede.network_anterior is not None:
        Project.objects.filter(pk=project.pk).update(network=rede.network_anterior)
        rede.network_anterior = None
        rede.save()

    aplicados = {a.user_id: a for a in AcessoAplicado.objects.filter(project=project)}
    membros = {m.member_id: m for m in ProjectMember.objects.filter(project=project)}

    for uid, (nivel, direto) in desejado.items():
        base = bases[uid]
        if C.NATIVO[base] == 20:
            nivel = Nivel.TOTAL
        papel = 20 if nivel == Nivel.TOTAL and base != C.CONVIDADO else 15
        pm, ap = membros.get(uid), aplicados.get(uid)
        if ap is None:
            ativo = pm is not None and pm.is_active
            if ativo and not direto and pm.role >= papel:
                continue
            ap = AcessoAplicado(project=project, user_id=uid, papel_anterior=pm.role if ativo else None)
        if ap.nivel != nivel or ap._state.adding:
            ap.nivel = nivel
            ap.save()
        if pm is None:
            ProjectMember.objects.create(project=project, workspace_id=project.workspace_id, member_id=uid, role=papel)
        elif not pm.is_active or pm.role != papel:
            ProjectMember.objects.filter(pk=pm.pk).update(is_active=True, role=papel, updated_at=timezone.now())
        if not ProjectUserProperty.objects.filter(project=project, user_id=uid).exists():
            ProjectUserProperty.objects.create(project=project, workspace_id=project.workspace_id, user_id=uid)

    for uid, ap in aplicados.items():
        if uid in desejado:
            continue
        pm = ProjectMember.objects.filter(project=project, member_id=uid)
        if ap.papel_anterior is not None and not privado and uid in bases:
            papel = min(ap.papel_anterior, 15) if bases[uid] == C.CONVIDADO else ap.papel_anterior
            pm.update(role=papel, updated_at=timezone.now())
        else:
            pm.update(is_active=False, updated_at=timezone.now())
        ap.delete(soft=False)


def sincronizar_quadros(projects):
    por_ws = {}
    for p in projects:
        if p.workspace_id not in por_ws:
            por_ws[p.workspace_id] = _bases_ativas(p.workspace)
        sincronizar_quadro(p, por_ws[p.workspace_id])


def sincronizar_departamento(departamento_id):
    sincronizar_quadros(quadros_do_departamento(departamento_id).select_related("workspace"))


def sincronizar_itens(pares):
    """``pares``: conjunto de (tipo, item_id)."""
    ids = set()
    for tipo, item in pares:
        ids |= {item} if tipo == "quadro" else set(quadros_do_departamento(item).values_list("id", flat=True))
    sincronizar_quadros(Project.objects.filter(id__in=ids).select_related("workspace"))


def sincronizar_equipe(equipe_id):
    sincronizar_itens(set(Compartilhamento.objects.filter(equipe_id=equipe_id).values_list("tipo", "item_id")))


def sincronizar_pessoa(workspace, user_id):
    equipes = EquipeMembro.objects.filter(user_id=user_id, equipe__workspace=workspace).values("equipe_id")
    pares = set(
        Compartilhamento.objects.filter(Q(user_id=user_id) | Q(equipe_id__in=equipes), workspace=workspace).values_list(
            "tipo", "item_id"
        )
    )
    pares |= {("quadro", p) for p in AcessoAplicado.objects.filter(
        user_id=user_id, project__workspace=workspace).values_list("project_id", flat=True)}  # fmt: skip
    pares |= {("departamento", d) for d in DepartamentoAcesso.objects.filter(
        dono_id=user_id, workspace=workspace).values_list("departamento_id", flat=True)}  # fmt: skip
    sincronizar_itens(pares)


def semear_quem_ja_participa(workspace, projects, departamento_id=None):
    """Ao fechar um departamento ou quadro, quem já participa continua exatamente onde estava."""
    projects = list(projects)
    nivel = {20: Nivel.TOTAL, 15: Nivel.EDITAR}
    participa = {}
    for m in ProjectMember.objects.filter(project__in=projects, is_active=True, role__gte=15):
        participa.setdefault(m.member_id, {})[m.project_id] = nivel.get(m.role, Nivel.EDITAR)
    aplicado = {(a.user_id, a.project_id): a.nivel for a in AcessoAplicado.objects.filter(project__in=projects)}
    bases = _bases_ativas(workspace)
    for uid, por_quadro in participa.items():
        if uid not in bases:
            continue
        por_quadro = {p: aplicado.get((uid, p), n) for p, n in por_quadro.items()}
        em_todos = departamento_id and len(por_quadro) == len(projects) and len(set(por_quadro.values())) == 1
        if em_todos and bases[uid] != C.CONVIDADO:
            itens = [("departamento", departamento_id, next(iter(por_quadro.values())))]
        else:
            itens = [("quadro", p, n) for p, n in por_quadro.items()]
        for tipo, item, n in itens:
            Compartilhamento.objects.get_or_create(
                tipo=tipo, item_id=item, user_id=uid, defaults={"workspace": workspace, "nivel": n}
            )


def quadros_escondidos(user, slug):
    """Quadros privados que um administrador de fora não vê quando a opção de gestão está desligada."""
    ws = Workspace.objects.filter(slug=slug).first()
    if not ws or ws.owner_id == user.id or seguranca(ws).admins_gerenciam_privados:
        return Project.objects.none()
    meus = ProjectMember.objects.filter(member=user, is_active=True, workspace=ws).values("project_id")
    return Project.objects.filter(workspace=ws, network=0).exclude(id__in=meus)


def pode_gerir_departamento(ctx, departamento_id):
    if ctx.proprietario:
        return True
    d = DepartamentoAcesso.objects.filter(departamento_id=departamento_id).first()
    if d and d.dono_id == ctx.membro.member_id:
        return True
    if ctx.base != C.ADMIN:
        return False
    return not (d and d.privado) or seguranca(ctx.workspace).admins_gerenciam_privados


def pode_gerir_quadro(ctx, project_id):
    dep = departamento_do_quadro(project_id)
    if dep and pode_gerir_departamento(ctx, dep):
        return True
    if ctx.proprietario:
        return True
    if ProjectMember.objects.filter(
        project_id=project_id, member_id=ctx.membro.member_id, role=20, is_active=True
    ).exists():
        return True
    if ctx.base != C.ADMIN:
        return False
    return not quadro_privado(project_id, dep) or seguranca(ctx.workspace).admins_gerenciam_privados


def departamentos_escondidos(user, workspace):
    """Departamentos privados de que a pessoa não participa (nem administra)."""
    membro = WorkspaceMember.objects.filter(member=user, workspace=workspace, is_active=True).first()
    if not membro:
        return set()
    ctx = contexto_do_membro(membro)
    fechados = DepartamentoAcesso.objects.filter(workspace=workspace, privado=True)
    escondidos = set()
    for d in fechados:
        if pode_gerir_departamento(ctx, d.departamento_id):
            continue
        diretos, por_equipe = _niveis("departamento", d.departamento_id)
        if ctx.base != C.CONVIDADO and (user.id in diretos or user.id in por_equipe):
            continue
        meus = ProjectMember.objects.filter(
            member=user, is_active=True, project__in=quadros_do_departamento(d.departamento_id)
        )
        if not meus.exists():
            escondidos.add(d.departamento_id)
    return escondidos


def nomes_das_equipes(workspace_id, user_ids):
    """{user_id: [nomes das equipes]} (usado pela área Equipe)."""
    saida = {}
    for uid, nome in EquipeMembro.objects.filter(
        user_id__in=user_ids, equipe__workspace_id=workspace_id, equipe__deleted_at__isnull=True
    ).values_list("user_id", "equipe__name").order_by("equipe__name"):  # fmt: skip
        saida.setdefault(uid, []).append(nome)
    return saida


def definir_equipes_da_pessoa(workspace, user_id, nomes, autor=None):
    """Deixa a pessoa exatamente nas equipes com esses nomes; cria as que ainda não existem."""
    from .cores import cor

    equipes = {e.name.casefold(): e for e in Equipe.objects.filter(workspace=workspace)}
    alvo = set()
    for nome in nomes:
        e = equipes.get(nome.casefold())
        if e is None:
            e = Equipe.objects.create(
                workspace=workspace, name=nome, handle=gerar_handle(workspace, nome), color=cor(nome)
            )
            registrar(workspace, autor, "equipe_criada", "equipe", e.id, nome)
        alvo.add(e.id)
    atuais = set(
        EquipeMembro.objects.filter(user_id=user_id, equipe__workspace=workspace).values_list("equipe_id", flat=True)
    )
    EquipeMembro.objects.filter(user_id=user_id, equipe_id__in=atuais - alvo).delete(soft=False)
    for eid in alvo - atuais:
        EquipeMembro.objects.create(equipe_id=eid, user_id=user_id)
    if atuais != alvo:
        registrar(workspace, autor, "equipes_da_pessoa", "pessoa", user_id, depois={"equipes": sorted(nomes)})
        for eid in atuais ^ alvo:
            sincronizar_equipe(eid)
