# Ligar o Plane ao SuperSeg 360

Primeira etapa: a Ordem de Serviço nos dois sentidos.

1. OS emitida no 360 cria o card no Plane, com um link de volta para a OS.
2. Mudança de etapa e comentário no Plane voltam para o 360.

É o mesmo papel que o ClickUp tem hoje no 360. Mantenha o ClickUp ligado em paralelo até o Diego mandar desligar.
Preço, valor e margem **não** vão para o card.

As chamadas abaixo foram executadas nesta versão do código, em ambiente de teste, em 22/12/2026.

## Preparar no Plane

1. Crie um usuário só para a integração (ex.: "SuperSeg 360"), como Membro do quadro de OS.
2. Entre com ele e gere uma chave de API nas configurações do perfil. Guarde só no servidor do 360.
3. Como administrador do espaço, crie um webhook para o endereço do 360, com os eventos de item de trabalho e de
   comentário. Copie o segredo (`plane_wh_...`), que é usado para conferir a assinatura.

Sugestão de configuração no 360: `PLANE_URL`, `PLANE_WORKSPACE` (`super-seg`), `PLANE_PROJECT_ID`, `PLANE_API_KEY`,
`PLANE_WEBHOOK_SECRET`.

## 360 → Plane

Base: `{PLANE_URL}/api/v1/workspaces/{slug}/projects/{project_id}` com o cabeçalho `X-Api-Key`.
Limite padrão: 60 chamadas por minuto por chave (`API_KEY_RATE_LIMIT`).

**Criar o card.** `POST /work-items/`

```json
{
  "external_source": "superseg360",
  "external_id": "<id da OS no 360>",
  "name": "OS 0001 — Cliente",
  "description_html": "<p>Conteúdo da OS, sem preço</p>",
  "priority": "high",
  "target_date": "2026-12-30",
  "state": "<id da etapa inicial>",
  "assignees": ["<id do técnico no Plane>"]
}
```

- `201`: criado. Grave o `id` na OS.
- `409`: já existe card com esse `external_id`. A resposta traz o `id`; grave e atualize com
  `PATCH /work-items/{id}/`. Assim uma nova tentativa nunca duplica o card.
- **Não use `PUT`** em `/work-items/`: a documentação do código cita, mas a rota responde `405`.
- `priority`: `urgent`, `high`, `medium`, `low` ou `none`. A descrição é HTML, não Markdown.

Outras chamadas:

| Para quê | Chamada |
|---|---|
| Achar o card pela OS | `GET /work-items/?external_source=superseg360&external_id=...` (`404` se não existir) |
| Link da OS no card | `POST /work-items/{id}/links/` com `{"url": "...", "title": "OS no 360"}` |
| Comentar | `POST /work-items/{id}/comments/` com `{"comment_html": "<p>...</p>"}` |
| Etapas do quadro | `GET /states/` |
| Pessoas do quadro (ligar técnico pelo e-mail) | `GET /members/` |

Endereço do card para mostrar no 360: `{PLANE_URL}/{slug}/browse/{IDENTIFICADOR}-{sequence_id}/`, com o
`sequence_id` da resposta e o identificador do quadro (ex.: `OS`).

## Plane → 360

O Plane faz um `POST` para o endereço cadastrado, com `X-Plane-Event`, `X-Plane-Delivery` e `X-Plane-Signature`.

**Assinatura:** HMAC-SHA256, em hexadecimal, do corpo cru com o segredo do webhook.

```python
esperado = hmac.new(segredo.encode(), corpo_cru, hashlib.sha256).hexdigest()
ok = hmac.compare_digest(esperado, cabecalho or "")
```

**Mudança de etapa** (`event: "issue"`, `action: "updated"`), só os campos que importam:

```json
{
  "event": "issue",
  "action": "updated",
  "activity": {"field": "state_id", "actor": {"id": "...", "display_name": "..."}},
  "data": {
    "id": "...", "sequence_id": 1,
    "external_source": "superseg360", "external_id": "<id da OS no 360>",
    "state": {"name": "Concluído", "group": "completed"}
  }
}
```

**Comentário** (`event: "issue_comment"`, `action: "created"`): texto em `data.comment_html`, card em `data.issue`.
O comentário não traz o `external_id` da OS, por isso o 360 precisa ter gravado o `id` do card.

Regras para o 360:

- Trate só cards com `external_source` igual a `superseg360`. O webhook envia os eventos de todos os quadros do espaço.
- Use `data.state.group`: `completed` conclui a OS; `backlog`, `unstarted` e `started` são OS em andamento.
  Cuidado com `cancelled`: no quadro importado do ClickUp, a etapa "arquivado" está nesse grupo. Não cancele uma OS
  que já estava concluída. `activity.field` vem como `state_id` pela tela e `state` pela API.
- Ignore eventos em que `activity.actor.id` é o usuário da integração, para não criar um vaivém sem fim.
- Limpe o HTML do comentário antes de mostrar.
- O mesmo aviso pode chegar de novo com outro `X-Plane-Delivery`. Gravar a mesma etapa duas vezes não pode causar efeito.
- **Grave o evento antes de responder.** O Plane só tenta de novo quando não consegue conexão. Se o 360 responder
  erro 500, o aviso é dado como entregue e se perde.
- Depois de 5 novas tentativas sem conexão, o Plane **desliga o webhook**. Faça uma conferência diária que busque
  os cards das OS abertas e corrija as diferenças.
- Se o 360 responder por um IP de rede interna, libere o endereço em `WEBHOOK_ALLOWED_HOSTS` ou
  `WEBHOOK_ALLOWED_IPS`, em `apps/api/.env`. Por padrão, IP interno é recusado.

## O que ainda não existe

- **Campos personalizados e checklist pela chave de API.** CNPJ, serviço e checklist têm tela, mas só aceitam login
  de pessoa (`401` com chave). Por ora, mande esses dados na descrição do card.
- **Login único** entre os dois sistemas. O Plane já aceita entrar com o Google.
- **Clientes por CNPJ, leads, tarefas e Super EAD** são etapas seguintes.

## Teste de aceite

1. Emitir uma OS de teste no 360: aparece um card só, com técnico, prazo, link e sem preço.
2. Emitir de novo a mesma OS: continua um card só.
3. Mudar a etapa no Plane: o 360 mostra a etapa nova.
4. Comentar no Plane: o comentário aparece no histórico do 360, uma vez.
5. Concluir no Plane: a OS fica concluída no 360.
6. Derrubar o 360, mudar uma etapa e subir de novo: a conferência corrige.
