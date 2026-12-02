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
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices; using System.Threading;
public static class DuovraClick {
  [DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] static extern void mouse_event(uint f, uint x, uint y, uint d, UIntPtr e);
  [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
  public static void At(int x, int y) { SetProcessDPIAware(); SetCursorPos(x, y); Thread.Sleep(80); mouse_event(2, 0, 0, 0, UIntPtr.Zero); Thread.Sleep(60); mouse_event(4, 0, 0, 0, UIntPtr.Zero); }
}
'@
$deadline = (Get-Date).AddSeconds($TimeoutSeconds)
$errors = @()
while ((Get-Date) -lt $deadline) {
  $cond = New-Object Windows.Automation.PropertyCondition ([Windows.Automation.AutomationElement]::ProcessIdProperty), $TargetPid
  foreach ($w in [Windows.Automation.AutomationElement]::RootElement.FindAll([Windows.Automation.TreeScope]::Children, $cond)) {
    try { $all = $w.FindAll([Windows.Automation.TreeScope]::Descendants, [Windows.Automation.Condition]::TrueCondition) } catch { continue }
    foreach ($e in $all) {
      try { $name = $e.Current.Name } catch { continue }
      if (-not $name) { continue }
      foreach ($p in $Prefixes) {
        # Comparación ordinal: la cultural de .NET Framework puede no casar textos con «·» o tildes.
        if ($name.StartsWith($p, [StringComparison]::Ordinal)) {
          try { $e.GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke(); $how = 'invoke' }
          catch {
            $errors += "invoke: $($_.Exception.Message)"
            # Clic real en el centro del elemento visible (el texto de un botón de WebView2 no expone Invoke).
            $r = $e.Current.BoundingRectangle
            if ($r.IsEmpty -or $r.Width -lt 2 -or $r.Height -lt 2) { continue }
            [DuovraClick]::At([int]($r.X + $r.Width / 2), [int]($r.Y + $r.Height / 2)); $how = 'click'
          }
          [pscustomobject]@{ invoked = $true; name = $name; how = $how } | ConvertTo-Json -Compress
          exit 0
        }
      }
    }
  }
  Start-Sleep -Seconds 2
}
[pscustomobject]@{ invoked = $false; name = $null; errors = @($errors | Select-Object -Unique) } | ConvertTo-Json -Compress
