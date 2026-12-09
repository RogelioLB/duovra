import { describe, expect, it } from 'vitest';
import type { TimelineItem } from './types';
import { buildActivityTimeline, commonFolder, filterCounts, operationTarget, relativeFolder } from './activityTimeline';

const read = (id: string, path: string): TimelineItem => ({ id, kind: 'tool', status: 'completed', tool: 'Read', input: { file_path: path } });
const bash = (id: string, command: string, exitCode = 0): TimelineItem => ({ id, kind: 'command', status: 'completed', command, exitCode, durationMs: 1200 });
const edit = (id: string, path: string): TimelineItem => ({ id, kind: 'file_change', status: 'completed', changes: [{ path, kind: 'update', diff: '@@ -1 +1 @@\n-a\n+b' }] });

describe('Workbench · Actividad 1.0.22', () => {
  it('muestra el objetivo real de cada operación', () => {
    expect(operationTarget(read('1', 'C:/p/src/components/StatsView.tsx'))).toBe('StatsView.tsx');
    expect(operationTarget(bash('2', 'npm run typecheck'))).toBe('npm run typecheck');
    expect(operationTarget({ id: '3', kind: 'tool', status: 'completed', tool: 'Bash', input: { command: 'git status' } })).toBe('git status');
    expect(operationTarget({ id: '4', kind: 'tool', status: 'completed', tool: 'Grep', input: { pattern: 'TODO' } })).toBe('TODO');
    expect(operationTarget(edit('5', 'C:/p/src/a.ts'))).toBe('a.ts');
  });

  it('agrupa lecturas consecutivas con su carpeta común', () => {
    const items = [read('1', 'C:/p/src/components/A.tsx'), read('2', 'C:/p/src/components/B.tsx'), read('3', 'C:/p/src/components/C.tsx'), bash('4', 'git status'), read('5', 'C:/p/x.ts')];
    const entries = buildActivityTimeline(items);
    expect(entries).toHaveLength(3);
    expect(entries[0]).toMatchObject({ kind: 'group', folder: 'C:/p/src/components/' });
    expect(entries[0].kind === 'group' && entries[0].rows).toHaveLength(3);
    expect(entries[2]).toMatchObject({ kind: 'read', target: 'x.ts' });
    expect(relativeFolder('C:/p/src/components/', 'C:\\p')).toBe('src/components/');
  });

  it('filtra por ediciones, comandos y errores', () => {
    const items = [read('1', 'a/b.ts'), bash('2', 'npm test', 1), edit('3', 'a/c.ts'), bash('4', 'ls')];
    expect(filterCounts(items)).toEqual({ all: 4, edits: 1, commands: 2, errors: 1 });
    expect(buildActivityTimeline(items, 'errors').map((e) => e.key)).toEqual(['2']);
    expect(buildActivityTimeline(items, 'edits').map((e) => e.key)).toEqual(['3']);
  });

  it('carpeta común vacía si no comparten ninguna', () => {
    expect(commonFolder(['a/x.ts', 'b/y.ts'])).toBe('');
    expect(commonFolder(['x.ts'])).toBe('');
  });
});
