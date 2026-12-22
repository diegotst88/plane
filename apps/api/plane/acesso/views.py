# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.
import csv
from datetime import datetime, timedelta
from uuid import UUID

import jwt
from django.conf import settings
from django.core.exceptions import ValidationError
from django.core.validators import validate_email
from django.db import transaction
from django.db.models import Q
from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.dateparse import parse_date
from rest_framework import status
from rest_framework.response import Response

from plane.app.permissions import WorkspaceUserPermission
from plane.app.serializers import WorkSpaceMemberInviteSerializer
from plane.app.views.base import BaseAPIView
from plane.bgtasks.forgot_password_task import forgot_password
from plane.bgtasks.workspace_invitation_task import workspace_invitation
from plane.db.models import (
    Project,
    ProjectMember,
    User,
    Webhook,
    Workspace,
    WorkspaceMember,
    WorkspaceMemberInvite,
)
from plane.utils.host import base_host

from . import catalogo as C
from . import dois_fatores as F
from . import servicos as S
from .cores import cor
from .models import (
    AcessoAplicado,
    Auditoria,
    Compartilhamento,
    Conexao,
    ConviteFuncao,
    DepartamentoAcesso,
    Equipe,
    EquipeMembro,
    Funcao,
    Nivel,
    PedidoAcesso,
    PermissaoFuncao,
    QuadroAcesso,
    Seguranca,
    SegundoFator,
    Vinculo,
)
from .politica import Negado, _exigir


def erro(msg, codigo=status.HTTP_400_BAD_REQUEST):
    return Response({"error": msg}, status=codigo)


def nome_de(u):
    return u.display_name or u.first_name or u.email


def pessoa_json(u):
    return {
        "id": str(u.id),
        "nome": f"{u.first_name} {u.last_name}".strip() or u.display_name or u.email,
        "display_name": u.display_name,
        "avatar_url": u.avatar_url,
    }


def uuid_ou_none(v):
    try:
        return UUID(str(v))
    except ValueError:
        return None


class Base(BaseAPIView):
    permission_classes = [WorkspaceUserPermission]

    @property
    def ctx(self):
        return self.request._acesso_contexto

    @property
    def ws(self):
        return self.ctx.workspace

    def exigir(self, chave):
        _exigir(self.ctx, chave)

    def interno(self):
        """Só quem é da casa vê listas de pessoas, equipes e funções."""
        if self.ctx.base == C.CONVIDADO:
            raise Negado("Convidados não têm acesso a esta tela.", "SEM_PERMISSAO")

    def registrar(self, *a, **k):
        return S.registrar(self.ws, self.request.user, *a, **k)

    def rank(self):
        return S.RANK[self.ctx.base]


class EuView(Base):
    """O que a pessoa logada pode fazer; a tela usa isto para mostrar ou esconder botões."""

    def get(self, request, slug):
        seg = S.seguranca(self.ws)
        ligado = F.ligado(request.user)
        ok = request.session.get(F.SESSAO_OK) == str(request.user.id)
        return Response(
            {
                "funcao": {"key": self.ctx.funcao_key, "name": self.ctx.funcao_nome, "base": self.ctx.base},
                "proprietario": self.ctx.proprietario,
                "apenas_exibicao": self.ctx.apenas_exibicao,
                "permissoes": self.ctx.permissoes,
                "niveis": {
                    str(p): n
                    for p, n in AcessoAplicado.objects.filter(
                        user=request.user, project__workspace=self.ws
                    ).values_list("project_id", "nivel")
                },
                "dois_fatores": {
                    "ligado": ligado,
                    "verificado": ok,
                    "exigido": F.exigido(request.user, seg),
                    "pendente": not ok and (ligado or F.exigido(request.user, seg)),
                },
                "sso_pendente": bool(seg.sso and request.user.last_login_medium != seg.sso),
                "sso": seg.sso,
                "pedir_acesso": seg.pedir_acesso,
                "pedir_edicao": seg.pedir_edicao,
                "bloquear_publico": seg.bloquear_publico,
            }
        )


# ------------------------------------------------------------------ pessoas


class PessoasView(Base):
    def get(self, request, slug):
        self.interno()
        return Response(self.lista())

    def lista(self):
        funcoes = S.garantir_funcoes(self.ws)
        vinculos = {v.user_id: v for v in Vinculo.objects.filter(workspace=self.ws).select_related("funcao")}
        pendentes_2fa = set(SegundoFator.objects.filter(confirmado=True).values_list("user_id", flat=True))
        autores = {}
        saida = []
        membros = (
            WorkspaceMember.objects.filter(workspace=self.ws, member__is_bot=False)
            .select_related("member", "member__avatar_asset", "created_by")
            .order_by("-is_active", "member__first_name", "member__email")
        )
        for m in membros:
            v = vinculos.get(m.member_id) or S.garantir_vinculo(m)
            f = S.funcao_de(m, v, funcoes, self.ws.owner_id)
            quem = v.convidado_por_id or (m.created_by_id if m.created_by_id != m.member_id else None)
            autores[quem] = None
            saida.append(
                {
                    **pessoa_json(m.member),
                    "email": m.member.email,
                    "membro_id": str(m.id),
                    "funcao_id": str(f.id),
                    "funcao_base": f.base,
                    "status": "ativo" if m.is_active else "desativado",
                    "apenas_exibicao": bool(v.apenas_exibicao and f.base == C.CONVIDADO),
                    "proprietario": f.base == C.PROPRIETARIO,
                    "dois_fatores": m.member_id in pendentes_2fa,
                    "ultima_atividade": v.ultima_atividade or m.member.last_active,
                    "convidado_por": quem,
                    "entrou_em": m.created_at,
                    "guardado_ate": v.guardado_ate,
                }
            )
        convites = {c.email.lower(): c for c in ConviteFuncao.objects.filter(workspace=self.ws)}
        gere = self.ctx.pode("gerenciar_usuarios")
        for i in WorkspaceMemberInvite.objects.filter(workspace=self.ws).select_related("workspace"):
            c = convites.get(i.email.lower())
            f = c.funcao if c else funcoes[S.POR_NATIVO.get(i.role, C.CONVIDADO)]
            autores[i.created_by_id] = None
            saida.append(
                {
                    "id": str(i.id),
                    "nome": i.email,
                    "display_name": i.email,
                    "avatar_url": None,
                    "email": i.email,
                    "membro_id": None,
                    "funcao_id": str(f.id),
                    "funcao_base": f.base,
                    "status": "pendente",
                    "apenas_exibicao": bool(c and c.apenas_exibicao),
                    "proprietario": False,
                    "dois_fatores": False,
                    "ultima_atividade": None,
                    "convidado_por": i.created_by_id,
                    "entrou_em": i.created_at,
                    "guardado_ate": None,
                    "link_convite": WorkSpaceMemberInviteSerializer(i).data["invite_link"] if gere else None,
                }
            )
        nomes = {u.id: nome_de(u) for u in User.objects.filter(id__in=[a for a in autores if a])}
        for p in saida:
            p["convidado_por"] = nomes.get(p["convidado_por"])
        return saida


class PessoasExportarView(PessoasView):
    def get(self, request, slug):
        self.exigir("exportar_workspace")
        funcoes = {str(f.id): f.name for f in Funcao.objects.filter(workspace=self.ws)}
        r = HttpResponse(content_type="text/csv; charset=utf-8")
        r["Content-Disposition"] = 'attachment; filename="pessoas.csv"'
        r.write("\ufeff")
        w = csv.writer(r, delimiter=";")
        w.writerow(["Nome", "E-mail", "Função", "Situação", "Última atividade", "Convidado por"])
        for p in self.lista():
            ult = p["ultima_atividade"]
            linha = [
                p["nome"],
                p["email"],
                funcoes.get(p["funcao_id"], ""),
                p["status"],
                timezone.localtime(ult).strftime("%d/%m/%Y %H:%M") if ult else "",
                p["convidado_por"] or "",
            ]
            # planilha não pode interpretar um nome como fórmula
            w.writerow([f"'{c}" if c[:1] in ("=", "+", "-", "@", "\t", "\r") else c for c in linha])
        self.registrar("pessoas_exportadas", "workspace", self.ws.id, self.ws.name)
        return r


class PessoaBase(Base):
    def alvo(self, user_id):
        """A pessoa que será alterada, conferindo que quem pede está acima dela (ou no mesmo nível)."""
        self.exigir("gerenciar_usuarios")
        if str(user_id) == str(self.request.user.id):
            raise Negado("Você não pode alterar o seu próprio acesso.", "PROPRIO_ACESSO", status=400)
        m = get_object_or_404(
            WorkspaceMember.objects.select_related("workspace", "member"),
            workspace=self.ws,
            member_id=user_id,
            member__is_bot=False,
        )
        if m.member_id == self.ws.owner_id:
            raise Negado("O proprietário não pode ser alterado nem removido.", "PROPRIETARIO")
        v = S.garantir_vinculo(m)
        f = S.funcao_de(m, v, S.garantir_funcoes(self.ws), self.ws.owner_id)
        if S.RANK[f.base] > self.rank():
            raise Negado("Esta pessoa tem uma função acima da sua.", "FUNCAO_ACIMA")
        return m, v, f

    def funcao_atribuivel(self, funcao_id):
        f = Funcao.objects.filter(workspace=self.ws, pk=uuid_ou_none(funcao_id)).first()
        if f is None or f.base == C.PROPRIETARIO:
            raise Negado("Função inválida.", "FUNCAO_INVALIDA", status=400)
        if S.RANK[f.base] > self.rank():
            raise Negado("Você não pode dar uma função acima da sua.", "FUNCAO_ACIMA")
        if not self.ctx.pode("funcoes_personalizadas") and self._cria_funcoes(f):
            raise Negado("Só quem gerencia funções pode dar esta função.", "FUNCAO_ACIMA")
        return f

    def _cria_funcoes(self, f):
        mud = dict(PermissaoFuncao.objects.filter(funcao=f).values_list("chave", "valor"))
        return S.permissoes_da_funcao(f.base, f.is_system, mud)["funcoes_personalizadas"] == C.SIM


class PessoaView(PessoaBase):
    @transaction.atomic
    def patch(self, request, slug, user_id):
        m, v, atual = self.alvo(user_id)
        nome = nome_de(m.member)
        m._acesso_sem_auditoria = True

        if "funcao_id" in request.data:
            f = self.funcao_atribuivel(request.data["funcao_id"])
            if f.id != atual.id:
                v.funcao = f
                if f.base != C.CONVIDADO:
                    v.apenas_exibicao = False
                v.save()
                m.role = C.NATIVO[f.base]
                m.save(update_fields=["role", "updated_at", "updated_by"])
                if f.base == C.CONVIDADO:
                    ProjectMember.objects.filter(workspace=self.ws, member=m.member, role__gt=15).update(role=15)
                self.registrar(
                    "funcao_alterada", "pessoa", m.member_id, nome, {"funcao": atual.name}, {"funcao": f.name}
                )
                atual = f

        if "apenas_exibicao" in request.data:
            novo = request.data["apenas_exibicao"] is True
            if novo and atual.base != C.CONVIDADO:
                raise Negado("Apenas convidados podem ser só exibição.", "FUNCAO_INVALIDA", status=400)
            if novo != v.apenas_exibicao:
                self.registrar(
                    "apenas_exibicao",
                    "pessoa",
                    m.member_id,
                    nome,
                    {"apenas_exibicao": v.apenas_exibicao},
                    {"apenas_exibicao": novo},
                )
                v.apenas_exibicao = novo
                v.save()

        if request.data.get("ativo") is True and not m.is_active:
            m.is_active = True
            m.save(update_fields=["is_active", "updated_at", "updated_by"])
            restaurar = bool(v.guardado and v.guardado_ate and v.guardado_ate > timezone.now())
            if restaurar:
                for p in v.guardado.get("projetos", []):
                    ProjectMember.objects.filter(
                        workspace=self.ws, member=m.member, project_id=p["id"], is_active=False
                    ).update(is_active=True, role=min(p["role"], 20 if atual.base != C.CONVIDADO else 15))
            v.guardado, v.guardado_ate = None, None
            v.save()
            self.registrar("pessoa_reativada", "pessoa", m.member_id, nome, depois={"acessos_restaurados": restaurar})

        S.sincronizar_pessoa(self.ws, m.member_id)
        return Response({"ok": True})

    @transaction.atomic
    def delete(self, request, slug, user_id):
        m, v, _ = self.alvo(user_id)
        if not m.is_active:
            return erro("Esta pessoa já está desativada.")
        dias = S.seguranca(self.ws).retencao_permissoes_dias
        aplicados = AcessoAplicado.objects.filter(user=m.member, project__workspace=self.ws).values("project_id")
        meus = ProjectMember.objects.filter(workspace=self.ws, member=m.member, is_active=True)
        v.guardado = {
            "projetos": [
                {"id": str(p), "role": r}
                for p, r in meus.exclude(project_id__in=aplicados).values_list("project_id", "role")
            ]
        }
        v.guardado_ate = timezone.now() + timedelta(days=dias)
        v.save()
        meus.update(is_active=False, updated_at=timezone.now())
        m._acesso_sem_auditoria = True
        m.is_active = False
        m.save(update_fields=["is_active", "updated_at", "updated_by"])
        S.sincronizar_pessoa(self.ws, m.member_id)
        self.registrar("pessoa_removida", "pessoa", m.member_id, nome_de(m.member), depois={"guardado_por_dias": dias})
        return Response({"ok": True, "guardado_ate": v.guardado_ate})


class LinkLoginView(PessoaBase):
    def post(self, request, slug, user_id):
        self.exigir("link_login")
        m, _, _ = self.alvo(user_id)
        if not m.is_active:
            return erro("Esta pessoa está desativada.")
        from plane.authentication.views.app.password_management import generate_password_token

        uid, token = generate_password_token(user=m.member)
        forgot_password.delay(m.member.first_name, m.member.email, uid, token, base_host(request=request, is_app=True))
        self.registrar("link_login_enviado", "pessoa", m.member_id, nome_de(m.member))
        return Response({"ok": True})


class ZerarDoisFatoresView(PessoaBase):
    def post(self, request, slug, user_id):
        self.exigir("permissoes_workspace")
        m, _, _ = self.alvo(user_id)
        # A conta é a mesma em todos os espaços de trabalho; não mexe na de quem é dono de outro
        if Workspace.objects.filter(owner=m.member).exclude(pk=self.ws.pk).exists():
            return erro("Esta pessoa é proprietária de outro espaço de trabalho. Peça ao administrador do servidor.")
        SegundoFator.all_objects.filter(user=m.member).delete()
        self.registrar("dois_fatores_zerado", "pessoa", m.member_id, nome_de(m.member))
        return Response({"ok": True})


class TransferirView(Base):
    @transaction.atomic
    def post(self, request, slug):
        if not self.ctx.proprietario:
            raise Negado("Só o proprietário pode transferir a propriedade.", "SO_PROPRIETARIO")
        m = get_object_or_404(
            WorkspaceMember.objects.select_related("member"),
            workspace=self.ws,
            member_id=uuid_ou_none(request.data.get("user_id")),
            is_active=True,
            member__is_bot=False,
        )
        if m.member_id == request.user.id:
            return erro("Você já é o proprietário.")
        m._acesso_sem_auditoria = True
        m.role = 20
        m.save(update_fields=["role", "updated_at", "updated_by"])
        admin = S.garantir_funcoes(self.ws)[C.ADMIN]
        Vinculo.objects.filter(workspace=self.ws, user_id__in=[request.user.id, m.member_id]).update(funcao=admin)
        Workspace.objects.filter(pk=self.ws.pk).update(owner=m.member)
        self.registrar(
            "propriedade_transferida",
            "pessoa",
            m.member_id,
            nome_de(m.member),
            {"proprietario": nome_de(request.user)},
            {"proprietario": nome_de(m.member)},
        )
        return Response({"ok": True})


CHAVE_CONVITE = {
    C.ADMIN: "convidar_membros",
    C.MEMBRO: "convidar_membros",
    C.LIMITADO: "convidar_limitados",
    C.CONVIDADO: "convidar_convidados",
}


class ConvitesView(PessoaBase):
    @transaction.atomic
    def post(self, request, slug):
        """{emails: [...], funcao_id, apenas_exibicao}. Devolve o link de cada convite."""
        f = self.funcao_atribuivel(request.data.get("funcao_id"))
        self.exigir(CHAVE_CONVITE[f.base])
        emails = request.data.get("emails")
        if not isinstance(emails, list) or not emails or len(emails) > 100:
            return erro("Informe de 1 a 100 e-mails.")
        emails = list(dict.fromkeys(str(e).strip().lower() for e in emails if str(e).strip()))
        for e in emails:
            try:
                validate_email(e)
            except ValidationError:
                return erro(f"E-mail inválido: {e}")
        ja = WorkspaceMember.objects.filter(workspace=self.ws, member__email__in=emails, is_active=True)
        if ja.exists():
            return erro("Já fazem parte: " + ", ".join(ja.values_list("member__email", flat=True)))
        so_ver = request.data.get("apenas_exibicao") is True and f.base == C.CONVIDADO
        site, links = base_host(request=request, is_app=True), []
        for e in emails:
            WorkspaceMemberInvite.objects.filter(workspace=self.ws, email=e).delete()
            token = jwt.encode({"email": e, "timestamp": datetime.now().timestamp()}, settings.SECRET_KEY, "HS256")
            inv = WorkspaceMemberInvite.objects.create(
                workspace=self.ws, email=e, token=token, role=C.NATIVO[f.base], created_by=request.user
            )
            ConviteFuncao.objects.update_or_create(
                workspace=self.ws,
                email=e,
                defaults={"funcao": f, "apenas_exibicao": so_ver, "convidado_por": request.user},
            )
            # quem já participou e foi removido volta com a função nova
            Vinculo.objects.filter(workspace=self.ws, user__email=e).update(
                funcao=f, apenas_exibicao=so_ver, convidado_por=request.user
            )
            transaction.on_commit(
                lambda e=e, token=token: workspace_invitation.delay(e, self.ws.id, token, site, request.user.email)
            )
            links.append({"email": e, "link": WorkSpaceMemberInviteSerializer(inv).data["invite_link"]})
            self.registrar("convite_enviado", "convite", inv.id, e, depois={"funcao": f.name})
        return Response({"convites": links}, status=status.HTTP_201_CREATED)


class ConviteView(PessoaBase):
    def _convite(self, pk):
        self.exigir("gerenciar_usuarios")
        inv = get_object_or_404(WorkspaceMemberInvite, workspace=self.ws, pk=pk)
        if inv.role > C.NATIVO[self.ctx.base]:
            raise Negado("Este convite é de uma função acima da sua.", "FUNCAO_ACIMA")
        return inv

    @transaction.atomic
    def patch(self, request, slug, pk):
        inv = self._convite(pk)
        f = self.funcao_atribuivel(request.data.get("funcao_id"))
        self.exigir(CHAVE_CONVITE[f.base])
        inv.role = C.NATIVO[f.base]
        inv.save()
        ConviteFuncao.objects.update_or_create(
            workspace=self.ws,
            email=inv.email,
            defaults={"funcao": f, "apenas_exibicao": False, "convidado_por": inv.created_by},
        )
        self.registrar("convite_alterado", "convite", inv.id, inv.email, depois={"funcao": f.name})
        return Response({"ok": True})

    def delete(self, request, slug, pk):
        inv = self._convite(pk)
        ConviteFuncao.objects.filter(workspace=self.ws, email=inv.email).delete(soft=False)
        self.registrar("convite_cancelado", "convite", inv.id, inv.email)
        inv.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


# ------------------------------------------------------------------ equipes


class EquipesView(Base):
    def get(self, request, slug):
        self.interno()
        return Response(self.lista())

    def lista(self):
        ativos = set(
            WorkspaceMember.objects.filter(workspace=self.ws, is_active=True).values_list("member_id", flat=True)
        )
        membros = {}
        for m in EquipeMembro.objects.filter(equipe__workspace=self.ws, user_id__in=ativos):
            membros.setdefault(m.equipe_id, []).append(str(m.user_id))
        return [
            {"id": str(e.id), "name": e.name, "handle": e.handle, "color": e.color, "membros": membros.get(e.id, [])}
            for e in Equipe.objects.filter(workspace=self.ws)
        ]

    def post(self, request, slug):
        self.exigir("gerenciar_equipes")
        nome = str(request.data.get("name") or "").strip()
        if (r := self.conferir_nome(nome)) is not None:
            return r
        e = Equipe.objects.create(workspace=self.ws, name=nome, handle=S.gerar_handle(self.ws, nome), color=cor(nome))
        self.registrar("equipe_criada", "equipe", e.id, nome)
        return Response(self.lista(), status=status.HTTP_201_CREATED)

    def conferir_nome(self, nome, exceto=None):
        if not nome or len(nome) > 80:
            return erro("Dê um nome de até 80 letras para a equipe.")
        if Equipe.objects.filter(workspace=self.ws, name__iexact=nome).exclude(pk=exceto).exists():
            return erro("Já existe uma equipe com esse nome.")
        return None


class EquipeView(EquipesView):
    def patch(self, request, slug, pk):
        self.exigir("gerenciar_equipes")
        e = get_object_or_404(Equipe, workspace=self.ws, pk=pk)
        antes = {"name": e.name, "handle": e.handle}
        if "name" in request.data:
            nome = str(request.data["name"] or "").strip()
            if (r := self.conferir_nome(nome, e.pk)) is not None:
                return r
            e.name = nome
        if "handle" in request.data:
            h = str(request.data["handle"] or "").strip().lstrip("@")
            if not h or len(h) > 80 or S.gerar_handle(self.ws, h, e.pk) != h:
                return erro("Esse identificador já existe ou tem letras não aceitas. Use letras, números e hífen.")
            e.handle = h
        if isinstance(request.data.get("color"), str) and len(request.data["color"]) <= 20:
            e.color = request.data["color"]
        e.save()
        depois = {"name": e.name, "handle": e.handle}
        if antes != depois:
            self.registrar("equipe_alterada", "equipe", e.id, e.name, antes, depois)
        return Response(self.lista())

    @transaction.atomic
    def delete(self, request, slug, pk):
        self.exigir("gerenciar_equipes")
        e = get_object_or_404(Equipe, workspace=self.ws, pk=pk)
        itens = set(e.compartilhamentos.values_list("tipo", "item_id"))
        self.registrar("equipe_excluida", "equipe", e.id, e.name, {"membros": e.membros.count()})
        e.delete(soft=False)
        S.sincronizar_itens(itens)
        return Response(self.lista())


class EquipeMembrosView(EquipesView):
    @transaction.atomic
    def put(self, request, slug, pk):
        """Troca a lista inteira de membros da equipe."""
        self.exigir("gerenciar_equipes")
        e = get_object_or_404(Equipe, workspace=self.ws, pk=pk)
        pedidos = request.data.get("user_ids")
        if not isinstance(pedidos, list):
            return erro("Informe a lista de pessoas.")
        ids = {uuid_ou_none(i) for i in pedidos}
        ativos = set(
            WorkspaceMember.objects.filter(workspace=self.ws, is_active=True, member__is_bot=False).values_list(
                "member_id", flat=True
            )
        )
        if not ids <= ativos:
            return erro("Alguma dessas pessoas não faz parte do espaço de trabalho.")
        atuais = set(e.membros.filter(user_id__in=ativos).values_list("user_id", flat=True))
        e.membros.filter(user_id__in=atuais - ids).delete(soft=False)
        for uid in ids - atuais:
            EquipeMembro.objects.create(equipe=e, user_id=uid)
        if ids != atuais:
            nomes = {u.id: nome_de(u) for u in User.objects.filter(id__in=ids ^ atuais)}
            self.registrar(
                "equipe_membros",
                "equipe",
                e.id,
                e.name,
                {"sairam": sorted(nomes[i] for i in atuais - ids)},
                {"entraram": sorted(nomes[i] for i in ids - atuais)},
            )
            S.sincronizar_equipe(e.id)
        return Response(self.lista())


# ------------------------------------------------------------------ funções e matriz


class MatrizView(Base):
    def get(self, request, slug):
        self.interno()
        return Response(self.matriz())

    def matriz(self):
        S.garantir_funcoes(self.ws)
        desc = {f["key"]: f["description"] for f in C.FUNCOES}
        ordem = [C.CONVIDADO, C.LIMITADO, C.MEMBRO, C.ADMIN, C.PROPRIETARIO]
        funcoes = sorted(
            Funcao.objects.filter(workspace=self.ws),
            key=lambda f: (not f.is_system, ordem.index(f.base), f.created_at),
        )
        mud = {}
        for fid, k, v in PermissaoFuncao.objects.filter(funcao__in=funcoes).values_list("funcao_id", "chave", "valor"):
            mud.setdefault(fid, {})[k] = v
        colunas = []
        for f in funcoes:
            efetivas = S.permissoes_da_funcao(f.base, f.is_system, mud.get(f.id, {}))
            todas = f.base != C.PROPRIETARIO and efetivas["funcoes_personalizadas"] == C.SIM
            sem_ia = efetivas["habilitar_ia"] == C.NAO
            colunas.append(
                {
                    "id": str(f.id),
                    "key": f.key,
                    "name": f.name,
                    "base": f.base,
                    "is_system": f.is_system,
                    "description": desc.get(f.key, ""),
                    "pessoas": 0,
                    "celulas": {
                        p["key"]: {
                            "valor": efetivas[p["key"]],
                            "travada": f.base == C.PROPRIETARIO
                            or C.travada(p["key"], f.base, f.is_system)
                            or (todas and p["key"] in C.CHAVES_WORKSPACE)
                            or (sem_ia and p["key"] in C.CHAVES_IA),
                        }
                        for p in C.PERMISSOES
                    },
                }
            )
        por_id = {c["id"]: c for c in colunas}
        sistema = {f.key: f for f in funcoes if f.is_system}
        vinculos = {v.user_id: v for v in Vinculo.objects.filter(workspace=self.ws).select_related("funcao")}
        for m in WorkspaceMember.objects.filter(workspace=self.ws, is_active=True, member__is_bot=False):
            por_id[str(S.funcao_de(m, vinculos.get(m.member_id), sistema, self.ws.owner_id).id)]["pessoas"] += 1
        return {
            "grupos": [{"key": k, "label": n} for k, n in C.GRUPOS],
            "permissoes": [
                {k: p[k] for k in ("key", "grupo", "label", "descricao", "opcoes", "aplicada")} for p in C.PERMISSOES
            ],
            "funcoes": colunas,
            "pode_editar": self.ctx.pode("permissoes_workspace"),
            "pode_criar_funcoes": self.ctx.pode("funcoes_personalizadas"),
        }


class FuncoesView(MatrizView):
    def get(self, request, slug):
        self.interno()
        campos = ("id", "key", "name", "base", "is_system", "description", "pessoas")
        return Response([{k: f[k] for k in campos} for f in self.matriz()["funcoes"]])

    @transaction.atomic
    def post(self, request, slug):
        self.exigir("funcoes_personalizadas")
        nome, base = str(request.data.get("name") or "").strip(), request.data.get("base")
        if not nome or len(nome) > 80:
            return erro("Dê um nome de até 80 letras para a função.")
        if base not in C.BASES_PERSONALIZADAS:
            return erro("A função precisa partir de Administrador, Membro ou Convidado.")
        if Funcao.objects.filter(workspace=self.ws, name__iexact=nome).exists():
            return erro("Já existe uma função com esse nome.")
        origem = S.garantir_funcoes(self.ws)[base]
        f = Funcao.objects.create(workspace=self.ws, key="p-" + str(timezone.now().timestamp()), name=nome, base=base)
        # nasce com a cópia do que a função-base tem hoje
        for chave, valor in PermissaoFuncao.objects.filter(funcao=origem).values_list("chave", "valor"):
            PermissaoFuncao.objects.create(funcao=f, chave=chave, valor=valor)
        self.registrar("funcao_criada", "funcao", f.id, nome, depois={"base": origem.name})
        return Response(self.matriz(), status=status.HTTP_201_CREATED)


class FuncaoView(MatrizView):
    def _funcao(self, pk):
        self.exigir("funcoes_personalizadas")
        f = get_object_or_404(Funcao, workspace=self.ws, pk=pk)
        if f.is_system:
            raise Negado("As funções do sistema não podem ser renomeadas nem excluídas.", "FUNCAO_SISTEMA", status=400)
        return f

    def patch(self, request, slug, pk):
        f = self._funcao(pk)
        nome = str(request.data.get("name") or "").strip()
        if not nome or len(nome) > 80:
            return erro("Dê um nome de até 80 letras para a função.")
        if Funcao.objects.filter(workspace=self.ws, name__iexact=nome).exclude(pk=f.pk).exists():
            return erro("Já existe uma função com esse nome.")
        antes, f.name = f.name, nome
        f.save()
        self.registrar("funcao_renomeada", "funcao", f.id, nome, {"name": antes}, {"name": nome})
        return Response(self.matriz())

    @transaction.atomic
    def delete(self, request, slug, pk):
        """Quem tinha a função volta para a função-base."""
        f = self._funcao(pk)
        base = S.garantir_funcoes(self.ws)[f.base]
        Vinculo.objects.filter(funcao=f).update(funcao=base)
        ConviteFuncao.objects.filter(funcao=f).update(funcao=base)
        self.registrar("funcao_excluida", "funcao", f.id, f.name, {"base": base.name})
        f.delete(soft=False)
        return Response(self.matriz())


class FuncaoPermissoesView(MatrizView):
    @transaction.atomic
    def patch(self, request, slug, pk):
        """{"mudancas": {chave: valor}}. Recusa tudo se alguma célula for travada."""
        self.exigir("permissoes_workspace")
        f = get_object_or_404(Funcao, workspace=self.ws, pk=pk)
        mudancas = request.data.get("mudancas")
        if not isinstance(mudancas, dict) or not mudancas:
            return erro("Informe o que mudar.")
        coluna = next(c for c in self.matriz()["funcoes"] if c["id"] == str(f.id))["celulas"]
        for chave, valor in mudancas.items():
            p = C.POR_CHAVE.get(chave)
            if not p or valor not in p["opcoes"]:
                return erro("Permissão ou valor inválido.")
            if coluna[chave]["travada"]:
                return Response(
                    {"error": f"“{p['label']}” é fixa para esta função.", "code": "CELULA_TRAVADA"},
                    status=status.HTTP_409_CONFLICT,
                )
        # Conceder o que a própria pessoa não tem seria subir o próprio acesso por tabela
        for chave, valor in mudancas.items():
            if valor != C.NAO and not self.ctx.pode(chave) and chave in ("funcoes_personalizadas", "auditoria"):
                raise Negado("Você não pode conceder uma permissão que não tem.", "SEM_PERMISSAO", permissao=chave)
        antes = {k: coluna[k]["valor"] for k in mudancas if coluna[k]["valor"] != mudancas[k]}
        for chave, valor in mudancas.items():
            PermissaoFuncao.objects.update_or_create(funcao=f, chave=chave, defaults={"valor": valor})
        if antes:
            rotulo = {k: C.POR_CHAVE[k]["label"] for k in antes}
            self.registrar(
                "permissao_alterada",
                "funcao",
                f.id,
                f.name,
                {rotulo[k]: v for k, v in antes.items()},
                {rotulo[k]: mudancas[k] for k in antes},
            )
        return Response(self.matriz())


# ------------------------------------------------------------------ acesso a departamentos e quadros


class AcessosView(Base):
    """Departamentos e quadros com a privacidade e com quem cada um está compartilhado."""

    def get(self, request, slug):
        self.interno()
        return Response(self.arvore())

    def arvore(self):
        escondidos = S.departamentos_escondidos(self.request.user, self.ws)
        quadros = Project.objects.filter(workspace=self.ws, archived_at__isnull=True)
        meus = set(
            ProjectMember.objects.filter(member=self.request.user, workspace=self.ws, is_active=True).values_list(
                "project_id", flat=True
            )
        )
        q_priv = set(
            QuadroAcesso.objects.filter(project__workspace=self.ws, privado=True).values_list("project_id", flat=True)
        )  # noqa: E501
        d_acesso = {d.departamento_id: d for d in DepartamentoAcesso.objects.filter(workspace=self.ws)}
        comp = {}
        for c in Compartilhamento.objects.filter(workspace=self.ws):
            comp.setdefault((c.tipo, c.item_id), []).append(
                {
                    "id": str(c.id),
                    "user_id": str(c.user_id) if c.user_id else None,
                    "equipe_id": str(c.equipe_id) if c.equipe_id else None,
                    "nivel": c.nivel,
                }
            )
        PD = S.modelo_projeto_departamento()
        dep_de = dict(PD.objects.filter(project__workspace=self.ws).values_list("project_id", "departamento_id"))
        gere_dep = {}
        deps = []
        for d in S.modelo_departamento().objects.filter(workspace=self.ws).exclude(id__in=escondidos):
            a = d_acesso.get(d.id)
            gere_dep[d.id] = S.pode_gerir_departamento(self.ctx, d.id)
            deps.append(
                {
                    "id": str(d.id),
                    "name": d.name,
                    "color": d.color,
                    "privado": bool(a and a.privado),
                    "dono_id": str(a.dono_id) if a and a.dono_id else None,
                    "compartilhado": comp.get(("departamento", d.id), []),
                    "pode_gerir": gere_dep[d.id],
                }
            )
        itens = []
        for q in quadros.order_by("name"):
            dep = dep_de.get(q.id)
            if dep in escondidos:
                continue
            gere = S.pode_gerir_quadro(self.ctx, q.id)
            if q.network == 0 and q.id not in meus and not gere:
                continue
            itens.append(
                {
                    "id": str(q.id),
                    "name": q.name,
                    "logo_props": q.logo_props,
                    "departamento_id": str(dep) if dep else None,
                    "privado": q.id in q_priv,
                    "compartilhado": comp.get(("quadro", q.id), []),
                    "pode_gerir": gere,
                }
            )
        return {"departamentos": deps, "quadros": itens}

    def conferir(self, tipo, item_id):
        """Nome do item, se ele existe aqui e a pessoa pode mexer no acesso dele."""
        if tipo == "departamento":
            d = get_object_or_404(S.modelo_departamento(), workspace=self.ws, pk=item_id)
            pode, nome = S.pode_gerir_departamento(self.ctx, d.id), d.name
        elif tipo == "quadro":
            q = get_object_or_404(Project, workspace=self.ws, pk=item_id)
            pode, nome = S.pode_gerir_quadro(self.ctx, q.id), q.name
        else:
            raise Negado("Item inválido.", "INVALIDO", status=400)
        if not pode:
            raise Negado("Você não pode mudar o acesso deste item.", "SEM_PERMISSAO")
        return nome


class DepartamentoAcessoView(AcessosView):
    @transaction.atomic
    def patch(self, request, slug, pk):
        nome = self.conferir("departamento", pk)
        d, _ = DepartamentoAcesso.objects.get_or_create(departamento_id=pk, defaults={"workspace": self.ws})
        antes = {"privado": d.privado, "dono": nome_de(d.dono) if d.dono else None}
        if "dono_id" in request.data:
            m = get_object_or_404(
                WorkspaceMember.objects.select_related("member"),
                workspace=self.ws,
                member_id=uuid_ou_none(request.data["dono_id"]),
                is_active=True,
                role__gte=15,
            )
            d.dono = m.member
        if "privado" in request.data:
            fechar = request.data["privado"] is True
            if fechar and not d.privado:
                d.dono = d.dono or request.user
                S.semear_quem_ja_participa(self.ws, S.quadros_do_departamento(pk), pk)
            d.privado = fechar
        d.save()
        self.registrar(
            "acesso_departamento",
            "departamento",
            pk,
            nome,
            antes,
            {"privado": d.privado, "dono": nome_de(d.dono) if d.dono else None},
        )
        S.sincronizar_departamento(pk)
        return Response(self.arvore())


class QuadroAcessoView(AcessosView):
    @transaction.atomic
    def patch(self, request, slug, pk):
        nome = self.conferir("quadro", pk)
        projeto = Project.objects.select_related("workspace").get(pk=pk)
        q, _ = QuadroAcesso.objects.get_or_create(project=projeto)
        fechar, antes = request.data.get("privado") is True, q.privado
        if fechar and not antes:
            S.semear_quem_ja_participa(self.ws, [projeto])
        q.privado = fechar
        q.save()
        if fechar != antes:
            self.registrar("acesso_quadro", "quadro", pk, nome, {"privado": antes}, {"privado": fechar})
        S.sincronizar_quadro(projeto)
        return Response(self.arvore())


class CompartilharView(AcessosView):
    @transaction.atomic
    def post(self, request, slug):
        """{tipo, item_id, user_id ou equipe_id, nivel}. Compartilhar de novo só troca o nível."""
        d = request.data
        tipo, item = d.get("tipo"), uuid_ou_none(d.get("item_id"))
        nome = self.conferir(tipo, item)
        if d.get("nivel") not in Nivel.values:
            return erro("Nível de acesso inválido.")
        uid, eid = uuid_ou_none(d.get("user_id")), uuid_ou_none(d.get("equipe_id"))
        if bool(uid) == bool(eid):
            return erro("Escolha uma pessoa ou uma equipe.")
        if uid:
            m = get_object_or_404(
                WorkspaceMember.objects.select_related("member", "workspace"),
                workspace=self.ws,
                member_id=uid,
                is_active=True,
            )
            quem = nome_de(m.member)
            if tipo == "departamento" and S.contexto_do_membro(m).base == C.CONVIDADO:
                return erro("Convidado não entra em departamento. Compartilhe um quadro com essa pessoa.")
        else:
            quem = "Equipe " + get_object_or_404(Equipe, workspace=self.ws, pk=eid).name
        filtro = {"tipo": tipo, "item_id": item, "user_id": uid, "equipe_id": eid}
        c = Compartilhamento.objects.filter(**filtro).first()
        antes = {"quem": quem, "nivel": c.nivel} if c else None
        c = c or Compartilhamento(workspace=self.ws, **filtro)
        c.nivel = d["nivel"]
        c.save()
        self.registrar("compartilhado", tipo, item, nome, antes, {"quem": quem, "nivel": c.nivel})
        S.sincronizar_itens({(tipo, item)})
        return Response(self.arvore(), status=status.HTTP_201_CREATED)


class CompartilhamentoView(AcessosView):
    @transaction.atomic
    def delete(self, request, slug, pk):
        c = get_object_or_404(Compartilhamento, workspace=self.ws, pk=pk)
        nome = self.conferir(c.tipo, c.item_id)
        quem = nome_de(c.user) if c.user_id else "Equipe " + c.equipe.name
        self.registrar("compartilhamento_removido", c.tipo, c.item_id, nome, {"quem": quem, "nivel": c.nivel})
        tipo, item = c.tipo, c.item_id
        c.delete(soft=False)
        S.sincronizar_itens({(tipo, item)})
        return Response(self.arvore())


class PedidosView(AcessosView):
    def get(self, request, slug):
        """Pedidos que a pessoa pode responder e os que ela mesma fez."""
        saida = []
        pedidos = PedidoAcesso.objects.filter(workspace=self.ws).select_related("user", "project")
        for p in pedidos.filter(Q(status="pendente") | Q(user=request.user))[:200]:
            pode = p.status == "pendente" and S.pode_gerir_quadro(self.ctx, p.project_id)
            if not pode and p.user_id != request.user.id:
                continue
            saida.append(
                {
                    "id": str(p.id),
                    "pessoa": pessoa_json(p.user),
                    "project_id": str(p.project_id),
                    "quadro": p.project.name if pode else None,
                    "nivel": p.nivel,
                    "mensagem": p.mensagem,
                    "status": p.status,
                    "pode_responder": pode,
                    "created_at": p.created_at,
                }
            )
        return Response(saida)

    def post(self, request, slug):
        projeto = get_object_or_404(Project, workspace=self.ws, pk=uuid_ou_none(request.data.get("project_id")))
        seg = S.seguranca(self.ws)
        dentro = ProjectMember.objects.filter(project=projeto, member=request.user, is_active=True).exists()
        if not (seg.pedir_edicao if dentro else seg.pedir_acesso):
            raise Negado("Os pedidos de acesso estão desligados neste espaço de trabalho.", "PEDIDOS_DESLIGADOS")
        nivel = request.data.get("nivel") or (Nivel.EDITAR if dentro else Nivel.VISUALIZAR)
        if nivel not in Nivel.values:
            return erro("Nível de acesso inválido.")
        if PedidoAcesso.objects.filter(project=projeto, user=request.user, status="pendente").exists():
            return erro("Você já pediu acesso. Aguarde a resposta.")
        PedidoAcesso.objects.create(
            workspace=self.ws,
            project=projeto,
            user=request.user,
            nivel=nivel,
            mensagem=str(request.data.get("mensagem") or "")[:500],
        )
        return Response({"ok": True}, status=status.HTTP_201_CREATED)


class PedidoView(AcessosView):
    @transaction.atomic
    def patch(self, request, slug, pk):
        p = get_object_or_404(
            PedidoAcesso.objects.select_related("project__workspace", "user"),
            workspace=self.ws,
            pk=pk,
            status="pendente",
        )
        nome = self.conferir("quadro", p.project_id)
        aprovar = request.data.get("aprovar") is True
        if aprovar:
            if not WorkspaceMember.objects.filter(workspace=self.ws, member=p.user, is_active=True).exists():
                return erro("Essa pessoa não está mais no espaço de trabalho.")
            nivel = request.data.get("nivel") or p.nivel
            if nivel not in Nivel.values:
                return erro("Nível de acesso inválido.")
            Compartilhamento.objects.update_or_create(
                tipo="quadro",
                item_id=p.project_id,
                user=p.user,
                defaults={"workspace": self.ws, "nivel": nivel},
            )
            p.nivel = nivel
            S.sincronizar_quadro(p.project)
        p.status = "aprovado" if aprovar else "negado"
        p.respondido_por = request.user
        p.save()
        self.registrar(
            "pedido_aprovado" if aprovar else "pedido_negado",
            "quadro",
            p.project_id,
            nome,
            depois={"quem": nome_de(p.user), "nivel": p.nivel},
        )
        return Response({"ok": True})


# ------------------------------------------------------------------ segurança


CAMPOS_SEGURANCA = {
    "dois_fatores": Seguranca.DoisFatores.values,
    "sso": ["", "google"],
    "sessao_horas": (0, 24 * 90),
    "inatividade_minutos": (0, 60 * 24 * 30),
    "chat_canais_dias": (0, 3650),
    "chat_diretas_dias": (0, 3650),
    "retencao_permissoes_dias": (30, 90),
    "publico_exige_login": bool,
    "bloquear_publico": bool,
    "formularios_autenticados": bool,
    "pedir_acesso": bool,
    "pedir_edicao": bool,
    "novos_privados": bool,
    "admins_gerenciam_privados": bool,
}


class SegurancaView(Base):
    def _json(self):
        s = S.seguranca(self.ws)
        ativos = WorkspaceMember.objects.filter(workspace=self.ws, is_active=True, member__is_bot=False)
        com = SegundoFator.objects.filter(confirmado=True, user__in=ativos.values("member_id")).count()
        return {**{k: getattr(s, k) for k in CAMPOS_SEGURANCA}, "pessoas": ativos.count(), "com_dois_fatores": com}

    def get(self, request, slug):
        self.exigir("permissoes_workspace")
        return Response(self._json())

    @transaction.atomic
    def patch(self, request, slug):
        self.exigir("permissoes_workspace")
        s = S.seguranca(self.ws)
        antes, depois = {}, {}
        for k, v in request.data.items():
            regra = CAMPOS_SEGURANCA.get(k)
            if regra is None:
                return erro(f"Configuração desconhecida: {k}")
            if regra is bool:
                ok = isinstance(v, bool)
            elif isinstance(regra, tuple):
                ok = isinstance(v, int) and not isinstance(v, bool) and regra[0] <= v <= regra[1]
            else:
                ok = v in regra
            if not ok:
                return erro("Valor inválido.")
            if k == "admins_gerenciam_privados" and not self.ctx.proprietario and v != s.admins_gerenciam_privados:
                raise Negado("Só o proprietário pode mudar isso.", "SO_PROPRIETARIO")
            if k == "sso" and v and request.user.last_login_medium != v:
                return erro("Entre com o Google antes de exigir o Google, para você mesmo não ficar de fora.")
            if getattr(s, k) != v:
                antes[k], depois[k] = getattr(s, k), v
                setattr(s, k, v)
        if s.inatividade_minutos and s.inatividade_minutos < 5:
            return erro("O tempo de inatividade precisa ser de pelo menos 5 minutos.")
        s.save()
        if depois:
            self.registrar("seguranca_alterada", "workspace", self.ws.id, self.ws.name, antes, depois)
        return Response(self._json())


class AuditoriaView(Base):
    def get(self, request, slug):
        self.exigir("auditoria")
        qs = Auditoria.objects.filter(workspace=self.ws).select_related("autor")
        q = request.query_params
        if q.get("autor"):
            qs = qs.filter(autor_id=uuid_ou_none(q["autor"]))
        if q.get("acao"):
            qs = qs.filter(acao=q["acao"])
        try:
            if q.get("de"):
                qs = qs.filter(created_at__date__gte=parse_date(q["de"]))
            if q.get("ate"):
                qs = qs.filter(created_at__date__lte=parse_date(q["ate"]))
            pagina = max(int(q.get("pagina", 1)), 1)
        except (ValueError, TypeError):
            return erro("Filtro inválido.")
        por, total = 50, qs.count()
        return Response(
            {
                "total": total,
                "paginas": max((total + por - 1) // por, 1),
                "eventos": [
                    {
                        "id": str(a.id),
                        "autor": pessoa_json(a.autor) if a.autor else None,
                        "acao": a.acao,
                        "alvo_tipo": a.alvo_tipo,
                        "alvo_nome": a.alvo_nome,
                        "antes": a.antes,
                        "depois": a.depois,
                        "created_at": a.created_at,
                    }
                    for a in qs[(pagina - 1) * por : pagina * por]
                ],
            }
        )


# ------------------------------------------------------------------ conexões


class ConexoesView(Base):
    def lista(self):
        todas = self.ctx.pode("integracoes_workspace")
        if not todas and not self.ctx.pode("integracoes_pessoais"):
            _exigir(self.ctx, "integracoes_pessoais")
        qs = Conexao.objects.filter(workspace=self.ws).select_related("dono")
        if not todas:
            qs = qs.filter(dono=self.request.user, escopo="pessoal")
        saida = [
            {
                "id": str(c.id),
                "app": c.app,
                "conta": c.conta_externa,
                "dono": pessoa_json(c.dono) if c.dono else None,
                "escopo": c.escopo,
                "nativa": False,
                "conectada": c.conectada,
                "ultima_sincronizacao": c.ultima_sincronizacao,
                "itens": c.itens_indexados,
            }
            for c in qs
        ]
        if todas:
            saida += [
                {
                    "id": f"webhook-{w.id}",
                    "app": "Webhook",
                    "conta": w.url,
                    "dono": pessoa_json(w.created_by) if w.created_by else None,
                    "escopo": "workspace",
                    "nativa": True,
                    "conectada": w.is_active,
                    "ultima_sincronizacao": None,
                    "itens": None,
                }
                for w in Webhook.objects.filter(workspace=self.ws, is_internal=False).select_related("created_by")
            ]
        return saida

    def get(self, request, slug):
        return Response(self.lista())

    def post(self, request, slug):
        """Um sistema de fora (agenda, 360, n8n) avisa que está ligado e que sincronizou."""
        d = request.data
        app, conta = str(d.get("app") or "").strip()[:80], str(d.get("conta") or "").strip()[:255]
        escopo = d.get("escopo") or "pessoal"
        if not app or escopo not in Conexao.Escopo.values:
            return erro("Informe o aplicativo e o tipo da conexão.")
        self.exigir("integracoes_workspace" if escopo == "workspace" else "integracoes_pessoais")
        itens = d.get("itens", 0)
        if not isinstance(itens, int) or isinstance(itens, bool) or not 0 <= itens <= 2_000_000_000:
            return erro("Quantidade inválida.")
        c = Conexao.objects.filter(workspace=self.ws, app=app, conta_externa=conta, dono=request.user).first()
        if c and not c.conectada and d.get("reconectar") is not True:
            raise Negado("Esta conexão foi desconectada no Plane.", "DESCONECTADA")
        nova = c is None or not c.conectada
        c = c or Conexao(workspace=self.ws, app=app, conta_externa=conta, dono=request.user)
        c.escopo, c.conectada, c.itens_indexados = escopo, True, itens
        c.ultima_sincronizacao = timezone.now()
        c.save()
        if nova:
            self.registrar("conexao_criada", "conexao", c.id, f"{app} {conta}".strip(), depois={"escopo": escopo})
        return Response({"id": str(c.id), "conectada": True}, status=status.HTTP_201_CREATED)


class ConexoesDesconectarView(ConexoesView):
    def get(self, request, slug):
        return Response(status=status.HTTP_405_METHOD_NOT_ALLOWED)

    @transaction.atomic
    def post(self, request, slug):
        ids = request.data.get("ids")
        if not isinstance(ids, list) or not ids:
            return erro("Escolha as conexões.")
        visiveis = {c["id"]: c for c in self.lista()}
        for i in ids:
            c = visiveis.get(str(i))
            if c is None:
                return erro("Conexão não encontrada.", status.HTTP_404_NOT_FOUND)
            if not c["conectada"]:
                continue
            if c["nativa"]:
                Webhook.objects.filter(workspace=self.ws, pk=str(i).removeprefix("webhook-")).update(is_active=False)
            else:
                Conexao.objects.filter(workspace=self.ws, pk=i).update(conectada=False)
            self.registrar("conexao_desfeita", "conexao", i, f"{c['app']} {c['conta']}".strip())
        return Response(self.lista())


# ------------------------------------------------------------------ verificação em duas etapas (da própria pessoa)


class DoisFatoresView(BaseAPIView):
    def get(self, request):
        return Response(
            {
                "ligado": F.ligado(request.user),
                "verificado": request.session.get(F.SESSAO_OK) == str(request.user.id),
            }
        )

    def post(self, request):
        """{acao: iniciar | confirmar | verificar | desligar, codigo}"""
        acao, codigo, user = request.data.get("acao"), request.data.get("codigo"), request.user
        ligado = F.ligado(user)
        if acao == "iniciar":
            if ligado:
                return erro("A verificação em duas etapas já está ligada.")
            segredo, uri = F.iniciar(user)
            return Response({"segredo": segredo, "uri": uri})
        if F.bloqueado(user):
            return erro("Muitas tentativas. Espere 5 minutos.", status.HTTP_429_TOO_MANY_REQUESTS)
        if acao == "confirmar" and not ligado:
            codigos = F.confirmar(user, codigo)
            if codigos:
                request.session[F.SESSAO_OK] = str(user.id)
                return Response({"ligado": True, "codigos_recuperacao": codigos})
        elif acao == "verificar" and ligado:
            if F.conferir(user, codigo):
                request.session[F.SESSAO_OK] = str(user.id)
                return Response({"verificado": True})
        elif acao == "desligar" and ligado:
            if F.conferir(user, codigo):
                SegundoFator.all_objects.filter(user=user).delete()
                request.session.pop(F.SESSAO_OK, None)
                return Response({"ligado": False})
        else:
            return erro("Ação inválida.")
        return erro("Código incorreto ou já usado. Confira o aplicativo e tente de novo.")
