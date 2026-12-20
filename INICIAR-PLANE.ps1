param([switch]$Preparar,[switch]$Parar,[switch]$Testar,[switch]$Instalar)
$ErrorActionPreference='Stop'
$repo='E:\Plane'
$compose='docker-compose-local.yml'
function Check([string]$step) {
    if ($LASTEXITCODE -ne 0) { throw "$step falhou (codigo $LASTEXITCODE)." }
}
function New-Secret([int]$length) {
    $buf=New-Object byte[] $length
    $rng=[Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($buf) } finally { $rng.Dispose() }
    return ([BitConverter]::ToString($buf)).Replace('-','').ToLowerInvariant()
}
function Test-Plane([string]$url,[int]$tries=30) {
    for ($i=1; $i -le $tries; $i++) {
        try {
            $r=Invoke-WebRequest -UseBasicParsing -Uri $url -TimeoutSec 5
            if ($r.StatusCode -eq 200) { Write-Host "OK $url"; return }
        } catch { $detail=$_.Exception.Message }
        Start-Sleep -Seconds 3
    }
    throw "Sem resposta HTTP 200 em $url. $detail"
}
Push-Location -LiteralPath $repo
try {
    if ($Parar) { docker compose -f $compose stop; Check 'Parada'; return }
    if ($Testar) {
        docker compose -f $compose ps -a
        Check 'Compose'
        Test-Plane 'http://localhost:8000/api/instances/' 3
        Test-Plane 'http://localhost:3000/' 3
        return
    }
    if (!(Test-Path .git) -or !(Test-Path $compose)) { throw 'Clone incompleto.' }
    if (!(Get-Command git.exe -ErrorAction SilentlyContinue)) {
        $env:Path="$env:USERPROFILE\.cache\codex-runtimes\codex-primary-runtime\dependencies\native\git\cmd;$env:Path"
    }
    $gitArgs=@('-c','safe.directory=E:/Plane')
    $origin=git @gitArgs remote get-url origin
    Check 'Origem'
    if ($origin -ne 'https://github.com/makeplane/plane.git') { throw 'Confira a origem do clone antes de continuar.' }
    $branch=git @gitArgs branch --show-current
    Check 'Branch'
    if ($branch -eq 'preview') {
        git @gitArgs show-ref --verify --quiet refs/heads/superseg
        if ($LASTEXITCODE -eq 1) { git @gitArgs switch -c superseg }
        elseif ($LASTEXITCODE -eq 0) { git @gitArgs switch superseg }
        Check 'Troca de branch'
    } elseif ($branch -ne 'superseg') { throw 'Selecione superseg ou preview.' }
    foreach ($name in 'INICIAR-PLANE.ps1','GUIA-DESENVOLVIMENTO.md') {
        $src=Join-Path $PSScriptRoot $name
        if ((Test-Path $src) -and !(Test-Path $name)) { [IO.File]::Copy($src,(Join-Path $repo $name),$false) }
    }
    $paths=@('.env','apps/api/.env','apps/live/.env','apps/web/.env','apps/admin/.env','apps/space/.env')
    $existing=@($paths | Where-Object {Test-Path $_})
    if ($existing.Count -eq 0) {
        $values=@{AWS_ACCESS_KEY_ID=New-Secret 10; AWS_SECRET_ACCESS_KEY=New-Secret 20; LIVE_SERVER_SECRET_KEY=New-Secret 24; POSTGRES_PASSWORD=New-Secret 16; RABBITMQ_PASSWORD=New-Secret 16}
        $files=@{}
        foreach ($p in $paths) {
            git @gitArgs check-ignore -q -- $p
            Check "Protecao Git de $p"
            $s=[IO.File]::ReadAllText((Join-Path $repo "$p.example"))
            foreach ($k in $values.Keys) { $s=$s -replace "(?m)^$k=.*$",($k+'="'+$values[$k]+'"') }
            if ($p -eq 'apps/api/.env') { $s+=[Environment]::NewLine+'SECRET_KEY="'+(New-Secret 32)+'"'+[Environment]::NewLine }
            $files[$p]=$s
        }
        foreach ($p in $paths) {
            $stream=[IO.File]::Open((Join-Path $repo $p),'CreateNew','Write')
            try { $bytes=[Text.Encoding]::UTF8.GetBytes($files[$p]); $stream.Write($bytes,0,$bytes.Length) } finally { $stream.Dispose() }
        }
    } elseif ($existing.Count -ne $paths.Count) { throw 'Conjunto .env parcial. Revise os arquivos existentes antes de continuar.' }
    Write-Host 'Branch superseg e seis arquivos .env presentes.'
    if ($Preparar) { return }
    if ($Instalar) {
        foreach ($item in @(@('node.exe','OpenJS.NodeJS.LTS'),@('docker.exe','Docker.DockerDesktop'))) {
            if (!(Get-Command $item[0] -ErrorAction SilentlyContinue)) {
                winget install --exact --id $item[1] --source winget
                Check $item[1]
            }
        }
        Write-Host 'Abra Docker Desktop, aguarde o motor Linux e execute novamente em outro PowerShell sem -Instalar.'
        return
    }
    docker info --format '{{.OSType}}' | Out-Host
    Check 'Motor Docker Linux'
    docker compose -f $compose config -q
    Check 'Configuracao Docker'
    node -e "if(require('node:process').versions.node.split('.').map(Number)[0]<22 || /^22\.([0-9]|1[0-9]|2[01])\./.test(process.versions.node)) process.exit(1)"
    Check 'Node 22.22 ou superior'
    $pm=((Get-Content package.json -Raw | ConvertFrom-Json).packageManager -split '\+')[0]
    if (!(Get-Command pnpm.cmd -ErrorAction SilentlyContinue) -or ((pnpm.cmd --version) -ne ($pm -split '@')[1])) {
        npm.cmd install --global $pm
        Check 'pnpm'
    }
    pnpm.cmd install --frozen-lockfile
    Check 'Dependencias'
    docker compose -f $compose up -d --build
    Check 'Inicializacao Docker'
    try { Test-Plane 'http://localhost:8000/api/instances/' 100 }
    catch { docker compose -f $compose ps -a; throw }
    Write-Host 'Web em http://localhost:3000 apos compilacao. Use -Testar em outro terminal.'
    pnpm.cmd dev
    Check 'Servidores'
} finally { Pop-Location }
