# Política QA compartida por preflight y monitor. Valores conservadores de operación, no requisitos de Duovra.
function Get-StageSample {
  param([int]$Owner=0)
  $clock=[Diagnostics.Stopwatch]::StartNew()
  $m = Get-CimInstance Win32_PerfFormattedData_PerfOS_Memory -ErrorAction Stop
  $c = Get-CimInstance Win32_PerfFormattedData_PerfOS_Processor -Filter "Name='_Total'" -ErrorAction Stop
  if (!$m -or !$c) { throw 'Contadores CIM ausentes' }
  $pageFiles=@(Get-CimInstance Win32_PageFileUsage -ErrorAction Stop)
  $pageFree=0
  foreach($p in $pageFiles) { $pageFree += [math]::Max(0,([double]$p.AllocatedBaseSize-[double]$p.CurrentUsage)) }
  $owned=0
  if ($Owner -gt 0) {
    # Solo se agregan los descendientes del lanzador supervisado; nunca se registran nombres o comandos.
    $rows=@(Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId,WorkingSetSize -ErrorAction Stop)
    $ids=New-Object 'System.Collections.Generic.HashSet[uint32]'
    [void]$ids.Add([uint32]$Owner)
    do {
      $changed=$false
      foreach($p in $rows) {
        if ($ids.Contains([uint32]$p.ParentProcessId) -and $ids.Add([uint32]$p.ProcessId)) { $changed=$true }
      }
    } while($changed)
    foreach($p in $rows) { if($ids.Contains([uint32]$p.ProcessId)) { $owned += [double]$p.WorkingSetSize/1MB } }
  }
  [pscustomobject]@{
    UTC = [datetime]::UtcNow.ToString('o')
    AvailableMiB = [double]$m.AvailableMBytes
    CommittedMiB = [math]::Round($m.CommittedBytes/1MB)
    CommitLimitMiB = [math]::Round($m.CommitLimit/1MB)
    CommitPercent = [double]$m.PercentCommittedBytesInUse
    PagesSec = [double]$m.PagesPersec
    PageReadsSec = [double]$m.PageReadsPersec
    PageWritesSec = [double]$m.PageWritesPersec
    CPU = [double]$c.PercentProcessorTime
    PageFileFreeMiB = $pageFree
    OwnedWorkingSetMiB = [math]::Round($owned)
    CounterMs = $clock.ElapsedMilliseconds
  }
}
<#
  Perfil «build» (DUO-AUD-0090). Una compilación legítima hace crecer la memoria comprometida y baja
  la disponible de forma brusca: en la sesión 20261127-230120 `tsc && vite build` bajó 500 MiB la
  memoria disponible y subió 600 MiB la comprometida en 20 s con 2.090 MiB todavía libres, 0
  escrituras de página y picos de 1.913-2.735 páginas/s (en reposo se midieron picos aislados de
  2.815). Por eso el perfil build no usa crecimiento relativo, sino márgenes absolutos:
  - suelo crítico físico de 384 MiB, sin requerir 1.536 MiB de RAM disponible;
  - margen comprometido >= 768 MiB y compromiso < 96%; presión combinada sostenida
    cuando el margen cae por debajo de 1.536 MiB. El 90% por sí solo no es agotamiento;
  - paginación grave instantánea con presión física/compromiso o escrituras de página;
    una ráfaga de lecturas de archivos durante la compilación con margen se evalúa por persistencia;
  - paginación elevada sostenida en tres muestras seguidas (15 s), para tolerar ráfagas de E/S;
  - tendencia de agotamiento: tres descensos seguidos de memoria disponible que suman >= 768 MiB y
    dejan menos de 768 MiB.
  Run y auditoría ligera conservan perfiles independientes y límites de agotamiento y respuesta.
#>
function Get-BuildPressure {
  param([object[]]$Samples)
  foreach ($s in $Samples) {
    if ($s.AvailableMiB -lt 384) { return 'build-ram-below-384' }
    if ($s.CommitPercent -ge 96 -or $s.CommitLimitMiB - $s.CommittedMiB -lt 768) { return 'build-critical-commit-headroom' }
    if (($s.PagesSec -ge 10000 -or $s.PageReadsSec -ge 1500) -and ($s.AvailableMiB -lt 768 -or ($s.CommitLimitMiB-$s.CommittedMiB) -lt 1536 -or $s.PageWritesSec -ge 200)) { return 'severe-paging' }
    if ($null -ne $s.CounterMs -and $s.CounterMs -gt 10000) { return 'system-counters-unresponsive' }
    if ($null -ne $s.PageFileFreeMiB -and $s.PageFileFreeMiB -lt 256 -and $s.AvailableMiB -lt 768 -and $s.CommitPercent -ge 85) { return 'combined-pagefile-pressure' }
  }
  if ($Samples.Count -ge 3) {
    $last = @($Samples | Select-Object -Last 3)
    if (@($last | Where-Object { ($_.CommitLimitMiB-$_.CommittedMiB) -lt 1536 -and ($_.AvailableMiB -lt 768 -or $_.PageWritesSec -ge 200) }).Count -eq 3) { return 'build-sustained-commit-pressure' }
    # Pages/sec includes mapped-file reads; moderate read-only build I/O is not proof of exhaustion.
    # 28/11/2026: 23-40k páginas/s sin escrituras, <1.300 lecturas/s y >1,3 GiB libres al arrancar la
    # CLI de Tauri: E/S de archivos mapeados. Relevo posterior (sesiones 113457-944 y 114408-775): rustc
    # leyendo rlibs dio 15-55k páginas/s con 0 escrituras durante toda la ventana, 815-936 MiB libres y
    # >2,7 GiB de margen comprometido; sin escrituras no hay expulsión de memoria al archivo de
    # paginación, así que Pages/s alto con < 1.024 MiB solo califica si además hay escrituras de página;
    # siguen deteniendo las escrituras >= 200/s, las lecturas duras sostenidas, la RAM < 768 MiB (2x el
    # suelo) y el margen comprometido ajustado.
    if (@($last | Where-Object { ($_.PagesSec -ge 2000 -or $_.PageReadsSec -ge 300) -and ($_.PageWritesSec -ge 200 -or ($_.PagesSec -ge 10000 -and $_.AvailableMiB -lt 1024 -and $_.PageWritesSec -gt 0) -or $_.PageReadsSec -ge 1500 -or $_.AvailableMiB -lt 768 -or ($_.CommitLimitMiB-$_.CommittedMiB) -lt 1536) }).Count -eq 3) { return 'build-sustained-paging' }
  }
  if ($Samples.Count -ge 4) {
    $t = @($Samples | Select-Object -Last 4)
    $falling = ($t[1].AvailableMiB -lt $t[0].AvailableMiB) -and ($t[2].AvailableMiB -lt $t[1].AvailableMiB) -and ($t[3].AvailableMiB -lt $t[2].AvailableMiB)
    # 28/11/2026: el residuo exigido baja de 1.536 a 768 MiB (2x el suelo crítico); arrancar tsc dejó 982 MiB
    # con 5 GiB de margen comprometido y sin escrituras, que no es agotamiento.
    if ($falling -and ($t[0].AvailableMiB - $t[3].AvailableMiB) -ge 768 -and $t[3].AvailableMiB -lt 768) { return 'build-ram-exhaustion-trend' }
  }
  return $null
}
function Get-StagePressure {
  param([object[]]$Samples, [ValidateSet('preflight','runtime','build','isolated')][string]$Mode, $Baseline = $null, [ValidateSet('standard','light')][string]$Profile = 'standard', [ValidateSet('run','build','isolated')][string]$Operation='run')
  if (!$Samples.Count) { return 'missing-samples' }
  if ($Mode -eq 'build' -or ($Mode -eq 'preflight' -and $Operation -eq 'build')) {
    foreach ($s in $Samples) {
      foreach ($field in @('AvailableMiB','CommittedMiB','CommitLimitMiB','CommitPercent','PagesSec','PageReadsSec','PageWritesSec','CPU')) {
        if ($null -eq $s.$field -or $s.$field -isnot [ValueType] -or $s.$field -lt 0 -or [double]::IsNaN($s.$field) -or [double]::IsInfinity($s.$field)) { return "invalid-counter:$field" }
      }
      if ($s.CommitLimitMiB -le 0 -or $s.CommitPercent -gt 100 -or $s.CPU -gt 100 -or $s.CommittedMiB -gt $s.CommitLimitMiB) { return 'invalid-counter-range' }
    }
    return Get-BuildPressure $Samples
  }
  # Los umbrales son suelos críticos, no requisitos de RAM ociosa. El margen de compromiso
  # incluye el respaldo del archivo de paginación; las ráfagas y el crecimiento con margen no bloquean.
  $minimum = if ($Profile -eq 'light' -or $Mode -eq 'isolated' -or $Operation -eq 'isolated') {384} else {512}
  $latest = $Samples[-1]
  $check = if ($Mode -eq 'preflight') { $Samples } else { @($latest) }
  # Auditoría web ligera en ejecución (28/11/2026, a petición del usuario): el arranque de Vite y Chromium
  # lee DLL y módulos mapeados (11.203 páginas/s, 0 escrituras, 716 MiB) y Windows recompone la memoria
  # disponible recortando caché. Esas lecturas no son agotamiento: sin escrituras de página y con >= 512 MiB
  # no detienen por paginación ni por tendencia. Siguen deteniendo el suelo de 384 MiB, el compromiso
  # crítico, cualquier escritura de página, la RAM < 512 MiB, los contadores lentos y la CPU con presión.
  # El preflight y el perfil estándar no cambian.
  # Ampliado el 28/11/2026 (noche), a petición del usuario: también las escrituras moderadas con las que
  # Windows expulsa páginas de otras aplicaciones para hacer sitio (< 1.000/s), por encima del suelo.
  # Detienen el suelo de 384 MiB, el compromiso crítico, los contadores lentos, la CPU con presión y las
  # escrituras intensas sostenidas (>= 500/s en tres muestras seguidas, «thrashing»).
  $tolerable = { param($x) $Profile -eq 'light' -and $Mode -eq 'runtime' -and $x.PageWritesSec -lt 1000 -and $x.AvailableMiB -ge 384 }
  foreach ($s in $check) {
    foreach ($field in @('AvailableMiB','CommittedMiB','CommitLimitMiB','CommitPercent','PagesSec','PageReadsSec','PageWritesSec','CPU')) {
      if ($null -eq $s.$field -or $s.$field -isnot [ValueType] -or $s.$field -lt 0 -or [double]::IsNaN($s.$field) -or [double]::IsInfinity($s.$field)) { return "invalid-counter:$field" }
    }
    if ($s.CommitLimitMiB -le 0 -or $s.CommitPercent -gt 100 -or $s.CPU -gt 100 -or $s.CommittedMiB -gt $s.CommitLimitMiB) { return 'invalid-counter-range' }
    if ($s.AvailableMiB -lt $minimum) { return "ram-below-$minimum" }
    if ($s.CommitPercent -ge 95 -or ($s.CommitLimitMiB-$s.CommittedMiB) -lt 768) { return 'critical-commit-headroom' }
    if (($s.PagesSec -ge 10000 -or $s.PageReadsSec -ge 1500) -and -not (& $tolerable $s)) { return 'severe-paging' }
    if ($null -ne $s.CounterMs -and $s.CounterMs -gt 10000) { return 'system-counters-unresponsive' }
  }
  # Dos muestras consecutivas con paginación elevada.
  for ($i=1; $i -lt $Samples.Count; $i++) {
    $a=$Samples[$i-1]; $b=$Samples[$i]
    if (($a.PagesSec -ge 2000 -or $a.PageReadsSec -ge 300) -and ($b.PagesSec -ge 2000 -or $b.PageReadsSec -ge 300) -and -not ((& $tolerable $a) -and (& $tolerable $b))) { return 'sustained-paging' }
  }
  if ($Profile -eq 'light' -and $Mode -eq 'runtime' -and $Samples.Count -ge 3 -and @($Samples | Select-Object -Last 3 | Where-Object { $_.PageWritesSec -ge 500 }).Count -eq 3) { return 'sustained-page-writes' }
  if ($Samples.Count -ge 3 -and @($Samples | Select-Object -Last 3 | Where-Object { $_.CPU -ge 95 -and ($_.AvailableMiB -lt 768 -or $_.CommitPercent -ge 90) }).Count -eq 3) { return 'sustained-cpu-and-memory-pressure' }
  $reference = if ($null -ne $Baseline) { $Baseline } else { $Samples[0] }
  if ($Mode -eq 'preflight') { $trend = $Samples } else { $trend = @($latest) }
  foreach ($s in $trend) {
    if ($reference.AvailableMiB - $s.AvailableMiB -ge 512 -and $s.AvailableMiB -lt 768 -and -not (& $tolerable $s)) { return 'ram-exhaustion-trend' }
    if (($s.CommitPercent - $reference.CommitPercent -ge 5 -or $s.CommittedMiB - $reference.CommittedMiB -ge 512) -and ($s.CommitPercent -ge 90 -or ($s.CommitLimitMiB-$s.CommittedMiB) -lt 1536) -and -not ((& $tolerable $s) -and ($s.CommitLimitMiB-$s.CommittedMiB) -ge 1024)) { return 'commit-exhaustion-trend' }
    if ($null -ne $s.PageFileFreeMiB -and $s.PageFileFreeMiB -lt 256 -and $s.AvailableMiB -lt 768 -and $s.CommitPercent -ge 85) { return 'combined-pagefile-pressure' }
    if ($null -ne $s.OwnedWorkingSetMiB -and $null -ne $reference.OwnedWorkingSetMiB -and $s.OwnedWorkingSetMiB-$reference.OwnedWorkingSetMiB -ge 1024 -and $s.AvailableMiB -lt 768 -and -not (& $tolerable $s)) { return 'owned-memory-growth-under-pressure' }
  }
  return $null
}
