import assert from 'node:assert/strict';
import { resolve, join, sep } from 'node:path';
import { realpathSync, statSync } from 'node:fs';

export const ORIGIN = 'http://127.0.0.1:14733';

/** Paquetes de tipografía que importa src/styles/globals.css. */
export const FONT_PACKAGES = ['geist', 'geist-mono', 'funnel-display'];

/**
 * Lista de `server.fs.allow` del recinto web. `node_modules` puede ser una junction a otro worktree
 * (fuera de la raíz); Vite comprueba la ruta real, así que sin esto las tipografías se bloquean.
 * Solo se añade la carpeta `files` (woff2) real de cada paquete de tipografía, nunca `node_modules`
 * completo ni el destino de la junction, y solo si es un directorio que contiene únicamente fuentes.
 */
export function fsAllowList(root, { realpath = realpathSync, stat = statSync, packages = FONT_PACKAGES } = {}) {
  const allow = [root];
  for (const name of packages) {
    if (!/^[a-z0-9-]+$/.test(name)) throw new Error('Paquete de tipografía no válido');
    const real = realpath(join(root, 'node_modules', '@fontsource-variable', name, 'files'));
    const parts = real.split(/[\\/]/);
    assert(parts.at(-1) === 'files' && parts.at(-2) === name && parts.at(-3) === '@fontsource-variable' && parts.at(-4) === 'node_modules',
      'QA: la carpeta de tipografías no tiene la estructura esperada');
    assert(stat(real).isDirectory(), 'QA: la carpeta de tipografías no es un directorio');
    if (!real.startsWith(root + sep)) allow.push(real);
  }
  return allow;
}

export function validateInitialProfile({ profile, audit, projects, scene }) {
  assert(['standard', 'light'].includes(profile), 'Perfil QA inválido');
  if (profile === 'light' || audit) {
    assert(projects === 3 && scene === 'inicio', 'QA progresiva requiere inicio y 3 proyectos');
  }
}

export function validateTicket(ticket, { root, parentPid, now = Date.now() }) {
  assert(ticket.status === 'passed', 'Preflight no aprobado');
  assert(['standard', 'light'].includes(ticket.profile), 'Perfil preflight inválido');
  assert(typeof ticket.root === 'string' && resolve(ticket.root) === resolve(root), 'Preflight de otro worktree');
  assert(ticket.ownerPid === parentPid, 'Preflight de otro lanzador');
  const age = now - Date.parse(ticket.issuedAt);
  assert(Number.isFinite(age) && age >= 0 && age <= 60_000, 'Preflight caducado');
  assert(Array.isArray(ticket.samples) && ticket.samples.length === 7, 'Preflight incompleto');
}

// Called before any child process is started, after publishing the root PID.
export function stopBeforeStartup(result, persist, availableMiB, minimumMiB) {
  if (availableMiB >= minimumMiB) return false;
  assert(Number.isInteger(result.supervisedPid) && result.supervisedPid > 0, 'QA: lanzador sin identidad');
  result.status = 'blocked-resource-before-start';
  result.reason = 'RAM disponible inferior a ' + minimumMiB + ' MiB tras el preflight';
  persist();
  return true;
}

export function assertOwnedPage(context, page, origin = ORIGIN) {
  try {
    const pages = context.pages();
    assert(pages.length === 1 && pages[0] === page && !page.isClosed(), 'QA requiere una única página propia');
    assert.equal(new URL(page.url()).origin, origin, 'Origen QA no autorizado');
  } catch(error) { throw Object.assign(error,{code:'QA_ISOLATION_FAILURE'}); }
}

export async function assertInteractiveFixture(context,page,expected,origin=ORIGIN) {
  assertOwnedPage(context,page,origin);
  try {
    assert(await page.evaluate(id=>window.__DUOVRA_STAGE_C_INTEGRITY__?.(id)===true,expected),'QA: fixture dejó de estar acreditado');
    assertOwnedPage(context,page,origin);
  } catch(error) { throw Object.assign(error,{code:'QA_ISOLATION_FAILURE'}); }
}

// The blocked request must be this exact unique probe, not unrelated background traffic.
export async function attestPage({ context, page, origin = ORIGIN, probe, wasBlocked }) {
  assertOwnedPage(context, page, origin);
  const rejected = await page.evaluate(async url => {
    try { await fetch(url, { mode: 'no-cors', cache: 'no-store' }); return false; }
    catch { return true; }
  }, probe);
  assert(rejected && await wasBlocked(probe), 'Bloqueo efectivo de red QA no acreditado');
  assertOwnedPage(context, page, origin);
  return { origin, tabs: 1, externalBlocked: true };
}

export function assertActivityRows(rows) {
  for (const [title, status, count] of [
    ['QA · Plan y decisiones', 'answer', null],
    ['QA · Preguntas y opciones', 'answer', null],
    ['QA · Cola en espera', 'queued', 2],
    ['QA · Cola pausada', 'queued', 1],
  ]) {
    const matches = rows.filter(r => r.title === title);
    const row = matches[0];
    assert(matches.length === 1 && row.status === status, 'Fila Activity Center ausente o incorrecta: ' + title);
    if (count !== null) assert(new RegExp('\\b' + count + ' (mensajes|messages)\\b','i').test(row.text), 'Cantidad de cola incorrecta: ' + title);
    if (title.endsWith('pausada')) assert(/en pausa|paused/i.test(row.text), 'Pausa de cola no representada');
  }
}

export function cleanupOutcome(result) {
  const failed = result.cleanup.some(step => !step.ok) ||
    result.browserExited === false || result.monitorExited === false ||
    result.serverListening === true || result.contextOpen === true || result.browserConnected === true;
  return failed ? 'cleanup-failed' : result.status;
}

