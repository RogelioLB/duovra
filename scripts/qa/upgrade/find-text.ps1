# QA de actualización (1.0.15): busca textos en la ventana de un proceso con UI Automation de Windows.
# WebView2 publica el árbol accesible del documento, así que se ve lo que la interfaz muestra sin CDP
# (los builds de producción no lo admiten). Devuelve JSON { found: [...], missing: [...], title }.
param(
  [Parameter(Mandatory)][int]$TargetPid,
  [Parameter(Mandatory)][string[]]$Texts,
  [int]$TimeoutSeconds = 60
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$deadline = (Get-Date).AddSeconds($TimeoutSeconds)
$found = @{}
$title = ''
while ((Get-Date) -lt $deadline -and $found.Count -lt $Texts.Count) {
  $cond = New-Object Windows.Automation.PropertyCondition ([Windows.Automation.AutomationElement]::ProcessIdProperty), $TargetPid
  $windows = [Windows.Automation.AutomationElement]::RootElement.FindAll([Windows.Automation.TreeScope]::Children, $cond)
  foreach ($w in $windows) {
    if (-not $title) { $title = $w.Current.Name }
    try { $all = $w.FindAll([Windows.Automation.TreeScope]::Descendants, [Windows.Automation.Condition]::TrueCondition) } catch { continue }
    foreach ($e in $all) {
      try { $name = $e.Current.Name } catch { continue }
      if (-not $name) { continue }
      foreach ($t in $Texts) { if (-not $found.ContainsKey($t) -and $name.Contains($t)) { $found[$t] = $name.Substring(0, [Math]::Min(160, $name.Length)) } }
    }
  }
  if ($found.Count -lt $Texts.Count) { Start-Sleep -Seconds 2 }
}
[pscustomobject]@{
  title = $title
  found = @($Texts | Where-Object { $found.ContainsKey($_) })
  missing = @($Texts | Where-Object { -not $found.ContainsKey($_) })
} | ConvertTo-Json -Compress
