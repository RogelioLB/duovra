import { describe, expect, it } from 'vitest';
import { serverCandidates } from './serverCandidates';

describe('candidatos de Live Preview', () => {
  it('prioriza el servidor anunciado, elimina duplicados y excluye destinos externos', () => {
    expect(serverCandidates(['http://localhost:5173', 'https://example.com', 'ftp://localhost:2121', 'http://tauri.localhost'], ['http://localhost:5173', 'http://127.0.0.1:3000']))
      .toEqual(['http://localhost:5173', 'http://127.0.0.1:3000']);
  });
  it('limita el trabajo de comprobación y admite ausencia de servidores', () => {
    expect(serverCandidates([], [])).toEqual([]);
    expect(serverCandidates([], Array.from({ length: 10 }, (_, n) => `http://localhost:${3000 + n}`))).toHaveLength(5);
  });
});
