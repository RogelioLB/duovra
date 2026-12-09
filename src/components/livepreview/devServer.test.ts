import { describe, expect, it } from 'vitest';
import { devScripts, packageManager, scanTargets } from './devServer';

describe('Live Preview · servidor del proyecto (1.0.22)', () => {
  it('lee dev, start y preview en ese orden', () => {
    expect(devScripts(JSON.stringify({ scripts: { preview: 'vite preview', build: 'vite build', dev: 'vite' } })))
      .toEqual([{ name: 'dev', command: 'vite' }, { name: 'preview', command: 'vite preview' }]);
    expect(devScripts('no es json')).toEqual([]);
    expect(devScripts('{}')).toEqual([]);
  });

  it('elige el gestor por el archivo de bloqueo', () => {
    expect(packageManager(['package.json', 'pnpm-lock.yaml'])).toBe('pnpm');
    expect(packageManager(['yarn.lock'])).toBe('yarn');
    expect(packageManager(['bun.lock'])).toBe('bun');
    expect(packageManager(['package-lock.json'])).toBe('npm');
  });

  it('comprueba primero lo detectado y no repite puertos', () => {
    const targets = scanTargets(['http://127.0.0.1:5173/']);
    expect(targets[0]).toBe('http://127.0.0.1:5173/');
    expect(targets.filter((t) => t.includes(':5173'))).toHaveLength(1);
    expect(targets).toContain('http://localhost:3000/');
  });
});
