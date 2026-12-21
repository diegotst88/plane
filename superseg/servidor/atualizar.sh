#!/usr/bin/env bash
# Puxa a versão nova da branch superseg e reinicia o Plane.
set -euo pipefail
cd /opt/plane
git pull --ff-only
COMPOSE="docker compose -f docker-compose.yml -f superseg/servidor/docker-compose.superseg.yml"
$COMPOSE build
$COMPOSE up -d
docker image prune -f
