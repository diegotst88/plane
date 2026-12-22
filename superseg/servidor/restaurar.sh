#!/usr/bin/env bash
# Traz para este servidor os dados de outro Plane da Super Seg. SUBSTITUI o banco atual.
# Uso, como root:  bash restaurar.sh plane.dump [pasta-uploads | arquivos.tar.gz]
# O dump é do pg_dump -Fc. Contém dados de clientes: não coloque no Git nem mande por e-mail.
set -euo pipefail
DUMP=$(realpath "${1:?informe o arquivo .dump}")
ARQ=${2:+$(realpath "$2")}
cd /opt/plane
COMPOSE="docker compose -f docker-compose.yml -f superseg/servidor/docker-compose.superseg.yml"
read -rp "Isto apaga o banco atual do Plane neste servidor. Digite SIM para continuar: " ok
[ "$ok" = SIM ] || exit 1

echo "1/4 Cópia de segurança do banco atual"
mkdir -p /opt/plane-backups && chmod 700 /opt/plane-backups
docker exec plane-db pg_dump -U plane -Fc plane > "/opt/plane-backups/antes-de-restaurar-$(date +%F-%H%M).dump"

echo "2/4 Banco"
$COMPOSE stop api worker beat-worker live
docker exec plane-db dropdb -U plane --force plane
docker exec plane-db createdb -U plane plane
docker exec -i plane-db pg_restore -U plane -d plane --no-owner --exit-on-error < "$DUMP"

echo "3/4 Anexos"
# .minio.sys é a configuração do armazenamento de origem, com a senha de lá: fica de fora
if [ -n "$ARQ" ] && [ -d "$ARQ" ]; then
  tar -C "$ARQ" --exclude=./.minio.sys -cf - . | docker cp - plane-minio:/export
elif [ -n "$ARQ" ]; then
  gunzip -c "$ARQ" | tar --delete --wildcards './.minio.sys*' -f - | docker cp - plane-minio:/export
fi
$COMPOSE restart plane-minio

echo "4/4 Migrações e reinício"
$COMPOSE run --rm migrator
$COMPOSE up -d
echo "Pronto. Confira o login, um card e um anexo."
