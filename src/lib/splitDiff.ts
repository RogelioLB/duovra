import type { DiffLine } from './diff';

type Change = Extract<DiffLine, { oldNo: number | null }>;
type Cell = { no: number | null; text: string; type: 'add' | 'del' | 'ctx' } | null;
export type SplitRow =
  | { kind: 'hunk' | 'meta'; text: string; block?: number }
  | { kind: 'pair'; left: Cell; right: Cell; block?: number };

/**
 * Diff dividido (1.0.22): las eliminaciones y adiciones consecutivas se emparejan línea a línea;
 * el contexto aparece en ambos lados. `block` marca la primera fila de cada bloque de cambios
 * para navegar entre ellos.
 */
export function splitRows(lines: readonly DiffLine[]): SplitRow[] {
  const rows: SplitRow[] = [];
  let block = 0;
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (line.type === 'hunk' || line.type === 'meta') { rows.push({ kind: line.type, text: line.text }); i++; continue; }
    if (line.type === 'ctx') {
      rows.push({ kind: 'pair', left: { no: line.oldNo, text: line.text, type: 'ctx' }, right: { no: line.newNo, text: line.text, type: 'ctx' } });
      i++;
      continue;
    }
    const dels: Change[] = [];
    const adds: Change[] = [];
    while (i < lines.length && lines[i].type === 'del') dels.push(lines[i++] as Change);
    while (i < lines.length && lines[i].type === 'add') adds.push(lines[i++] as Change);
    const n = Math.max(dels.length, adds.length);
    for (let k = 0; k < n; k++) {
      const d = dels[k];
      const a = adds[k];
      rows.push({
        kind: 'pair',
        left: d ? { no: d.oldNo, text: d.text, type: 'del' } : null,
        right: a ? { no: a.newNo, text: a.text, type: 'add' } : null,
        block: k === 0 ? block : undefined,
      });
    }
    block++;
  }
  return rows;
}

/** Índices (en `lines`) donde empieza cada bloque de cambios, para la vista unificada. */
export function changeBlocks(lines: readonly DiffLine[]): number[] {
  const starts: number[] = [];
  for (let i = 0; i < lines.length; i++) {
    const type = lines[i].type;
    const prev = i > 0 ? lines[i - 1].type : null;
    if ((type === 'add' || type === 'del') && prev !== 'add' && prev !== 'del') starts.push(i);
  }
  return starts;
}
