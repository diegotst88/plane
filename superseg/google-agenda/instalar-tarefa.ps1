# Cria uma tarefa no Agendador do Windows que roda a sincronização a cada 10 minutos.
# Rode depois de "node sincronizar.mjs autorizar" ter dado certo.
# Para remover: Unregister-ScheduledTask -TaskName "Plane - Google Agenda" -Confirm:$false

$node = (Get-Command node).Source
$script = Join-Path $PSScriptRoot "sincronizar.mjs"
$action = New-ScheduledTaskAction -Execute $node -Argument "`"$script`"" -WorkingDirectory $PSScriptRoot
$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 10)
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -DontStopIfGoingOnBatteries -AllowStartIfOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 5)
Register-ScheduledTask -TaskName "Plane - Google Agenda" -Action $action -Trigger $trigger -Settings $settings -Force | Out-Null
Write-Host "Tarefa criada. A agenda será atualizada a cada 10 minutos (com o PC ligado e o Plane rodando)."
