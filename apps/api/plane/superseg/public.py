# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Página pública do formulário que cria card (sem login)."""

from html import escape

from django.core.cache import cache
from django.db.models import F
from django.http import HttpResponse, HttpResponseNotFound
from django.views import View
from django.views.decorators.csrf import csrf_exempt
from django.utils.decorators import method_decorator

from plane.acesso.politica import formulario_liberado

from .models import CustomField, IssueForm
from . import services

PADRAO = [
    {"key": "name", "label": "Assunto", "required": True},
    {"key": "description", "label": "Descreva o pedido", "required": False},
    {"key": "contact_name", "label": "Seu nome", "required": True},
    {"key": "contact_email", "label": "Seu e-mail", "required": False},
    {"key": "contact_phone", "label": "Telefone / WhatsApp", "required": False},
]

CSS = """
body{font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#f4f6fb;margin:0;color:#1d2433}
.box{max-width:620px;margin:40px auto;background:#fff;border-radius:14px;box-shadow:0 4px 24px #0001;padding:32px}
h1{font-size:22px;margin:0 0 6px;color:#14234b} p.d{color:#5a6478;margin:0 0 22px}
label{display:block;font-weight:600;font-size:14px;margin:16px 0 6px}
input,textarea,select{width:100%;box-sizing:border-box;border:1px solid #cdd3e0;
border-radius:8px;padding:10px;font:inherit}
textarea{min-height:110px} .r{color:#c62828}
button{margin-top:24px;background:#14234b;color:#fff;border:0;border-radius:8px;
padding:12px 20px;font-size:15px;cursor:pointer;width:100%}
.ok{background:#e8f5e9;border:1px solid #a5d6a7;padding:16px;border-radius:8px}.err{color:#c62828;margin-top:12px}
.marca{text-align:center;color:#8a93a6;font-size:12px;margin-top:18px}
"""


def _campos(form):
    cfg = (form.config or {}).get("fields") or PADRAO
    customs = {str(c.id): c for c in CustomField.objects.filter(project_id=form.project_id)}
    saida = []
    for f in cfg:
        k = f.get("key", "")
        if k.startswith("custom:"):
            c = customs.get(k.split(":", 1)[1])
            if not c:
                continue
            saida.append({**f, "label": f.get("label") or c.name, "custom": c})
        else:
            saida.append(f)
    return saida


def _input(f, valores):
    k, v = f["key"], escape(str(valores.get(f["key"], "")))
    req = " required" if f.get("required") else ""
    c = f.get("custom")
    if k == "description" or (c and c.field_type == "long_text"):
        return f'<textarea name="{k}"{req}>{v}</textarea>'
    if c and c.field_type in ("select", "multi_select"):
        mult = " multiple" if c.field_type == "multi_select" else ""
        ops = "".join(
            f'<option value="{escape(o.get("id", ""))}">{escape(o.get("name", ""))}</option>' for o in c.options or []
        )
        return f'<select name="{k}"{mult}{req}><option value=""></option>{ops}</select>'
    tipo = {"contact_email": "email"}.get(k) or {
        "email": "email",
        "number": "number",
        "money": "number",
        "date": "date",
        "url": "url",
        "phone": "tel",
    }.get(c.field_type if c else "", "text")
    passo = ' step="0.01"' if c and c.field_type == "money" else ""
    return f'<input type="{tipo}" name="{k}" value="{v}"{req}{passo}>'


def _pagina(form, corpo):
    return HttpResponse(
        f'<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'  # noqa: E501
        f"<title>{escape(form.name)}</title><style>{CSS}</style></head><body><div class='box'>{corpo}</div>"
        f"<div class='marca'>Super Seg</div></body></html>"
    )


@method_decorator(csrf_exempt, name="dispatch")
class PublicFormView(View):
    def _form(self, token):
        return IssueForm.objects.filter(token=token, is_active=True).select_related("project").first()

    def _html_form(self, form, valores=None, erro=""):
        campos = "".join(
            f"<label>{escape(f['label'])}{' <span class=r>*</span>' if f.get('required') else ''}</label>{_input(f, valores or {})}"  # noqa: E501
            for f in _campos(form)
        )
        desc = f'<p class="d">{escape(form.description)}</p>' if form.description else ""
        err = f'<div class="err">{escape(erro)}</div>' if erro else ""
        return _pagina(
            form,
            f'<h1>{escape(form.name)}</h1>{desc}<form method="post">{campos}'
            f'<input type="text" name="website" style="display:none">{err}<button>Enviar</button></form>',
        )

    def get(self, request, token):
        form = self._form(token)
        if not form:
            return HttpResponseNotFound("Formulário não encontrado.")
        if not formulario_liberado(request, form):
            return _pagina(form, "<div class='err'>Entre no Plane para preencher este formulário.</div>")
        return self._html_form(form)

    def post(self, request, token):
        form = self._form(token)
        if not form:
            return HttpResponseNotFound("Formulário não encontrado.")
        if not formulario_liberado(request, form):
            return _pagina(form, "<div class='err'>Entre no Plane para preencher este formulário.</div>")
        if request.POST.get("website"):  # robô
            return _pagina(form, "<div class='ok'>Recebido.</div>")
        ip = request.META.get("HTTP_X_FORWARDED_FOR", request.META.get("REMOTE_ADDR", "")).split(",")[0]
        chave = f"superseg-form-{token}-{ip}"
        if (cache.get(chave) or 0) >= 10:
            return self._html_form(form, request.POST, "Muitos envios seguidos. Tente de novo em alguns minutos.")
        cache.set(chave, (cache.get(chave) or 0) + 1, 600)

        campos = _campos(form)
        faltando = [f["label"] for f in campos if f.get("required") and not request.POST.get(f["key"], "").strip()]
        if faltando:
            return self._html_form(form, request.POST, "Preencha: " + ", ".join(faltando))
        cfg = form.config or {}
        linhas, customs = [], {}
        for f in campos:
            k = f["key"]
            if f.get("custom"):
                c = f["custom"]
                v = request.POST.getlist(k) if c.field_type == "multi_select" else request.POST.get(k, "").strip()
                if v:
                    if c.field_type in ("number", "money"):
                        try:
                            v = float(str(v).replace(",", "."))
                        except ValueError:
                            pass
                    customs[str(c.id)] = v
            elif k not in ("name", "description"):
                v = request.POST.get(k, "").strip()
                if v:
                    linhas.append(f"<li><p><strong>{escape(f['label'])}:</strong> {escape(v)}</p></li>")
        descricao = "".join(
            f"<p>{escape(linha)}</p>" for linha in request.POST.get("description", "").splitlines() if linha.strip()
        )
        if linhas:
            descricao += f'<h3>Enviado pelo formulário "{escape(form.name)}"</h3><ul>{"".join(linhas)}</ul>'
        dados = {
            "name": request.POST.get("name") or form.name,
            "description_html": descricao or "<p></p>",
            "state_id": cfg.get("state_id"),
            "label_ids": cfg.get("label_ids") or [],
            "assignee_ids": cfg.get("assignee_ids") or [],
            "priority": cfg.get("priority") or "none",
            "custom_fields": customs,
            "due_in_days": cfg.get("due_in_days"),
        }
        services.criar_card(form.project, form.created_by_id, dados)
        IssueForm.objects.filter(pk=form.pk).update(submissions=F("submissions") + 1)
        msg = cfg.get("success_message") or "Recebemos seu pedido. Obrigado!"
        return _pagina(form, f"<h1>{escape(form.name)}</h1><div class='ok'>{escape(msg)}</div>")
