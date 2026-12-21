# Super Seg: copia uma lista do ClickUp (Gestão de Ordens de Serviço) para um projeto do Plane.
#
# Duas etapas, as duas podem ser repetidas sem duplicar nada:
#   python manage.py importar_clickup baixar    -> baixa tudo do ClickUp para a pasta de dados (cache)
#   python manage.py importar_clickup importar  -> grava no Plane a partir da pasta de dados
#   python manage.py importar_clickup conferir  -> compara os números do cache com o Plane
#
# A chave do ClickUp fica em <dados>/token.txt (ou na variável CLICKUP_TOKEN). Nunca vai para o Git.
# A pasta de dados padrão é /code/clickup-dados (no Windows: E:\Plane\apps\api\clickup-dados).

import csv
import html
import json
import mimetypes
import os
import re
import secrets
import time
from datetime import datetime, timedelta, timezone as dt_timezone
from pathlib import Path

import requests
from django.core.management import BaseCommand, CommandError
from django.db import transaction

API = "https://api.clickup.com/api/v2"
LISTA_OS = "901111366929"
FONTE = "clickup"

# Campos personalizados da lista de OS (ids do ClickUp)
F_CNPJ = "1e9c182c-8e8b-4cc4-be7e-2363eebc28f9"
F_ENDERECO = "3ea5131e-322f-4e0c-8173-09b038c9415d"
F_VALOR11 = "492db2e4-d227-4b62-aa3e-76a25e794007"
F_RESP = "5814f754-347d-496f-babf-e2a05edf14d2"
F_ORCAMENTO = "5e8b094a-2414-4b31-9c0e-496dc947112e"
F_VEND01 = "81b13558-f205-470a-8dd8-abd0a46c2bc1"
F_ANEXOS = "bf29c027-650c-4af1-b36e-1596145ec9f8"
F_VEND04 = "55483582-98c0-48e8-9618-4d0ffb9f34c6"
F_EMAIL = "749b8284-72fb-4c6e-aa2b-ea2c981e26a0"
F_DEPTO = "aacf39de-f93c-49b5-88e8-419d6d6ffa02"
F_SERVICOS = "bf8e822b-dd04-4409-b9b9-719df8c7cc03"
F_EMPRESA = "cd295428-6861-474b-a198-966aad369584"
F_STATUS = "d8c726be-554a-4990-af7a-96923baa97de"
F_TELEFONE = "d9d6fe85-e3f9-4957-9cbd-a2583294d769"
F_BUDGET12 = "e9c9accd-15fc-41ed-ab94-4f785e95f4bf"
F_SUPERVEND = "d08b1793-0d52-4002-b999-1a62a796ad49"
F_VALOR07 = "5dfde4a8-a39e-42b9-8ba5-2df923224d8b"
F_TIPOCLI = "6546574d-fc2c-46ed-bf18-0e97cbddb18a"
F_BUDGET08 = "84149bc7-70c6-47d3-8d6a-e6ad68925a76"

# Etapas: nome no ClickUp -> grupo do Plane (mesmo mapa da amostra de teste)
GRUPO_ETAPA = {
    "para mover": "backlog",
    "medicina": "unstarted",
    "técnico": "unstarted",
    "financeiro": "started",
    "financeiro - parcelados": "started",
    "técnico já faturado": "started",
    "pedidos com saldo": "started",
    "remarketing": "started",
    "concluídos": "completed",
    "arquivado": "cancelled",
    "clientes com pendencias": "started",
    "medicina andamento": "started",
    "valores fechados": "started",
    "closed": "completed",
}

COR_ETIQUETA = {
    "Departamento": "#4466ff",
    "Serviço": "#f9a825",
    "Cliente": "#3db88b",
    "Vendedora": "#9c27b0",
    "Status OS": "#607d8b",
    "Tag": "#87909e",
}
COR_FIXA = {
    "Departamento: Técnico": "#4466ff",
    "Departamento: Medicina": "#ee5e99",
    "Departamento: Financeiro": "#2ecd6f",
    "Cliente: Remarketing": "#cddc39",
    "Cliente: Novo": "#3db88b",
    "Cliente: Prospecção": "#04a9f4",
    "Vendedora: Iza Rodrigues": "#9c27b0",
    "Vendedora: Raquel Fonseca": "#ff7800",
    "Vendedora: Diego Lima": "#0231e8",
}

PRIORIDADE = {"urgent": "urgent", "high": "high", "normal": "medium", "low": "low"}


# ----------------------------------------------------------------------------------------------
# utilidades


def ms_para_dt(ms):
    if ms in (None, "", 0, "0"):
        return None
    return datetime.fromtimestamp(int(ms) / 1000, tz=dt_timezone.utc)


def ms_para_data(ms):
    dt = ms_para_dt(ms)
    if not dt:
        return None
    # data no fuso de São Paulo (UTC-3, sem horário de verão desde 2019)
    return (dt - timedelta(hours=3)).date()


def esc(t):
    return html.escape(str(t or ""), quote=True)


def gravar_json(caminho, dados):
    caminho.parent.mkdir(parents=True, exist_ok=True)
    tmp = caminho.with_suffix(".tmp")
    tmp.write_text(json.dumps(dados, ensure_ascii=False), encoding="utf-8")
    os.replace(tmp, caminho)


def ler_json(caminho, padrao=None):
    if caminho.exists():
        return json.loads(caminho.read_text(encoding="utf-8"))
    return padrao


def nome_arquivo_seguro(nome):
    nome = re.sub(r"[\\/:*?\"<>|\x00-\x1f]", "_", nome or "arquivo").strip(" .")
    return nome[:150] or "arquivo"


URL_RE = re.compile(r"(https?://[^\s<]+)")


def linkificar(texto_escapado):
    return URL_RE.sub(
        lambda m: f'<a href="{m.group(1)}" target="_blank" rel="noopener noreferrer">{m.group(1)}</a>', texto_escapado
    )


def inline_md(t):
    t = esc(t)
    t = re.sub(
        r"\[([^\]]+)\]\((https?://[^)\s]+)\)", r'<a href="\2" target="_blank" rel="noopener noreferrer">\1</a>', t
    )
    if "<a " not in t:
        t = linkificar(t)
    t = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", t)
    t = re.sub(r"(?<![\w*])\*(?!\s)(.+?)(?<!\s)\*(?![\w*])", r"<em>\1</em>", t)
    t = re.sub(r"~~(.+?)~~", r"<s>\1</s>", t)
    t = re.sub(r"`([^`]+)`", r"<code>\1</code>", t)
    return t


def markdown_para_html(md):
    """Conversor simples do markdown do ClickUp para o HTML do editor do Plane."""
    if not md or not md.strip():
        return ""
    linhas = md.replace("\r\n", "\n").split("\n")
    saida, paragrafo, lista = [], [], None  # lista = ("ul"|"ol"|"task", [itens])

    def fechar_paragrafo():
        if paragrafo:
            saida.append("<p>" + "<br>".join(inline_md(l) for l in paragrafo) + "</p>")
            paragrafo.clear()

    def fechar_lista():
        nonlocal lista
        if lista:
            tipo, itens = lista
            if tipo == "task":
                saida.append(
                    '<ul data-type="taskList">'
                    + "".join(
                        f'<li data-type="taskItem" data-checked="{"true" if ok else "false"}"><p>{inline_md(x)}</p></li>'
                        for ok, x in itens
                    )
                    + "</ul>"
                )
            else:
                saida.append(f"<{tipo}>" + "".join(f"<li><p>{inline_md(x)}</p></li>" for x in itens) + f"</{tipo}>")
            lista = None

    for bruta in linhas:
        l = bruta.rstrip()
        s = l.strip()
        if not s:
            fechar_paragrafo()
            fechar_lista()
            continue
        m = re.match(r"^(#{1,6})\s+(.*)$", s)
        if m:
            fechar_paragrafo()
            fechar_lista()
            n = min(len(m.group(1)), 3)
            saida.append(f"<h{n}>{inline_md(m.group(2))}</h{n}>")
            continue
        if re.match(r"^(-{3,}|\*{3,})$", s):
            fechar_paragrafo()
            fechar_lista()
            saida.append("<hr>")
            continue
        m = re.match(r"^[-*+]\s+\[( |x|X)\]\s+(.*)$", s)
        if m:
            fechar_paragrafo()
            if not lista or lista[0] != "task":
                fechar_lista()
                lista = ("task", [])
            lista[1].append((m.group(1).lower() == "x", m.group(2)))
            continue
        m = re.match(r"^[-*+•]\s+(.*)$", s)
        if m:
            fechar_paragrafo()
            if not lista or lista[0] != "ul":
                fechar_lista()
                lista = ("ul", [])
            lista[1].append(m.group(1))
            continue
        m = re.match(r"^\d+[.)]\s+(.*)$", s)
        if m:
            fechar_paragrafo()
            if not lista or lista[0] != "ol":
                fechar_lista()
                lista = ("ol", [])
            lista[1].append(m.group(1))
            continue
        if s.startswith(">"):
            fechar_paragrafo()
            fechar_lista()
            saida.append(f"<blockquote><p>{inline_md(s.lstrip('> '))}</p></blockquote>")
            continue
        fechar_lista()
        paragrafo.append(s)
    fechar_paragrafo()
    fechar_lista()
    return "".join(saida)


def texto_para_html(texto):
    """Comentários: texto puro com quebras de linha."""
    texto = (texto or "").replace("\r\n", "\n").strip()
    if not texto:
        return "<p></p>"
    blocos = re.split(r"\n{2,}", texto)
    return "".join("<p>" + "<br>".join(linkificar(esc(l)) for l in b.split("\n")) + "</p>" for b in blocos)


def moeda(v):
    try:
        n = float(v)
    except (TypeError, ValueError):
        return str(v) if v not in (None, "") else ""
    s = f"{n:,.2f}"
    return "R$ " + s.replace(",", "X").replace(".", ",").replace("X", ".")


# ----------------------------------------------------------------------------------------------
# leitura dos campos de um card do ClickUp


def campos(task):
    """Devolve {field_id: (campo, valor)} só dos campos com valor."""
    out = {}
    for f in task.get("custom_fields") or []:
        if f.get("value") in (None, "", []):
            continue
        out[f["id"]] = (f, f["value"])
    return out


def opcao_dropdown(campo, valor):
    for o in (campo.get("type_config") or {}).get("options") or []:
        if str(o.get("orderindex")) == str(valor) or o.get("id") == valor:
            return (o.get("name") or o.get("label") or "").strip()
    if isinstance(valor, dict):
        return (valor.get("name") or "").strip()
    return str(valor)


def opcoes_labels(campo, valor):
    nomes = []
    opts = {
        o.get("id"): (o.get("label") or o.get("name") or "").strip()
        for o in (campo.get("type_config") or {}).get("options") or []
    }
    for v in valor or []:
        if isinstance(v, dict):
            nomes.append((v.get("label") or v.get("name") or "").strip())
        else:
            nomes.append(opts.get(v, str(v)))
    return [n for n in nomes if n]


def dados_os(task):
    c = campos(task)

    def txt(fid):
        return str(c[fid][1]).strip() if fid in c else ""

    endereco = ""
    if F_ENDERECO in c:
        v = c[F_ENDERECO][1]
        endereco = v.get("formatted_address", "") if isinstance(v, dict) else str(v)

    vendedoras = []
    if F_SUPERVEND in c:
        vendedoras.append(opcao_dropdown(*c[F_SUPERVEND]))
    if F_VEND04 in c:
        for u in c[F_VEND04][1] or []:
            if isinstance(u, dict) and u.get("username"):
                vendedoras.append(u["username"].strip())
    if F_VEND01 in c:
        vendedoras.append(txt(F_VEND01))
    vistos, vend = set(), []
    for v in vendedoras:
        k = v.lower()
        if v and k not in vistos:
            vistos.add(k)
            vend.append(v)

    return {
        "empresa": txt(F_EMPRESA),
        "responsavel": txt(F_RESP),
        "telefone": txt(F_TELEFONE),
        "endereco": endereco,
        "email": txt(F_EMAIL),
        "valor": moeda(c[F_VALOR11][1]) if F_VALOR11 in c else txt(F_VALOR07),
        "budget": moeda(c[F_BUDGET12][1]) if F_BUDGET12 in c else txt(F_BUDGET08),
        "cnpj": txt(F_CNPJ),
        "orcamento": txt(F_ORCAMENTO),
        "status_campo": ", ".join(opcoes_labels(*c[F_STATUS])) if F_STATUS in c else "",
        "status_lista": opcoes_labels(*c[F_STATUS]) if F_STATUS in c else [],
        "valor_num": numero(c[F_VALOR11][1]) if F_VALOR11 in c else numero(txt(F_VALOR07)),
        "budget_num": numero(c[F_BUDGET12][1]) if F_BUDGET12 in c else numero(txt(F_BUDGET08)),
        "departamentos": opcoes_labels(*c[F_DEPTO]) if F_DEPTO in c else [],
        "servicos": opcoes_labels(*c[F_SERVICOS]) if F_SERVICOS in c else [],
        "tipo_cliente": opcao_dropdown(*c[F_TIPOCLI]) if F_TIPOCLI in c else "",
        "vendedoras": vend,
    }


def etiquetas_do_card(task, d):
    nomes = []
    for x in d["departamentos"]:
        nomes.append(f"Departamento: {x}")
    for x in d["servicos"]:
        nomes.append(f"Serviço: {x}")
    if d["tipo_cliente"]:
        nomes.append(f"Cliente: {d['tipo_cliente']}")
    for x in d["vendedoras"]:
        nomes.append(f"Vendedora: {x}")
    for t in task.get("tags") or []:
        n = (t.get("name") or "").strip()
        if n:
            nomes.append(f"Tag: {n}")
    vistos, out = set(), []
    for n in nomes:
        n = re.sub(r"\s+", " ", n).strip()[:255]
        if n.lower() not in vistos:
            vistos.add(n.lower())
            out.append(n)
    return out


def numero(v):
    """Valor do ClickUp (número ou texto tipo 'R$ 1.500,00') -> float, ou None."""
    if v in (None, ""):
        return None
    if isinstance(v, (int, float)):
        return float(v)
    t = re.sub(r"[^0-9,.-]", "", str(v))
    if "," in t:
        t = t.replace(".", "").replace(",", ".")
    try:
        return float(t)
    except ValueError:
        return None


def opcao_id(nome):
    import hashlib

    return hashlib.sha1(nome.strip().lower().encode()).hexdigest()[:10]


# Campos personalizados do Plane da Super Seg criados a partir dos campos do ClickUp:
# (chave em dados_os, nome, tipo, mostrar no cartão)
CAMPOS_PLANE = [
    ("empresa", "Nome da Empresa", "text", False),
    ("responsavel", "Responsável (cliente)", "text", False),
    ("telefone", "Telefone", "phone", False),
    ("email", "E-mail", "email", False),
    ("endereco", "Endereço", "long_text", False),
    ("cnpj", "CNPJ", "cnpj", False),
    ("valor_num", "Valor comercial", "money", True),
    ("budget_num", "Budget", "money", False),
    ("orcamento", "Nº do orçamento", "text", True),
    ("departamentos", "Departamento", "multi_select", False),
    ("servicos", "Serviços", "multi_select", False),
    ("tipo_cliente", "Tipo de cliente", "select", False),
    ("vendedoras", "Vendedora", "multi_select", True),
    ("status_lista", "Status (campo)", "multi_select", False),
]
CORES_OPCOES = ["#3f76ff", "#16a34a", "#f59e0b", "#dc2626", "#9333ea", "#0891b2", "#db2777", "#65a30d", "#64748b"]


def html_descricao(task, d, membros, com_campos=False):
    partes = []
    corpo = markdown_para_html(
        task.get("markdown_description") or task.get("text_content") or task.get("description") or ""
    )
    if corpo:
        partes.append(corpo)

    itens = []

    def item(rotulo, valor):
        if valor:
            itens.append(f"<li><p><strong>{esc(rotulo)}:</strong> {linkificar(esc(valor))}</p></li>")

    if not com_campos:
        _itens_dados(item, d)
    criador = (task.get("creator") or {}).get("username") or ""
    criado = ms_para_dt(task.get("date_created"))
    if criador or criado:
        item(
            "Criado no ClickUp por",
            f"{criador} em {criado.astimezone().strftime('%d/%m/%Y') if criado else ''}".strip(),
        )
    url = task.get("url") or f"https://app.clickup.com/t/{task['id']}"
    itens.append(
        f'<li><p><strong>Card original:</strong> <a href="{esc(url)}" target="_blank" rel="noopener noreferrer">ClickUp {esc(task["id"])}</a></p></li>'
    )
    partes.append(("<h3>Origem</h3>" if com_campos else "<h3>Dados da OS</h3>") + "<ul>" + "".join(itens) + "</ul>")
    if com_campos:
        return "".join(partes)

    for cl in task.get("checklists") or []:
        its = cl.get("items") or []
        if not its:
            continue
        lis = "".join(
            f'<li data-type="taskItem" data-checked="{"true" if it.get("resolved") else "false"}"><p>{esc(it.get("name"))}</p></li>'
            for it in sorted(its, key=lambda x: x.get("orderindex") or 0)
        )
        partes.append(f'<h3>{esc(cl.get("name") or "Checklist")}</h3><ul data-type="taskList">{lis}</ul>')
    return "".join(partes)


def _itens_dados(item, d):
    item("Nome da Empresa", d["empresa"])
    item("Nome do Responsável (Cliente)", d["responsavel"])
    item("Telefone", d["telefone"])
    item("Endereço", d["endereco"])
    item("E-mail", d["email"])
    item("Valor Comercial", d["valor"])
    item("Budget", d["budget"])
    item("CNPJ", d["cnpj"])
    item("Número do Orçamento", d["orcamento"])
    item("Status (campo)", d["status_campo"])
    item("Departamento", ", ".join(d["departamentos"]))
    item("Serviços", ", ".join(d["servicos"]))
    item("Tipo de Cliente", d["tipo_cliente"])
    item("Vendedora", ", ".join(d["vendedoras"]))


# ----------------------------------------------------------------------------------------------
# ClickUp


class ClickUp:
    def __init__(self, token, log):
        self.s = requests.Session()
        self.s.headers["Authorization"] = token
        self.log = log

    def get(self, caminho, params=None, tentativas=8):
        url = caminho if caminho.startswith("http") else API + caminho
        for i in range(tentativas):
            try:
                r = self.s.get(url, params=params, timeout=60)
            except requests.RequestException as e:
                self.log(f"  rede: {e}; nova tentativa em {5 * (i + 1)} s")
                time.sleep(5 * (i + 1))
                continue
            restante = r.headers.get("X-RateLimit-Remaining")
            if r.status_code == 429 or (restante is not None and int(restante) <= 1):
                reset = int(r.headers.get("X-RateLimit-Reset", time.time() + 30))
                espera = max(2, reset - int(time.time()) + 1)
                if r.status_code == 429:
                    self.log(f"  limite do ClickUp; aguardando {espera} s")
                    time.sleep(espera)
                    continue
                time.sleep(espera)
            if r.status_code >= 500:
                time.sleep(5 * (i + 1))
                continue
            if r.status_code == 401:
                raise CommandError("A chave do ClickUp foi recusada (401). Confira o token.txt.")
            r.raise_for_status()
            return r.json()
        raise CommandError(f"ClickUp não respondeu: {url}")

    def baixar_arquivo(self, url, destino):
        destino.parent.mkdir(parents=True, exist_ok=True)
        for i in range(5):
            try:
                with self.s.get(url, stream=True, timeout=120) as r:
                    if r.status_code in (401, 403):
                        # anexos públicos não aceitam o cabeçalho de autorização
                        r = requests.get(url, stream=True, timeout=120)
                    r.raise_for_status()
                    tmp = destino.with_name(destino.name + ".parte")
                    with open(tmp, "wb") as fh:
                        for bloco in r.iter_content(1 << 16):
                            fh.write(bloco)
                    os.replace(tmp, destino)
                    return True
            except requests.RequestException as e:
                self.log(f"  anexo falhou ({e}); tentativa {i + 1}")
                time.sleep(3 * (i + 1))
        return False


# ----------------------------------------------------------------------------------------------


class Command(BaseCommand):
    help = "Copia a lista de Ordens de Serviço do ClickUp para o Plane (baixar | importar | conferir)."

    def add_arguments(self, parser):
        parser.add_argument("etapa", choices=["baixar", "importar", "conferir"])
        parser.add_argument("--dados", default=os.environ.get("CLICKUP_DADOS", "/code/clickup-dados"))
        parser.add_argument("--lista", default=LISTA_OS)
        parser.add_argument("--workspace", default="super-seg", help="slug do workspace no Plane")
        parser.add_argument("--projeto", default="OS", help="identificador do projeto no Plane")
        parser.add_argument("--admin", default="", help="e-mail do admin (dono das coisas sem autor)")
        parser.add_argument("--sem-anexos", action="store_true")
        parser.add_argument("--limite", type=int, default=0, help="só os N primeiros cards (teste)")

    def log(self, msg):
        self.stdout.write(msg)
        self.stdout.flush()

    def handle(self, *args, **o):
        from plane.db.models import Issue

        if not hasattr(Issue, "all_objects"):
            raise CommandError("Versão do Plane inesperada (Issue.all_objects).")
        self.dados = Path(o["dados"])
        self.dados.mkdir(parents=True, exist_ok=True)
        self.o = o
        getattr(self, o["etapa"])()

    # ------------------------------------------------------------------ baixar
    def baixar(self):
        token = os.environ.get("CLICKUP_TOKEN") or ""
        tf = self.dados / "token.txt"
        if not token and tf.exists():
            token = tf.read_text(encoding="utf-8").strip()
        if not token:
            raise CommandError(f"Coloque a chave do ClickUp em {tf} (uma linha, começa com pk_).")
        cu = ClickUp(token, self.log)
        lista = self.o["lista"]

        self.log("1/4 Membros do ClickUp")
        times = cu.get("/team").get("teams", [])
        membros = {}
        for t in times:
            for m in t.get("members", []):
                u = m.get("user") or {}
                if u.get("id"):
                    membros[str(u["id"])] = {
                        "id": u["id"],
                        "username": u.get("username") or "",
                        "email": (u.get("email") or "").lower(),
                        "role": u.get("role"),
                        "ativo": True,
                    }
        gravar_json(self.dados / "membros.json", membros)
        gravar_json(self.dados / "lista.json", cu.get(f"/list/{lista}"))
        gravar_json(self.dados / "campos.json", cu.get(f"/list/{lista}/field"))
        self.log(f"   {len(membros)} membros")

        self.log("2/4 Cards (ativos e arquivados)")
        tarefas = {}
        for arquivados in ("false", "true"):
            pagina = 0
            while True:
                r = cu.get(
                    f"/list/{lista}/task",
                    {
                        "page": pagina,
                        "include_closed": "true",
                        "subtasks": "true",
                        "archived": arquivados,
                        "include_markdown_description": "true",
                    },
                )
                for t in r.get("tasks", []):
                    t["_arquivado"] = arquivados == "true"
                    tarefas[t["id"]] = t
                self.log(f"   arquivados={arquivados} página {pagina}: total {len(tarefas)}")
                if r.get("last_page", True) or not r.get("tasks"):
                    break
                pagina += 1
        gravar_json(self.dados / "tarefas.json", tarefas)

        ids = sorted(tarefas)
        if self.o["limite"]:
            ids = ids[: self.o["limite"]]

        self.log(
            f"3/4 Detalhes, anexos e comentários de {len(ids)} cards (pode levar horas; dá para parar e continuar)"
        )
        inicio = time.time()
        for n, tid in enumerate(ids, 1):
            det_f = self.dados / "detalhes" / f"{tid}.json"
            com_f = self.dados / "comentarios" / f"{tid}.json"
            if not det_f.exists():
                det = cu.get(f"/task/{tid}", {"include_markdown_description": "true", "include_subtasks": "false"})
                gravar_json(det_f, det)
            if not com_f.exists():
                gravar_json(com_f, self._comentarios(cu, tid))
            if n % 50 == 0 or n == len(ids):
                passo = (time.time() - inicio) / n
                falta = int(passo * (len(ids) - n) / 60)
                self.log(f"   {n}/{len(ids)} cards; faltam ~{falta} min")

        if not self.o["sem_anexos"]:
            self.log("4/4 Arquivos anexos")
            total = ok = 0
            for tid in ids:
                det = ler_json(self.dados / "detalhes" / f"{tid}.json", {})
                for a in det.get("attachments") or []:
                    if a.get("deleted") or a.get("is_folder"):
                        continue
                    url = a.get("url") or a.get("url_w_host")
                    if not url:
                        continue
                    total += 1
                    destino = self.dados / "anexos" / tid / f"{a['id']}__{nome_arquivo_seguro(a.get('title'))}"
                    if destino.exists() or cu.baixar_arquivo(url, destino):
                        ok += 1
                if total and total % 200 == 0:
                    self.log(f"   {ok}/{total} arquivos")
            self.log(f"   {ok} de {total} arquivos baixados")
        self.log("Pronto. Agora rode: python manage.py importar_clickup importar")

    def _comentarios(self, cu, tid):
        todos, vistos = [], set()
        params = {}
        while True:
            r = cu.get(f"/task/{tid}/comment", params)
            lote = [c for c in r.get("comments", []) if c["id"] not in vistos]
            if not lote:
                break
            for c in lote:
                vistos.add(c["id"])
                c["_respostas"] = []
                if int(c.get("reply_count") or 0) > 0:
                    try:
                        c["_respostas"] = cu.get(f"/comment/{c['id']}/reply").get("comments", [])
                    except Exception as e:  # noqa: BLE001
                        self.log(f"   respostas de {c['id']} falharam: {e}")
                todos.append(c)
            if len(r.get("comments", [])) < 25:
                break
            ultimo = lote[-1]
            params = {"start": ultimo["date"], "start_id": ultimo["id"]}
        return todos

    # ------------------------------------------------------------------ importar
    def importar(self):
        from plane.db.models import (
            FileAsset,
            Issue,
            IssueAssignee,
            IssueComment,
            IssueLabel,
            IssueSubscriber,
            Label,
            Profile,
            Project,
            ProjectMember,
            State,
            User,
            Workspace,
            WorkspaceMember,
        )
        from plane.db.models import Module, ModuleIssue
        from plane.settings.storage import S3Storage
        from plane.superseg.models import Checklist, ChecklistItem, CustomField, CustomFieldValue, IssueSchedule

        tarefas = ler_json(self.dados / "tarefas.json")
        if not tarefas:
            raise CommandError("Rode primeiro: python manage.py importar_clickup baixar")
        membros = ler_json(self.dados / "membros.json", {})

        ws = Workspace.objects.filter(slug=self.o["workspace"]).first()
        if not ws:
            raise CommandError(f"Workspace '{self.o['workspace']}' não existe no Plane.")
        projeto = Project.objects.filter(workspace=ws, identifier=self.o["projeto"]).first()
        if not projeto:
            projeto = Project.objects.create(
                workspace=ws,
                name="Ordens de Serviço",
                identifier=self.o["projeto"],
                network=2,
                description="Cópia do quadro Gestão de Ordens de Serviço do ClickUp.",
            )
        admin = None
        if self.o["admin"]:
            admin = User.objects.filter(email=self.o["admin"].lower()).first()
        if not admin:
            admin = ws.owner
        self.log(f"Workspace {ws.slug}, projeto {projeto.identifier}, admin {admin.email}")

        # ---- usuários
        senhas = []
        cache_user = {}

        def usuario(cu_user):
            """ClickUp user (dict) -> Plane User, criando conta quando preciso."""
            if not cu_user or not cu_user.get("id") or int(cu_user["id"]) < 0:
                return None
            cid = str(cu_user["id"])
            if cid in cache_user:
                return cache_user[cid]
            info = membros.get(cid) or {}
            email = (info.get("email") or cu_user.get("email") or "").lower().strip()
            nome = (info.get("username") or cu_user.get("username") or "").strip()
            ativo = bool(info)
            if not email:
                email = f"clickup-{cid}@superseg.local"
            u = User.objects.filter(email=email).first()
            if not u:
                base = re.sub(r"[^a-z0-9]+", "", nome.lower()) or f"clickup{cid}"
                username = base
                while User.objects.filter(username=username).exists():
                    username = f"{base}{secrets.randbelow(9999)}"
                partes = nome.split(" ", 1)
                u = User(
                    email=email,
                    username=username,
                    display_name=(partes[0] if partes else username)[:255],
                    first_name=partes[0] if partes else "",
                    last_name=partes[1] if len(partes) > 1 else "",
                    is_email_verified=True,
                    is_password_autoset=False,
                    is_active=ativo,
                )
                senha = secrets.token_urlsafe(9)
                u.set_password(senha)
                u.save()
                Profile.objects.get_or_create(
                    user=u, defaults={"is_onboarded": True, "is_tour_completed": True, "last_workspace_id": ws.id}
                )
                if ativo:
                    senhas.append({"nome": nome, "email": email, "senha_provisoria": senha})
                self.log(f"   conta criada: {nome} <{email}>{'' if ativo else ' (ex-membro, sem login)'}")
            wm = WorkspaceMember.objects.filter(workspace=ws, member=u).first()
            if not wm:
                WorkspaceMember.objects.create(workspace=ws, member=u, role=15)
            elif not wm.is_active:
                wm.is_active = True
                wm.save(update_fields=["is_active"])
            if not ProjectMember.objects.filter(project=projeto, member=u).exists():
                ProjectMember.objects.create(project=projeto, member=u, role=15 if ativo else 5)
            cache_user[cid] = u
            return u

        self.log("1/5 Contas da equipe")
        for m in membros.values():
            usuario(m)

        # ---- etapas
        self.log("2/5 Etapas e etiquetas")
        estados = {s.name.lower(): s for s in State.objects.filter(project=projeto)}
        lista_info = ler_json(self.dados / "lista.json", {})
        for st in lista_info.get("statuses", []):
            nome = st["status"]
            if nome.lower() not in estados:
                estados[nome.lower()] = State.objects.create(
                    project=projeto,
                    name=nome,
                    color=st.get("color") or "#87909e",
                    group=GRUPO_ETAPA.get(nome.lower(), "started"),
                    sequence=(st.get("orderindex") or 0) * 1000 + 1000,
                )

        etiquetas = {l.name.lower(): l for l in Label.objects.filter(project=projeto)}

        def etiqueta(nome):
            k = nome.lower()
            if k not in etiquetas:
                prefixo = nome.split(":", 1)[0]
                etiquetas[k] = Label.objects.create(
                    project=projeto,
                    workspace=ws,
                    name=nome,
                    color=COR_FIXA.get(nome, COR_ETIQUETA.get(prefixo, "#87909e")),
                )
            return etiquetas[k]

        # ---- campos personalizados (CNPJ, valor, vendedora...) com as opções vistas nos cards
        opcoes = {k: {} for k, _, tipo, _ in CAMPOS_PLANE if tipo in ("select", "multi_select")}
        for tid0, t0 in tarefas.items():
            t0 = ler_json(self.dados / "detalhes" / f"{tid0}.json") or t0
            d0 = dados_os(t0)
            for k in opcoes:
                vals = d0.get(k) or []
                for nome in [vals] if isinstance(vals, str) else vals:
                    if nome:
                        opcoes[k].setdefault(opcao_id(nome), nome)
        campos_plane = {}
        for ordem, (k, nome, tipo, no_cartao) in enumerate(CAMPOS_PLANE, 1):
            cf = CustomField.all_objects.filter(project=projeto, external_id=f"clickup:{k}").first()
            if not cf:
                cf = CustomField.objects.filter(project=projeto, name=nome).first()
            ops = None
            if k in opcoes:
                atuais = {o["id"]: o for o in (cf.options if cf else []) or []}
                for i, (oid, onome) in enumerate(sorted(opcoes[k].items(), key=lambda x: x[1].lower())):
                    atuais.setdefault(oid, {"id": oid, "name": onome, "color": CORES_OPCOES[i % len(CORES_OPCOES)]})
                ops = list(atuais.values())
            if not cf:
                cf = CustomField(
                    project=projeto,
                    workspace=ws,
                    name=nome,
                    field_type=tipo,
                    sort_order=ordem,
                    show_on_card=no_cartao,
                    options=ops or [],
                    external_id=f"clickup:{k}",
                )
                cf.save(created_by_id=admin.id)
            else:
                cf.deleted_at = None
                cf.external_id = f"clickup:{k}"
                if ops is not None:
                    cf.options = ops
                cf.save()
            campos_plane[k] = cf
        self.log(f"   {len(campos_plane)} campos personalizados prontos")
        modulos = {m.name: m for m in Module.objects.filter(project=projeto)}

        # cards da amostra antiga (sem external_id) passam a ser atualizados em vez de duplicados
        for iss in Issue.all_objects.filter(project=projeto, external_id__isnull=True):
            m = re.search(r"app\.clickup\.com/t/([0-9a-z]+)", iss.description_html or "")
            if m and m.group(1) in tarefas:
                Issue.all_objects.filter(pk=iss.pk).update(external_source=FONTE, external_id=m.group(1))

        existentes = {
            i.external_id: i
            for i in Issue.all_objects.filter(project=projeto, external_source=FONTE).only("id", "external_id")
        }

        # ---- cards
        ids = sorted(tarefas, key=lambda x: int(tarefas[x].get("date_created") or 0))
        if self.o["limite"]:
            ids = ids[: self.o["limite"]]
        self.log(f"3/5 Cards: {len(ids)}")
        novos = atualizados = 0
        for n, tid in enumerate(ids, 1):
            t = ler_json(self.dados / "detalhes" / f"{tid}.json") or tarefas[tid]
            t["_arquivado"] = tarefas[tid].get("_arquivado") or t.get("archived")
            # o detalhe nem sempre traz markdown/checklists iguais à lista; completa
            for k in ("markdown_description", "checklists", "custom_fields", "tags"):
                if not t.get(k) and tarefas[tid].get(k):
                    t[k] = tarefas[tid][k]
            d = dados_os(t)
            estado = estados.get(((t.get("status") or {}).get("status") or "").lower())
            criador = usuario(t.get("creator")) or admin
            prioridade = PRIORIDADE.get(((t.get("priority") or {}) or {}).get("priority") or "", "none")
            desc = html_descricao(t, d, membros, com_campos=True)
            campos_issue = dict(
                name=(t.get("name") or "(sem nome)")[:255],
                state=estado,
                priority=prioridade,
                description_html=desc or "<p></p>",
                start_date=ms_para_data(t.get("start_date")),
                target_date=ms_para_data(t.get("due_date")),
            )
            with transaction.atomic():
                iss = existentes.get(tid)
                if iss:
                    iss = Issue.all_objects.get(pk=iss.pk)
                    for k, v in campos_issue.items():
                        setattr(iss, k, v)
                    iss.description_binary = None
                    iss.description_json = {}
                    iss.save(disable_auto_set_user=True)
                    atualizados += 1
                else:
                    iss = Issue(project=projeto, workspace=ws, external_source=FONTE, external_id=tid, **campos_issue)
                    iss.save(created_by_id=criador.id)
                    existentes[tid] = iss
                    novos += 1

                fechado = ms_para_dt(t.get("date_closed") or t.get("date_done"))
                Issue.all_objects.filter(pk=iss.pk).update(
                    created_at=ms_para_dt(t.get("date_created")) or iss.created_at,
                    updated_at=ms_para_dt(t.get("date_updated")) or iss.updated_at,
                    created_by_id=criador.id,
                    completed_at=fechado if estado and estado.group == "completed" else None,
                    archived_at=(fechado or ms_para_dt(t.get("date_updated"))).date() if t.get("_arquivado") else None,
                )

                # responsáveis
                quer = {u.id for u in (usuario(a) for a in t.get("assignees") or []) if u}
                tem = set(IssueAssignee.objects.filter(issue=iss).values_list("assignee_id", flat=True))
                IssueAssignee.objects.filter(issue=iss).exclude(assignee_id__in=quer).delete()
                for uid in quer - tem:
                    IssueAssignee.objects.create(issue=iss, assignee_id=uid, project=projeto, workspace=ws)

                # seguidores
                tem_s = set(IssueSubscriber.objects.filter(issue=iss).values_list("subscriber_id", flat=True))
                for w in t.get("watchers") or []:
                    u = usuario(w)
                    if u and u.id not in tem_s:
                        IssueSubscriber.objects.create(issue=iss, subscriber=u, project=projeto, workspace=ws)
                        tem_s.add(u.id)

                # etiquetas
                quer_l = {etiqueta(nm).id for nm in etiquetas_do_card(t, d)}
                tem_l = set(IssueLabel.objects.filter(issue=iss).values_list("label_id", flat=True))
                IssueLabel.objects.filter(issue=iss).exclude(label_id__in=quer_l).delete()
                for lid in quer_l - tem_l:
                    IssueLabel.objects.create(issue=iss, label_id=lid, project=projeto, workspace=ws)

                # campos personalizados
                for k, cf in campos_plane.items():
                    v = d.get(k)
                    if cf.field_type == "multi_select":
                        v = [opcao_id(x) for x in v or [] if x] or None
                    elif cf.field_type == "select":
                        v = opcao_id(v) if v else None
                    elif cf.field_type == "cnpj" and v:
                        dig = re.sub(r"\D", "", str(v))
                        if len(dig) == 14:
                            v = f"{dig[:2]}.{dig[2:5]}.{dig[5:8]}/{dig[8:12]}-{dig[12:]}"
                    elif cf.field_type == "phone" and v:
                        dig = re.sub(r"\D", "", str(v))
                        if dig.startswith("55") and len(dig) > 11:
                            dig = dig[2:]
                        if len(dig) == 11:
                            v = f"({dig[:2]}) {dig[2:7]}-{dig[7:]}"
                        elif len(dig) == 10:
                            v = f"({dig[:2]}) {dig[2:6]}-{dig[6:]}"
                    if v in (None, "", []):
                        CustomFieldValue.objects.filter(issue=iss, field=cf).delete()
                        continue
                    cv = CustomFieldValue.objects.filter(issue=iss, field=cf).first() or CustomFieldValue(
                        issue=iss, field=cf, project=projeto, workspace=ws
                    )
                    cv.value = v
                    cv.save()

                # checklists (refeitos a cada importação)
                Checklist.objects.filter(
                    issue=iss, name__in=[c.get("name") or "Checklist" for c in t.get("checklists") or []]
                ).delete()
                for oc, cl in enumerate(t.get("checklists") or []):
                    lista = Checklist(
                        issue=iss,
                        project=projeto,
                        workspace=ws,
                        name=(cl.get("name") or "Checklist")[:255],
                        sort_order=oc,
                    )
                    lista.save(created_by_id=criador.id)
                    for oi, it in enumerate(sorted(cl.get("items") or [], key=lambda x: x.get("orderindex") or 0)):
                        ChecklistItem(
                            checklist=lista,
                            project=projeto,
                            workspace=ws,
                            name=(it.get("name") or "")[:500],
                            is_done=bool(it.get("resolved")),
                            assignee=usuario(it.get("assignee")) if it.get("assignee") else None,
                            sort_order=oi,
                        ).save(created_by_id=criador.id)

                # hora do prazo/início e estimativa
                def hora(ms, tem_hora):
                    dt = ms_para_dt(ms)
                    return (
                        (dt - timedelta(hours=3)).time().replace(second=0, microsecond=0) if dt and tem_hora else None
                    )

                h_ini = hora(t.get("start_date"), t.get("start_date_time"))
                h_fim = hora(t.get("due_date"), t.get("due_date_time"))
                est = int(t["time_estimate"]) // 60000 if t.get("time_estimate") else None
                if h_ini or h_fim or est:
                    sc = IssueSchedule.objects.filter(issue=iss).first() or IssueSchedule(
                        issue=iss, project=projeto, workspace=ws
                    )
                    sc.start_time, sc.due_time, sc.estimate_minutes = h_ini, h_fim, est
                    sc.save()

                # card que também está em outras listas do ClickUp -> módulo com o nome da lista
                for loc in t.get("locations") or []:
                    nome_mod = f"ClickUp: {loc.get('name') or loc.get('id')}"[:255]
                    if nome_mod not in modulos:
                        modulos[nome_mod] = Module.objects.create(project=projeto, workspace=ws, name=nome_mod)
                    ModuleIssue.objects.get_or_create(
                        module=modulos[nome_mod], issue=iss, defaults={"project": projeto, "workspace": ws}
                    )

            if n % 200 == 0 or n == len(ids):
                self.log(f"   {n}/{len(ids)} (novos {novos}, atualizados {atualizados})")

        # subtarefas
        self.log("4/5 Subtarefas")
        ligados = 0
        for tid in ids:
            pai = tarefas[tid].get("parent")
            if pai and pai in existentes and tid in existentes:
                Issue.all_objects.filter(pk=existentes[tid].pk).update(parent_id=existentes[pai].pk)
                ligados += 1
        self.log(f"   {ligados} subtarefas ligadas ao card pai")

        # comentários e anexos
        self.log("5/5 Comentários e anexos")
        storage = None if self.o["sem_anexos"] else S3Storage()
        com_ja = set(
            IssueComment.all_objects.filter(project=projeto, external_source=FONTE).values_list(
                "external_id", flat=True
            )
        )
        anx_ja = set(
            FileAsset.all_objects.filter(project=projeto, external_source=FONTE).values_list("external_id", flat=True)
        )
        n_com = n_anx = 0

        def criar_comentario(iss, c, pai=None):
            nonlocal n_com
            if c["id"] in com_ja:
                return IssueComment.all_objects.filter(project=projeto, external_id=c["id"]).first()
            autor = usuario(c.get("user")) or admin
            corpo = texto_para_html(c.get("comment_text"))
            ic = IssueComment(
                issue=iss,
                project=projeto,
                workspace=ws,
                actor=autor,
                comment_html=corpo,
                external_source=FONTE,
                external_id=c["id"],
                parent=pai,
            )
            ic.save(created_by_id=autor.id)
            quando = ms_para_dt(c.get("date")) or ic.created_at
            # o save do comentário grava duas vezes e apaga o autor na segunda; refaz aqui
            IssueComment.all_objects.filter(pk=ic.pk).update(
                created_at=quando, updated_at=quando, created_by_id=autor.id
            )
            com_ja.add(c["id"])
            n_com += 1
            return ic

        for k, tid in enumerate(ids, 1):
            iss = existentes.get(tid)
            if not iss:
                continue
            for c in sorted(
                ler_json(self.dados / "comentarios" / f"{tid}.json", []) or [], key=lambda x: int(x.get("date") or 0)
            ):
                with transaction.atomic():
                    pai = criar_comentario(iss, c)
                    for r in sorted(c.get("_respostas") or [], key=lambda x: int(x.get("date") or 0)):
                        criar_comentario(iss, r, pai)

            if storage:
                det = ler_json(self.dados / "detalhes" / f"{tid}.json", {})
                for a in det.get("attachments") or []:
                    if a["id"] in anx_ja or a.get("deleted") or a.get("is_folder"):
                        continue
                    arq = self.dados / "anexos" / tid / f"{a['id']}__{nome_arquivo_seguro(a.get('title'))}"
                    if not arq.exists():
                        continue
                    nome = nome_arquivo_seguro(a.get("title"))
                    tipo = a.get("mimetype") or mimetypes.guess_type(nome)[0] or "application/octet-stream"
                    chave = f"{ws.id}/{secrets.token_hex(16)}-{nome}"
                    with open(arq, "rb") as fh:
                        if not storage.upload_file(fh, chave, tipo):
                            self.log(f"   falha ao enviar {arq}")
                            continue
                    tam = arq.stat().st_size
                    autor = usuario(a.get("user")) if (a.get("user") or {}).get("id", -1) > 0 else None
                    fa = FileAsset(
                        attributes={"name": nome, "type": tipo, "size": tam},
                        asset=chave,
                        size=tam,
                        workspace=ws,
                        project=projeto,
                        issue_id=iss.pk,
                        entity_type=FileAsset.EntityTypeContext.ISSUE_ATTACHMENT,
                        is_uploaded=True,
                        external_source=FONTE,
                        external_id=a["id"],
                    )
                    fa.save(created_by_id=(autor or criador_de(iss) or admin).id)
                    quando = ms_para_dt(a.get("date"))
                    if quando:
                        FileAsset.all_objects.filter(pk=fa.pk).update(created_at=quando, updated_at=quando)
                    anx_ja.add(a["id"])
                    n_anx += 1
            if k % 200 == 0 or k == len(ids):
                self.log(f"   {k}/{len(ids)} cards; {n_com} comentários e {n_anx} anexos novos")

        if senhas:
            arq = self.dados / "senhas-equipe.csv"
            novo = not arq.exists()
            with open(arq, "a", newline="", encoding="utf-8") as fh:
                w = csv.DictWriter(fh, fieldnames=["nome", "email", "senha_provisoria"])
                if novo:
                    w.writeheader()
                w.writerows(senhas)
            self.log(f"Senhas provisórias das contas novas em {arq} (não compartilhe esse arquivo).")
        self.log("Importação concluída. Rode 'conferir' para comparar com o ClickUp.")

    # ------------------------------------------------------------------ conferir
    def conferir(self):
        from collections import Counter

        from plane.db.models import FileAsset, Issue, IssueComment, Project, Workspace

        tarefas = ler_json(self.dados / "tarefas.json", {})
        ws = Workspace.objects.get(slug=self.o["workspace"])
        projeto = Project.objects.get(workspace=ws, identifier=self.o["projeto"])
        cu_status = Counter((t.get("status") or {}).get("status", "").lower() for t in tarefas.values())
        pl = Issue.all_objects.filter(project=projeto, external_source=FONTE, deleted_at__isnull=True)
        pl_status = Counter(n.lower() for n in pl.values_list("state__name", flat=True))
        self.log(f"{'Etapa':28} {'ClickUp':>8} {'Plane':>8}")
        for k in sorted(set(cu_status) | set(pl_status)):
            marca = "" if cu_status[k] == pl_status[k] else "  <-- diferente"
            self.log(f"{k:28} {cu_status[k]:>8} {pl_status[k]:>8}{marca}")
        self.log(f"{'TOTAL':28} {len(tarefas):>8} {pl.count():>8}")
        n_com = 0
        n_anx = 0
        for tid in tarefas:
            cs = ler_json(self.dados / "comentarios" / f"{tid}.json", []) or []
            n_com += len(cs) + sum(len(c.get("_respostas") or []) for c in cs)
            det = ler_json(self.dados / "detalhes" / f"{tid}.json", {}) or {}
            n_anx += sum(1 for a in det.get("attachments") or [] if not a.get("deleted") and not a.get("is_folder"))
        self.log(
            f"Comentários: ClickUp {n_com} / Plane "
            f"{IssueComment.all_objects.filter(project=projeto, external_source=FONTE, deleted_at__isnull=True).count()}"
        )
        self.log(
            f"Anexos: ClickUp {n_anx} / Plane "
            f"{FileAsset.all_objects.filter(project=projeto, external_source=FONTE, deleted_at__isnull=True).count()}"
        )


def criador_de(iss):
    from plane.db.models import User

    return User.objects.filter(pk=iss.created_by_id).first() if iss.created_by_id else None
