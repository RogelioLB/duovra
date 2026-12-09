import { describe, expect, it } from 'vitest';
import { parseUnified } from './diff';
import { changeBlocks, splitRows } from './splitDiff';

const patch = `@@ -1,5 +1,5 @@
 uno
-dos
-tres
+DOS
 cuatro
-cinco
+CINCO
+seis`;

describe('diff dividido 1.0.22', () => {
  it('empareja eliminaciones y adiciones consecutivas', () => {
    const rows = splitRows(parseUnified(patch));
    const pairs = rows.filter((r) => r.kind === 'pair');
    expect(pairs[1]).toMatchObject({ left: { type: 'del', text: 'dos', no: 2 }, right: { type: 'add', text: 'DOS', no: 2 }, block: 0 });
    expect(pairs[2]).toMatchObject({ left: { type: 'del', text: 'tres' }, right: null });
    expect(pairs[4]).toMatchObject({ left: { text: 'cinco' }, right: { text: 'CINCO' }, block: 1 });
    expect(pairs[5]).toMatchObject({ left: null, right: { text: 'seis' } });
  });

  it('localiza el inicio de cada bloque de cambios', () => {
    const lines = parseUnified(patch);
    expect(changeBlocks(lines).map((i) => lines[i].text)).toEqual(['dos', 'cinco']);
  });
});
