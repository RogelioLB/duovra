import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

const openUrlMock = vi.fn();
vi.mock('@tauri-apps/plugin-opener', () => ({ openUrl: (...args: unknown[]) => openUrlMock(...args) }));

import { openMarkdownExternalLink, Markdown } from './Markdown';
import { useLivePreview } from '../../state/livePreview';
import { useStore } from '../../state/store';

const initialStore = useStore.getState();
const initialPreview = useLivePreview.getState();

afterEach(() => {
  openUrlMock.mockReset();
  useStore.setState(initialStore);
  useLivePreview.setState(initialPreview);
  vi.restoreAllMocks();
});

describe('Markdown · tablas Liquid Glass e interceptación de enlaces', () => {
  it('envuelve las tablas Markdown en un contenedor desplazable .md-table-wrap', () => {
    const md = '| Archivo | Cambios |\n| --- | --- |\n| `App.tsx` | 12 |';
    const html = renderToStaticMarkup(<Markdown text={md} />);
    expect(html).toContain('<div class="md-table-wrap"><table>');
    expect(html).toContain('<th>Archivo</th>');
    expect(html).toContain('App.tsx');
    expect(html).toContain('<td>12</td>');
  });

  it('abre enlaces http(s) dentro de Live Preview al hacer clic normal con un espacio activo', () => {
    const requestOpen = vi.fn();
    const openPanel = vi.fn();
    useStore.setState({
      activeProjectId: 'proj-1',
      openPanel,
    });
    useLivePreview.setState({ requestOpen } as never);

    const outcome = openMarkdownExternalLink('https://example.com/docs', { button: 0 });
    expect(outcome).toBe('preview');
    expect(requestOpen).toHaveBeenCalledWith('proj-1', 'https://example.com/docs');
    expect(openPanel).toHaveBeenCalledWith('preview');
    expect(openUrlMock).not.toHaveBeenCalled();
  });

  it('recurre al navegador externo con Ctrl/Meta+clic o sin espacio activo', () => {
    const requestOpen = vi.fn();
    useStore.setState({ activeProjectId: 'proj-1' });
    useLivePreview.setState({ requestOpen } as never);

    expect(openMarkdownExternalLink('https://example.com/ext', { ctrlKey: true, button: 0 })).toBe('external');
    expect(openUrlMock).toHaveBeenCalledWith('https://example.com/ext');
    expect(requestOpen).not.toHaveBeenCalled();

    openUrlMock.mockReset();
    useStore.setState({ activeProjectId: null, activeConversationId: null });
    expect(openMarkdownExternalLink('https://example.com/no-space', { button: 0 })).toBe('external');
    expect(openUrlMock).toHaveBeenCalledWith('https://example.com/no-space');
  });
});
