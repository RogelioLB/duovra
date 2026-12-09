import { File, FileCode2, FileCog, FileImage, FileJson, FileTerminal, FileText, FileType2, type LucideIcon } from 'lucide-react';
import type { GitEntry } from '../../lib/ipc';
import { tr } from '../../i18n';

const CODE = /^(tsx?|jsx?|mjs|cjs|rs|py|go|java|kt|swift|c|cc|cpp|h|hpp|cs|rb|php|vue|svelte|astro|html?|sql|lua|dart|zig)$/;
const STYLE = /^(css|scss|sass|less|styl)$/;
const DATA = /^(json|jsonc|json5|ya?ml|toml|xml|csv)$/;
const IMAGE = /^(png|jpe?g|gif|webp|svg|ico|bmp|avif)$/;
const SHELL = /^(sh|bash|zsh|ps1|psm1|bat|cmd)$/;
const DOC = /^(md|mdx|markdown|txt|rst|adoc)$/;
const CONFIG = /^(lock|env|ini|cfg|conf|editorconfig|gitignore|gitattributes|npmrc|nvmrc|prettierrc|eslintrc)$/;

/** Icono y tono por extensión (el tono colorea el icono con un matiz sobrio, nunca el nombre). */
export function fileKind(name: string): { Icon: LucideIcon; tone: string } {
  const lower = name.toLowerCase();
  const ext = lower.includes('.') ? lower.slice(lower.lastIndexOf('.') + 1) : lower.replace(/^\./, '');
  if (/^(tsx?|mts|cts)$/.test(ext)) return { Icon: FileCode2, tone: 'ts' };
  if (/^(jsx?|mjs|cjs)$/.test(ext)) return { Icon: FileCode2, tone: 'js' };
  if (ext === 'rs') return { Icon: FileCode2, tone: 'rs' };
  if (CODE.test(ext)) return { Icon: FileCode2, tone: 'code' };
  if (STYLE.test(ext)) return { Icon: FileType2, tone: 'style' };
  if (DATA.test(ext)) return { Icon: FileJson, tone: 'data' };
  if (IMAGE.test(ext)) return { Icon: FileImage, tone: 'image' };
  if (SHELL.test(ext)) return { Icon: FileTerminal, tone: 'shell' };
  if (DOC.test(ext)) return { Icon: FileText, tone: 'doc' };
  if (CONFIG.test(ext) || lower.startsWith('.')) return { Icon: FileCog, tone: 'config' };
  return { Icon: File, tone: 'plain' };
}

/**
 * Letra de estado Git al estilo de los editores: M modificado, A añadido, D eliminado, U sin
 * seguimiento, C en conflicto, R/T otros. Se toma el cambio del árbol de trabajo si lo hay.
 */
export function gitLetter(entry: GitEntry | undefined): { letter: string; label: string; tone: string } | null {
  if (!entry) return null;
  const code = entry.worktree === '.' ? entry.index : entry.worktree;
  switch (code) {
    case '?': return { letter: 'U', label: tr('Sin seguimiento'), tone: 'new' };
    case 'A': return { letter: 'A', label: tr('Añadido'), tone: 'new' };
    case 'M': return { letter: 'M', label: tr('Modificado'), tone: 'mod' };
    case 'D': return { letter: 'D', label: tr('Eliminado'), tone: 'del' };
    case 'U': return { letter: 'C', label: tr('En conflicto'), tone: 'del' };
    case 'T': return { letter: 'T', label: tr('Tipo cambiado'), tone: 'mod' };
    case '.': return null;
    default: return { letter: code, label: code, tone: 'mod' };
  }
}

/** Filtro de búsqueda: todos los términos deben aparecer en la ruta; primero coincidencias en el nombre. */
export function searchPaths(paths: readonly string[], query: string, limit = 200): string[] {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return [];
  const scored: [number, string][] = [];
  for (const path of paths) {
    const lower = path.toLowerCase();
    if (!terms.every((term) => lower.includes(term))) continue;
    const name = lower.slice(lower.lastIndexOf('/') + 1);
    const score = (name.startsWith(terms[0]) ? 0 : name.includes(terms[0]) ? 1 : 2) * 1000 + Math.min(path.length, 999);
    scored.push([score, path]);
  }
  return scored.sort((a, b) => a[0] - b[0] || a[1].localeCompare(b[1])).slice(0, limit).map(([, path]) => path);
}

/** Ruta del proyecto recortada por el medio para que quepa en la barra. */
export function middleTrim(path: string, max = 42): string {
  if (path.length <= max) return path;
  const keep = max - 1;
  const head = Math.ceil(keep * 0.4);
  return `${path.slice(0, head)}…${path.slice(path.length - (keep - head))}`;
}
