import { describe, expect, it } from 'vitest';
import { createZoomController } from './usePreferences';

// DUO-AUD-0077: el zoom confirmado sigue siempre a la última solicitud, en orden.
function deferredApply() {
  const calls: { z: number; resolve: () => void; reject: (e: unknown) => void }[] = [];
  const apply = (z: number) => new Promise<void>((resolve, reject) => { calls.push({ z, resolve, reject }); });
  return { calls, apply };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

describe('createZoomController', () => {
  it('100 → 120 → 100 durante el IPC termina en 100', async () => {
    const { calls, apply } = deferredApply();
    const zoom = createZoomController(apply);
    const first = zoom.request(1.2);
    const second = zoom.request(1);
    expect(calls.map((c) => c.z)).toEqual([1.2]);
    calls[0].resolve();
    await tick();
    expect(calls.map((c) => c.z)).toEqual([1.2, 1]);
    calls[1].resolve();
    await Promise.all([first, second]);
    expect(zoom.applied()).toBe(1);
  });

  it('coalesce solicitudes intermedias y aplica solo la última pendiente', async () => {
    const { calls, apply } = deferredApply();
    const zoom = createZoomController(apply);
    const done = zoom.request(1.1);
    zoom.request(1.2);
    zoom.request(0.9);
    calls[0].resolve();
    await tick();
    expect(calls.map((c) => c.z)).toEqual([1.1, 0.9]);
    calls[1].resolve();
    await done;
    expect(zoom.applied()).toBe(0.9);
  });

  it('no envía IPC si la escala ya está aplicada', async () => {
    const { calls, apply } = deferredApply();
    await createZoomController(apply).request(1);
    expect(calls).toHaveLength(0);
  });

  it('un rechazo conserva el zoom aplicado y permite reintentar', async () => {
    const { calls, apply } = deferredApply();
    const zoom = createZoomController(apply);
    const failed = zoom.request(1.2);
    calls[0].reject(new Error('sin WebView'));
    await failed;
    expect(zoom.applied()).toBe(1);
    const retry = zoom.request(1.2);
    expect(calls).toHaveLength(2);
    calls[1].resolve();
    await retry;
    expect(zoom.applied()).toBe(1.2);
  });
});
