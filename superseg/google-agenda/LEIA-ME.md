# Plane → Google Agenda

Cada Ordem de Serviço com data aparece como evento de dia inteiro numa agenda separada,
"Ordens de Serviço (Plane)", no prazo da OS (ou na data de início, se não tiver prazo).
O evento traz o estado, as datas e o link para abrir a OS no Plane. Mudou a data ou o título
no Plane, o evento muda; tirou a data ou apagou a OS, o evento some. O script só mexe nessa agenda.

A chave de API do Plane já está no `config.json`. Falta só ligar a sua conta Google (uma vez).

## 1. Criar o acesso no Google Cloud (5 minutos, uma vez)

1. Abra https://console.cloud.google.com/ com a conta da Super Seg e crie um projeto (ex.: "Plane Agenda").
2. Em **APIs e serviços > Biblioteca**, procure **Google Calendar API** e clique em **Ativar**.
3. Em **APIs e serviços > Tela de consentimento OAuth** (ou "Google Auth Platform"):
   - Tipo de usuário: **Interno** (se a conta for Google Workspace da Super Seg). Assim o acesso não expira.
   - Se só aparecer **Externo**, escolha Externo, adicione o seu e-mail em **Usuários de teste**
     e saiba que, em modo de teste, o Google pede para autorizar de novo a cada 7 dias.
4. Em **Credenciais > Criar credenciais > ID do cliente OAuth**, tipo **App para computador**.
5. Copie o **ID do cliente** e a **Chave secreta do cliente** para o `config.json`
   (campos `google_client_id` e `google_client_secret`).

## 2. Conectar e testar

```powershell
cd E:\Plane\superseg\google-agenda
node sincronizar.mjs autorizar
node sincronizar.mjs
```

O primeiro comando abre o navegador para você entrar na conta Google e permitir. O segundo cria a agenda
e os eventos. Confira no Google Agenda: aparece "Ordens de Serviço (Plane)" na lista de agendas.

## 3. Deixar automático

```powershell
powershell -ExecutionPolicy Bypass -File E:\Plane\superseg\google-agenda\instalar-tarefa.ps1
```

Roda a cada 10 minutos enquanto o PC estiver ligado e o Plane rodando. O resultado de cada rodada fica em
`sincronizar.log`.

## Observações

- É uma via só: Plane → Google. Mexer no evento pelo Google Agenda não altera a OS (e será sobrescrito).
- `config.json` e `google-token.json` têm chaves de acesso. Não envie esses arquivos para ninguém nem para o GitHub.
- Para desligar: `schtasks /Delete /TN "Plane - Google Agenda" /F` e apague a agenda no Google Agenda.
