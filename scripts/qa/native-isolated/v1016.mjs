// QA nativa 1.0.16 (Clarity & Refinement) en la aplicación compilada: Tauri + WebView2 reales en Windows.
// Lo que Chromium no podía acreditar: escalado REAL del monitor (WM_DPICHANGED, no emulación de
// viewport), tamaño físico de la ventana, la WebView2 hija de Live Preview (dónde pinta de verdad,
// aislamiento IPC y ocultación bajo diálogos), visores ampliados, foco con teclado y diálogos centrados.
// Solo fixtures locales (ningún proveedor real) y la ventana del PID propio.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { join, basename } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const MAGENTA = 'FF00AA';
const PAGE = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Fixture QA 1.0.16</title>
<style>html,body{margin:0;height:100%;background:#ff00aa;color:#fff;font:16px system-ui}main{padding:24px}</style></head>
<body><main><h1 id="fixture">Live Preview nativo · fixture</h1><p>Página local servida por el lanzador QA.</p></main>
<script>(async()=>{const T=window.__TAURI_INTERNALS__;const r={};const tries=[['live_preview_state',{space:'qa-project'}],['qa_ready',{}],['plugin:event|emit',{event:'qa-lp',payload:null}]];for(const [c,a] of tries){if(!T||typeof T.invoke!=='function'){r[c]='sin-invoke';continue;}try{const v=await Promise.race([T.invoke(c,a).then(()=>'ok'),new Promise((ok)=>setTimeout(()=>ok('sin-respuesta'),4000))]);r[c]=v;}catch(e){r[c]='rechazado: '+String((e&&e.message)||e).slice(0,160);}}const q=new URLSearchParams({tauri:typeof T,webview:String(!!(window.chrome&&window.chrome.webview)),dpr:String(devicePixelRatio),ipc:JSON.stringify(r)});fetch('/beacon?'+q).catch(()=>{});})();</script>
</body></html>`;

/** Servidor loopback propio del lanzador: la única dirección que admite el contrato QA para Live Preview. */
export async function previewServer() {
  const beacons = [];
  const server = createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    if (url.pathname === '/beacon') { beacons.push(Object.fromEntries(url.searchParams)); res.writeHead(204).end(); return; }
    if (url.pathname === '/favicon.ico') { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }).end(PAGE);
  });
  await new Promise((res, rej) => { server.once('error', rej); server.listen(0, '127.0.0.1', res); });
  return { url: `http://127.0.0.1:${server.address().port}/`, beacons, close: () => new Promise((r) => server.close(r)) };
}

export async function v1016Steps(ctx) {
  const { step, page, invoke, until, result, out, evidence, here, closeOverlays, openSettings, settingsNav, closeSettings,
    newChat14, newDuoChat, typeComposer, sendComposer, clickText } = ctx;
  const pid = result.pid;
  const v = result.v1016 = { notTested: [] };
  const prefix = join(out, basename(evidence, '.json') + '-1016-');
  const shot = (name) => page.screenshot({ path: prefix + name + '.png' });
  const ps = (script, args, ms = 60000) => JSON.parse(execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', join(here, script), ...args],
    { encoding: 'utf8', timeout: ms, windowsHide: true }).trim().split(/\r?\n/).at(-1));
  const win = (action, extra = []) => ps('window.ps1', ['-TargetPid', String(pid), '-Action', action, ...extra]);
  const display = (action, extra = []) => ps('display-scale.ps1', ['-Action', action, ...extra], 90000);
  const capture = (name) => win('Capture', ['-Out', prefix + name + '.png']);
  const locate = (name) => win('Locate', ['-Color', MAGENTA, '-Out', prefix + name + '.png']).found;
  const size = async (w, h) => {
    const info = win('Size', ['-Width', String(w), '-Height', String(h)]);
    // La ventana puede no admitir el tamaño (área de trabajo); se acepta el CSS que resulte y se registra.
    await until(async () => { const m = await page.evaluate(() => [innerWidth, innerHeight]); return Math.abs(m[0] - w) <= 2 && Math.abs(m[1] - h) <= 2; }, `ventana ${w}×${h}`, 8000)
      .catch(() => null);
    await delay(350);
    return info;
  };
  // Geometría de la interfaz real: reflujo, barra de título, Dock y compositor.
  const shell = () => page.evaluate(() => {
    const r = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height, right: b.right, bottom: b.bottom }; };
    const project = document.querySelector('.capsule-project');
    const agent = document.querySelector('.agent-btn'), model = document.querySelector('.model-btn');
    const a = r(agent), m = r(model);
    const titleControls = [...document.querySelectorAll('.titlebar button, header button')].filter((b) => b.getClientRects().length).map(r);
    return {
      dpr: devicePixelRatio, width: innerWidth, height: innerHeight,
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      bodyOverflowX: document.body.scrollWidth - document.body.clientWidth,
      dock: r(document.querySelector('nav.dock')),
      project: project ? { visible: project.clientWidth, full: project.scrollWidth, text: project.textContent } : null,
      capsule: r(document.querySelector('.title-capsule')),
      composer: r(document.querySelector('.composer')),
      send: r(document.querySelector('.send-btn')),
      agentModelGap: a && m ? Math.round((m.x - a.right) * 100) / 100 : null,
      // Ancho real del viewport (con DPR no entero es fraccionario; innerWidth se redondea).
      viewport: { w: document.documentElement.getBoundingClientRect().width, h: visualViewport?.height ?? innerHeight },
      titleControlsOutside: titleControls.filter((b) => !(b.x >= -0.5 && b.y >= -0.5 && b.right <= document.documentElement.getBoundingClientRect().width + 1)),
      titleControls: titleControls.length,
    };
  });
  const checkShell = (s, label) => {
    assert(s.overflowX <= 0 && s.bodyOverflowX <= 0, label + ': desbordamiento horizontal ' + JSON.stringify(s));
    assert(s.dock && Math.abs(s.dock.w - 56) <= 0.5, label + ': Dock ' + JSON.stringify(s.dock));
    assert(s.titleControls > 0 && s.titleControlsOutside.length === 0, label + ': controles de la barra de título fuera de la ventana ' + JSON.stringify({ viewport: s.viewport, inner: [s.width, s.height], dpr: s.dpr, count: s.titleControls, outside: s.titleControlsOutside }));
    if (s.project) assert(s.project.full <= s.project.visible + 1, label + ': proyecto recortado ' + JSON.stringify(s.project));
    if (s.composer) assert(s.composer.bottom <= s.height + 0.5 && s.composer.x >= -0.5 && s.composer.right <= s.width + 0.5, label + ': compositor fuera de la ventana');
    if (s.send) assert(s.send.bottom <= s.height + 0.5 && s.send.right <= s.width + 0.5, label + ': botón Enviar fuera de la ventana');
    if (s.agentModelGap !== null) assert(s.agentModelGap >= 0, label + ': Agente y Modelo se solapan ' + s.agentModelGap);
  };
  // Diálogo abierto centrado y dentro de la ventana.
  const dialogBox = (selector) => page.evaluate((sel) => {
    const d = document.querySelector(sel); if (!d) return null; const b = d.getBoundingClientRect();
    return { x: b.x, y: b.y, w: b.width, h: b.height, dx: Math.abs(b.x + b.width / 2 - innerWidth / 2), dy: Math.abs(b.y + b.height / 2 - innerHeight / 2),
      inside: b.x >= -0.5 && b.y >= -0.5 && b.right <= innerWidth + 0.5 && b.bottom <= innerHeight + 0.5, vw: innerWidth, vh: innerHeight };
  }, selector);

  // ¿Sigue la WebView2 la escala que ya tiene la ventana? Se registra el valor real en lugar de
  // abortar toda la sesión: primero 30 s sin tocar nada y, si no, tras un redimensionado. El
  // dictamen se emite al final en un paso propio (no se oculta: ese paso falla si no la siguió).
  const dprNow = () => page.evaluate(() => devicePixelRatio);
  const followScale = async (scale) => {
    const want = scale / 100, t0 = Date.now(), samples = [];
    for (let i = 0; i < 60; i++) {
      const d = await dprNow(); samples.push(d);
      if (Math.abs(d - want) < 0.01) return { followed: true, dpr: d, afterMs: Date.now() - t0, viaResize: false };
      await delay(500);
    }
    const stuck = samples.at(-1);
    // Diagnóstico antes de tocar la ventana: CSS frente a físico y cronología de valores.
    const css = await page.evaluate(() => ({ dpr: devicePixelRatio, inner: [innerWidth, innerHeight], outer: [outerWidth, outerHeight],
      screen: [screen.width, screen.height], vv: visualViewport?.scale ?? null }));
    const info = win('Info');
    const timeline = samples.map((d, i) => [i * 500, d]).filter(([, d], i) => i === 0 || d !== samples[i - 1]);
    const diag = { css, client: [info.clientWidth, info.clientHeight], windowDpi: info.windowDpi,
      physicalOverCss: [info.clientWidth / css.inner[0], info.clientHeight / css.inner[1]], timeline };
    await size(1024, 640); await size(1366, 768);
    for (let i = 0; i < 20; i++) {
      const d = await dprNow();
      if (Math.abs(d - want) < 0.01) return { followed: true, dpr: d, afterMs: Date.now() - t0, viaResize: true, stuckAt: stuck, diag };
      await delay(500);
    }
    return { followed: false, dpr: await dprNow(), stuckAt: stuck, afterMs: Date.now() - t0, diag };
  };
  v.dpiFollow = [];

  // ---------------- DPI nativo + tamaños de ventana + reflujo ----------------
  await step('1.0.16 · DPI nativo de Windows, ventanas pequeñas y reflujo', async () => {
    await closeOverlays();
    await newChat14('claude');
    const before = display('Get');
    const max = display('Max');
    v.display = { before, max };
    const matrix = [];
    try {
      for (const scale of [100, 125, 150, 200]) {
        if (!max.available.includes(scale)) { v.notTested.push({ scale, reason: `el monitor del runner (${max.width}×${max.height}) solo admite ${max.available.join('/')} %` }); continue; }
        const set = display('Set', ['-Scale', String(scale)]);
        assert(set.applied, 'Windows no aplicó la escala ' + scale + ': ' + JSON.stringify(set));
        const dpi = Math.round(96 * scale / 100);
        const wInfo = await until(async () => { const i = win('Info'); return i.windowDpi === dpi ? i : null; }, 'DPI de la ventana ' + scale + ' %', 15000);
        const follow = await followScale(scale);
        v.dpiFollow.push({ scale, windowDpi: wInfo.windowDpi, monitorDpi: wInfo.monitorDpi, ...follow });
        if (!follow.followed) continue;
        const dpr = follow.dpr;
        const workLogical = { width: wInfo.work.width / (scale / 100), height: wInfo.work.height / (scale / 100) };
        for (const [w, h] of [[1366, 768], [1024, 640], [760, 520]]) {
          if (w > workLogical.width || h > workLogical.height) { v.notTested.push({ scale, size: `${w}×${h}`, reason: `no cabe en el área de trabajo lógica ${Math.floor(workLogical.width)}×${Math.floor(workLogical.height)}` }); continue; }
          const sized = await size(w, h);
          const s = await shell();
          try { checkShell(s, `${scale} % ${w}×${h}`); } catch (e) { capture(`fallo-${scale}-${w}x${h}`); throw e; }
          await openSettings();
          await delay(450);
          const settings = await dialogBox('.settings-dialog[open]');
          assert(settings && settings.inside && settings.dx <= 1 && settings.dy <= 1, `Ajustes ${scale} % ${w}×${h}: ` + JSON.stringify(settings));
          if (w === 760) await shot(`ajustes-${scale}-${w}x${h}`);
          await closeSettings();
          if (w === 760 || w === 1366) capture(`shell-${scale}-${w}x${h}`);
          matrix.push({ scale, size: `${w}×${h}`, dpr, windowDpi: sized.windowDpi, physical: `${sized.clientWidth}×${sized.clientHeight}`, css: `${s.width}×${s.height}`,
            project: s.project, agentModelGap: s.agentModelGap, settingsCenter: [settings.dx, settings.dy] });
        }
      }
    } finally {
      try { display('Set', ['-Scale', '100']); } catch (e) { v.restoreError = String(e); }
      await until(async () => (await page.evaluate(() => devicePixelRatio)) === 1, 'restauración al 100 %', 15000).catch(() => null);
      await size(1360, 768);
      v.restoredDpr = await dprNow();
    }
    v.dpi = matrix;
    if (!v.dpiFollow.some((f) => f.scale !== 100)) assert.fail('ninguna escala distinta de 100 % disponible: DPI nativo no acreditado');
  });

  // ---------------- Live Preview nativo ----------------
  await step('1.0.16 · Live Preview nativo: colocación física, ampliación, foco, aislamiento y diálogos', async () => {
    const srv = await previewServer();
    const lp = v.livePreview = {};
    try {
      await closeOverlays();
      await size(1366, 768);
      await page.evaluate(() => document.querySelector('#workbench-toggle')?.click());
      await until(() => page.evaluate(() => !!document.querySelector('#workbench[open]')), 'Workbench abierto', 8000);
      await until(() => clickText('#workbench [role="tab"]', /^Live Preview$/), 'pestaña Live Preview', 8000);
      await until(() => page.evaluate(() => !!document.querySelector('.lp-address input')), 'dirección de Live Preview', 10000);
      await page.evaluate((url) => {
        const input = document.querySelector('.lp-address input'); input.focus();
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, url);
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.closest('form').requestSubmit();
      }, srv.url);
      const state = await until(async () => { const s = await invoke('live_preview_state', { space: 'qa-project' }); return s?.alive && s.nav?.url?.startsWith(srv.url) && !s.nav.loading ? s : null; }, 'página cargada en la WebView2 hija', 20000);
      lp.state = { alive: state.alive, url: state.nav.url };
      const beacon = await until(async () => srv.beacons.at(-1) ?? null, 'baliza de la página', 25000);
      // Aislamiento: la página no puede usar los puentes IPC de Duovra.
      // docs/live-preview.md, capa 5: en el marco principal Tauri define __TAURI_INTERNALS__ como no
      // configurable y sigue visible; lo que se exige es que ninguna orden enviada con él se ejecute.
      const ipc = JSON.parse(beacon.ipc ?? '{}');
      assert(Object.keys(ipc).length === 3 && Object.values(ipc).every((r) => r !== 'ok'), 'la página pudo invocar comandos: ' + beacon.ipc);
      assert.equal(beacon.webview, 'false', 'la página ve chrome.webview');
      lp.isolation = beacon;
      await delay(900);
      // Dónde pinta realmente la WebView2 hija frente al hueco del DOM (px físicos).
      const placed = async (label) => {
        const frame = await page.evaluate(() => { const b = document.querySelector('.lp-frame').getBoundingClientRect(); return { x: b.x * devicePixelRatio, y: b.y * devicePixelRatio, w: b.width * devicePixelRatio, h: b.height * devicePixelRatio, dpr: devicePixelRatio }; });
        const found = await until(async () => locate(label) ?? null, 'WebView2 hija visible · ' + label, 8000);
        const err = Math.max(Math.abs(found.x - frame.x), Math.abs(found.y - frame.y), Math.abs(found.width - frame.w), Math.abs(found.height - frame.h));
        assert(err <= 3, `${label}: la WebView2 hija no coincide con su hueco (error ${err.toFixed(1)} px) ` + JSON.stringify({ frame, found }));
        return { frame, found, error: Math.round(err * 10) / 10 };
      };
      lp.inline = await placed('lp-integrado');
      // Un diálogo de Duovra encima oculta la vista nativa (siempre pinta sobre el HTML).
      // Sin closeOverlays (cerraría el Workbench): el botón Ajustes del Dock, con Live Preview a la vista.
      await page.evaluate(() => document.querySelector('nav.dock button[aria-label="Ajustes"]').click());
      await until(() => page.evaluate(() => !!document.querySelector('.settings-dialog[open]')), 'ajustes sobre Live Preview', 8000);
      assert(await page.evaluate(() => !!document.querySelector('.lp-frame')), 'Ajustes cerró el Workbench: la prueba de ocultación no sería válida');
      await delay(700);
      lp.hiddenUnderDialog = locate('lp-bajo-ajustes');
      assert.equal(lp.hiddenUnderDialog, null, 'la WebView2 hija sigue visible encima de Ajustes');
      await page.keyboard.press('Escape');
      await until(() => page.evaluate(() => !document.querySelector('.settings-dialog[open]')), 'cierre de ajustes', 5000);
      await delay(700);
      lp.afterDialog = await placed('lp-tras-ajustes');
      // Ampliación: foco al control, Tab/Mayús+Tab dentro, fondo inerte, estado conservado y recolocación nativa.
      const identity = await page.evaluate(() => { window.__qa16 = { root: document.querySelector('.lp-root'), input: document.querySelector('.lp-address input') }; return true; });
      assert(identity);
      lp.cycles = [];
      for (let cycle = 0; cycle < 2; cycle++) {
        // Como un usuario de teclado: foco en Ampliar y Enter (un .click() programático no mueve el foco y
        // la vista devolvería el foco a lo que lo tuviera antes).
        await page.evaluate(() => document.querySelector('[data-lp-expand]').focus());
        await page.keyboard.press('Enter');
        await until(() => page.evaluate(() => !!document.querySelector('.lp-expanded') && document.activeElement?.hasAttribute('data-lp-expand')), 'vista ampliada con foco', 6000);
        for (const key of [...Array(14).fill('Tab'), ...Array(14).fill('Shift+Tab')]) {
          await page.keyboard.press(key);
          assert(await page.evaluate(() => document.querySelector('.lp-expanded').contains(document.activeElement)), 'el foco salió de la vista ampliada con ' + key);
        }
        const st = await page.evaluate(() => ({ stable: window.__qa16.root === document.querySelector('.lp-root') && window.__qa16.input === document.querySelector('.lp-address input'),
          // Los tooltips (#app-tooltip, sin nada enfocable) acompañan a los controles de la propia vista
          // ampliada y deben verse; cualquier otro nodo del fondo tiene que quedar inerte.
          isolated: [...document.body.children].filter((el) => el instanceof HTMLElement && !el.classList.contains('lp-expanded') && !el.contains(document.querySelector('.lp-expanded'))
            && !(el.getAttribute('role') === 'tooltip' && !el.querySelector('button, input, select, textarea, a[href], [tabindex]'))).every((el) => el.inert),
          // Detalle de lo que no quedó inerte (para distinguir un fondo alcanzable de un nodo decorativo).
          outside: [...document.body.children].filter((el) => el instanceof HTMLElement && !el.classList.contains('lp-expanded') && !el.inert)
            .map((el) => ({ tag: el.tagName, id: el.id, cls: String(el.className).slice(0, 80), hidden: el.getAttribute('aria-hidden'), role: el.getAttribute('role'),
              focusable: el.querySelectorAll('button, input, select, textarea, a[href], [tabindex]:not([tabindex="-1"])').length, text: (el.textContent ?? '').trim().slice(0, 80) })) }));
        assert(st.stable && st.isolated, 'estado/aislamiento de la vista ampliada ' + JSON.stringify(st));
        // Los tooltips salen con una animación breve: pasado ese tiempo no deben acumularse en el DOM.
        await delay(600);
        st.tooltipsAfter = await page.evaluate(() => document.querySelectorAll('[role="tooltip"]').length);
        assert(st.tooltipsAfter <= 1, 'tooltips acumulados tras el recorrido con Tab: ' + st.tooltipsAfter);
        await delay(700);
        const expanded = await placed('lp-ampliado-' + cycle);
        const live = await invoke('live_preview_state', { space: 'qa-project' });
        assert(live.alive && live.nav.url.startsWith(srv.url), 'la página se recargó o perdió al ampliar');
        await page.keyboard.press('Escape');
        await until(() => page.evaluate(() => !document.querySelector('.lp-expanded') && document.activeElement?.hasAttribute('data-lp-expand')), 'reducción con foco restaurado', 6000);
        await delay(700);
        const back = await placed('lp-reducido-' + cycle);
        lp.cycles.push({ expanded: expanded.error, reduced: back.error, stable: st.stable, isolated: st.isolated, tooltipsDuringTab: st.outside.length, tooltipsAfter: st.tooltipsAfter });
      }
      // Inspección: activar y salir (botón y Escape) sin perder la página. Se espera a que la interfaz
      // refleje cada estado antes de volver a pulsar, como haría una persona.
      const inspectBtn = () => page.evaluate(() => document.querySelector('.lp-tool-group .lp-tool').click());
      const inspectUi = (on) => until(() => page.evaluate((v) => /Seleccionando/.test(document.querySelector('.lp-tool-group .lp-tool')?.textContent ?? '') === v, on), 'botón de inspección ' + on, 6000);
      const inspectState = (on, what) => until(async () => (await invoke('live_preview_state', { space: 'qa-project' })).inspecting === on, what, 6000);
      await inspectBtn(); await inspectState(true, 'inspección activada'); await inspectUi(true);
      await inspectBtn(); await inspectState(false, 'inspección desactivada con el botón'); await inspectUi(false);
      await inspectBtn(); await inspectState(true, 'inspección activada de nuevo'); await inspectUi(true);
      await page.keyboard.press('Escape'); await inspectState(false, 'inspección desactivada con Escape'); await inspectUi(false);
      assert(await page.evaluate(() => !!document.querySelector('#workbench[open] .lp-frame')), 'Escape en la inspección cerró Workbench');
      lp.inspection = true;
      // A 150 % (si el runner lo admite) la colocación sigue siendo exacta con la vista abierta.
      const followed = v.dpiFollow.filter((f) => f.followed).map((f) => f.scale);
      const dyn = followed.includes(150) ? 150 : followed.includes(125) ? 125 : null;
      if (dyn) {
        display('Set', ['-Scale', String(dyn)]);
        lp.scaleFollow = await followScale(dyn);
        assert(lp.scaleFollow.followed, 'DPI con Live Preview abierto: ' + JSON.stringify(lp.scaleFollow));
        await size(1024, 640);
        await delay(1200);
        lp.atScale = { scale: dyn, ...(await placed('lp-' + dyn)) };
        display('Set', ['-Scale', '100']);
        lp.backTo100 = await followScale(100);
        await size(1366, 768);
      } else v.notTested.push({ area: 'Live Preview con cambio de escala', reason: 'ninguna escala distinta de 100 % en la que la WebView2 siguiera el DPI (ver dpiFollow)' });
      // Cerrar Workbench oculta la vista nativa.
      await page.evaluate(() => document.querySelector('#workbench-toggle')?.click());
      await until(() => page.evaluate(() => !document.querySelector('#workbench[open]')), 'Workbench cerrado', 6000);
      await delay(700);
      lp.hiddenWithWorkbenchClosed = locate('lp-workbench-cerrado');
      assert.equal(lp.hiddenWithWorkbenchClosed, null, 'la WebView2 hija queda visible con Workbench cerrado');
      await invoke('live_preview_close', { space: 'qa-project' });
    } finally {
      await srv.close();
    }
  });

  // ---------------- Visores ampliados ----------------
  await step('1.0.16 · visores: ampliar/volver sin perder estado, centrado y foco', async () => {
    await closeOverlays();
    await size(1366, 768);
    await newChat14('claude');
    await typeComposer('[QA:VISUAL-CLAUDE] Muestra el panel');
    await sendComposer();
    await until(() => page.evaluate(() => [...document.querySelectorAll('button.code-copy')].some((b) => /Vista previa/.test(b.textContent))), 'visuales en la respuesta', 20000);
    await page.evaluate(() => [...document.querySelectorAll('button.code-copy')].find((b) => /Vista previa/.test(b.textContent)).click());
    await until(() => page.evaluate(() => !!document.querySelector('#workbench[open] .visual-embedded')), 'visor en Workbench', 10000);
    const sizes = [];
    for (const [w, h] of [[760, 520], [1366, 768]]) {
      await size(w, h);
      await page.evaluate(() => { window.__qa16v = { dialog: document.querySelector('.visual-embedded'), first: document.querySelector('.visual-embedded .visual-viewer') }; });
      await page.evaluate(() => [...document.querySelectorAll('.visual-embedded button[aria-label="Ampliar vista"]')][0].focus());
      await page.keyboard.press('Enter');
      await until(() => page.evaluate(() => !!document.querySelector('.visual-expanded') && document.activeElement?.hasAttribute('data-collapse-visual')), 'visor ampliado con foco', 6000);
      const box = await dialogBox('.visual-expanded');
      const stable = await page.evaluate(() => window.__qa16v.dialog === document.querySelector('.visual-expanded') && window.__qa16v.first === document.querySelector('.visual-expanded .visual-viewer'));
      assert(box.inside && box.dx <= 1 && box.dy <= 1 && stable, `visor ampliado ${w}×${h}: ` + JSON.stringify({ box, stable }));
      for (const key of ['Tab', 'Tab', 'Tab', 'Shift+Tab', 'Shift+Tab', 'Shift+Tab']) {
        await page.keyboard.press(key);
        assert(await page.evaluate(() => document.querySelector('.visual-expanded').contains(document.activeElement)), 'foco fuera del visor ampliado');
      }
      await shot(`visor-ampliado-${w}x${h}`);
      await page.keyboard.press('Escape');
      await until(() => page.evaluate(() => !!document.querySelector('.visual-embedded') && document.activeElement?.getAttribute('aria-label') === 'Ampliar vista'), 'vuelta con foco al control', 6000);
      assert(await page.evaluate(() => window.__qa16v.dialog === document.querySelector('.visual-embedded')), 'el visor se recreó al volver');
      sizes.push({ size: `${w}×${h}`, center: [box.dx, box.dy], stable });
    }
    // Widget: la misma acción en el visor interactivo.
    await closeOverlays();
    await newChat14('claude');
    await typeComposer('[QA:WIDGET-CLAUDE] Muestra el panel interactivo');
    await sendComposer();
    // Los widgets se montan al acercarse al viewport (Markdown.tsx, useNearFence): la respuesta termina
    // desplazada al final, así que se lleva el primero a la vista, como haría el usuario.
    await until(() => page.evaluate(() => { const m = document.querySelector('.widget-mount'); m?.scrollIntoView({ block: 'center' }); return !!m; }), 'bloque de widget en la respuesta', 20000);
    await until(() => page.evaluate(() => !!document.querySelector('.widget-frame button[aria-label="Abrir vista interactiva en Workbench"]')), 'widget en la respuesta', 20000);
    await page.evaluate(() => document.querySelector('.widget-frame button[aria-label="Abrir vista interactiva en Workbench"]').click());
    await until(() => page.evaluate(() => !!document.querySelector('#workbench[open] .widget-viewer button[aria-label="Ampliar vista"]')), 'widget en Workbench', 10000);
    await page.evaluate(() => { window.__qa16w = document.querySelector('.widget-viewer'); document.querySelector('.widget-viewer button[aria-label="Ampliar vista"]').focus(); });
    await page.keyboard.press('Enter');
    await until(() => page.evaluate(() => document.activeElement?.hasAttribute('data-collapse-visual')), 'widget ampliado con foco', 6000);
    const widget = await page.evaluate(() => { const d = document.querySelector('.widget-viewer').closest('dialog'); const b = (d ?? document.querySelector('.widget-viewer')).getBoundingClientRect();
      return { same: window.__qa16w === document.querySelector('.widget-viewer'), dx: Math.abs(b.x + b.width / 2 - innerWidth / 2), dy: Math.abs(b.y + b.height / 2 - innerHeight / 2) }; });
    assert(widget.same && widget.dx <= 1 && widget.dy <= 1, 'widget ampliado: ' + JSON.stringify(widget));
    await page.keyboard.press('Escape');
    await until(() => page.evaluate(() => document.activeElement?.getAttribute('aria-label') === 'Ampliar vista'), 'widget reducido con foco', 6000);
    v.viewers = { visual: sizes, widget };
    await closeOverlays();
  });

  // ---------------- Duo: objetivo extenso junto a la decisión ----------------
  await step('1.0.16 · Duo: objetivo completo junto a la aprobación, teclado y Escape', async () => {
    await closeOverlays();
    await size(1024, 640);
    await newDuoChat();
    // Revisión del plan activada desde el menú Duo (la interfaz toma la configuración de sus ajustes en
    // memoria: un set_setting directo no la cambiaría).
    await page.evaluate(() => document.querySelector('.duo-btn').click());
    await until(() => page.evaluate(() => !!document.querySelector('.duo-menu [role="switch"][aria-label="Revisar el plan antes de construir"]')), 'menú Duo', 8000);
    await page.evaluate(() => { const s = document.querySelector('.duo-menu [role="switch"][aria-label="Revisar el plan antes de construir"]'); if (s.getAttribute('aria-checked') !== 'true') s.click(); });
    await until(async () => (await invoke('bootstrap')).settings['duo.approval'] === 'manual', 'revisión del plan activada', 5000);
    await closeOverlays();
    const marker = 'QA-DUO-LONG-' + crypto.randomUUID();
    await typeComposer('[QA:DUO-LONG] Crea hola.txt con un saludo · ' + marker);
    await sendComposer();
    const cid = await until(async () => (await invoke('search_conversations', { query: marker })).find((r) => r.conversationId)?.conversationId, 'conversación Duo', 15000);
    await until(async () => { const r = (await invoke('duo_list', { conversationId: cid })).at(-1); return r?.run.state === 'awaitingApproval' ? r : null; }, 'plan a la espera de aprobación', 40000);
    await page.evaluate(() => document.querySelector('.duo-actions')?.scrollIntoView({ block: 'end' }));
    const read = await until(() => page.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === 'Leer objetivo completo'); if (!b) { document.querySelector('.duo-actions')?.scrollIntoView({ block: 'end' }); return null; } return true; }), 'acción «Leer objetivo completo»', 10000);
    assert(read);
    await page.evaluate(() => [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === 'Leer objetivo completo').focus());
    await page.keyboard.press('Enter');
    await until(() => page.evaluate(() => document.activeElement?.classList.contains('duo-full-objective')), 'objetivo completo con foco', 6000);
    const full = await page.evaluate(() => { const el = document.querySelector('.duo-full-objective'); el.scrollTop = el.scrollHeight; return { text: el.textContent.trim().slice(-60), end: el.scrollTop + el.clientHeight >= el.scrollHeight - 1 }; });
    assert(full.end && full.text.endsWith('Restricción final: no publicar ni eliminar archivos.'), 'restricción final: ' + JSON.stringify(full));
    await shot('duo-objetivo');
    await page.keyboard.press('Escape');
    await until(() => page.evaluate(() => document.activeElement?.textContent?.trim() === 'Leer objetivo completo'), 'foco devuelto tras Escape', 6000);
    const run = (await invoke('duo_list', { conversationId: cid })).at(-1);
    await invoke('duo_action', { runId: run.run.id, action: 'cancel' }).catch(() => null);
    v.duo = { objectiveEnd: full.text, focusRestored: true };
    await size(1360, 768);
  });

  // ---------------- Cuentas y cuota en Ajustes ----------------
  await step('1.0.16 · cuentas: activar con teclado, foco al resumen y cuota complementaria', async () => {
    const previous = (await invoke('bootstrap')).settings['accounts.active.codex'] ?? null;
    await openSettings();
    await until(() => settingsNav(/^Cuentas y uso$/), 'Cuentas y uso', 6000);
    // Al cambiar de sección, Ajustes devuelve el foco a su navegación cuando termina la transición: se
    // espera a que se asiente y se confirma que el foco sigue en el botón antes de pulsar Enter.
    await delay(700);
    // Las alternativas viven en el desplegable «Cambiar o gestionar cuentas» (cerrado por defecto): se abre el
    // de Codex con su resumen, como un usuario, y se usa una alternativa de Codex (la que se restaura al final).
    const focusAccount = () => page.evaluate(() => {
      const box = [...document.querySelectorAll('.settings-dialog details.account-management')].at(-1);
      if (!box) return null;
      if (!box.open) box.querySelector('summary')?.click();
      const b = [...box.querySelectorAll('button[aria-label^="Activar cuenta"]')].find((x) => x.getClientRects().length && !x.disabled && !/predeterminada/.test(x.getAttribute('aria-label')));
      if (!b) return null;
      b.scrollIntoView({ block: 'center' }); b.focus();
      return document.activeElement === b ? b.getAttribute('aria-label') : null;
    });
    const button = await until(focusAccount, 'cuenta alternativa', 8000);
    await delay(250);
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? null), button, 'el foco no se mantuvo en «Activar cuenta» antes de Enter');
    // Secuencia de focos tras Enter (para distinguir un paso intermedio del destino final).
    await page.evaluate(() => { window.__qa16focus = []; document.addEventListener('focusin', (e) => window.__qa16focus.push((e.target.getAttribute?.('aria-label') ?? e.target.className ?? '').toString().slice(0, 60)), true); });
    await page.keyboard.press('Enter');
    // Destino: el resumen estable de la cuenta activa (SettingsView: activeSummary), no cualquier control.
    const focus = await until(() => page.evaluate(() => { const a = document.activeElement; return a?.classList.contains('account-active') ? a.getAttribute('aria-label') : null; }), 'foco al resumen de la nueva cuenta', 8000)
      .catch(async (e) => { throw new Error(e.message + ' · secuencia de focos: ' + JSON.stringify(await page.evaluate(() => window.__qa16focus)) + ' · activo: ' + await page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.className)); });
    v.accountsFocusTrail = await page.evaluate(() => window.__qa16focus);
    const after = await invoke('bootstrap');
    const changed = ['claude', 'codex'].map((a) => after.settings['accounts.active.' + a]);
    // Porcentajes: restante y usado complementarios donde aparecen juntos.
    const pairs = await page.evaluate(() => [...document.querySelectorAll('.settings-dialog *')].filter((e) => e.children.length === 0).map((e) => e.textContent.trim()).filter((t) => /\d+(,\d)?\s?%/.test(t)).slice(0, 20));
    await page.screenshot({ path: prefix + 'cuentas.png' });
    await closeSettings();
    await invoke('set_setting', { key: 'accounts.active.codex', value: previous });
    v.accounts = { activated: button, focus, active: changed, percentages: pairs };
  });

  // ---------------- Reporte a 760×520 nativo ----------------
  await step('1.0.16 · reporte a 760×520: cabecera y pie visibles, validación identificada', async () => {
    await closeOverlays();
    await size(760, 520);
    await page.evaluate(() => [...document.querySelectorAll('.dock .dock-btn')].find((b) => /^Ayuda$/.test(b.getAttribute('aria-label') ?? ''))?.click());
    await until(() => clickText('[role="menuitem"]', /^Reportar un error$/), 'menú Reportar un error', 6000);
    await until(() => page.evaluate(() => !!document.querySelector('.report-dialog[open], dialog.report-dialog')), 'diálogo de reporte', 8000);
    await delay(400);
    const geo = await page.evaluate(() => {
      const d = document.querySelector('.report-dialog'); const b = d.getBoundingClientRect(); const f = d.querySelector('.report-footer')?.getBoundingClientRect();
      const send = [...d.querySelectorAll('.report-footer button')].map((x) => x.getBoundingClientRect()).at(-1);
      return { dialog: { y: b.y, bottom: b.bottom, h: b.height }, footer: f ? { y: f.y, bottom: f.bottom } : null, send: send ? { y: send.y, bottom: send.bottom } : null, vh: innerHeight,
        scroll: (() => { const s = d.querySelector('.report-scroll'); return s ? { client: s.clientHeight, scroll: s.scrollHeight } : null; })() };
    });
    assert(geo.footer && geo.send && geo.dialog.y >= -0.5 && geo.dialog.bottom <= geo.vh + 0.5 && geo.send.bottom <= geo.dialog.bottom + 0.5 && geo.footer.bottom <= geo.vh + 0.5, 'pie del reporte: ' + JSON.stringify(geo));
    // Título que se sanea por encima del máximo: el campo queda identificado.
    await page.evaluate(() => { const i = document.querySelector('.report-dialog input[type="text"], .report-dialog input:not([type])'); i.focus();
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, 'x'.repeat(113) + ' a@b.co'); i.dispatchEvent(new Event('input', { bubbles: true })); });
    const invalid = await until(() => page.evaluate(() => document.querySelector('.report-dialog [aria-invalid="true"]') ? document.querySelector('.report-dialog [aria-invalid="true"]').getAttribute('aria-describedby') ?? 'sí' : null), 'campo inválido identificado', 6000);
    await shot('reporte-760x520');
    capture('reporte-760x520-nativo');
    await page.keyboard.press('Escape');
    await until(async () => { if (!await page.evaluate(() => !!document.querySelector('.report-dialog'))) return true; await clickText('.report-dialog button, dialog button', /^(Descartar|Cerrar|Descartar borrador)$/); await page.keyboard.press('Escape'); return false; }, 'cierre del reporte', 8000).catch(() => null);
    v.report = { geometry: geo, invalid: !!invalid };
    await size(1360, 768);
  });

  v.notTested.push({ area: 'Worktrees (crear/retirar)', reason: 'el contrato aislado deniega Git y las operaciones de worktree; se cubren con la suite Rust y la QA de Chromium' });

  // Dictamen del DPI de la WebView2, al final para no ocultar el resto de recorridos.
  await step('1.0.16 · la WebView2 sigue la escala nativa de Windows', async () => {
    const lost = [...v.dpiFollow, v.livePreview?.scaleFollow, v.livePreview?.backTo100].filter((f) => f && (!f.followed || f.viaResize));
    assert.equal(lost.length, 0, 'devicePixelRatio no siguió la escala de Windows sin redimensionar la ventana: ' + JSON.stringify(lost));
  });
}
