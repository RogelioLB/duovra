import { describe, expect, it } from 'vitest';
import { fuzzy, lowerAligned } from './fuzzy';

// DUO-AUD-0065: títulos con caracteres cuya minúscula ocupa más unidades UTF-16.
describe('fuzzy con Unicode', () => {
  it('conserva la longitud del texto al normalizar', () => {
    for (const text of ['İa', 'İstanbul a', 'Ünïcode 𝒜b', 'ǅemal']) expect(lowerAligned(text)).toHaveLength(text.length);
  });

  it('no lanza con U+0130 al inicio ni en medio y resalta índices válidos', () => {
    for (const [query, text] of [['a', 'İa'], ['a', 'İstanbul a'], ['ist a', 'İstanbul a'], ['b', 'xİb'], ['i', 'İ']]) {
      const match = fuzzy(query, text);
      expect(match).not.toBeNull();
      for (const i of match!.indices) expect(i).toBeLessThan(text.length);
    }
  });

  it('una consulta con İ encuentra el título equivalente', () => {
    expect(fuzzy('İst', 'İstanbul')?.indices).toEqual([0, 1, 2]);
  });

  it('mantiene el resultado ordinario en ASCII', () => {
    expect(fuzzy('nsess', 'New session')!.score).toBeGreaterThan(fuzzy('nsess', 'Unread sessions')?.score ?? -Infinity);
    expect(fuzzy('zz', 'New session')).toBeNull();
  });

  it('no lanza con pares sustitutos', () => {
    expect(() => fuzzy('b', '𝒜b')).not.toThrow();
    expect(fuzzy('b', '𝒜b')?.indices).toEqual([2]);
  });
});
