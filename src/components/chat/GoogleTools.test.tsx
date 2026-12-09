import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { TimelineEntry } from './TimelineItems';
import { operationKind, summarizeActivity } from '../../lib/turnActivity';
import { TurnAgent } from '../../lib/turnAgent';
import type { TimelineItem } from '../../lib/types';

const render = (item: TimelineItem) =>
  renderToStaticMarkup(
    <TurnAgent.Provider value="google">
      <TimelineEntry item={item} />
    </TurnAgent.Provider>,
  );

describe('detalle real de acciones de Google', () => {
  it('muestra el archivo o patrón real para nombres y claves nativas de Google', () => {
    const read = { id: 'g1', kind: 'tool', status: 'completed', tool: 'read_file', input: { TargetFile: 'src/App.tsx' } } as TimelineItem;
    const ls = { id: 'g2', kind: 'tool', status: 'completed', tool: 'list_dir', input: { DirectoryPath: 'src/components' } } as TimelineItem;
    const grep = { id: 'g3', kind: 'tool', status: 'completed', tool: 'grep_search', input: { Query: 'replaceAll', SearchPath: 'src' } } as TimelineItem;
    const bash = { id: 'g4', kind: 'tool', status: 'completed', tool: 'run_command', input: { CommandLine: 'npm run typecheck' } } as TimelineItem;
    const web = { id: 'g5', kind: 'tool', status: 'completed', tool: 'search_web', input: { Query: 'vitest react' } } as TimelineItem;
    const edit = { id: 'g6', kind: 'tool', status: 'completed', tool: 'edit_file', input: { AbsolutePath: 'src/lib/changes.ts' } } as TimelineItem;

    expect(render(read)).toContain('App.tsx');
    expect(render(read)).toContain('Leyó');
    expect(render(ls)).toContain('Listó');
    expect(render(ls)).toContain('src/components');
    expect(render(grep)).toContain('Buscó');
    expect(render(grep)).toContain('replaceAll');
    expect(render(bash)).toContain('npm run typecheck');
    expect(render(web)).toContain('Buscó en la web');
    expect(render(web)).toContain('vitest react');
    expect(render(edit)).toContain('Editó');
    expect(render(edit)).toContain('changes.ts');

    expect(operationKind(read)).toBe('read');
    expect(operationKind(ls)).toBe('search');
    expect(operationKind(grep)).toBe('search');
    expect(operationKind(bash)).toBe('command');
    expect(operationKind(web)).toBe('web');
    expect(operationKind(edit)).toBe('edit');

    const summary = summarizeActivity([read, ls, grep, bash, web, edit]);
    expect(summary).toMatchObject({ readFiles: 1, searches: 2, commands: 1, web: 1, files: 1 });
  });
});
