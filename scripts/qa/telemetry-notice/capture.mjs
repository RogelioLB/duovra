// QA visual del aviso de Analytics (1.0.12): aceptación obligatoria (secciones 1-3) y aviso
// informativo del régimen automático (sección 4). Sirve el recinto con Vite solo en 127.0.0.1 y lo
// abre en Chrome con perfil efímero y sin red externa. No hay backend, Tauri, SQLite ni telemetría.
// Uso: node scripts/qa/telemetry-notice/capture.mjs  → output/qa/telemetry-notice/<fecha>/
import { createServer } from 'vite';
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { realpathSync } from 'node:fs';

const exe = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const port = 14734;
const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const out = join('output/qa/telemetry-notice', stamp);
mkdirSync(out, { recursive: true });

const server = await createServer({ configFile: 'vite.config.ts', logLevel: 'error', server: { host: '127.0.0.1', port, strictPort: true, hmr: false,
  // node_modules puede ser una junction: solo se añaden las carpetas reales de las tipografías.
  fs: { allow: [resolve('.'), ...['geist', 'geist-mono', 'funnel-display'].map((f) => realpathSync(`node_modules/@fontsource-variable/${f}/files`))] } } });
await server.listen();
const base = `http://127.0.0.1:${port}/scripts/qa/telemetry-notice/index.html`;
const browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--no-first-run', '--disable-extensions', '--disable-background-networking'] });
const results = [];
const check = (name, ok, detail) => { results.push({ name, ok: !!ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` · ${JSON.stringify(detail)}` : ''}`); };

async function open(query, { width, height, scale = 1 }) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, serviceWorkers: 'block' });
  const external = [];
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.hostname !== '127.0.0.1') { external.push(url.href); return route.abort(); }
    return route.continue();
  });
  const page = await context.newPage();
  await page.goto(`${base}?${query}`);
  await page.waitForSelector('.telemetry-notice[open]');
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400); // fin de la animación de entrada
  return { context, page, external };
}
const geometry = (page) => page.evaluate(() => {
  const r = (s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height, bottom: b.bottom, right: b.right }; };
  const accept = document.querySelector('.telemetry-notice-accept');
  return { vw: innerWidth, vh: innerHeight, dialog: r('.telemetry-notice'), accept: r('.telemetry-notice-accept'), decline: r('.telemetry-notice-decline'),
    link: r('.telemetry-notice-link'), panel: (() => { const p = document.querySelector('.telemetry-notice-panel'); return p ? { scroll: p.scrollHeight, client: p.clientHeight } : null; })(),
    acceptBg: accept ? getComputedStyle(accept).backgroundColor : null, acceptInk: accept ? getComputedStyle(accept).color : null,
    accent: getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(),
    active: document.activeElement?.className ?? null };
});
const centered = (g) => Math.abs(g.dialog.x + g.dialog.w / 2 - g.vw / 2) <= 1 && Math.abs(g.dialog.y + g.dialog.h / 2 - g.vh / 2) <= 1;
// La parte desplazable no corta nada: los botones y el enlace siguen dentro de la ventana o del panel.
const reachable = async (page) => page.evaluate(async () => {
  const panel = document.querySelector('.telemetry-notice-panel');
  panel.scrollTop = panel.scrollHeight;
  await new Promise((r) => requestAnimationFrame(r));
  const inside = (s) => { const b = document.querySelector(s).getBoundingClientRect(); return b.top >= 0 && b.bottom <= innerHeight && b.left >= 0 && b.right <= innerWidth; };
  return inside('.telemetry-notice-accept') && inside('.telemetry-notice-link');
});

try {
  const actions = (page) => page.evaluate(() => {
    const a = document.querySelector('.telemetry-notice-actions').getBoundingClientRect();
    const buttons = [...document.querySelectorAll('.telemetry-notice-actions button')].map((b) => ({ text: b.textContent.trim(), w: b.getBoundingClientRect().width, h: b.getBoundingClientRect().height, cls: b.className }));
    const panel = document.querySelector('.telemetry-notice-panel');
    const pad = parseFloat(getComputedStyle(panel).paddingLeft) + parseFloat(getComputedStyle(panel).paddingRight);
    return { width: a.width, content: panel.clientWidth - pad, buttons, kind: document.querySelector('.telemetry-notice').dataset.kind,
      lead: document.querySelector('.telemetry-notice-lead')?.textContent, points: [...document.querySelectorAll('.telemetry-notice-points strong')].map((s) => s.textContent),
      title: document.querySelector('.telemetry-notice h1')?.textContent, link: document.querySelector('.telemetry-notice-link')?.textContent };
  });
  // 1. Matriz visual: idiomas, matiz por defecto (Dominó), otro matiz, alto contraste y política.
  const shots = [
    ['es-domino', 'lang=es'], ['en-domino', 'lang=en'], ['es-contraste-alto', 'lang=es&contrast=high'], ['en-contraste-alto', 'lang=en&contrast=high'],
    ['es-menta', 'lang=es&hue=menta'], ['en-violeta', 'lang=en&hue=violeta'], ['es-politica', 'lang=es&policy=1'], ['en-politica', 'lang=en&policy=1'],
    ['es-error-guardado', 'lang=es&failed=1'],
  ];
  for (const [name, query] of shots) {
    const { context, page, external } = await open(query, { width: 1366, height: 768, scale: 2 });
    if (query.includes('policy=1')) { await page.click('.telemetry-notice-link'); await page.waitForSelector('.telemetry-notice-policy'); }
    const g = await geometry(page);
    await page.screenshot({ path: join(out, `${name}.png`) });
    check(`${name}: centrado`, centered(g), { dialog: g.dialog });
    check(`${name}: sin recursos externos`, external.length === 0, external);
    if (!query.includes('policy')) {
      const a = await actions(page);
      const label = query.includes('lang=en') ? 'Accept and continue' : 'Aceptar y continuar';
      check(`${name}: un único «${label}» de ancho completo, sin rechazo`, a.kind === 'consent' && a.buttons.length === 1 && a.buttons[0].text === label
        && Math.abs(a.buttons[0].w - a.width) < 1 && Math.abs(a.width - a.content) < 1 && a.buttons[0].h >= 36 && !g.decline, a);
    }
    if (name === 'es-domino') check('acento Dominó exacto en «Aceptar»', g.acceptBg === 'rgb(196, 242, 90)', { acceptBg: g.acceptBg, ink: g.acceptInk });
    if (name === 'es-menta' || name === 'en-violeta') check(`${name}: «Aceptar» conserva la lima de marca con otro matiz`, g.acceptBg === 'rgb(196, 242, 90)', { acceptBg: g.acceptBg });
    if (name.includes('contraste')) check(`${name}: «Aceptar» en lima de marca`, g.acceptBg === 'rgb(196, 242, 90)', { acceptBg: g.acceptBg });
    await context.close();
  }

  // 2. Tamaños de ventana y escalas de Windows (deviceScaleFactor), incluido redimensionar abierto.
  for (const [name, size] of [['maximizada-1920x1080', { width: 1920, height: 1040 }], ['normal-1280x720', { width: 1280, height: 720 }],
    ['minima-800x600', { width: 800, height: 600 }], ['pequena-560x420', { width: 560, height: 420 }], ['estrecha-360x640', { width: 360, height: 640 }],
    ['escala-125', { width: 1536, height: 816, scale: 1.25 }], ['escala-150', { width: 1280, height: 680, scale: 1.5 }], ['escala-200', { width: 960, height: 520, scale: 2 }]]) {
    for (const lang of ['es', 'en']) {
      const { context, page } = await open(`lang=${lang}`, size);
      const g = await geometry(page);
      check(`${name} ${lang}: centrado`, centered(g) || g.dialog.h >= g.vh - 33, { dialog: g.dialog, vh: g.vh });
      check(`${name} ${lang}: dentro de la ventana`, g.dialog.x >= 0 && g.dialog.y >= 0 && g.dialog.right <= g.vw && g.dialog.bottom <= g.vh, g.dialog);
      const squeezed = await page.evaluate(() => { const m = document.querySelector('.telemetry-notice-mark').getBoundingClientRect(); return Math.round(m.height) < 38 || Math.round(m.width) !== Math.round(m.height); });
      check(`${name} ${lang}: ningún bloque comprimido`, !squeezed);
      check(`${name} ${lang}: botones y enlace accesibles`, await reachable(page));
      if (lang === 'es' && ['pequena-560x420', 'estrecha-360x640', 'escala-150'].includes(name)) await page.screenshot({ path: join(out, `${name}.png`) });
      await context.close();
    }
  }
  {
    const { context, page } = await open('lang=es', { width: 1366, height: 768 });
    for (const size of [{ width: 700, height: 480 }, { width: 1600, height: 900 }, { width: 420, height: 380 }]) {
      await page.setViewportSize(size);
      await page.waitForTimeout(120);
      const g = await geometry(page);
      check(`redimensionar abierto ${size.width}x${size.height}: centrado y accesible`, (centered(g) || g.dialog.h >= g.vh - 33) && await reachable(page), g.dialog);
    }
    await context.close();
  }

  // 3. Teclado: sin preselección (Intro no decide), orden de tabulación, Escape solo descarta.
  {
    const { context, page } = await open('lang=es', { width: 1366, height: 768 });
    const g = await geometry(page);
    check('foco inicial en el panel, no en un botón', g.active === 'telemetry-notice-panel', g.active);
    await page.keyboard.press('Enter');
    await page.keyboard.press('Space');
    check('Intro y Espacio al aparecer no aceptan ni rechazan', (await page.evaluate(() => window.__noticeLog.length)) === 0 && await page.isVisible('.telemetry-notice[open]'));
    const order = [];
    let ring = null;
    for (let i = 0; i < 8; i++) {
      await page.keyboard.press('Tab');
      const at = await page.evaluate(() => { const a = document.activeElement; return { text: a?.textContent?.trim(), inside: !!a?.closest('.telemetry-notice'), body: a === document.body, ring: a ? getComputedStyle(a).outlineStyle : null }; });
      order.push(at);
      if (i === 0) ring = at.ring;
    }
    const labels = order.filter((o) => o.inside).map((o) => o.text);
    check('orden de tabulación: aceptar, política', labels.slice(0, 2).join('|') === 'Aceptar y continuar|Política de privacidad', labels);
    // <dialog> modal vuelve inerte el resto de la página: el foco solo sale hacia el navegador (body).
    check('el foco nunca alcanza la página bajo el aviso', order.every((o) => o.inside || o.body), order.map((o) => o.inside ? o.text : o.body ? '(navegador)' : 'FUERA'));
    check('anillo de foco visible con teclado', ring === 'solid', ring);
    await page.keyboard.press('Escape');
    const log = await page.evaluate(() => window.__noticeLog);
    check('Escape no cierra el aviso obligatorio ni decide', log.length === 0 && await page.isVisible('.telemetry-notice[open]'), log);
    await context.close();
  }
  {
    const { context, page } = await open('lang=en', { width: 1366, height: 768 });
    await page.keyboard.press('Tab'); await page.keyboard.press('Enter');
    check('aceptar con teclado es una acción explícita sobre el botón', (await page.evaluate(() => window.__noticeLog)).join() === 'accept');
    await context.close();
  }
  {
    const { context, page } = await open('lang=es', { width: 1366, height: 768 });
    await page.click('.telemetry-notice-link');
    check('la política se abre dentro del aviso sin decidir', (await page.evaluate(() => window.__noticeLog.length)) === 0 && await page.isVisible('.telemetry-notice-policy'));
    await page.click('.telemetry-notice-policy-head button');
    check('volver desde la política mantiene el aviso pendiente', await page.isVisible('.telemetry-notice-points') && (await page.evaluate(() => window.__noticeLog.length)) === 0);
    await page.click('.telemetry-notice-accept');
    check('aceptar con el ratón', (await page.evaluate(() => window.__noticeLog)).join() === 'accept');
    await context.close();
  }
  {
    const { context, page } = await open('lang=es&failed=1', { width: 1366, height: 768 });
    await page.click('.telemetry-notice-accept');
    check('tras un fallo al guardar, el botón reintenta la aceptación', (await page.evaluate(() => window.__noticeLog)).join() === 'accept');
    await context.close();
  }
  // 4. Aviso informativo (régimen automático o mixto): un único «Continuar» de ancho completo,
  //    mismo diseño, lima exacta, centrado, ES/EN, teclado y ausencia de aceptación ficticia.
  const reachableInformative = (page) => page.evaluate(async () => {
    const panel = document.querySelector('.telemetry-notice-panel');
    panel.scrollTop = panel.scrollHeight;
    await new Promise((r) => requestAnimationFrame(r));
    const inside = (s) => { const b = document.querySelector(s).getBoundingClientRect(); return b.top >= 0 && b.bottom <= innerHeight && b.left >= 0 && b.right <= innerWidth; };
    return inside('.telemetry-notice-continue') && inside('.telemetry-notice-link');
  });
  const copy = {
    es: { title: 'Ayúdanos a mejorar Duovra', lead: 'Duovra recopila estadísticas de uso y rendimiento para mejorar la estabilidad, optimizar la aplicación y desarrollar nuevas funcionalidades.',
      points: ['Estadísticas de uso y rendimiento', 'Sin recopilar tus conversaciones ni archivos', 'Datos protegidos y utilizados para mejorar Duovra'], button: 'Continuar', link: 'Política de privacidad' },
    en: { title: 'Help us improve Duovra', lead: 'Duovra collects usage and performance statistics to improve stability, optimize the application, and develop new features.',
      points: ['Usage and performance statistics', 'No collection of your conversations or files', 'Protected data used to improve Duovra'], button: 'Continue', link: 'Privacy policy' },
  };
  for (const [name, query] of [['info-es-domino', 'lang=es'], ['info-en-domino', 'lang=en'], ['info-es-contraste-alto', 'lang=es&contrast=high'],
    ['info-en-contraste-alto', 'lang=en&contrast=high'], ['info-es-menta', 'lang=es&hue=menta'], ['info-en-violeta', 'lang=en&hue=violeta'],
    ['info-es-politica', 'lang=es&policy=1'], ['info-en-politica', 'lang=en&policy=1'], ['info-es-error-guardado', 'lang=es&failed=1']]) {
    const lang = query.startsWith('lang=en') ? 'en' : 'es';
    const { context, page, external } = await open(`kind=informative&${query}`, { width: 1366, height: 768, scale: 2 });
    const a = await actions(page);
    if (query.includes('policy=1')) {
      await page.click('.telemetry-notice-link'); await page.waitForSelector('.telemetry-notice-policy');
      // El clic deja el puntero donde ahora puede estar «Continuar»: se mide el reposo, no el hover.
      await page.mouse.move(1, 1); await page.waitForTimeout(250);
    }
    const g = await geometry(page);
    await page.screenshot({ path: join(out, `${name}.png`) });
    check(`${name}: centrado`, centered(g), { dialog: g.dialog });
    check(`${name}: sin recursos externos`, external.length === 0, external);
    check(`${name}: lima de marca exacta en «${copy[lang].button}»`, g.acceptBg === 'rgb(196, 242, 90)', { bg: g.acceptBg });
    if (!query.includes('policy')) {
      check(`${name}: un único botón de ancho completo`, a.kind === 'informative' && a.buttons.length === 1 && Math.abs(a.buttons[0].w - a.width) < 1 && Math.abs(a.width - a.content) < 1 && a.buttons[0].h >= 36, a);
      check(`${name}: sin opción de rechazo ni de aceptación de consentimiento`, !(await page.$('.telemetry-notice-decline')) && !a.buttons.some((b) => /Aceptar|Accept/.test(b.text)), a.buttons);
    }
    if (!query.includes('policy') && !query.includes('failed')) check(`${name}: textos del aviso informativo`, a.title === copy[lang].title && a.lead === copy[lang].lead
      && a.points.join('|') === copy[lang].points.join('|') && a.buttons[0]?.text === copy[lang].button && a.link === copy[lang].link, a);
    if (query.includes('policy')) {
      const text = await page.textContent('.telemetry-notice-policy');
      check(`${name}: la política distingue lo automático de lo que requiere consentimiento y no afirma anonimato`,
        (lang === 'es' ? /Automáticas, tras este aviso/.test(text) && /Solo con tu consentimiento/.test(text) && /seudónimo, no anónimo/.test(text)
          : /Automatic, after this notice/.test(text) && /Only with your consent/.test(text) && /pseudonymous, not anonymous/.test(text)), text.slice(0, 160));
    }
    await context.close();
  }
  for (const [name, size] of [['info-maximizada-1920x1080', { width: 1920, height: 1040 }], ['info-minima-800x600', { width: 800, height: 600 }],
    ['info-pequena-560x420', { width: 560, height: 420 }], ['info-estrecha-360x640', { width: 360, height: 640 }], ['info-escala-150', { width: 1280, height: 680, scale: 1.5 }]]) {
    for (const lang of ['es', 'en']) {
      const { context, page } = await open(`kind=informative&lang=${lang}`, size);
      const g = await geometry(page);
      check(`${name} ${lang}: centrado y dentro de la ventana`, (centered(g) || g.dialog.h >= g.vh - 33) && g.dialog.x >= 0 && g.dialog.y >= 0 && g.dialog.right <= g.vw && g.dialog.bottom <= g.vh, g.dialog);
      check(`${name} ${lang}: «Continuar» y política accesibles`, await reachableInformative(page));
      if (lang === 'es' && ['info-pequena-560x420', 'info-estrecha-360x640'].includes(name)) await page.screenshot({ path: join(out, `${name}.png`) });
      await context.close();
    }
  }
  {
    const { context, page } = await open('kind=informative&lang=es', { width: 1366, height: 768 });
    const g = await geometry(page);
    check('informativo: foco inicial en el panel, no en «Continuar»', g.active === 'telemetry-notice-panel', g.active);
    await page.keyboard.press('Enter');
    await page.keyboard.press('Space');
    check('informativo: Intro y Espacio al aparecer no dan el aviso por mostrado', (await page.evaluate(() => window.__noticeLog.length)) === 0 && await page.isVisible('.telemetry-notice[open]'));
    const labels = [];
    for (let i = 0; i < 2; i++) { await page.keyboard.press('Tab'); labels.push(await page.evaluate(() => document.activeElement?.textContent?.trim())); }
    check('informativo: orden de tabulación «Continuar», política', labels.join('|') === 'Continuar|Política de privacidad', labels);
    await page.keyboard.press('Escape');
    const log = await page.evaluate(() => window.__noticeLog);
    check('informativo: Escape solo lo oculta en esta sesión, sin registrar el aviso', log.join() === 'dismiss', log);
    await context.close();
  }
  {
    const { context, page } = await open('kind=informative&lang=en', { width: 1366, height: 768 });
    await page.click('.telemetry-notice-continue');
    check('informativo: «Continue» solo registra el aviso, nunca acepta', (await page.evaluate(() => window.__noticeLog)).join() === 'continue');
    await context.close();
  }
  {
    const { context, page } = await open('kind=informative&lang=es&failed=1', { width: 1366, height: 768 });
    await page.click('.telemetry-notice-continue');
    check('informativo: tras un fallo, «Continuar» cierra en esta sesión sin registrar', (await page.evaluate(() => window.__noticeLog)).join() === 'dismiss');
    await context.close();
  }
} finally {
  await browser.close();
  await server.close();
  const failed = results.filter((r) => !r.ok);
  writeFileSync(join(out, 'results.json'), JSON.stringify({ stamp, total: results.length, failed: failed.length, results }, null, 2));
  console.log(`\n${results.length - failed.length}/${results.length} comprobaciones · ${out}`);
  process.exitCode = failed.length ? 1 : 0;
}
