// Ruta absoluta del tar del sistema (bsdtar de Windows) para empaquetar y extraer ZIP.
//
// En una sesión de Git Bash, `tar.exe` del PATH puede ser GNU tar, que interpreta `C:\…` como un
// host remoto y no crea ZIP (`-a`). Resolverlo por el directorio de Windows evita depender del
// orden del PATH entre Git Bash, PowerShell y CI.
import { existsSync } from 'node:fs';
import { win32 } from 'node:path';

export function systemTar(env = process.env, exists = existsSync) {
  const windows = env.SystemRoot || env.SYSTEMROOT || env.windir || env.WINDIR;
  if (!windows) throw new Error('No se pudo localizar el directorio de Windows para usar su tar.exe');
  const tar = win32.join(windows, 'System32', 'tar.exe');
  if (!exists(tar)) throw new Error(`No se encontró el tar.exe del sistema en ${tar}`);
  return tar;
}
