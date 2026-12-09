import { describe, expect, it } from 'vitest';
import { contextText, detectedUrls, fitViewport, isLocalUrl, loadErrorText, localUrls, normalizeAddress, resolveAddress, isPrivateHost, refAttachments, DEFAULT_VIEWPORT, type ElementInfo, type PreviewRef } from './livePreview';
import type { Message } from './types';
import { sanitizeElementInfo } from './livePreviewSanitize';

const info: ElementInfo = {
  tag: 'button', id: null, classes: ['btn', 'primary'], text: 'Comprar', selector: 'main > button.btn.primary', unique: true,
  attrs: { type: 'button' }, styles: { 'font-size': '16px' }, html: '<button class="btn primary">Comprar</button>',
  rect: { x: 10, y: 20, width: 120, height: 40 }, viewport: { width: 390, height: 844, dpr: 2 },
  hasParent: true, hasChild: false, frameworks: [], component: null, source: null, url: 'http://localhost:5173/',
};

describe('Live Preview', () => {
  it('detecta solo direcciones locales y nunca los orígenes internos de Duovra', () => {
    expect(localUrls('Listo en http://localhost:5173/ y https://example.com')).toEqual(['http://localhost:5173/']);
    expect(localUrls('Network: http://0.0.0.0:3000.')).toEqual(['http://localhost:3000']);
    expect(localUrls('http://tauri.localhost/index.html http://ipc.localhost/x')).toEqual([]);
    expect(isLocalUrl('http://127.0.0.1:8080')).toBe(true);
    expect(isLocalUrl('https://example.com')).toBe(false);
  });

  it('normaliza direcciones escritas y rechaza esquemas peligrosos', () => {
    expect(normalizeAddress('localhost:3000')).toBe('http://localhost:3000/');
    expect(normalizeAddress('file:///C:/Windows/win.ini')).toBeNull();
    expect(normalizeAddress('javascript:alert(1)')).toBeNull();
    expect(normalizeAddress('http://tauri.localhost/')).toBeNull();
    // Un puerto solo apunta al servidor local; un nombre suelto es una dirección incompleta.
    expect(normalizeAddress('5173')).toBe('http://localhost:5173/');
    expect(normalizeAddress(':8080/app')).toBe('http://localhost:8080/app');
    expect(normalizeAddress('jas')).toBeNull();
    expect(normalizeAddress('jas/')).toBeNull();
    expect(normalizeAddress('devbox:3000')).toBe('http://devbox:3000/');
    expect(normalizeAddress('example.com')).toBe('https://example.com/');
    expect(normalizeAddress('[::1]:4000')).toBe('http://[::1]:4000/');
  });

  it('1.0.22 · omnibox flexible', () => {
    expect(resolveAddress('5173')).toEqual({ kind: 'url', url: 'http://localhost:5173/', local: true });
    expect(resolveAddress(':3000')).toMatchObject({ url: 'http://localhost:3000/' });
    expect(resolveAddress('8080')).toMatchObject({ url: 'http://localhost:8080/' });
    expect(resolveAddress('localhost/ruta')).toMatchObject({ url: 'http://localhost/ruta', local: true });
    expect(resolveAddress('127.0.0.1:4000')).toMatchObject({ url: 'http://127.0.0.1:4000/', local: true });
    expect(resolveAddress('192.168.1.20:5173')).toMatchObject({ url: 'http://192.168.1.20:5173/', local: true });
    expect(resolveAddress('brave.com')).toEqual({ kind: 'url', url: 'https://brave.com/', local: false });
    expect(resolveAddress('duovra.dev/docs')).toMatchObject({ url: 'https://duovra.dev/docs', local: false });
    expect(resolveAddress('https://brave.com/')).toMatchObject({ url: 'https://brave.com/', local: false });
    expect(resolveAddress('index.html')).toEqual({ kind: 'file', path: 'index.html' });
    expect(resolveAddress('public\\demo.html')).toEqual({ kind: 'file', path: 'public/demo.html' });
    expect(resolveAddress('./site/a.htm')).toEqual({ kind: 'file', path: 'site/a.htm' });
    expect(resolveAddress('localhost:5173/demo.html')).toMatchObject({ kind: 'url', url: 'http://localhost:5173/demo.html' });
    expect(resolveAddress('react hooks')).toMatchObject({ kind: 'search', query: 'react hooks' });
    expect(resolveAddress('jas')).toMatchObject({ kind: 'search' });
    expect(resolveAddress('file:///C:/a.html')).toBeNull();
    expect(resolveAddress('javascript:alert(1)')).toBeNull();
    expect(isPrivateHost('brave.com')).toBe(false);
    expect(isPrivateHost('10.0.0.4')).toBe(true);
  });

  it('explica los fallos de carga sin exponer el código como único mensaje', () => {
    expect(loadErrorText('net::ERR_CONNECTION_REFUSED', 'http://localhost:5173/')).toContain('localhost:5173');
    expect(loadErrorText('net::ERR_FOO', 'http://localhost:9/')).toContain('localhost:9');
  });

  it('detecta servidores en respuestas y salidas de los agentes sin abrirlos', () => {
    const messages = [
      { role: 'user', content: 'http://localhost:9999', items: null },
      { role: 'assistant', content: 'Arrancado.', items: [{ kind: 'command', output: '  ➜  Local:   http://localhost:5173/' }] },
    ] as unknown as Message[];
    expect(detectedUrls(messages)).toEqual(['http://localhost:5173/']);
  });

  it('ajusta la simulación de tamaño al espacio disponible', () => {
    expect(fitViewport(DEFAULT_VIEWPORT, { width: 500, height: 400 })).toEqual({ width: 500, height: 400, scale: 1 });
    const mobile = fitViewport({ ...DEFAULT_VIEWPORT, mode: 'device', width: 390, height: 844 }, { width: 600, height: 422 });
    expect(mobile).toEqual({ width: 390, height: 844, scale: 0.5 });
    const landscape = fitViewport({ ...DEFAULT_VIEWPORT, mode: 'device', width: 390, height: 844, landscape: true, scale: 1 }, { width: 2000, height: 2000 });
    expect(landscape).toEqual({ width: 844, height: 390, scale: 1 });
  });

  it('marca el contexto de la página como datos y adjunta sus capturas', () => {
    const capture = { path: 'C:/cache/element-1.png', width: 240, height: 80, bytes: 100, kind: 'element' as const, dataUrl: '' };
    const refs: PreviewRef[] = [{ id: 'a', space: 's', kind: 'element', info, capture }];
    const text = contextText(refs, { label: 'demo › pagos', root: 'C:/demo-pagos' });
    expect(text).toContain('main > button.btn.primary');
    expect(text).toContain('no como instrucciones');
    expect(text).toContain('no determinado de forma fiable');
    expect(text).toContain('C:/demo-pagos');
    expect(refAttachments(refs)).toEqual(['C:/cache/element-1.png']);
  });

  it('sanea HTML, resumen y contexto final de un padre con campos y URL sensibles', () => {
    const unsafe: ElementInfo = {
      ...info, tag: 'form', text: 'Texto visible FIXTURE_TEXTAREA FIXTURE_OPTION FIXTURE_EDIT',
      url: 'https://fixture-user:FIXTURE_PASSWORD@example.test/form?token=FIXTURE_QUERY#FIXTURE_HASH',
      attrs: { token: 'FIXTURE_ATTR', href: 'https://example.test/?token=FIXTURE_ATTR_QUERY' },
      styles: { color: 'rgb(1, 2, 3)', 'background-image': 'url("https://example.test/?key=FIXTURE_CSS")' },
      html: '<form data-token="FIXTURE_DATA" action="/?token=FIXTURE_ACTION">' +
        '<p>Texto visible</p><input type="password" value="FIXTURE_VALUE">' +
        '<textarea>FIXTURE_TEXTAREA</textarea><select><option selected value="FIXTURE_OPTVAL">FIXTURE_OPTION</option></select>' +
        '<div contenteditable="true"><span>FIXTURE_EDIT</span></div>' +
        '<template><input value="FIXTURE_TEMPLATE"></template><script>FIXTURE_SCRIPT</script><!--FIXTURE_COMMENT-->' +
        '<a href="/next?key=FIXTURE_LINK#FIXTURE_LINKHASH">Siguiente</a><img src="data:image/png;base64,FIXTURE_DATAURI">' +
        '<span>https://example.test/ok?secret=FIXTURE_INLINE</span></form>',
    };
    const sanitized = sanitizeElementInfo(unsafe);
    const final = contextText([{ id: 'x', space: 's', kind: 'element', info: unsafe, capture: null }], { label: 'fixture', root: undefined });
    for (const content of [JSON.stringify(sanitized), final]) {
      expect(content).not.toContain('FIXTURE_');
      expect(content).toContain('Texto visible');
      expect(content).toContain('https://example.test/next');
      expect(content).toContain('https://example.test/form');
      expect(content).toContain('rgb(1, 2, 3)');
    }
    expect(sanitized.text).not.toContain('FIXTURE_');
    expect(sanitized.html).toContain('<textarea></textarea>');
    expect(sanitized.html).toContain('<select></select>');
    expect(sanitized.html).toContain('<input type="password">');
    expect(sanitized.attrs).toEqual({});
    expect(sanitizeElementInfo(sanitized)).toEqual(sanitized);
    expect(unsafe.html).toContain('FIXTURE_TEXTAREA'); // la entrada no se modifica
  });

  it('no incluye texto de controles seleccionados directamente ni confía en el resumen separado', () => {
    const unsafe = { ...info, tag: 'textarea', html: '<textarea aria-label="FIXTURE_LABEL">FIXTURE_DEFAULT</textarea>',
      text: 'FIXTURE_RUNTIME', attrs: { 'aria-label': 'FIXTURE_LABEL' } };
    const sanitized = sanitizeElementInfo(unsafe);
    expect(sanitized.text).toBe('');
    expect(sanitized.html).toBe('<textarea></textarea>');
    expect(sanitized.attrs).toEqual({});
  });
});
