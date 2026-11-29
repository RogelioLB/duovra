import { describe, expect, it } from 'vitest';
import { diffLines, type DiffLine } from './diff';

// DUO-AUD-0088: la versión optimizada produce exactamente el mismo resultado que la LCS de v1.0.11.
// Referencia: algoritmo publicado en v1.0.11 (src/lib/diff.ts, diffLines), sin la rama de límite.
function legacyDiffLines(oldText: string, newText: string, context = 3): DiffLine[] {
  const a = oldText === '' ? [] : oldText.split('\n');
  const b = newText === '' ? [] : newText.split('\n');
  const n = a.length;
  const m = b.length;
  const w = m + 1;
  const t = new Uint32Array((n + 1) * w);
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      t[i * w + j] = a[i] === b[j] ? t[(i + 1) * w + j + 1] + 1 : Math.max(t[(i + 1) * w + j], t[i * w + j + 1]);
    }
  }
  const ops: Array<{ type: 'add' | 'del' | 'ctx'; text: string; oldNo: number | null; newNo: number | null }> = [];
  let i = 0;
  let j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && a[i] === b[j]) {
      ops.push({ type: 'ctx', text: a[i], oldNo: i + 1, newNo: j + 1 });
      i++;
      j++;
    } else if (j < m && (i >= n || t[i * w + j + 1] >= t[(i + 1) * w + j])) {
      ops.push({ type: 'add', text: b[j], oldNo: null, newNo: j + 1 });
      j++;
    } else {
      ops.push({ type: 'del', text: a[i], oldNo: i + 1, newNo: null });
      i++;
    }
  }
  const keep = new Array(ops.length).fill(false);
  ops.forEach((op, k) => {
    if (op.type !== 'ctx') for (let d = -context; d <= context; d++) if (ops[k + d]) keep[k + d] = true;
  });
  const out: DiffLine[] = [];
  let k = 0;
  while (k < ops.length) {
    if (!keep[k]) {
      k++;
      continue;
    }
    const start = k;
    while (k < ops.length && keep[k]) k++;
    const block = ops.slice(start, k);
    const o = block.find((x) => x.oldNo != null)?.oldNo ?? 0;
    const nn = block.find((x) => x.newNo != null)?.newNo ?? 0;
    const oc = block.filter((x) => x.type !== 'add').length;
    const nc = block.filter((x) => x.type !== 'del').length;
    out.push({ type: 'hunk', text: `@@ -${o},${oc} +${nn},${nc} @@` });
    out.push(...block);
  }
  return out;
}

function rng(seed: number) {
  return () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
}

function variant(lines: string[], rate: number, random: () => number) {
  const out: string[] = [];
  for (const line of lines) {
    const r = random();
    if (r < rate / 3) continue;
    if (r < (2 * rate) / 3) out.push(line + ' cambiada');
    else if (r < rate) out.push(line, 'nueva ' + Math.floor(random() * 50));
    else out.push(line);
  }
  return out;
}

const NL = '\n';

describe('diffLines optimizado', () => {
  it('coincide con la implementación anterior en fixtures aleatorios', () => {
    const random = rng(7);
    for (let round = 0; round < 80; round++) {
      const size = 1 + Math.floor(random() * 120);
      const base = Array.from({ length: size }, () => 'l' + Math.floor(random() * 15));
      const changed = variant(base, random() * 0.6, random);
      const before = base.join(NL);
      const after = changed.join(NL);
      expect(diffLines(before, after)).toEqual(legacyDiffLines(before, after));
    }
  });

  it('coincide en textos vacíos, iguales, reordenados y con distinto contexto', () => {
    const cases: [string, string][] = [['', ''], ['', 'x'], ['x', ''], ['a' + NL + 'b', 'a' + NL + 'b'], ['a' + NL + 'b' + NL + 'c', 'a' + NL + 'c' + NL + 'b']];
    for (const [a, b] of cases) {
      for (const context of [0, 1, 3]) expect(diffLines(a, b, context)).toEqual(legacyDiffLines(a, b, context));
    }
  });

  it('reutiliza el resultado para el mismo contenido y contexto', () => {
    const a = ['uno', 'dos', 'tres'].join(NL);
    const b = ['uno', 'DOS', 'tres'].join(NL);
    expect(diffLines(a, b)).toBe(diffLines(a, b));
    expect(diffLines(a, b, 1)).not.toBe(diffLines(a, b));
  });
});
