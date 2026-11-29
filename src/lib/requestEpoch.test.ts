import { describe, expect, it } from 'vitest';
import { RequestEpoch, ResponseOrder } from './requestEpoch';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((ok, fail) => { resolve = ok; reject = fail; });
  return { promise, resolve, reject };
}

describe('Correlación de consultas del importador y de autenticación', () => {
  it('descarta A y su finally mientras B sigue pendiente y permite publicar B', async () => {
    const reads = new RequestEpoch();
    const a = deferred<string>();
    const b = deferred<string>();
    let value = '';
    let loading = false;
    const load = async (promise: Promise<string>) => {
      const token = reads.begin();
      loading = true;
      try {
        const result = await promise;
        if (reads.isCurrent(token)) value = result;
      } catch (error) {
        if (reads.isCurrent(token)) value = String(error);
      } finally {
        if (reads.finish(token)) loading = false;
      }
    };
    const first = load(a.promise);
    reads.invalidate();
    const current = load(b.promise);
    a.reject(new Error('cuenta anterior'));
    await first;
    expect(value).toBe('');
    expect(loading).toBe(true);
    expect(reads.pending).toBe(true);
    b.resolve('cuenta B');
    await current;
    expect(value).toBe('cuenta B');
    expect(loading).toBe(false);
    expect(reads.pending).toBe(false);
  });

  it('distingue A → B → A aun con el mismo id de sesión y respuestas invertidas', async () => {
    const previews = new RequestEpoch();
    const first = deferred<string>();
    const latest = deferred<string>();
    const publish: string[] = [];
    const read = async (promise: Promise<string>) => {
      const token = previews.begin();
      const result = await promise;
      if (previews.isCurrent(token)) publish.push(result);
      previews.finish(token);
    };
    const stale = read(first.promise);
    previews.invalidate(); // cambiar de cuenta / cerrar vista previa
    const current = read(latest.promise);
    latest.resolve('sesión x, consulta nueva');
    await current;
    first.resolve('sesión x, consulta anterior');
    await stale;
    expect(publish).toEqual(['sesión x, consulta nueva']);
  });

  it('permite una única paginación simultánea y el siguiente intento tras cerrar', () => {
    const pages = new RequestEpoch();
    const start = () => pages.pending ? null : pages.begin();
    const first = start()!;
    expect(start()).toBeNull();
    pages.invalidate();
    const next = start()!;
    expect(pages.finish(first)).toBe(false);
    expect(pages.pending).toBe(true);
    expect(pages.finish(next)).toBe(true);
    expect(start()).not.toBeNull();
  });
});

describe('ResponseOrder (DUO-AUD-0042)', () => {
  it('descarta una respuesta atrasada y acepta las intermedias en orden', () => {
    const order = new ResponseOrder();
    const a = order.next();
    const b = order.next();
    const c = order.next();
    expect(order.accept(b)).toBe(true);
    expect(order.accept(a)).toBe(false);
    expect(order.accept(c)).toBe(true);
    expect(order.accept(c)).toBe(false);
  });
});
