# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Catálogo de permissões: valor de fábrica e trava de cada célula da matriz (46 permissões x 4 funções)."""

PROPRIETARIO = "owner"
ADMIN = "admin"
MEMBRO = "member"
LIMITADO = "limited_member"
CONVIDADO = "guest"

SIM = "sim"
NAO = "nao"
SO_CRIADOS = "so_criados"
TODOS_MODELOS = "todos"

FUNCOES = [
    {
        "key": PROPRIETARIO,
        "name": "Proprietário",
        "description": "Pode tudo, inclusive transferir a propriedade e excluir o espaço de trabalho.",
        "nativo": 20,
    },
    {
        "key": ADMIN,
        "name": "Administrador",
        "description": "Gerencia departamentos, pessoas e configurações do espaço de trabalho.",
        "nativo": 20,
    },
    {
        "key": MEMBRO,
        "name": "Membro",
        "description": "Acessa todos os itens públicos do espaço de trabalho.",
        "nativo": 15,
    },
    {
        "key": LIMITADO,
        "name": "Membro limitado",
        "description": "Só acessa o que foi compartilhado com ele.",
        "nativo": 5,
    },
    {
        "key": CONVIDADO,
        "name": "Convidado",
        "description": "Pessoa de fora. Só vê os quadros compartilhados com ela e nunca entra em um departamento.",
        "nativo": 5,
    },
]
NATIVO = {f["key"]: f["nativo"] for f in FUNCOES}
BASES_PERSONALIZADAS = (ADMIN, MEMBRO, CONVIDADO)
COLUNAS = (CONVIDADO, LIMITADO, MEMBRO, ADMIN)

GRUPOS = [
    ("convidar", "Permissões para convidar"),
    ("gerenciar", "Gerenciar ações"),
    ("campos", "Campos personalizados e campos de pessoas"),
    ("criar_excluir", "Criar e excluir"),
    ("exportar", "Exportação, integrações e espaço de trabalho"),
    ("ia", "Permissões de IA"),
]

_VALOR = {"S": SIM, "N": NAO, "T": TODOS_MODELOS}


def _p(grupo, key, label, descricao, celulas, aplicada=True, opcoes=(NAO, SIM)):
    """``celulas``: convidado, limitado, membro, admin. S/N = valor, * = travada."""
    partes = celulas.split()
    return {
        "key": key,
        "grupo": grupo,
        "label": label,
        "descricao": descricao,
        "opcoes": list(opcoes),
        # False = o Plane ainda não tem o recurso; o valor fica guardado, mas não muda nada
        "aplicada": aplicada,
        "padrao": {c: _VALOR[p[0]] for c, p in zip(COLUNAS, partes)},
        "travada": {c: p.endswith("*") for c, p in zip(COLUNAS, partes)},
    }


_IA = (NAO, SIM)
_MODELOS = (NAO, TODOS_MODELOS)

PERMISSOES = [
    _p("convidar", "convidar_membros", "Convidar membros", "Convidar membros e administradores.", "N* N* S S*"),
    _p("convidar", "convidar_convidados", "Convidar convidados", "Convidar pessoas de fora.", "N* N S S*"),
    _p("convidar", "convidar_limitados", "Convidar membros limitados", "Convidar membros limitados.", "N* N S S*"),
    _p("gerenciar", "gerenciar_usuarios", "Gerenciar usuários", "Trocar função, remover e reativar.", "N* N* N S"),
    _p("gerenciar", "link_login", "Enviar link de login", "Enviar por e-mail um link de acesso.", "N* N* N* S"),
    _p("gerenciar", "gerenciar_equipes", "Gerenciar equipes", "Criar, editar e excluir equipes.", "N* N* N S"),
    _p("gerenciar", "git", "Git (GitHub/GitLab/Bitbucket)", "Ligar cards a repositórios.", "N* N* S S", False),
    _p("gerenciar", "editar_status", "Editar status", "Criar e alterar as etapas de um quadro.", "N* N* S S"),
    _p("gerenciar", "gerenciar_tags", "Gerenciar tags", "Criar e alterar as etiquetas de um quadro.", "N* N* S S"),
    _p("gerenciar", "enviar_email", "Enviar e-mail", "Enviar e-mail de dentro do card.", "N* S S* S*", False),
    _p("gerenciar", "contas_email", "Adicionar contas de e-mail", "Ligar uma conta de e-mail.", "N* N* S S", False),
    _p(
        "gerenciar",
        "compartilhar_automacoes",
        "Compartilhar via automações",
        "Criar e alterar as automações de um quadro.",
        "N* N* S S",
    ),
    _p("campos", "gerenciar_campos", "Gerenciar campos personalizados", "Excluir campos de um quadro.", "N* N* S S"),
    _p("campos", "criar_campos", "Criar campos personalizados", "Criar campos em um quadro.", "N* N* S S"),
    _p("campos", "editar_campos", "Editar campos personalizados", "Alterar campos de um quadro.", "N* N* S S"),
    _p("campos", "fixar_campos", "Fixar campos personalizados", "Fixar campos no topo do card.", "S S S S", False),
    _p("campos", "gerenciar_campos_pessoas", "Gerenciar campos de pessoas", "", "N* N* N S", False),
    _p("campos", "criar_campos_pessoas", "Criar campos de pessoas", "", "N* N* N* S", False),
    _p("campos", "editar_campos_pessoas", "Editar campos de pessoas", "", "N* N* N* S", False, (NAO, SO_CRIADOS, SIM)),
    _p("campos", "ver_campos_pessoas", "Visualizar campos de pessoas", "", "N* N* S S", False),
    _p(
        "criar_excluir",
        "funcoes_personalizadas",
        "Funções personalizadas do espaço de trabalho",
        "Criar, editar e excluir funções. Quem recebe esta permissão recebe todas as outras do espaço de trabalho.",
        "N* N* N* N*",
    ),
    _p("criar_excluir", "criar_espacos", "Criar departamentos e quadros", "Equivale aos Espaços.", "N* S S S"),
    _p("criar_excluir", "criar_visualizacoes", "Criar visualizações", "Criar visualizações salvas.", "N N S S"),
    _p(
        "criar_excluir",
        "excluir_itens",
        "Excluir itens",
        "Excluir cards, páginas, visualizações, ciclos, módulos, etapas, etiquetas e quadros.",
        "S S S S",
        True,
        (NAO, SO_CRIADOS, SIM),
    ),
    _p("exportar", "exportar_visualizacoes", "Exportar visualizações (CSV, PDF)", "Exportar cards.", "S* S* S S"),
    _p("exportar", "exportar_workspace", "Exportar dados do espaço de trabalho", "Exportar pessoas.", "N* N* N S"),
    _p("exportar", "importar", "Importar dados", "Importar dados de outros sistemas.", "N* N* S S", False),
    _p("exportar", "integracoes_workspace", "Integrações do espaço de trabalho", "Webhooks e conexões.", "N* N* N S"),
    _p("exportar", "integracoes_pessoais", "Integrações pessoais", "Conexões que servem só à pessoa.", "N* N* S S"),
    _p(
        "exportar",
        "permissoes_workspace",
        "Permissões do espaço de trabalho",
        "Mudar segurança, matriz de permissões e compartilhamento público.",
        "N* N* N* S",
    ),
    _p("exportar", "auditoria", "Exibir registros de auditoria", "Ver quem mudou o quê e quando.", "N* N* N* N"),
    _p("exportar", "tokens_api", "Tokens de API pessoais", "Criar e usar tokens de API.", "S S S S"),
    _p("exportar", "planilhas_horas", "Ver planilhas de horas da equipe", "Ver horas de outras pessoas.", "N* N* N S"),
    _p("ia", "habilitar_ia", "Habilitar IA", "Chave-mestra: desligada, derruba toda a IA da função.", "S S S S"),
    _p("ia", "criar_superagentes", "Criar Superagentes", "", "N* N* S S", False),
    _p("ia", "usar_superagentes", "Interagir com Super Agents", "", "N* N* S S", False),
    _p("ia", "criar_fluxos", "Criar fluxos de agentes", "", "N* N* S S", False),
    _p("ia", "criar_habilidades", "Criar habilidades de IA", "", "N* N* S S", False),
    _p("ia", "ia_tarefas", "IA em tarefas, campos e automações", "Usar o assistente do card.", "S S S S"),
    _p("ia", "ai_notetaker", "Habilitar AI Notetaker", "", "N* N* S S", False),
    _p("ia", "respostas_ambientes", "Ativar agente de respostas ambientes", "", "S S S S", False),
    _p("ia", "conectar_mcp", "Conectar servidores MCP", "", "N* N* N S", False),
    _p("ia", "acesso_brain", "Acesso ao Brain", "", "T T T T", False, _MODELOS),
    _p("ia", "modelos_superagentes", "Modelos permitidos em Super Agents", "", "T T T T", False, _MODELOS),
    _p("ia", "criar_artefatos", "Criar artefatos", "", "T T T T", False, _MODELOS),
    _p("ia", "gerar_midia", "Geração de imagem, áudio e vídeo", "", "T T T T", False, _MODELOS),
]
POR_CHAVE = {p["key"]: p for p in PERMISSOES}
CHAVES_IA = [p["key"] for p in PERMISSOES if p["grupo"] == "ia" and p["key"] != "habilitar_ia"]
# Quem recebe "funcoes_personalizadas" recebe todas as do espaço de trabalho
CHAVES_WORKSPACE = [p["key"] for p in PERMISSOES if p["grupo"] != "ia" and p["key"] != "funcoes_personalizadas"]


def travada(chave, base, is_system):
    """A função-base é o teto: a personalizada herda as travas dela.

    Exceção: "funções personalizadas" só pode ser ligada em função derivada de Administrador.
    """
    if chave == "funcoes_personalizadas":
        return is_system or base != ADMIN
    return POR_CHAVE[chave]["travada"][base]


def padrao(chave, base):
    return POR_CHAVE[chave]["padrao"][base]
