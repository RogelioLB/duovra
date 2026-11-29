param(
  [ValidateSet(3,20,30,60)][int]$Projects = 3,
  [ValidateSet('760x520','839x600','840x600','1024x600','1280x720','1366x768','1920x1080')][string]$Size = '1366x768',
  [ValidateSet('es','en')][string]$Lang = 'es',
  [ValidateSet('chat','inicio','pregunta','cola')][string]$Scene = 'chat',
  [switch]$ReducedMotion,
  [switch]$Light,
  [switch]$Audit
)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'resources.ps1')
. (Join-Path $PSScriptRoot '../native-isolated/supervisor.ps1')
# No inicia Node, Vite ni Chromium si el preflight del sistema falla.
$stageSamples = @()
$stageReason = $null
$stageProfile = if ($Light) {'light'} else {'standard'}
if (($Audit -or $Light) -and ($Scene -ne 'inicio' -or $Projects -ne 3)) { throw 'La auditoría progresiva requiere inicio y 3 proyectos.' }
try {
  foreach ($stageIndex in 1..7) {
    $stageSamples += Get-StageSample
    if ($stageIndex -lt 7) { Start-Sleep -Seconds 5 }
  }
  $stageReason = Get-StagePressure $stageSamples preflight $null $stageProfile
} catch { $stageReason = 'counter-failure: ' + $_.Exception.Message }
$stageSamples | Format-Table -AutoSize | Out-Host
$stageId = [datetime]::UtcNow.ToString('yyyyMMdd-HHmmss-fff')
$stageRoot = (Resolve-Path (Join-Path $PSScriptRoot '../../..')).Path
$stageOutput = Join-Path $stageRoot 'output/qa/visual-stage-c'
New-Item -ItemType Directory -Path $stageOutput -Force | Out-Null
$stageTicket = Join-Path $stageOutput "preflight-$stageId.json"
$stageFree = (Get-PSDrive -Name ([IO.Path]::GetPathRoot($stageRoot).Substring(0,1))).Free
if (!$stageReason -and $stageFree -lt 2GB) { $stageReason = 'disk-below-2GiB' }
$stageStatus = if ($stageReason) {'blocked'} else {'passed'}
[pscustomobject]@{status=$stageStatus;reason=$stageReason;profile=$stageProfile;operation='run';samples=$stageSamples;diskFreeBytes=$stageFree;root=$stageRoot;ownerPid=$PID;issuedAt=[datetime]::UtcNow.ToString('o')} | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $stageTicket -Encoding UTF8
Write-Output "Evidencia: $stageTicket"
if ($stageReason) {
  Write-Warning "QA bloqueado: $stageReason. No se ha iniciado ninguna instancia."
  exit 2
}
$stageArgs = @("--projects=$Projects","--size=$Size","--lang=$Lang","--scene=$Scene","--preflight=$stageTicket")
if ($ReducedMotion) { $stageArgs += '--reduced' }
if ($Audit) { $stageArgs += '--audit' }
$stageEvidence=Join-Path $stageOutput "run-$stageId/session.json"
exit (Invoke-QaSupervised -NodeScript (Join-Path $PSScriptRoot 'launch.mjs') -NodeArgs $stageArgs -Evidence $stageEvidence -Root $stageRoot)
