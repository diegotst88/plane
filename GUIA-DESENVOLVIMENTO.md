# Plane para a Super Seg

O clone oficial está em `E:\Plane`. A base é a branch `preview`, commit `08190e956a`. Trabalhe em `superseg`. O inicializador cria essa branch local a partir da preview ativa, sem publicar alterações. Se superseg já existir, ele a seleciona. Não use o ambiente de desenvolvimento com dados reais ou em rede pública.

## Primeira execução

1. No PowerShell comum, abra a pasta que contém este guia e o script. Execute o comando abaixo. Ele copia os dois arquivos para a raiz do clone se estiverem ausentes, cria a branch e gera as configurações locais. O parâmetro RemoteSigned vale somente para esse processo.

```powershell
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\INICIAR-PLANE.ps1 -Preparar
```

2. Confira a virtualização no Gerenciador de Tarefas, em Desempenho > CPU. O Plane recomenda pelo menos 12 GB de RAM. Para usar Docker Desktop com WSL 2, execute em PowerShell **como administrador** e reinicie o Windows se solicitado. Salve seu trabalho antes de reiniciar.

```powershell
wsl --install --no-distribution --web-download
```

3. Após a reinicialização, volte ao PowerShell comum. Atualize o WSL e confira a versão (Docker pede WSL 2.1.5 ou posterior). Não é necessário instalar Ubuntu para usar Docker Desktop pelo PowerShell. O Windows identificado é o 10 Pro 22H2, build 19045. Confira o suporte da versão atual do Docker ao seu Windows antes de instalar. Se o instalador recusar essa versão, atualize o Windows para uma versão suportada.

```powershell
wsl --update
wsl --version
Set-Location E:\Plane
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\INICIAR-PLANE.ps1 -Instalar
```

O modo `-Instalar` usa o WinGet para instalar Node.js LTS e Docker Desktop se ausentes do PATH. Se o WinGet estiver indisponível, use os instaladores oficiais de [Node.js](https://nodejs.org/) e [Docker Desktop](https://docs.docker.com/desktop/setup/install/windows-install/). Se já houver um Node antigo, atualize para 22.22.0 ou superior. O Git disponível no Codex serve como alternativa no script. Para usar git em qualquer terminal, instale Git for Windows com `winget install --id Git.Git -e` se necessário.

4. Abra Docker Desktop com o mecanismo WSL 2 e contêineres Linux. Aguarde o motor iniciar. Abra um novo PowerShell e execute a rotina diária.

## Rotina diária

```powershell
Set-Location E:\Plane
docker info --format '{{.OSType}}'  # deve retornar linux
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\INICIAR-PLANE.ps1
```

O script instala a versão do pnpm indicada no package.json (11.10.0 neste clone) via npm global se necessário, instala dependências com o lockfile congelado, constrói os contêineres, espera a API e inicia `pnpm dev`. A primeira compilação pode demorar. Mantenha o terminal aberto.

| Serviço | Endereço local | Papel |
|---|---|---|
| Web | http://localhost:3000 | Projetos e atividades |
| Admin | http://localhost:3001/god-mode/ | Administração da instância |
| Space | http://localhost:3002/spaces/ | Conteúdo publicado |
| Live | http://localhost:3100/live | Colaboração em tempo real |
| API | http://localhost:8000/api/instances/ | Verificação da instância |

Em outro terminal, na pasta E:\Plane, use o teste abaixo. Depois abra a Web, siga a configuração inicial, crie um projeto de teste e uma atividade, recarregue e confira a persistência. Teste um anexo pequeno para validar o armazenamento. O teste automatizado cobre HTTP da API e da Web, sem validar login ou gravação.

```powershell
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\INICIAR-PLANE.ps1 -Testar
```

Para encerrar, pressione Ctrl+C no terminal do pnpm e use o comando abaixo. Os volumes de dados são preservados.

```powershell
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\INICIAR-PLANE.ps1 -Parar
```

## Arquitetura e edição

O monorepositório usa pnpm workspaces e Turborepo. Abra E:\Plane no editor. Antes de editar, confira `git branch --show-current` e `git status --short`. Se houver aviso de proprietário, confira quem criou a pasta e use `git -c safe.directory=E:/Plane status` apenas neste clone verificado. Não libere todos os repositórios.

- **Interface** — Em `apps/web/app/routes.ts`, localize a rota da tela. Siga o componente em `apps/web/components`, a store MobX em `apps/web/store` e a chamada HTTP em `apps/web/services`. A Web usa React, React Router, TypeScript e Vite. Salve e acompanhe a atualização automática. Admin, Space e Live ficam em apps separados.
- **Código compartilhado** — Veja `packages/blocks` para componentes, `packages/i18n` para traduções, `packages/types` para contratos e `packages/shared-state` para estado comum. Para alterar um rótulo, procure a chave de tradução e confira a tela em português.
- **Servidor** — Em `apps/api/plane/urls.py`, siga a rota para `plane/app` (uso da interface) ou `plane/api` (API v1). Os modelos ficam em `plane/db`. Django executa em Python 3.12.5 na imagem de desenvolvimento. O uv 0.12.21 usa pyproject.toml e uv.lock. Python local não é necessário nesse fluxo.
- **Serviços Docker** — PostgreSQL 15.7 persiste dados, Valkey 7.2.11 oferece cache compatível com Redis, RabbitMQ 3.13.6 distribui tarefas Celery e Silo fornece armazenamento compatível com S3. O migrator aplica migrações, worker processa tarefas e beat-worker agenda execuções. Um migrator encerrado com código 0 é normal.
- **Integrações futuras** — Avalie a API v1 e webhooks antes de alterar o núcleo. Para Mausbot, Connect e Super 360, documente o identificador externo, a permissão por workspace e o tratamento de eventos repetidos. Mantenha credenciais no servidor. Nenhuma integração foi ativada.

## Verificação e diagnóstico

```powershell
docker compose -f docker-compose-local.yml ps -a
docker compose -f docker-compose-local.yml logs --tail 80 migrator api worker
docker compose -f docker-compose-local.yml exec api python manage.py check
pnpm.cmd check
docker compose -f docker-compose-test.yml up --build --abort-on-container-exit --exit-code-from api-tests
```

Se a API não responder, examine primeiro o migrator e o banco. Se o Docker não conseguir montar o código, verifique o acesso à unidade E e os finais de linha LF nos scripts de apps/api/bin. Para erros de porta, consulte `Get-NetTCPConnection -State Listen` e identifique o processo antes de intervir. O Compose publica também 5432, 6379, 9000 e 9090. Use uma rede confiável.

Os seis arquivos .env são locais e ignorados pelo Git. O inicializador usa os exemplos oficiais e gera segredos compartilhados. Se houver apenas parte dos arquivos, ele para para preservar os valores existentes. Não rode setup.sh sobre configurações personalizadas, pois ele copia os modelos novamente. Não publique segredos nem remova volumes para tentar corrigir falhas.

Consulte [CONTRIBUTING.md](https://github.com/makeplane/plane/blob/preview/CONTRIBUTING.md), [Compose local](https://github.com/makeplane/plane/blob/preview/docker-compose-local.yml), [instalação do WSL](https://learn.microsoft.com/pt-br/windows/wsl/install) e a licença AGPL-3.0 do projeto em LICENSE.txt.
