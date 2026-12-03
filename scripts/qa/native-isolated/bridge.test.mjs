import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createServer } from 'node:net';
import { createInterface } from 'node:readline';
import { keyEvents, expression, connectBridge } from './bridge.mjs';

test('teclas y modificadores para Input.dispatchKeyEvent', () => {
  const [down, up] = keyEvents('Control+Comma');
  assert.equal(down.type, 'rawKeyDown'); assert.equal(up.type, 'keyUp');
  assert.equal(down.modifiers, 2); assert.equal(down.windowsVirtualKeyCode, 188); assert.equal(down.key, ',');
  assert.equal(keyEvents('ArrowRight')[0].code, 'ArrowRight');
  const [enter] = keyEvents('Enter');
  assert.equal(enter.type, 'keyDown'); assert.equal(enter.text, '\r');
  assert.equal(keyEvents('Control+Enter')[0].type, 'rawKeyDown');
  assert.throws(() => keyEvents('Hyper+A'), /modificador/);
  assert.throws(() => keyEvents('F13'), /tecla/);
});

test('evaluate solo acepta funciones y serializa el argumento', () => {
  assert.equal(expression((a) => a + 1, 2), '((a) => a + 1)(2)');
  assert.throws(() => expression('alert(1)'), /función/);
});

test('handshake con token, errores de método y cierre', async (t) => {
  const seen = [];
  const server = createServer((socket) => {
    const lines = createInterface({ input: socket });
    let authed = false;
    lines.on('line', (line) => {
      const m = JSON.parse(line); seen.push(m);
      if (!authed) { if (m.token === 'secreto') { authed = true; socket.write('{"ready":true}\n'); } else socket.destroy(); return; }
      if (m.method !== 'Runtime.evaluate') return socket.write(JSON.stringify({ id: m.id, error: 'QA: método CDP no autorizado' }) + '\n');
      const value = m.params.expression.includes('location.href') ? 'http://tauri.localhost/index.html' : 42;
      const reply = m.params.expression.includes('throw') ? { exceptionDetails: { text: 'Uncaught', exception: { value: 'QA: sesión sin acreditar' } } } : { result: { value } };
      socket.write(JSON.stringify({ id: m.id, result: reply }) + '\n');
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => server.close());
  const port = server.address().port;
  await assert.rejects(connectBridge(port, 'otro', { timeout: 500 }));
  const browser = await connectBridge(port, 'secreto');
  assert.equal(browser.page.url(), 'http://tauri.localhost/index.html');
  assert.equal(browser.contexts().flatMap((c) => c.pages()).length, 1);
  assert.equal(await browser.page.evaluate(() => 6 * 7), 42);
  await assert.rejects(browser.page.evaluate(() => { throw new Error('x'); }), /sesión sin acreditar/);
  await assert.rejects(browser.page.keyboard.press('Enter'), /no autorizado/);
  await browser.close();
  await assert.rejects(browser.page.evaluate(() => 1), /cerrado/);
  assert.deepEqual(seen.filter((m) => m.token).map((m) => m.token), ['otro', 'secreto'], 'el token erróneo no abre sesión');
});

test('un cierre abrupto (ECONNRESET) rechaza lo pendiente sin tumbar el proceso', async (t) => {
  // 1.0.14: la supervisión de recursos detiene la aplicación y el socket llega como ECONNRESET.
  const server = createServer((socket) => {
    const lines = createInterface({ input: socket });
    let authed = false;
    lines.on('line', (line) => {
      const m = JSON.parse(line);
      if (!authed) { authed = true; socket.write('{"ready":true}\n'); return; }
      if (m.params?.expression?.includes('location.href')) return socket.write(JSON.stringify({ id: m.id, result: { result: { value: 'http://tauri.localhost/' } } }) + '\n');
      socket.resetAndDestroy();
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => server.close());
  const browser = await connectBridge(server.address().port, 'secreto');
  await assert.rejects(browser.page.evaluate(() => 1), /cerrado/);
  await new Promise((r) => setTimeout(r, 50));
});
