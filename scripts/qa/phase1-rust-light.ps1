 $ErrorActionPreference = 'Stop'
 Set-Location (Join-Path $PSScriptRoot '../..')
 function Extract-Function($lines, $name, $indent) {
     $prefix = ' ' * $indent
     $starts = @(for ($i=0; $i -lt $lines.Count; $i++) { if ($lines[$i] -match ('^'+$prefix+'(?:pub(?:\(crate\))? )?fn '+[regex]::Escape($name)+'\(')) { $i } })
     if ($starts.Count -ne 1) { throw "Ambiguous function: $name" }
     $start = $starts[0]
     for ($i=$start+1; $i -lt $lines.Count; $i++) {
         if ($lines[$i] -ceq ($prefix+'}')) { return ($lines[$start..$i] -join "`n") }
         if ($lines[$i] -match ('^'+$prefix+'(?:pub(?:\(crate\))? )?fn ')) { throw "Missing closing delimiter: $name" }
     }
     throw "Missing function boundary: $name"
 }
 # Rust source convention: function closing brace at declaration indentation.
 # Reject ambiguous/missing boundaries rather than guessing or adding braces.
 $sample = @('    fn first() {','        if true {','        }','    }','    fn second() {','    }')
 if ((Extract-Function $sample 'first' 4) -cne ($sample[0..3] -join "`n")) { throw 'Extractor regression: nested/extra delimiter' }
 $rejected=$false
 try { Extract-Function @('    fn broken() {','    fn second() {','    }') 'broken' 4 | Out-Null } catch { $rejected=$true }
 if (!$rejected) { throw 'Extractor regression: missing delimiter accepted' }
 $a=Get-Content src-tauri/src/agents/mod.rs -Encoding UTF8
 $n=Get-Content src-tauri/src/notify.rs -Encoding UTF8
 $parts=@(Extract-Function $a 'credential_word' 0; Extract-Function $a 'credential_field' 0; Extract-Function $a 'credential_value_end' 0; Extract-Function $a 'redact_secrets' 0)
 $parts+=@($n | Where-Object {$_ -match '^const MAX_REMEMBERED:'})
 $parts+=@(Extract-Function $n 'compose_in' 0; Extract-Function $n 'first_delivery' 0)
 foreach($name in @('avisos_sin_contenido_privado','avisos_en_ingles','cada_aviso_se_muestra_una_sola_vez_y_la_memoria_tiene_limite')) { $parts+=@('#[test]',(Extract-Function $n $name 4)) }
 # Existing diagnostic test also calls provider_diagnostic; exercise its pure redactor portion only.
 $test=Extract-Function $a 'diagnosticos_redactan_valores_contextuales_y_multilinea' 4
 $cut=$test.IndexOf('        let d = provider_diagnostic(')
 if($cut -lt 0){throw 'Diagnostic test boundary changed'}
 $parts+=@('#[test]',($test.Substring(0,$cut)+'    }'))
 $out='output/qa/phase1-rust-light'; New-Item -ItemType Directory -Force $out | Out-Null
 $stamp=Get-Date -Format 'yyyyMMdd-HHmmss-fff'
 $source=Join-Path (Get-Location) "$out/check-$stamp.rs"
 [IO.File]::WriteAllText($source,($parts -join "`n`n"),(New-Object Text.UTF8Encoding($false)))
 . (Join-Path $PSScriptRoot 'visual-stage-c/resources.ps1')
 $resource=Get-StageSample
 Write-Output "RAM MiB: $($resource.AvailableMiB); extractor regressions 2/2"
 $reason=Get-StagePressure @($resource) isolated
 if($reason){Write-Warning $reason;exit 2}
 $rust="$env:USERPROFILE/.rustup/toolchains/stable-x86_64-pc-windows-gnu/bin/rustc.exe"
 $binary=Join-Path (Get-Location) "$out/check-$stamp.exe"
 # Metadata-only compilation checks syntax and types before linking.
 & $rust --crate-name phase1_light --edition=2021 --test --emit=metadata $source -o "$binary.rmeta" 2>&1 | Tee-Object "$out/metadata-$stamp.txt"
 if($LASTEXITCODE -ne 0){exit $LASTEXITCODE}
 $reason=Get-StagePressure @($resource,(Get-StageSample)) isolated $resource
 if($reason){Write-Warning $reason;exit 2}
 try {
     $oldPreference=$ErrorActionPreference
     try {
         $ErrorActionPreference='Continue'
         & $rust --crate-name phase1_light --edition=2021 --test $source -C debuginfo=0 -C linker=C:/mingw64/bin/gcc.exe -o $binary 2>&1 | ForEach-Object { "$_" } | Tee-Object "$out/compile-$stamp.txt"
         $compileExit=$LASTEXITCODE
     } finally { $ErrorActionPreference=$oldPreference }
     Add-Content "$out/compile-$stamp.txt" "exit=$compileExit"
     if($compileExit -ne 0){exit $compileExit}
     & $binary | Tee-Object "$out/results-$stamp.txt"
     exit $LASTEXITCODE
 } finally { if(Test-Path -LiteralPath $binary){Remove-Item -LiteralPath $binary} }
