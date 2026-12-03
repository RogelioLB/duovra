# QA nativa 1.0.16: escalado REAL del monitor de Windows (no emulación de viewport ni zoom de WebView2).
# Usa DisplayConfigGetDeviceInfo/DisplayConfigSetDeviceInfo con los tipos de escala por monitor
# (-3/-4), la misma vía que Configuración → Pantalla → Escala: el cambio llega a las ventanas como
# WM_DPICHANGED sin cerrar sesión. Solo en runners desechables: modifica la pantalla de la sesión.
#   -Action Get                   estado: resolución, escala actual, recomendada y escalas admitidas
#   -Action Max                   fija la mayor resolución que ofrece el adaptador (para admitir 200 %)
#   -Action Set -Scale 150        fija la escala si el monitor la admite
#   -Action Resolution -Width W -Height H
# Salida: una línea JSON.
param(
  [ValidateSet('Get','Max','Set','Resolution')][string]$Action = 'Get',
  [int]$Scale = 100,
  [int]$Width = 0,
  [int]$Height = 0
)
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true' -and $env:DUOVRA_DISPLAY_QA_SANDBOX -ne '1') {
  throw 'display-scale.ps1 cambia la pantalla de la sesión: solo en un runner o una máquina desechable.'
}
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class DuovraDisplay {
  [StructLayout(LayoutKind.Sequential)] public struct LUID { public uint Low; public int High; }
  [StructLayout(LayoutKind.Sequential)] public struct HDR { public int type; public int size; public LUID adapterId; public uint id; }
  [StructLayout(LayoutKind.Sequential)] public struct GETDPI { public HDR h; public int minRel; public int curRel; public int maxRel; }
  [StructLayout(LayoutKind.Sequential)] public struct SETDPI { public HDR h; public int rel; }
  [StructLayout(LayoutKind.Sequential)] public struct SRC { public LUID adapterId; public uint id; public uint modeIdx; public uint flags; }
  [StructLayout(LayoutKind.Sequential)] public struct TGT { public LUID adapterId; public uint id; public uint modeIdx; public int tech; public int rot; public int scaling; public uint rn; public uint rd; public int scan; public int avail; public uint flags; }
  [StructLayout(LayoutKind.Sequential)] public struct PATH { public SRC src; public TGT tgt; public uint flags; }
  [StructLayout(LayoutKind.Sequential, Size = 64)] public struct MODE { public int type; public uint id; public LUID adapterId; }
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] public struct DEVMODE {
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string dmDeviceName;
    public short dmSpecVersion, dmDriverVersion, dmSize, dmDriverExtra; public int dmFields;
    public int dmPositionX, dmPositionY, dmDisplayOrientation, dmDisplayFixedOutput;
    public short dmColor, dmDuplex, dmYResolution, dmTTOption, dmCollate;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string dmFormName;
    public short dmLogPixels; public int dmBitsPerPel, dmPelsWidth, dmPelsHeight, dmDisplayFlags, dmDisplayFrequency;
    public int dmICMMethod, dmICMIntent, dmMediaType, dmDitherType, dmReserved1, dmReserved2, dmPanningWidth, dmPanningHeight;
  }
  [DllImport("user32.dll")] public static extern int GetDisplayConfigBufferSizes(uint flags, out uint paths, out uint modes);
  [DllImport("user32.dll")] public static extern int QueryDisplayConfig(uint flags, ref uint np, [Out] PATH[] p, ref uint nm, [Out] MODE[] m, IntPtr topo);
  [DllImport("user32.dll")] public static extern int DisplayConfigGetDeviceInfo(ref GETDPI r);
  [DllImport("user32.dll")] public static extern int DisplayConfigSetDeviceInfo(ref SETDPI r);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern bool EnumDisplaySettings(string dev, int mode, ref DEVMODE dm);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int ChangeDisplaySettingsEx(string dev, ref DEVMODE dm, IntPtr hwnd, uint flags, IntPtr param);
  [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr v);
  public static readonly int[] Scales = { 100, 125, 150, 175, 200, 225, 250, 300, 350, 400, 450, 500 };
  static PATH Primary() {
    uint np, nm; int e = GetDisplayConfigBufferSizes(2, out np, out nm); if (e != 0) throw new Exception("GetDisplayConfigBufferSizes " + e);
    var p = new PATH[np]; var m = new MODE[nm]; e = QueryDisplayConfig(2, ref np, p, ref nm, m, IntPtr.Zero);
    if (e != 0 || np == 0) throw new Exception("QueryDisplayConfig " + e); return p[0];
  }
  public static int[] Dpi() {
    var src = Primary().src; var r = new GETDPI(); r.h.type = -3; r.h.size = Marshal.SizeOf(typeof(GETDPI)); r.h.adapterId = src.adapterId; r.h.id = src.id;
    int e = DisplayConfigGetDeviceInfo(ref r); if (e != 0) throw new Exception("DisplayConfigGetDeviceInfo " + e);
    int rec = -r.minRel; return new[] { rec, r.curRel, r.maxRel };
  }
  public static int SetScale(int scale) {
    int idx = Array.IndexOf(Scales, scale); if (idx < 0) throw new Exception("escala no válida");
    var d = Dpi(); int rel = idx - d[0]; if (rel > d[2]) return 1;
    var src = Primary().src; var r = new SETDPI(); r.h.type = -4; r.h.size = Marshal.SizeOf(typeof(SETDPI)); r.h.adapterId = src.adapterId; r.h.id = src.id; r.rel = rel;
    return DisplayConfigSetDeviceInfo(ref r);
  }
  public static DEVMODE Current() { var dm = new DEVMODE(); dm.dmSize = (short)Marshal.SizeOf(typeof(DEVMODE)); EnumDisplaySettings(null, -1, ref dm); return dm; }
  public static string Modes() {
    var sb = new System.Text.StringBuilder(); var dm = new DEVMODE(); dm.dmSize = (short)Marshal.SizeOf(typeof(DEVMODE));
    for (int i = 0; EnumDisplaySettings(null, i, ref dm); i++) { if (dm.dmBitsPerPel >= 32) sb.Append(dm.dmPelsWidth).Append('x').Append(dm.dmPelsHeight).Append(';'); }
    return sb.ToString();
  }
  public static int Resolution(int w, int h) {
    var dm = Current(); dm.dmPelsWidth = w; dm.dmPelsHeight = h; dm.dmFields = 0x80000 | 0x100000; // DM_PELSWIDTH | DM_PELSHEIGHT
    return ChangeDisplaySettingsEx(null, ref dm, IntPtr.Zero, 0, IntPtr.Zero);
  }
}
'@
# Per-monitor v2: la resolución y los rectángulos se leen en píxeles físicos.
[void][DuovraDisplay]::SetProcessDpiAwarenessContext([IntPtr]-4)
function State {
  $d = [DuovraDisplay]::Dpi(); $cur = [DuovraDisplay]::Current(); $scales = [DuovraDisplay]::Scales
  $max = [Math]::Min($scales.Length - 1, $d[0] + $d[2])
  [ordered]@{
    width = $cur.dmPelsWidth; height = $cur.dmPelsHeight
    recommended = $scales[$d[0]]; current = $scales[$d[0] + $d[1]]
    available = @($scales[0..$max])
  }
}
switch ($Action) {
  'Get' { $s = State; $s.modes = @(([DuovraDisplay]::Modes() -split ';' | Where-Object { $_ } | Select-Object -Unique)); $s | ConvertTo-Json -Compress }
  'Max' {
    $best = [DuovraDisplay]::Modes() -split ';' | Where-Object { $_ } | Select-Object -Unique |
      ForEach-Object { $w, $h = $_ -split 'x'; [pscustomobject]@{ w = [int]$w; h = [int]$h; a = [int]$w * [int]$h } } |
      Sort-Object a -Descending | Select-Object -First 1
    $code = if ($best) { [DuovraDisplay]::Resolution($best.w, $best.h) } else { -100 }
    Start-Sleep -Seconds 2
    $s = State; $s.changeCode = $code; $s | ConvertTo-Json -Compress
  }
  'Resolution' { $code = [DuovraDisplay]::Resolution($Width, $Height); Start-Sleep -Seconds 2; $s = State; $s.changeCode = $code; $s | ConvertTo-Json -Compress }
  'Set' {
    $code = [DuovraDisplay]::SetScale($Scale)
    $s = State
    for ($i = 0; $i -lt 20 -and $s.current -ne $Scale -and $code -eq 0; $i++) { Start-Sleep -Milliseconds 250; $s = State }
    $s.requested = $Scale; $s.setCode = $code; $s.applied = ($s.current -eq $Scale); $s | ConvertTo-Json -Compress
  }
}
