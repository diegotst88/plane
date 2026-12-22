#!/usr/bin/env bash
# Super Seg: instala o Plane (branch superseg) numa VPS Ubuntu 24.04 limpa.
# Uso, como root:  bash instalar.sh plane.super-seg.com voce@super-seg.com
set -euo pipefail
DOMINIO="${1:?informe o domínio, ex.: plane.super-seg.com}"
EMAIL="${2:?informe um e-mail para o certificado HTTPS}"
PASTA=/opt/plane
REPO=https://github.com/diegotst88/plane.git

# o "|| true" evita que o pipefail derrube o script quando o head fecha o cano antes do tr
segredo() { { LC_ALL=C tr -dc "${2:-a-z0-9}" < /dev/urandom 2>/dev/null || true; } | head -c"$1"; }

[ "$(id -u)" = 0 ] || { echo "Rode como root (sudo bash instalar.sh ...)."; exit 1; }
if [ ! -d "$PASTA/.git" ] && ss -Hltn '( sport = :80 or sport = :443 )' | grep -q .; then
  echo "As portas 80/443 já estão em uso. Este instalador é para um servidor só do Plane:"
  echo "ele ocupa essas portas e fecha as outras no firewall. Veja superseg/servidor/LEIA-ME.md."
  exit 1
fi

echo "== 1/6 Sistema, firewall e memória extra"
export DEBIAN_FRONTEND=noninteractive
apt-get update -q && apt-get upgrade -yq && apt-get install -yq git curl ufw ca-certificates
ufw allow OpenSSH && ufw allow 80/tcp && ufw allow 443/tcp && ufw --force enable
if ! swapon --show | grep -q swap; then
  fallocate -l 4G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi
timedatectl set-timezone America/Sao_Paulo || true

echo "== 2/6 Docker"
command -v docker >/dev/null || curl -fsSL https://get.docker.com | sh
systemctl enable --now docker

echo "== 3/6 Código (branch superseg)"
if [ -d "$PASTA/.git" ]; then git -C "$PASTA" pull --ff-only; else git clone -b superseg "$REPO" "$PASTA"; fi
cd "$PASTA"

echo "== 4/6 Configuração"
if [ ! -f .env ]; then
  PG=$(segredo 24); MQ=$(segredo 24); AK=$(segredo 20 'A-Za-z0-9'); SK=$(segredo 40 'A-Za-z0-9')
  DJ=$(segredo 50); LV=$(segredo 32); URL="https://$DOMINIO"
  cat > .env <<ENV
POSTGRES_USER=plane
POSTGRES_PASSWORD=$PG
POSTGRES_DB=plane
PGDATA=/var/lib/postgresql/data
REDIS_HOST=plane-redis
REDIS_PORT=6379
RABBITMQ_HOST=plane-mq
RABBITMQ_PORT=5672
RABBITMQ_USER=plane
RABBITMQ_PASSWORD=$MQ
RABBITMQ_VHOST=plane
LISTEN_HTTP_PORT=80
LISTEN_HTTPS_PORT=443
AWS_REGION=
AWS_ACCESS_KEY_ID=$AK
AWS_SECRET_ACCESS_KEY=$SK
AWS_S3_ENDPOINT_URL=http://plane-minio:9000
AWS_S3_BUCKET_NAME=uploads
FILE_SIZE_LIMIT=52428800
USE_MINIO=1
CERT_ACME_CA=https://acme-v02.api.letsencrypt.org/directory
TRUSTED_PROXIES=private_ranges
SITE_ADDRESS=$DOMINIO
CERT_EMAIL=email $EMAIL
CERT_ACME_DNS=
MINIO_ENDPOINT_SSL=0
API_KEY_RATE_LIMIT=60/minute
ENV
  cat > apps/api/.env <<ENV
DEBUG=0
SECRET_KEY=$DJ
CORS_ALLOWED_ORIGINS=$URL
POSTGRES_USER=plane
POSTGRES_PASSWORD=$PG
POSTGRES_HOST=plane-db
POSTGRES_DB=plane
POSTGRES_PORT=5432
DATABASE_URL=postgresql://plane:$PG@plane-db:5432/plane
REDIS_HOST=plane-redis
REDIS_PORT=6379
REDIS_URL=redis://plane-redis:6379/
RABBITMQ_HOST=plane-mq
RABBITMQ_PORT=5672
RABBITMQ_USER=plane
RABBITMQ_PASSWORD=$MQ
RABBITMQ_VHOST=plane
AWS_REGION=
AWS_ACCESS_KEY_ID=$AK
AWS_SECRET_ACCESS_KEY=$SK
AWS_S3_ENDPOINT_URL=http://plane-minio:9000
AWS_S3_BUCKET_NAME=uploads
FILE_SIZE_LIMIT=52428800
SIGNED_URL_EXPIRATION=3600
USE_MINIO=1
MINIO_ENDPOINT_SSL=0
WEB_URL=$URL
# IA no card (opcional): cole aqui uma chave da API da Anthropic e rode atualizar.sh
ANTHROPIC_API_KEY=
ANTHROPIC_MODEL=claude-sonnet-5-6
APP_BASE_URL=$URL
APP_BASE_PATH=
ADMIN_BASE_URL=$URL
ADMIN_BASE_PATH=/god-mode
SPACE_BASE_URL=$URL
SPACE_BASE_PATH=/spaces
LIVE_BASE_URL=$URL
LIVE_BASE_PATH=/live
LIVE_SERVER_SECRET_KEY=$LV
GUNICORN_WORKERS=3
HARD_DELETE_AFTER_DAYS=60
API_KEY_RATE_LIMIT=60/minute
ENV
  cat > apps/live/.env <<ENV
PORT=3000
API_BASE_URL=http://api:8000
WEB_BASE_URL=$URL
LIVE_BASE_URL=$URL
LIVE_BASE_PATH=/live
LIVE_SERVER_SECRET_KEY=$LV
REDIS_HOST=plane-redis
REDIS_PORT=6379
REDIS_URL=redis://plane-redis:6379/
ENV
  chmod 600 .env apps/api/.env apps/live/.env
fi
mkdir -p apps/api/clickup-dados && chmod 700 apps/api/clickup-dados

echo "== 5/6 Montando e subindo (a primeira vez leva 15 a 30 min)"
COMPOSE="docker compose -f docker-compose.yml -f superseg/servidor/docker-compose.superseg.yml"
$COMPOSE build
$COMPOSE up -d

echo "== 6/6 Backup diário às 2h (guarda 14 dias em /opt/plane-backups)"
install -m 700 superseg/servidor/backup.sh /usr/local/bin/plane-backup
echo "0 2 * * * root /usr/local/bin/plane-backup >> /var/log/plane-backup.log 2>&1" > /etc/cron.d/plane-backup

echo
echo "Pronto. Abra https://$DOMINIO e crie a conta de administrador (Get started)."
echo "Painel de administração: https://$DOMINIO/god-mode"
