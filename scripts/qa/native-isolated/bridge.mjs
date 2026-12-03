// Cliente del puente CDP de la compilación QA (DUO-AUD-0047). Sustituye a connectOverCDP: WebView2 158
// embebido no abre el puerto de depuración remota, así que la aplicación QA expone en 127.0.0.1 un canal
// propio sobre ICoreWebView2::CallDevToolsProtocolMethod. Una sola conexión, autenticada con el token de
// activación, y la lista cerrada de métodos que admite el backend.
import { connect } from 'node:net';
import { createInterface } from 'node:readline';
import { writeFileSync } from 'node:fs';

const KEYS = {
  ArrowRight: { code: 'ArrowRight', vk: 39 }, ArrowLeft: { code: 'ArrowLeft', vk: 37 }, ArrowUp: { code: 'ArrowUp', vk: 38 },
  ArrowDown: { code: 'ArrowDown', vk: 40 }, Home: { code: 'Home', vk: 36 }, End: { code: 'End', vk: 35 },
  Enter: { code: 'Enter', vk: 13, text: '\r' }, Escape: { code: 'Escape', vk: 27 }, Tab: { code: 'Tab', vk: 9 }, Comma: { code: 'Comma', vk: 188, key: ',' },
};
const MODIFIERS = { Alt: 1, Control: 2, Meta: 4, Shift: 8 };

/** Traduce «Control+Comma» a los parámetros de Input.dispatchKeyEvent. */
export function keyEvents(combo) {
  const parts = combo.split('+');
  const name = parts.pop();
  const modifiers = parts.reduce((m, p) => { if (!(p in MODIFIERS)) throw new Error('QA: modificador desconocido ' + p); return m | MODIFIERS[p]; }, 0);
  const k = KEYS[name] ?? (/^[a-z0-9]$/i.test(name) ? { code: 'Key' + name.toUpperCase(), vk: name.toUpperCase().charCodeAt(0), key: name } : null);
  if (!k) throw new Error('QA: tecla desconocida ' + name);
  const base = { modifiers, key: k.key ?? name, code: k.code, windowsVirtualKeyCode: k.vk, nativeVirtualKeyCode: k.vk };
  // Una tecla con carácter (Enter) se emite como keyDown con texto, igual que un teclado real: así
  // genera también el evento de carácter que activa un <button> enfocado.
  if (k.text && !(modifiers & ~MODIFIERS.Shift)) return [{ type: 'keyDown', ...base, text: k.text, unmodifiedText: k.text }, { type: 'keyUp', ...base }];
  return [{ type: 'rawKeyDown', ...base }, { type: 'keyUp', ...base }];
}

/** Expresión evaluable de una función y su argumento (mismo contrato que page.evaluate). */
export function expression(fn, arg) {
  if (typeof fn !== 'function') throw new Error('QA: evaluate requiere una función');
  return `(${fn.toString()})(${arg === undefined ? '' : JSON.stringify(arg)})`;
}

export async function connectBridge(port, token, { timeout = 5000 } = {}) {
  const socket = connect({ host: '127.0.0.1', port });
  await new Promise((resolve, reject) => { socket.once('connect', resolve); socket.once('error', reject); setTimeout(() => reject(new Error('QA: puente sin respuesta')), timeout).unref(); });
  const lines = createInterface({ input: socket });
  const waiting = new Map();
  let next = 1, ready, closed = false;
  const readyP = new Promise((resolve, reject) => { ready = { resolve, reject }; });
  lines.on('line', (line) => {
    const msg = JSON.parse(line);
    if (msg.ready) return ready.resolve();
    const w = waiting.get(msg.id); if (!w) return;
    waiting.delete(msg.id);
    msg.error ? w.reject(new Error(msg.error)) : w.resolve(msg.result);
  });
  // Un cierre abrupto (la supervisión de recursos detiene la aplicación) llega como ECONNRESET: se trata como
  // cierre y las peticiones pendientes fallan, en lugar de un 'error' sin manejar que tumbe al lanzador.
  socket.on('error', () => socket.destroy());
  lines.on('error', () => {});
  socket.on('close', () => { closed = true; ready.reject(new Error('QA: puente cerrado')); for (const w of waiting.values()) w.reject(new Error('QA: puente cerrado')); waiting.clear(); });
  socket.write(JSON.stringify({ token }) + '\n');
  await Promise.race([readyP, new Promise((_, r) => setTimeout(() => r(new Error('QA: puente sin autorización')), timeout).unref())]);
  const call = (method, params = {}) => new Promise((resolve, reject) => {
    if (closed) return reject(new Error('QA: puente cerrado'));
    const id = next++; waiting.set(id, { resolve, reject });
    socket.write(JSON.stringify({ id, method, params }) + '\n');
  });
  let href = '';
  const page = {
    url: () => href,
    async evaluate(fn, arg) {
      const r = await call('Runtime.evaluate', { expression: expression(fn, arg), awaitPromise: true, returnByValue: true, userGesture: true });
      if (r.exceptionDetails) { const e = r.exceptionDetails.exception; throw new Error(String(e?.description ?? e?.value ?? r.exceptionDetails.text ?? 'QA: excepción en la página')); }
      return r.result?.value;
    },
    keyboard: { async press(combo) { for (const e of keyEvents(combo)) await call('Input.dispatchKeyEvent', e); } },
    /** Emula `prefers-reduced-motion` ('' restaura la del sistema). Única emulación que admite el backend. */
    async emulateReducedMotion(value) { await call('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value }] }); },
    async screenshot({ path }) { const r = await call('Page.captureScreenshot', { format: 'png' }); writeFileSync(path, Buffer.from(r.data, 'base64')); },
  };
  const browser = {
    page,
    // Una única página por construcción: el backend deniega ventanas nuevas.
    contexts: () => [{ pages: () => [page] }],
    async refresh() { href = await page.evaluate(() => location.href); },
    async close() { lines.close(); socket.end(); socket.destroy(); },
  };
  await browser.refresh();
  return browser;
}
