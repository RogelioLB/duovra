import { describe, expect, it } from 'vitest';
import { FINISH_MS, MIN_CPS, nextLength, safeCut } from './smoothText';

describe('revelado progresivo', () => {
  it('nunca supera el texto recibido', () => {
    expect(nextLength(10, 12, 1000, true)).toBe(12);
    expect(nextLength(12, 12, 16, true)).toBe(12);
  });

  it('avanza despacio con poco retraso y acelera con mucho', () => {
    const slow = nextLength(0, 20, 16, true);
    const fast = nextLength(0, 2000, 16, true);
    expect(slow).toBeGreaterThanOrEqual(1);
    expect(slow).toBeLessThanOrEqual(Math.ceil((MIN_CPS / 1000) * 16) + 1);
    expect(fast).toBeGreaterThan(slow * 10);
  });

  it('al terminar el streaming alcanza el final en un tiempo acotado', () => {
    let shown = 0;
    let elapsed = 0;
    while (shown < 5000 && elapsed < 2000) {
      shown = nextLength(shown, 5000, 16, false);
      elapsed += 16;
    }
    expect(shown).toBe(5000);
    expect(elapsed).toBeLessThanOrEqual(FINISH_MS * 2);
  });

  it('un fotograma largo (ventana en segundo plano) no provoca un salto ilimitado', () => {
    expect(nextLength(0, 100, 10_000, true)).toBeLessThan(100);
  });

  it('no corta un par sustituto ni un marcador de código a medias', () => {
    const emoji = 'ab😀cd';
    expect(safeCut(emoji, 3)).toBe(2);
    expect(safeCut('texto\n``x', 8)).toBe(6);
    expect(safeCut('texto\n```js\n', 9)).toBe(9);
    expect(safeCut('hola', 10)).toBe(4);
  });

  it('retiene filas incompletas de tabla Markdown durante streaming y las libera al cerrarse', () => {
    const prefix = 'Resumen\n| Archivo | Estado |\n';
    const partial = prefix + '| ---';
    expect(safeCut(partial, prefix.length + 3)).toBe(prefix.length);
    const complete = partial + ' | --- |\n';
    expect(safeCut(complete + 'Más texto', complete.length)).toBe(complete.length);
    expect(safeCut(complete, complete.length)).toBe(complete.length);
  });
});
