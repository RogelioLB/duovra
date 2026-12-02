# QA de actualización: diagnóstico. Vuelca los nombres accesibles (UI Automation) de las ventanas de un
# proceso y guarda una captura de la pantalla. Solo lee; no pulsa nada.
param(
  [Parameter(Mandatory)][int]$TargetPid,
  [Parameter(Mandatory)][string]$OutPrefix
)
$ErrorActionPreference = 'Continue'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, System.Windows.Forms, System.Drawing
$names = New-Object System.Collections.Generic.List[string]
$cond = New-Object Windows.Automation.PropertyCondition ([Windows.Automation.AutomationElement]::ProcessIdProperty), $TargetPid
foreach ($w in [Windows.Automation.AutomationElement]::RootElement.FindAll([Windows.Automation.TreeScope]::Children, $cond)) {
  $names.Add("[ventana] " + $w.Current.Name)
  try { $all = $w.FindAll([Windows.Automation.TreeScope]::Descendants, [Windows.Automation.Condition]::TrueCondition) } catch { continue }
  foreach ($e in $all) {
    try { $n = $e.Current.Name; $t = $e.Current.ControlType.ProgrammaticName } catch { continue }
    if ($n) { $names.Add("$t · $n") }
  }
}
[IO.File]::WriteAllLines("$OutPrefix-uia.txt", $names, [Text.Encoding]::UTF8)
$b = [Windows.Forms.Screen]::PrimaryScreen.Bounds
$i = New-Object Drawing.Bitmap $b.Width, $b.Height
[Drawing.Graphics]::FromImage($i).CopyFromScreen($b.Location, [Drawing.Point]::Empty, $b.Size)
$i.Save("$OutPrefix.png")
