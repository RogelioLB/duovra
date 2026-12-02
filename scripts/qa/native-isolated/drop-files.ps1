# QA nativa 1.0.15: arrastre OLE real de archivos sobre la ventana principal de Duovra.
# Un formulario propio inicia DoDragDrop con una lista de archivos (CF_HDROP) y SendInput mueve el
# puntero hasta el centro de la ventana del proceso indicado y suelta. Así Duovra recibe el mismo
# evento que con el Explorador (WebView2 → Tauri DragDropEvent::Drop), sin atajos de IPC.
param(
  [Parameter(Mandatory)][int]$TargetPid,
  [Parameter(Mandatory)][string[]]$Paths
)
$ErrorActionPreference = 'Stop'
foreach ($p in $Paths) { if (-not [IO.Path]::IsPathRooted($p) -or -not (Test-Path -LiteralPath $p)) { throw "Ruta inválida: $p" } }

Add-Type -ReferencedAssemblies System.Windows.Forms, System.Drawing -TypeDefinition @'
using System;
using System.Collections.Specialized;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;

public static class DuovraDrop {
  [StructLayout(LayoutKind.Sequential)] struct RECT { public int L, T, R, B; }
  [StructLayout(LayoutKind.Sequential)] struct MOUSEINPUT { public int dx, dy; public uint data, flags, time; public IntPtr extra; }
  // x64: 4 (type) + 4 (alineación) + 32 (MOUSEINPUT, el mayor miembro de la unión) = 40 bytes.
  [StructLayout(LayoutKind.Sequential)] struct INPUT { public uint type; public MOUSEINPUT mi; }
  delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] static extern uint SendInput(uint n, INPUT[] i, int size);
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] static extern bool SetProcessDPIAware();

  static void Mouse(uint flags) {
    var i = new INPUT[] { new INPUT { type = 0, mi = new MOUSEINPUT { flags = flags } } };
    SendInput(1, i, Marshal.SizeOf(typeof(INPUT)));
  }

  static IntPtr Find(uint pid) {
    IntPtr best = IntPtr.Zero; long area = 0;
    EnumWindows((h, l) => {
      uint p; GetWindowThreadProcessId(h, out p);
      RECT r;
      if (p == pid && IsWindowVisible(h) && GetWindowRect(h, out r)) {
        long a = (long)(r.R - r.L) * (r.B - r.T);
        if (a > area) { area = a; best = h; }
      }
      return true;
    }, IntPtr.Zero);
    return best;
  }

  public static string Run(int pid, string[] paths) {
    SetProcessDPIAware();
    IntPtr target = Find((uint)pid);
    if (target == IntPtr.Zero) throw new Exception("Sin ventana visible para el proceso " + pid);
    RECT w; GetWindowRect(target, out w);
    int tx = (w.L + w.R) / 2, ty = (w.T + w.B) / 2;
    string outcome = "sin-resultado";
    var form = new Form { FormBorderStyle = FormBorderStyle.None, ShowInTaskbar = false, TopMost = true,
      StartPosition = FormStartPosition.Manual, Left = w.L + 4, Top = w.T + 4, Width = 48, Height = 48, Text = "duovra-qa-drop" };
    form.MouseDown += (s, e) => {
      var files = new StringCollection(); files.AddRange(paths);
      var data = new DataObject(); data.SetFileDropList(files);
      // El hilo mueve el puntero mientras DoDragDrop ejecuta su bucle modal en este hilo.
      var mover = new Thread(() => {
        Thread.Sleep(250);
        int sx = form.Left + 24, sy = form.Top + 24;
        for (int k = 1; k <= 30; k++) {
          SetCursorPos(sx + (tx - sx) * k / 30, sy + (ty - sy) * k / 30);
          Mouse(0x0001); // MOVE (relativo 0): genera WM_MOUSEMOVE para el bucle OLE
          Thread.Sleep(30);
        }
        Thread.Sleep(400);
        Mouse(0x0004); // LEFTUP
      });
      mover.Start();
      outcome = form.DoDragDrop(data, DragDropEffects.Copy | DragDropEffects.Link | DragDropEffects.Move).ToString();
      mover.Join();
      form.BeginInvoke(new Action(form.Close));
    };
    form.Shown += (s, e) => {
      SetForegroundWindow(form.Handle);
      var t = new System.Windows.Forms.Timer { Interval = 300 };
      t.Tick += (s2, e2) => { t.Stop(); SetCursorPos(form.Left + 24, form.Top + 24); Mouse(0x0002); };
      t.Start();
    };
    var guard = new System.Windows.Forms.Timer { Interval = 20000 };
    guard.Tick += (s, e) => { guard.Stop(); Mouse(0x0004); outcome = "tiempo-agotado"; form.Close(); };
    guard.Start();
    Application.Run(form);
    return outcome + " @" + tx + "," + ty;
  }
}
'@

# Windows PowerShell 5.1 ejecuta en STA, como exige OLE.
if ([Threading.Thread]::CurrentThread.GetApartmentState() -ne 'STA') { throw 'Se necesita un hilo STA (powershell.exe -STA)' }
Write-Output ([DuovraDrop]::Run($TargetPid, $Paths))
