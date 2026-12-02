#!/usr/bin/env node
// QA visual de Duo Mode (1.0.13; panel unificado de 1.0.15) con el IPC simulado de desarrollo (src/dev/mockDuo.ts).
// Recorre escenas de la máquina de estados, tamaños de ventana, escalas de texto, idiomas y matices;
// abre el menú de Duo del compositor, Ajustes → Duo Mode y Activity Center. Falla si hay errores de
// página, contenido de Duo fuera de su contenedor o textos de una línea cortados sin elipsis.
// NO prueba a Claude Code ni a Codex: la coordinación se acredita con `cargo test duo`.
// Uso: QA_URL=http://localhost:5213 node scripts/qa/duo-visual.mjs [carpeta]
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const [outDir = 'output/qa/duo-1.0.13'] = process.argv.slice(2);
const base = process.env.QA_URL ?? 'http://localhost:5213';
mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', args: ['--force-color-profile=srgb'] });
const results = [];
const failures = [];

async function open(page, query) {
  await page.goto(`${base}/?${query}`);
  await page.locator('.composer').waitFor({ timeout: 15_000 });
  await page.locator('.studio-intro').waitFor({ state: 'hidden', timeout: 15_000 }).catch(() => undefined);
  await page.waitForTimeout(400);
}

/** Problemas de maquetación dentro de las superficies de Duo. */
async function layoutIssues(page) {
  return page.evaluate(() => {
    const issues = [];
    const roots = [...document.querySelectorAll('.duo-card, .duo-btn, .duo-menu, .duo-transfer, .ac-duo, .duo-role-chip, .duo-config')];
    for (const root of roots) {
      const r = root.getBoundingClientRect();
      if (r.width === 0) continue;
      if (r.right > window.innerWidth + 1 || r.left < -1) issues.push(`${root.className}: fuera de la ventana (${Math.round(r.left)}–${Math.round(r.right)})`);
      for (const el of root.querySelectorAll('*')) {
        const e = el.getBoundingClientRect();
        if (e.width <= 2 || e.height <= 2 || el.closest('.sr-only')) continue;
        if (e.right > r.right + 2 && getComputedStyle(root).overflow === 'visible') issues.push(`${el.className || el.tagName} se sale de ${root.className}`);
        const cs = getComputedStyle(el);
        const singleLine = cs.whiteSpace === 'nowrap';
        // Un recorte de una línea solo muestra «…» si el texto es contenido en línea del propio elemento:
        // con hijos de bloque o flexibles, el corte queda sin elipsis visible.
        const clipped = singleLine && cs.overflow !== 'visible' && el.scrollWidth > el.clientWidth + 1;
        const blockChild = [...el.children].some((c) => !getComputedStyle(c).display.startsWith('inline'));
        if (clipped && (cs.textOverflow !== 'ellipsis' || blockChild)) {
          issues.push(`texto cortado sin elipsis: «${el.textContent?.trim().slice(0, 40)}»`);
        }
      }
    }
    return [...new Set(issues)].slice(0, 10);
  });
}

async function shot(page, name, locator) {
  const path = resolve(outDir, `${name}.png`);
  if (locator) await locator.screenshot({ path, animations: 'disabled' });
  else await page.screenshot({ path, animations: 'disabled' });
  return path;
}

const shotNow = (page, name) => page.screenshot({ path: resolve(outDir, `${name}.png`), animations: 'disabled' });

async function check(name, run) {
  const errors = [];
  const page = await browser.newPage({ viewport: run.viewport ?? { width: 1366, height: 860 } });
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|DevTools/.test(m.text())) errors.push(m.text()); });
  try {
    await run.fn(page);
    const issues = await layoutIssues(page);
    const file = await shot(page, name, run.clip ? page.locator(run.clip).first() : undefined);
    results.push({ name, ok: !errors.length && !issues.length, errors, issues, file });
    if (errors.length || issues.length) failures.push(name);
    console.log(`${errors.length || issues.length ? 'FALLO' : 'OK   '} ${name}${issues.length ? ' · ' + issues.join(' | ') : ''}${errors.length ? ' · ' + errors.join(' | ') : ''}`);
  } catch (err) {
    failures.push(name);
    results.push({ name, ok: false, errors: [String(err)], issues: [] });
    console.log(`FALLO ${name} · ${err}`);
  } finally {
    await page.close();
  }
}

const scenes = ['planning', 'approval', 'building', 'reviewing', 'fixing', 'intervention', 'paused', 'completed', 'incomplete', 'cancelled', 'quick'];
try {
  for (const scene of scenes) {
    await check(`escena-${scene}`, { fn: (p) => open(p, `duo=${scene}`) });
  }
  // Compositor: Duo apagado, encendido y su menú.
  await check('compositor-duo-apagado', { fn: (p) => open(p, 'escena=inicio'), clip: '.composer-wrap' });
  await check('compositor-duo-activo', { fn: (p) => open(p, 'duoon=1'), clip: '.composer-wrap' });
  await check('compositor-menu-duo', {
    fn: async (p) => {
      await open(p, 'duoon=1');
      await p.locator('.duo-btn').click();
      await p.getByRole('dialog', { name: 'Duo Mode' }).waitFor();
      await p.waitForTimeout(300);
    },
  });
  // 1.0.15: panel unificado. Los desplegables y las confirmaciones no cierran el panel.
  await check('panel-interacciones', {
    fn: async (p) => {
      await open(p, 'duoon=1');
      await p.locator('.duo-btn').click();
      const panel = p.getByRole('dialog', { name: 'Duo Mode' });
      await panel.waitFor();
      if (await panel.getByRole('menu').count()) throw new Error('El panel no debe contener submenús');
      // Modelo del constructor: elegir otro modelo mantiene el panel abierto y actualiza la cadena.
      await panel.getByRole('combobox', { name: /^Modelo: Construye/ }).click();
      await p.getByRole('option', { name: 'GPT-6-Luna' }).click();
      await p.waitForTimeout(300);
      if (!(await panel.isVisible())) throw new Error('Elegir un modelo cerró el panel');
      if (!/Luna/.test(await p.locator('.duo-btn-chain').innerText())) throw new Error('La cadena no refleja el modelo elegido');
      // Escape cierra primero el desplegable, no el panel.
      await panel.getByRole('combobox', { name: /^Esfuerzo: Planifica/ }).click();
      await p.getByRole('listbox').waitFor();
      await p.keyboard.press('Escape');
      await p.waitForTimeout(250);
      if (!(await panel.isVisible())) throw new Error('Escape en un desplegable cerró el panel');
      // Modalidad Rápido: la fila del revisor queda atenuada y la cadena pierde el tercer modelo.
      await panel.getByRole('radio', { name: 'Rápido' }).click();
      if (!(await panel.locator('.duo-agent[data-idle]').count())) throw new Error('El revisor debe atenuarse en Rápido');
      // Aprobación manual por defecto; al desactivarla aparece la advertencia.
      const approval = panel.getByRole('switch', { name: 'Revisar el plan antes de construir' });
      if ((await approval.getAttribute('aria-checked')) !== 'true') throw new Error('La aprobación manual debe estar activa por defecto');
      await approval.click();
      await panel.locator('.duo-config-warn').first().waitFor();
      await approval.click();
      // Permisos sensibles: piden confirmación en el sitio y Cancelar no cambia nada.
      const sandbox = panel.getByRole('combobox', { name: 'Sandbox · qué puede tocar' });
      await sandbox.click();
      const list = p.getByRole('listbox');
      const box = await list.boundingBox();
      if (!box || box.height > 240) throw new Error(`Desplegable demasiado alto: ${box?.height}px`);
      await p.getByRole('option', { name: /Acceso completo/ }).click();
      await panel.getByText('¿Reducir las protecciones?').waitFor();
      await p.waitForTimeout(350);
      await shotNow(p, 'panel-confirmacion-permisos');
      await panel.getByRole('button', { name: 'Cancelar' }).click();
      if (!/Escritura en el proyecto/.test(await sandbox.innerText())) throw new Error('Cancelar no debe cambiar los permisos');
      // El desplegable de modelos no supera la altura compacta.
      await panel.getByRole('combobox', { name: /^Modelo: Planifica/ }).click();
      const models = await p.getByRole('listbox').boundingBox();
      if (!models || models.height > 240) throw new Error(`Desplegable de modelos demasiado alto: ${models?.height}px`);
      await p.keyboard.press('Escape');
      await panel.getByRole('button', { name: 'Avanzado' }).click();
      await panel.getByRole('combobox', { name: 'Duración máxima' }).waitFor();
      await p.waitForTimeout(400);
    },
  });
  await check('panel-teclado', {
    fn: async (p) => {
      await open(p, 'duoon=1');
      await p.locator('.duo-btn').focus();
      await p.keyboard.press('Enter');
      const panel = p.getByRole('dialog', { name: 'Duo Mode' });
      await panel.waitFor();
      await p.waitForTimeout(300);
      const seen = [];
      for (let i = 0; i < 8; i++) {
        await p.keyboard.press('Tab');
        seen.push(await p.evaluate(() => document.activeElement?.getAttribute('aria-label') || document.activeElement?.getAttribute('role') || document.activeElement?.textContent?.trim().slice(0, 20)));
      }
      if (!(await panel.isVisible())) throw new Error(`Tab cerró el panel antes de tiempo: ${seen.join(' | ')}`);
      if (!seen.some((x) => /^Modelo: /.test(x ?? ''))) throw new Error(`Los modelos no son alcanzables con Tab: ${seen.join(' | ')}`);
      await p.keyboard.press('Escape');
      await p.waitForTimeout(250);
      if (await panel.isVisible()) throw new Error('Escape debe cerrar el panel');
    },
  });
  // Detalles, petición de cambios y reanudación con confirmación.
  await check('detalles-completado', {
    fn: async (p) => { await open(p, 'duo=completed'); await p.locator('.duo-expand').click(); await p.locator('.duo-details').waitFor(); await p.locator('.duo-card').scrollIntoViewIfNeeded(); await p.waitForTimeout(400); },
    clip: '.duo-card',
  });
  await check('pedir-cambios', {
    fn: async (p) => { await open(p, 'duo=approval'); await p.getByRole('button', { name: 'Pedir cambios' }).click(); await p.locator('.duo-changes textarea').fill('Divide la fase 2 en dos tareas'); await p.waitForTimeout(400); },
    clip: '.duo-card',
  });
  await check('reanudar-con-confirmacion', {
    fn: async (p) => {
      await open(p, 'duo=intervention');
      const resume = p.getByRole('button', { name: 'Construir con Codex' });
      if (!(await resume.isDisabled())) throw new Error('Repetir una construcción interrumpida debe exigir confirmación');
      await p.locator('.duo-confirm input').check();
      if (await resume.isDisabled()) throw new Error('Tras confirmar debe poder reanudarse');
    },
    clip: '.duo-card',
  });
  // Ajustes y Activity Center.
  await check('ajustes-duo', {
    fn: async (p) => { await open(p, 'duoon=1'); await p.getByRole('button', { name: /^Ajustes$/ }).first().click(); const dialog = p.locator('dialog[open], [role="dialog"]').filter({ hasText: 'Ajustes' }).first(); await dialog.getByText('Duo Mode', { exact: true }).first().click(); await p.locator('.settings-content .duo-config').waitFor(); await p.waitForTimeout(500); },
  });
  await check('ajustes-duo-ingles', {
    fn: async (p) => { await open(p, 'duoon=1&lang=en'); await p.getByRole('button', { name: /^Settings$/ }).first().click(); const dialog = p.locator('dialog[open], [role="dialog"]').filter({ hasText: 'Settings' }).first(); await dialog.getByText('Duo Mode', { exact: true }).first().click(); await p.locator('.settings-content').getByText('Default mode').waitFor(); await p.waitForTimeout(500); },
  });
  await check('activity-center', {
    fn: async (p) => { await open(p, 'duo=building'); await p.getByRole('button', { name: /^Actividad/ }).first().click(); await p.locator('.ac-duo').first().waitFor(); await p.waitForTimeout(300); },
  });
  // Ventanas pequeñas, escalas, idioma, matiz y movimiento reducido.
  await check('ventana-pequena-920x640', { viewport: { width: 920, height: 640 }, fn: (p) => open(p, 'duo=approval') });
  await check('ventana-minima-720x560', { viewport: { width: 720, height: 560 }, fn: (p) => open(p, 'duo=fixing') });
  await check('compositor-estrecho-720', { viewport: { width: 720, height: 560 }, fn: (p) => open(p, 'duoon=1'), clip: '.composer-wrap' });
  await check('escala-texto-125', { fn: (p) => open(p, 'duo=completed&scale=1.25') });
  await check('ingles-aprobacion', { fn: (p) => open(p, 'duo=approval&lang=en') });
  await check('ingles-completado', { fn: async (p) => { await open(p, 'duo=incomplete&lang=en'); await p.locator('.duo-expand').click(); await p.waitForTimeout(400); } });
  await check('ingles-menu', { fn: async (p) => { await open(p, 'duoon=1&lang=en'); await p.locator('.duo-btn').click(); await p.waitForTimeout(400); } });
  await check('panel-ventana-minima-720x560', { viewport: { width: 720, height: 560 }, fn: async (p) => { await open(p, 'duoon=1'); await p.locator('.duo-btn').click(); await p.waitForTimeout(400); } });
  await check('panel-escala-texto-125', { fn: async (p) => { await open(p, 'duoon=1&scale=1.25'); await p.locator('.duo-btn').click(); await p.waitForTimeout(400); } });
  await check('matiz-alternativo', { fn: (p) => open(p, 'duo=building&hue=cyan') });
  await check('movimiento-reducido', {
    fn: async (p) => { await p.emulateMedia({ reducedMotion: 'reduce' }); await open(p, 'duo=reviewing'); },
  });
} finally {
  await browser.close();
  writeFileSync(resolve(outDir, 'resultados.json'), JSON.stringify(results, null, 2));
}
console.log(`\n${results.length - failures.length}/${results.length} comprobaciones sin problemas`);
if (failures.length) process.exitCode = 1;
