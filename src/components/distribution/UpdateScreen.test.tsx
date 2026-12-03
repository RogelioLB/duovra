import { afterEach, describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { setLocale } from '../../i18n';
import { UpdateScreen } from './UpdateScreen';

afterEach(() => setLocale('es'));
const callbacks = { onRetry() {}, onStopAgents() {}, onLeave() {} };

describe('presentación de la descarga de actualización', () => {
  it('no afirma una transferencia antes del primer evento real', () => {
    setLocale('es');
    const html = renderToStaticMarkup(<UpdateScreen phase="downloading" version="1.0.16" error="" running={0} {...callbacks} />);
    expect(html).toContain('Preparando la descarga');
    expect(html).not.toContain('Descargando');
    expect(html).not.toContain('aria-valuenow');
  });

  it('muestra la descarga y porcentaje sólo con los bytes reales informados', () => {
    setLocale('es');
    const html = renderToStaticMarkup(<UpdateScreen phase="downloading" version="1.0.16" error="" running={0} progress={{ kind: 'progress', received: 25, total: 100 }} {...callbacks} />);
    expect(html).toContain('Descargando');
    expect(html).toContain('aria-valuenow="25"');
  });
});
