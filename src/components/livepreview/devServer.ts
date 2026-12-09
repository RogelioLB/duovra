/** Servidor de desarrollo del espacio (1.0.22): scripts de `package.json` y puertos a comprobar. */

export interface DevScript { name: string; command: string }

const PREFERRED = ['dev', 'start', 'preview'] as const;

/** Scripts `dev`, `start` y `preview` (en ese orden) de un `package.json`; [] si no es JSON válido. */
export function devScripts(packageJson: string): DevScript[] {
  try {
    const parsed = JSON.parse(packageJson) as { scripts?: Record<string, unknown> };
    const scripts = parsed?.scripts && typeof parsed.scripts === 'object' ? parsed.scripts : {};
    return PREFERRED.flatMap((name) => typeof scripts[name] === 'string' && (scripts[name] as string).trim()
      ? [{ name, command: (scripts[name] as string).trim() }] : []);
  } catch {
    return [];
  }
}

/** Gestor de paquetes según el archivo de bloqueo de la raíz del espacio. */
export function packageManager(rootNames: readonly string[]): 'npm' | 'pnpm' | 'yarn' | 'bun' {
  const names = new Set(rootNames.map((n) => n.toLowerCase()));
  if (names.has('pnpm-lock.yaml')) return 'pnpm';
  if (names.has('yarn.lock')) return 'yarn';
  if (names.has('bun.lockb') || names.has('bun.lock')) return 'bun';
  return 'npm';
}

/** Puertos habituales de servidores de desarrollo (Vite, Next, Astro, Angular, Storybook, Tauri…). */
export const COMMON_PORTS = [5173, 5174, 3000, 3001, 4173, 4200, 4321, 8080, 8000, 5000, 1420, 6006];

/** Direcciones a comprobar: las anunciadas o detectadas primero y después los puertos habituales. */
export function scanTargets(detected: readonly string[]): string[] {
  const out = [...detected];
  const ports = new Set(detected.map((url) => { try { return new URL(url).port; } catch { return ''; } }));
  for (const port of COMMON_PORTS) if (!ports.has(String(port))) out.push(`http://localhost:${port}/`);
  return out;
}
