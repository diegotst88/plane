# Plane da Super Seg: instalar no servidor

Branch: `superseg` de https://github.com/diegotst88/plane (base: Plane Community, licença AGPL-3.0).
Para ligar ao 360, veja [INTEGRACAO-360.md](../INTEGRACAO-360.md).

## O que é preciso

- Uma VPS **só para o Plane**, com Ubuntu 24.04 limpo. O Plane recomenda 12 GB de RAM; o build é a parte pesada.
- Um domínio apontando para o IP dela (registro A), por exemplo `plane.super-seg.com`, antes de instalar.
  O certificado HTTPS é emitido na primeira subida.
- Portas 80 e 443 livres.

O instalador atualiza o sistema, liga o firewall (só SSH, 80 e 443 ficam abertas), cria 4 GB de swap e instala
o Docker. Por isso não rode no mesmo servidor do 360. Para usar um servidor que já tem proxy, siga
"Atrás de outro proxy".

## O que já foi testado

Em 22/12/2026, em ambiente de teste: montagem de todas as imagens, subida completa com o `.env` do instalador,
envio de anexo por HTTPS, backup e restauração. **Não** foi testado numa VPS real: instalação do Docker, firewall
e emissão do certificado.

## Instalar

```bash
git clone -b superseg https://github.com/diegotst88/plane.git /opt/plane
sudo bash /opt/plane/superseg/servidor/instalar.sh plane.SEU-DOMINIO.com seu-email@dominio.com
```

As senhas são geradas na hora e ficam em `/opt/plane/.env`, `apps/api/.env` e `apps/live/.env` (fora do Git).
Guarde uma cópia do `SECRET_KEY`: sem ele, chaves salvas no painel e a verificação em duas etapas deixam de abrir.

Conferir:

```bash
cd /opt/plane
docker compose -f docker-compose.yml -f superseg/servidor/docker-compose.superseg.yml ps -a
curl -I https://plane.SEU-DOMINIO.com
```

Na primeira subida o banco leva alguns minutos para ser criado; até lá o site abre, mas a API responde 502.
O `plane-migrator` deve terminar com código 0. Os demais ficam em execução.

## Dados: começar vazio ou trazer os que já existem

**Trazer os dados do PC do Diego.** Ele entrega, por um canal seguro, o arquivo `.dump` do banco e a pasta de anexos:

```bash
sudo bash /opt/plane/superseg/servidor/restaurar.sh /root/plane.dump /root/uploads
```

O script guarda antes uma cópia do banco atual e pede confirmação. Os logins continuam os mesmos. O que foi
cifrado com o `SECRET_KEY` do PC precisa ser refeito: SMTP e chaves no painel `/god-mode`, e a verificação em
duas etapas de quem a ligou (`docker exec api python manage.py zerar_2fa EMAIL`). Para manter tudo, copie o
`SECRET_KEY` do PC para `apps/api/.env` antes de restaurar.

**Começar vazio.** Abra o endereço, crie a conta de administrador e o espaço `super-seg`. Depois:

```bash
docker exec api python manage.py acesso_inicial --workspace super-seg
docker exec api python manage.py organizar_departamentos --workspace super-seg
```

## Depois de subir

- **E-mail (SMTP):** configure em `/god-mode`. Sem isso, convites e avisos por e-mail não saem.
- **IA no card (opcional):** `ANTHROPIC_API_KEY` em `apps/api/.env`, depois `atualizar.sh`.
- **Google Agenda (opcional):** ver `superseg/google-agenda/LEIA-ME.md`. Hoje roda por tarefa do Windows; no
  servidor, use cron com `node sincronizar.mjs`.
- **Atualizar versão:** `sudo bash /opt/plane/superseg/servidor/atualizar.sh`
- **Backup:** diário às 2h, 14 dias em `/opt/plane-backups`. Copie essa pasta para fora do servidor.

## Atrás de outro proxy

Não use o `instalar.sh`. Crie os três `.env` com as mesmas variáveis que ele gera, com estas diferenças no `.env`
da raiz: `SITE_ADDRESS=:80`, `LISTEN_HTTP_PORT=8080` e `LISTEN_HTTPS_PORT=8443`. No seu proxy, encaminhe o domínio
para `http://127.0.0.1:8080`, repassando `Host`, `X-Forwarded-For` e `X-Forwarded-Proto`, com suporte a WebSocket.
