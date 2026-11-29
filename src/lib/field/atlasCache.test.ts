import { describe, expect, it } from 'vitest';
import { ATLAS_CACHE_LIMIT, rememberAtlas } from './host';

// DUO-AUD-0076: la caché de atlas ASCII no crece sin límite al variar escala o DPR.
describe('rememberAtlas', () => {
  it('mantiene como mucho el límite de entradas y retira la menos usada', () => {
    const cache = new Map<string, number>();
    for (let i = 0; i < 101; i++) rememberAtlas(cache, `dpr-${i}`, i);
    expect(cache.size).toBe(ATLAS_CACHE_LIMIT);
    expect([...cache.keys()].at(-1)).toBe('dpr-100');
  });
  it('un uso reciente protege la entrada frente a la retirada', () => {
    const cache = new Map<string, number>();
    for (let i = 0; i < ATLAS_CACHE_LIMIT; i++) rememberAtlas(cache, `k${i}`, i);
    rememberAtlas(cache, 'k0', 0);
    rememberAtlas(cache, 'nueva', 99);
    expect(cache.has('k0')).toBe(true);
    expect(cache.has('k1')).toBe(false);
  });
});
