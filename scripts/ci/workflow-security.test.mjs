// Contratos de la cadena de suministro (Duovra 1.0.15): DUO-SEC-0005, 0009 y 0010.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../..', import.meta.url));
const workflowsDir = join(root, '.github', 'workflows');
const workflows = readdirSync(workflowsDir).filter((f) => /\.ya?ml$/.test(f))
  .map((name) => ({ name, text: readFileSync(join(workflowsDir, name), 'utf8').replace(/\r\n/g, '\n') }));

/** Pasos de un trabajo (texto desde `<job>:` hasta el siguiente trabajo de primer nivel). */
function job(text, name) {
  const start = text.indexOf(`\n  ${name}:\n`);
  assert(start >= 0, `Falta el trabajo ${name}`);
  const rest = text.slice(start + 1);
  const next = rest.slice(1).search(/\n {2}[a-z][\w-]*:\n/);
  return next < 0 ? rest : rest.slice(0, next + 1);
}

test('DUO-SEC-0009: toda acción está fijada por SHA completo', () => {
  for (const { name, text } of workflows) {
    const uses = [...text.matchAll(/^\s*(?:-\s+)?uses:\s*(\S+)/gm)].map((m) => m[1]);
    assert(uses.length > 0, name);
    for (const ref of uses) {
      assert.match(ref, /^[\w.-]+\/[\w.-]+(?:\/[\w./-]+)?@[0-9a-f]{40}$/, `${name}: ${ref} no está fijada por SHA`);
    }
    // Al fijar rust-toolchain por SHA, la versión ya no sale de la referencia: debe declararse.
    for (const m of text.matchAll(/uses: dtolnay\/rust-toolchain@\S+.*\n(\s+)with:\n\s+toolchain: (\S+)/g)) {
      assert.equal(m[2], 'stable', name);
    }
    assert.equal((text.match(/dtolnay\/rust-toolchain@/g) ?? []).length, (text.match(/toolchain: stable/g) ?? []).length, `${name}: toolchain explícito`);
  }
});

test('DUO-SEC-0009: los checkouts no conservan credenciales', () => {
  for (const { name, text } of workflows) {
    const checkouts = text.split(/\n\s*- /).filter((step) => /uses: actions\/checkout@/.test(step));
    for (const step of checkouts) assert.match(step, /persist-credentials: false/, name);
  }
});

test('DUO-SEC-0005: la clave de firma solo existe en el trabajo de firma, separado de la compilación', () => {
  const release = workflows.find((w) => w.name === 'release.yml').text;
  const build = job(release, 'build');
  const sign = job(release, 'sign');
  assert.doesNotMatch(build, /secrets\./, 'build no ve secretos');
  assert.doesNotMatch(build, /environment:/, 'build no entra en el entorno release');
  assert.match(build, /build:windows -- --stage/);
  assert.match(sign, /environment: release/);
  assert.match(sign, /needs: build/);
  assert.doesNotMatch(sign, /cargo |npm run|npm test|rust-cache|cache: npm/, 'la firma no compila ni usa cachés');
  assert.match(sign, /npm ci --ignore-scripts/);
  assert.match(sign, /DUOVRA_EXPECTED_STAGE_SUMS: \$\{\{ needs\.build\.outputs\.stage-sums \}\}/);
  assert.match(sign, /DUOVRA_EXPECTED_COMMIT: \$\{\{ github\.sha \}\}/);
  // Los secretos solo aparecen en el paso de firma.
  const secretSteps = sign.split(/\n\s{6}- /).filter((step) => /secrets\./.test(step));
  assert.equal(secretSteps.length, 1);
  assert.match(secretSteps[0], /sign-windows\.mjs/);
  for (const { name, text } of workflows.filter((w) => w.name !== 'release.yml')) {
    assert.doesNotMatch(text, /TAURI_SIGNING|secrets\./, `${name} no usa secretos`);
  }
});

test('DUO-SEC-0010: url fuera del rango afectado por RUSTSEC-2026-0592', () => {
  const lock = readFileSync(join(root, 'src-tauri', 'Cargo.lock'), 'utf8').replace(/\r\n/g, '\n');
  const versions = [...lock.matchAll(/\[\[package\]\]\nname = "url"\nversion = "(\d+)\.(\d+)\.(\d+)"/g)].map((m) => m.slice(1).map(Number));
  assert(versions.length > 0, 'url no aparece en Cargo.lock');
  for (const [major, minor, patch] of versions) {
    assert(major > 2 || (major === 2 && (minor > 5 || (minor === 5 && patch >= 9))), `url ${major}.${minor}.${patch} < 2.5.9`);
  }
});
