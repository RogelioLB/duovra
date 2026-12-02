#!/usr/bin/env node
// Capturas de la configuración de Duo Mode (1.0.15): botón del compositor, su panel y Ajustes → Duo
// Mode, en ES/EN y en varios tamaños de ventana. Usa el IPC simulado de desarrollo: no invoca a
// Claude Code ni a Codex.
// Uso: QA_URL=http://localhost:5215 node scripts/qa/duo-config-shots.mjs <carpeta> [antes|despues]
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const [outDir = 'output/qa/duo-config', mode = 'despues'] = process.argv.slice(2);
const base = process.env.QA_URL ?? 'http://localhost:5215';
mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', args: ['--force-color-profile=srgb'] });

async function page(viewport, query, scale = 1) {
  const p = await browser.newPage({ viewport, deviceScaleFactor: scale });
  await p.goto(`${base}/?${query}`);
  await p.locator('.composer').waitFor({ timeout: 15_000 });
  await p.locator('.studio-intro').waitFor({ state: 'hidden', timeout: 15_000 }).catch(() => undefined);
  await p.waitForTimeout(500);
  return p;
}
const problems = [];
/** Auditoría estricta (1.0.15): textos truncados aunque muestren «…», contenido fuera del panel y
 *  márgenes laterales desiguales entre el contenido y el borde del panel. */
async function audit(p, name) {
  const found = await p.evaluate(() => {
    const out = [];
    for (const root of document.querySelectorAll('.duo-menu, .settings-content .duo-config')) {
      const r = root.getBoundingClientRect();
      if (!r.width) continue;
      if (r.bottom > innerHeight + 1 || r.top < -1) out.push(`panel fuera de la ventana (${Math.round(r.top)}–${Math.round(r.bottom)})`);
      for (const el of root.querySelectorAll('*')) {
        const e = el.getBoundingClientRect();
        if (!e.width || el.closest('.sr-only')) continue;
        if (e.right > r.right + 1 || e.left < r.left - 1) out.push(`fuera del panel: ${el.className || el.tagName}`);
        const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
        if (own && el.scrollWidth > el.clientWidth + 1) out.push(`texto truncado: «${el.textContent.trim().slice(0, 40)}»`);
      }
      if (root.classList.contains('duo-menu')) {
        const inner = [...root.querySelectorAll('.duo-modes, .duo-agent > :first-child, .duo-config-row > :first-child')].map((x) => x.getBoundingClientRect());
        const left = Math.min(...inner.map((x) => x.left)) - r.left;
        const rights = [...root.querySelectorAll('.duo-modes, .duo-agent > :last-child, .duo-config-row > :last-child')].filter((x) => x.getBoundingClientRect().width).map((x) => r.right - x.getBoundingClientRect().right);
        const right = Math.min(...rights);
        if (Math.abs(left - right) > 2) out.push(`márgenes desiguales: izquierda ${Math.round(left)} px, derecha ${Math.round(right)} px`);
      }
    }
    const list = document.querySelector('[role="listbox"]');
    if (list && list.getBoundingClientRect().height > 240) out.push(`desplegable de ${Math.round(list.getBoundingClientRect().height)} px`);
    return [...new Set(out)];
  });
  if (found.length) problems.push(`${name}: ${found.join(' | ')}`);
}
const shot = async (p, name) => { await audit(p, name); await p.screenshot({ path: resolve(outDir, `${name}.png`), animations: 'disabled' }); };

async function openPanel(p) {
  await p.locator('.duo-btn').click();
  await p.locator('.duo-menu').waitFor();
  await p.waitForTimeout(450);
}

async function openSettings(p, en) {
  await p.getByRole('button', { name: en ? /^Settings$/ : /^Ajustes$/ }).first().click();
  const dialog = p.locator('dialog[open], [role="dialog"]').filter({ hasText: en ? 'Settings' : 'Ajustes' }).first();
  await dialog.getByText('Duo Mode', { exact: true }).first().click();
  await p.waitForTimeout(600);
}

for (const lang of ['es', 'en']) {
  const en = lang === 'en';
  const q = `duoon=1${en ? '&lang=en' : ''}`;
  let p = await page({ width: 1366, height: 860 }, q);
  await shot(p, `${mode}-${lang}-1-compositor`);
  await openPanel(p);
  await shot(p, `${mode}-${lang}-2-panel`);
  if (mode === 'antes') {
    await p.locator('.duo-menu').getByText(en ? 'Codex permissions' : 'Permisos de Codex', { exact: true }).click();
    await p.waitForTimeout(450);
    await shot(p, `${mode}-${lang}-3-permisos`);
  } else {
    await p.locator('.duo-menu .duo-config-disclosure').click();
    await p.waitForTimeout(450);
    await shot(p, `${mode}-${lang}-3-avanzado`);
  }
  if (mode !== 'antes') {
    await p.locator('.duo-menu').getByRole('combobox').first().click();
    await p.waitForTimeout(350);
    await shot(p, `${mode}-${lang}-3b-desplegable`);
    await p.keyboard.press('Escape');
  }
  await p.close();
  p = await page({ width: 1366, height: 860 }, q);
  await openSettings(p, en);
  await shot(p, `${mode}-${lang}-4-ajustes`);
  const adv = p.locator('.settings-content .duo-config-disclosure').first();
  if (await adv.count()) { await adv.click(); await p.waitForTimeout(500); await shot(p, `${mode}-${lang}-5-ajustes-avanzado`); }
  await p.close();
}
// Ventana pequeña y escalado de Windows (150 %).
let p = await page({ width: 720, height: 560 }, 'duoon=1');
await openPanel(p);
await shot(p, `${mode}-es-6-ventana-720x560`);
await p.close();
p = await page({ width: 1024, height: 640 }, 'duoon=1&lang=en', 1.5);
await openPanel(p);
await shot(p, `${mode}-en-7-escala-150`);
await p.close();
p = await page({ width: 1024, height: 640 }, 'duoon=1', 1.25);
await openPanel(p);
await p.locator('.duo-menu .duo-config-disclosure').click();
await p.waitForTimeout(450);
await shot(p, `${mode}-es-8-escala-125-avanzado`);
await p.close();
await browser.close();
console.log(`Capturas en ${resolve(outDir)}`);
console.log(problems.length ? ['PROBLEMAS:', ...problems].join('\n') : 'Auditoría estricta sin problemas');
if (problems.length) process.exitCode = 1;
