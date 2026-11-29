import { describe, expect, it } from 'vitest';
import { capLiveOutput, KEEP_LIVE_OUTPUT, MAX_LIVE_OUTPUT } from './liveOutput';

// DUO-AUD-0079: la salida viva no crece sin límite en el estado de la interfaz.
describe('capLiveOutput', () => {
  it('no modifica salidas por debajo del límite', () => {
    const text = 'x'.repeat(MAX_LIVE_OUTPUT);
    expect(capLiveOutput(text)).toBe(text);
  });
  it('conserva el final al superar el límite, acumulando seis deltas de 100 000', () => {
    let out = '';
    for (let i = 0; i < 6; i++) out = capLiveOutput(out + String(i).repeat(100_000));
    expect(out.length).toBeLessThanOrEqual(MAX_LIVE_OUTPUT);
    expect(out.endsWith('5'.repeat(100_000))).toBe(true);
  });
  it('no parte un par sustituto', () => {
    const text = '😀'.repeat(MAX_LIVE_OUTPUT);
    const out = capLiveOutput(text);
    expect(out.length).toBeLessThanOrEqual(KEEP_LIVE_OUTPUT);
    expect(out.charCodeAt(0)).toBe(0xd83d);
  });
  it('empieza en una línea completa si hay un salto cerca del corte', () => {
    const line = 'linea de salida\n';
    const out = capLiveOutput(line.repeat(Math.ceil((MAX_LIVE_OUTPUT + 10) / line.length)));
    expect(out.startsWith('linea de salida')).toBe(true);
  });
});
