# Restaura no computador novo o backup feito no PC do Diego (pasta Plane-backup).
# Uso, depois de rodar o INICIAR-PLANE.ps1 pelo menos uma vez (Docker subido):
#   powershell -ExecutionPolicy Bypass -File .\superseg\restaurar-backup.ps1 -Backup "D:\Plane-backup"
# A pasta Plane-backup contém dados de clientes e chaves: não coloque no Git.

param(
  [Parameter(Mandatory = $true)][string]$Backup
)
$ErrorActionPreference = "Stop"
$raiz = Split-Path -Parent $PSScriptRoot
Set-Location $raiz
$compose = "docker-compose-local.yml"

if (-not (Test-Path "$Backup\plane.dump")) { throw "Não achei $Backup\plane.dump" }

Write-Host "1/4 Garantindo que banco e armazenamento estão de pé..."
docker compose -f $compose up -d plane-db plane-minio plane-redis plane-mq | Out-Null
Start-Sleep -Seconds 8

Write-Host "2/4 Restaurando o banco (substitui os dados atuais do Plane local)..."
docker compose -f $compose stop api worker beat-worker 2>$null | Out-Null
docker compose -f $compose cp "$Backup\plane.dump" plane-db:/tmp/plane.dump | Out-Null
docker compose -f $compose exec -T plane-db sh -c "pg_restore -U plane -d plane --clean --if-exists --no-owner /tmp/plane.dump"
if ($LASTEXITCODE -gt 1) { throw "pg_restore falhou" }

Write-Host "3/4 Restaurando anexos e fotos..."
if (Test-Path "$Backup\uploads") {
  docker compose -f $compose cp "$Backup\uploads\." plane-minio:/export | Out-Null
}

Write-Host "4/4 Restaurando as chaves do Google Agenda..."
if (Test-Path "$Backup\google-agenda") {
  Copy-Item "$Backup\google-agenda\*" "$raiz\superseg\google-agenda\" -Force
}

docker compose -f $compose up -d | Out-Null
Write-Host ""
Write-Host "Pronto. Entre com o mesmo login de antes em http://localhost:3000"
Write-Host "Para o Google Agenda atualizar sozinho neste computador, rode:"
Write-Host "  powershell -ExecutionPolicy Bypass -File .\superseg\google-agenda\instalar-tarefa.ps1"
