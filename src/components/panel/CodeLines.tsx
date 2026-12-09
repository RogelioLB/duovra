import { memo, useLayoutEffect, useMemo, useRef } from 'react';
import { highlight, escapeHtml } from '../../lib/highlight';
import { MAX_LINES } from './DiffParts';
import { tr } from '../../i18n';

/** Código con números de línea y resaltado por bloques (vista de archivo de Workbench). */
const CHUNK = 200;

export const CodeLines = memo(function CodeLines({ text, lang, mark }: { text: string; lang?: string; mark?: number }) {
  const safeText = typeof text === 'string' ? text : '';
  const body = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!mark) return;
    body.current?.querySelector('[data-line="' + mark + '"]')?.scrollIntoView({ block: 'center', behavior: 'instant' });
  }, [mark]);
  const lines = useMemo(() => safeText.replace(/\r\n/g, '\n').split('\n'), [safeText]);
  const html = useMemo(
    () => lines.slice(0, MAX_LINES).map((l) => (lines.length <= 4000 && l.length <= 4000 ? (highlight(l, lang) ?? escapeHtml(l)) : escapeHtml(l))),
    [lines, lang],
  );
  const chunks = useMemo(() => {
    const c: number[] = [];
    for (let i = 0; i < Math.min(lines.length, MAX_LINES); i += CHUNK) c.push(i);
    return c;
  }, [lines]);
  return (
    <div ref={body} className="code-view selectable">
      {lines.length > MAX_LINES && <p className="workspace-note">{tr('Se muestran las primeras {n} líneas.', { n: MAX_LINES })}</p>}
      {chunks.map((start) => (
        <div key={start} className="code-chunk" style={{ containIntrinsicSize: `auto ${Math.min(CHUNK, lines.length - start) * 19}px` }}>
          {html.slice(start, start + CHUNK).map((h, i) => {
            const n = start + i + 1;
            return (
              <div key={n} className="code-line" data-mark={mark && Math.abs(n - mark) <= 0 ? true : undefined} data-line={n}>
                <span className="code-no">{n}</span>
                <span className="code-text" dangerouslySetInnerHTML={{ __html: h || ' ' }} />
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
});

