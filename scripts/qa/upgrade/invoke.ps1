# QA de actualización: pulsa con UI Automation el primer botón visible de un proceso cuyo nombre
# empiece por alguno de los textos dados (JSON UTF-8 en base64). Devuelve JSON { invoked, name }.
param(
  [Parameter(Mandatory)][int]$TargetPid,
  [Parameter(Mandatory)][string]$PrefixesJson,
  [int]$TimeoutSeconds = 60
)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$Prefixes = [string[]]([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($PrefixesJson)) | ConvertFrom-Json)
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$deadline = (Get-Date).AddSeconds($TimeoutSeconds)
while ((Get-Date) -lt $deadline) {
  $cond = New-Object Windows.Automation.PropertyCondition ([Windows.Automation.AutomationElement]::ProcessIdProperty), $TargetPid
  foreach ($w in [Windows.Automation.AutomationElement]::RootElement.FindAll([Windows.Automation.TreeScope]::Children, $cond)) {
    try { $all = $w.FindAll([Windows.Automation.TreeScope]::Descendants, [Windows.Automation.Condition]::TrueCondition) } catch { continue }
    foreach ($e in $all) {
      try { $name = $e.Current.Name } catch { continue }
      if (-not $name) { continue }
      foreach ($p in $Prefixes) {
        if ($name.StartsWith($p)) {
          try {
            $e.GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke()
            [pscustomobject]@{ invoked = $true; name = $name } | ConvertTo-Json -Compress
            exit 0
          } catch {}
        }
      }
    }
  }
  Start-Sleep -Seconds 2
}
[pscustomobject]@{ invoked = $false; name = $null } | ConvertTo-Json -Compress
