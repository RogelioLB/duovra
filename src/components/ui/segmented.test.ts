import { describe, expect, it } from 'vitest';
import { segmentedTarget } from './Controls';

// DUO-AUD-0043: navegación de teclado del grupo de radio.
describe('segmentedTarget', () => {
  it('avanza y retrocede con flechas, con vuelta circular', () => {
    expect(segmentedTarget('ArrowRight', 0, 3)).toBe(1);
    expect(segmentedTarget('ArrowDown', 2, 3)).toBe(0);
    expect(segmentedTarget('ArrowLeft', 0, 3)).toBe(2);
    expect(segmentedTarget('ArrowUp', 1, 3)).toBe(0);
  });
  it('Inicio y Fin van a los extremos', () => {
    expect(segmentedTarget('Home', 2, 4)).toBe(0);
    expect(segmentedTarget('End', 0, 4)).toBe(3);
  });
  it('otras teclas no navegan (Tab, Enter, Espacio)', () => {
    for (const key of ['Tab', 'Enter', ' ', 'a']) expect(segmentedTarget(key, 1, 3)).toBe(-1);
    expect(segmentedTarget('ArrowRight', 0, 0)).toBe(-1);
  });
});
