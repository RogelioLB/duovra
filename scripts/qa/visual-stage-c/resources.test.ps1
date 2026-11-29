$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot 'resources.ps1')
function Sample($ram=2400,$commit=9000,$pct=50,$pages=100,$reads=10,$cpu=20) {
  [pscustomobject]@{AvailableMiB=$ram;CommittedMiB=$commit;CommitLimitMiB=18000;CommitPercent=$pct;PagesSec=$pages;PageReadsSec=$reads;PageWritesSec=0;CPU=$cpu}
}
$count=0
function Check($name,$actual,$expected) {
  if ($actual -ne $expected) { throw "$name expected '$expected' got '$actual'" }
  Write-Output "PASS $name"
}
$b=Sample
Check stable (Get-StagePressure @($b,(Sample 2300)) preflight) $null
Check startup-ram-adaptive (Get-StagePressure @((Sample 900)) preflight) $null
Check light-ram (Get-StagePressure @((Sample 500)) preflight $null light) $null
Check light-pass (Get-StagePressure @((Sample 1024)) preflight $null light) $null
Check runtime-ram (Get-StagePressure @((Sample 511)) runtime $b) 'ram-below-512'
Check isolated-ram (Get-StagePressure @((Sample 400)) isolated) $null
Check isolated-critical (Get-StagePressure @((Sample 383)) isolated) 'ram-below-384'
Check startup-commit (Get-StagePressure @((Sample 2400 17100 95)) preflight) 'critical-commit-headroom'
Check runtime-commit-with-margin (Get-StagePressure @((Sample 2400 9600 53)) runtime $b) $null
Check startup-paging (Get-StagePressure @((Sample 2400 9000 50 10000)) preflight) 'severe-paging'
Check runtime-paging (Get-StagePressure @($b,(Sample 2400 9000 50 3000),(Sample 2400 9000 50 2500)) runtime $b) 'sustained-paging'
Check runtime-reads (Get-StagePressure @((Sample 2400 9000 50 200 1500)) runtime $b) 'severe-paging'
Check runtime-drop-with-margin (Get-StagePressure @((Sample 1800)) runtime $b) $null
Check runtime-drop-critical (Get-StagePressure @((Sample 700)) runtime $b) 'ram-exhaustion-trend'
# Auditoría web ligera: lecturas de arranque sin escrituras con >= 512 MiB no detienen; todo lo demás sí.
function W($ram,$pages,$reads,$writes,$pct=86) { [pscustomobject]@{AvailableMiB=$ram;CommittedMiB=16800;CommitLimitMiB=19518;CommitPercent=$pct;PagesSec=$pages;PageReadsSec=$reads;PageWritesSec=$writes;CPU=60} }
$wb=W 1150 0 0 0
Check light-startup-reads-real (Get-StagePressure @($wb,(W 987 5574 1238 0),(W 716 11203 882 0)) runtime $wb light) $null
Check light-reads-moderate-writes (Get-StagePressure @($wb,(W 716 11203 882 40)) runtime $wb light) $null
Check light-real-adaptation-640 (Get-StagePressure @($wb,(W 709 301 78 0),(W 640 15588 392 49 90)) runtime $wb light) $null
Check light-reads-heavy-writes (Get-StagePressure @($wb,(W 716 11203 882 1200)) runtime $wb light) 'severe-paging'
Check light-reads-above-floor (Get-StagePressure @($wb,(W 500 11203 882 0)) runtime $wb light) $null
Check light-thrashing (Get-StagePressure @((W 700 3000 400 600),(W 690 3000 400 700),(W 680 3000 400 650)) runtime $wb light) 'sustained-page-writes'
Check light-short-writes-burst (Get-StagePressure @((W 700 3000 400 0),(W 690 3000 400 700),(W 680 3000 400 650)) runtime $wb light) $null
Check light-trend-above-floor (Get-StagePressure @((W 450 100 10 50)) runtime $wb light) $null
Check light-commit-trend-real (Get-StagePressure @((W 794 31393 231 119 91)) runtime ([pscustomobject]@{AvailableMiB=1070;CommittedMiB=16704;CommitLimitMiB=19518;CommitPercent=85;PagesSec=0;PageReadsSec=0;PageWritesSec=0;CPU=10}) light) $null
Check light-commit-trend-tight (Get-StagePressure @([pscustomobject]@{AvailableMiB=800;CommittedMiB=18600;CommitLimitMiB=19518;CommitPercent=94;PagesSec=0;PageReadsSec=0;PageWritesSec=0;CPU=50}) runtime ([pscustomobject]@{AvailableMiB=1070;CommittedMiB=16704;CommitLimitMiB=19518;CommitPercent=85;PagesSec=0;PageReadsSec=0;PageWritesSec=0;CPU=10}) light) 'commit-exhaustion-trend'
Check light-floor (Get-StagePressure @((W 383 0 0 0)) runtime $wb light) 'ram-below-384'
Check light-owned-growth-above-floor (Get-StagePressure @([pscustomobject]@{AvailableMiB=600;CommittedMiB=16800;CommitLimitMiB=19518;CommitPercent=86;PagesSec=0;PageReadsSec=0;PageWritesSec=0;CPU=50;OwnedWorkingSetMiB=1500}) runtime ([pscustomobject]@{AvailableMiB=1150;CommittedMiB=16000;CommitLimitMiB=19518;CommitPercent=82;PagesSec=0;PageReadsSec=0;PageWritesSec=0;CPU=10;OwnedWorkingSetMiB=150}) light) $null
Check light-commit (Get-StagePressure @((W 900 0 0 0 96)) runtime $wb light) 'critical-commit-headroom'
Check light-preflight-strict (Get-StagePressure @((W 1500 11203 882 0)) preflight $null light) 'severe-paging'
Check standard-runtime-strict (Get-StagePressure @($wb,(W 1100 11203 882 0)) runtime $wb) 'severe-paging'
Check cpu-with-margin (Get-StagePressure @((Sample 2400 9000 50 100 10 60)) preflight) $null
Check missing (Get-StagePressure @([pscustomobject]@{AvailableMiB=3000}) preflight) 'invalid-counter:CommittedMiB'

# DUO-AUD-0090: perfil build. Trayectoria real de la sesión 20261127-230120 (tsc && vite build),
# en el formato del monitor: disponible, comprometida, % y páginas/s de cada muestra.
function Real($ram,$commit,$pct,$pages,$reads) { [pscustomobject]@{AvailableMiB=$ram;CommittedMiB=$commit;CommitLimitMiB=19518;CommitPercent=$pct;PagesSec=$pages;PageReadsSec=$reads;PageWritesSec=0;CPU=44} }
$real=@((Real 2590 12104 62 0 0),(Real 2512 12239 62 15 3),(Real 2384 12358 63 1913 279),(Real 2317 12370 63 2735 271),(Real 2090 12726 65 152 22))
Check build-legit-real (Get-StagePressure $real build) $null
Check build-legit-window (Get-StagePressure @($real | Select-Object -Last 4) build) $null
# Run también admite crecimiento si hay margen, pero interrumpe ante presión conjunta.
Check run-adaptive-commit (Get-StagePressure @($real[-1]) runtime $real[0]) $null
Check run-adaptive-drop (Get-StagePressure @((Real 2000 12200 62 0 0)) runtime $real[0]) $null
Check run-adaptive-cpu (Get-StagePressure @((Sample 700 9000 50 100 10 96),(Sample 700 9000 50 100 10 97),(Sample 700 9000 50 100 10 99)) runtime (Sample)) 'sustained-cpu-and-memory-pressure'
# Compilación pesada pero sana: CPU saturada y gran crecimiento de compromiso con margen.
Check build-cpu-ok (Get-StagePressure @((Real 1800 14500 74 400 40),(Real 1700 14800 76 500 60),(Real 1650 15000 77 300 30)) build) $null
# Agotamiento real: cada condición absoluta interrumpe.
Check build-ram-floor (Get-StagePressure @((Real 383 15000 77 0 0)) build) 'build-ram-below-384'
Check build-low-ram (Get-StagePressure @((Real 600 15000 77 0 0)) preflight $null standard build) $null
Check build-commit-90 (Get-StagePressure @((Real 697 17500 90 219 11),(Real 623 17609 90 0 0)) build) $null
Check build-headroom (Get-StagePressure @([pscustomobject]@{AvailableMiB=2000;CommittedMiB=17700;CommitLimitMiB=18400;CommitPercent=96;PagesSec=0;PageReadsSec=0;PageWritesSec=0;CPU=50}) build) 'build-critical-commit-headroom'
Check build-sustained-commit (Get-StagePressure @((Real 700 18100 93 0 0),(Real 650 18200 93 0 0),(Real 620 18300 94 0 0)) build) 'build-sustained-commit-pressure'
Check build-severe (Get-StagePressure @((Real 700 13000 66 10000 50)) build) 'severe-paging'
Check build-severe-reads (Get-StagePressure @((Real 700 13000 66 100 1500)) build) 'severe-paging'
$severeCommit=Real 1000 9500 86 10000 50
$severeCommit.CommitLimitMiB=11000
Check build-severe-commit-margin (Get-StagePressure @($severeCommit) build) 'severe-paging'
$linkReads=@((Real 1112 16353 83 1306 3),(Real 818 17425 89 2404 407),(Real 798 17461 89 11796 801))
$linkReads[-1].PageWritesSec=15
Check build-link-observed-burst (Get-StagePressure $linkReads build) $null
Check build-sustained-severe-pages (Get-StagePressure @($linkReads[-1],$linkReads[-1],$linkReads[-1]) build) 'build-sustained-paging'
Check build-isolated-file-reads (Get-StagePressure @((Real 1607 15531 79 0 0),(Real 1283 15873 81 0 0),(Real 1183 16047 82 0 0),(Real 1222 16417 84 6215 3927)) build) $null
Check build-severe-sustained-reads (Get-StagePressure @((Real 1222 16417 84 6215 3927),(Real 1222 16417 84 6215 3927),(Real 1222 16417 84 6215 3927)) build) 'build-sustained-paging'
Check build-sustained-moderate-reads (Get-StagePressure @((Real 2000 13000 66 2500 50),(Real 1990 13000 66 3000 50),(Real 1980 13000 66 2100 50)) build) $null
$rustReads=@((Real 1135 15659 80 2723 490),(Real 1012 16448 84 2804 189),(Real 825 16611 85 5423 370))
Check build-rust-observed-reads (Get-StagePressure $rustReads build) $null
foreach ($s in $rustReads) { $s.PageWritesSec=250 }
Check build-sustained-writes (Get-StagePressure $rustReads build) 'build-sustained-paging'
Check build-sustained-low-ram (Get-StagePressure @((Real 700 15000 77 2500 50),(Real 650 15100 77 3000 50),(Real 600 15200 78 2100 50)) build) 'build-sustained-paging'
Check build-sustained-low-commit-margin (Get-StagePressure @((Real 1000 18200 93 2500 50),(Real 1000 18200 93 2500 50),(Real 1000 18200 93 2500 50)) build) 'build-sustained-paging'
Check build-two-bursts-ok (Get-StagePressure @((Real 2000 13000 66 2500 50),(Real 1990 13000 66 3000 50),(Real 1980 13000 66 100 5)) build) $null
Check build-trend (Get-StagePressure @((Real 1700 13000 66 0 0),(Real 1400 13300 68 0 0),(Real 1100 13600 70 0 0),(Real 750 13900 71 0 0)) build) 'build-ram-exhaustion-trend'
Check build-trend-ok (Get-StagePressure @((Real 2600 13000 66 0 0),(Real 2400 13300 68 0 0),(Real 2200 13600 70 0 0),(Real 2000 13900 71 0 0)) build) $null
Check build-invalid (Get-StagePressure @([pscustomobject]@{AvailableMiB=3000}) build) 'invalid-counter:CommittedMiB'
Check build-invalid-range (Get-StagePressure @([pscustomobject]@{AvailableMiB=3000;CommittedMiB=20000;CommitLimitMiB=19518;CommitPercent=60;PagesSec=0;PageReadsSec=0;PageWritesSec=0;CPU=10}) build) 'invalid-counter-range'
$paged=Sample 700 15800 88
$paged | Add-Member NoteProperty PageFileFreeMiB 128
Check pagefile-pressure (Get-StagePressure @($paged) runtime $paged) 'combined-pagefile-pressure'
$unresponsive=Sample
$unresponsive | Add-Member NoteProperty CounterMs 11000
Check responsiveness (Get-StagePressure @($unresponsive) runtime $b) 'system-counters-unresponsive'
$baseOwned=Sample 700
$baseOwned | Add-Member NoteProperty OwnedWorkingSetMiB 50
$growing=Sample 700
$growing | Add-Member NoteProperty OwnedWorkingSetMiB 1100
Check own-growth (Get-StagePressure @($growing) runtime $baseOwned) 'owned-memory-growth-under-pressure'
# 28/11/2026, sesión preflight-20261128-102825-913: arranque de la CLI de Tauri, sin escrituras ni presión.
$tauriStart=@((Real 1617 13560 69 23369 580),(Real 1533 13711 70 22711 1294),(Real 1397 13851 70 40643 327))
Check build-tauri-start-mapped-reads (Get-StagePressure $tauriStart build) $null
$tauriWrites=@($tauriStart | ForEach-Object { $x=$_.PSObject.Copy(); $x.PageWritesSec=400; $x })
Check build-tauri-start-with-writes (Get-StagePressure $tauriWrites build) 'severe-paging'
# Sin escrituras y con >= 768 MiB, Pages/s alto es E/S de archivos mapeados (cambio del relevo posterior).
Check build-high-pages-mapped-reads-near-1GiB (Get-StagePressure @((Real 1000 13560 69 23369 580),(Real 990 13711 70 22711 900),(Real 980 13851 70 40643 327)) build) $null
# Sesiones reales preflight-20261128-113457-944 y -114408-775: rustc leyendo rlibs, 0 escrituras.
Check build-rustc-rlib-reads-real (Get-StagePressure @((Real 1092 15269 78 8582 1474),(Real 884 15441 79 51190 2377),(Real 852 16162 82 55103 1188),(Real 816 16314 83 47435 563)) build) $null
Check build-rustc-rlib-reads-real-2 (Get-StagePressure @((Real 1229 15401 78 0 0),(Real 936 16525 84 16731 1223),(Real 860 16691 85 14228 982),(Real 815 16785 85 15051 1082)) build) $null
# Las mismas lecturas con escrituras sostenidas o con la RAM por debajo de 768 MiB siguen deteniendo.
$rlibWrites=@((Real 884 15441 79 51190 1188),(Real 852 16162 82 55103 1188),(Real 816 16314 83 47435 563) | ForEach-Object { $_.PageWritesSec=250; $_ })
Check build-rustc-reads-with-writes (Get-StagePressure $rlibWrites build) 'severe-paging'
Check build-high-pages-below-768 (Get-StagePressure @((Real 760 16314 83 23369 580),(Real 740 16314 83 22711 900),(Real 720 16314 83 40643 327)) build) 'severe-paging'
# 28/11/2026, sesión preflight-20261128-103309-983: arranque de tsc con margen comprometido amplio.
Check build-tsc-start-real (Get-StagePressure @((Real 2010 13510 69 20 10),(Real 1993 13526 69 23 19),(Real 1823 13702 70 66 66),(Real 982 14532 74 9324 423)) build) $null
