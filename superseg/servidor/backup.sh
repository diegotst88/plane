#!/usr/bin/env bash
# Backup do Plane: banco + arquivos (MinIO). Guarda 14 dias.
set -euo pipefail
cd /opt/plane
DEST=/opt/plane-backups; mkdir -p "$DEST"; chmod 700 "$DEST"
DIA=$(date +%F)
docker exec plane-db pg_dump -U plane -Fc plane > "$DEST/banco-$DIA.dump"
docker run --rm --volumes-from plane-minio -v "$DEST":/b alpine tar czf "/b/arquivos-$DIA.tar.gz" -C /export .
find "$DEST" -type f -mtime +14 -delete
echo "$(date) backup ok: $(du -sh "$DEST" | cut -f1)"
