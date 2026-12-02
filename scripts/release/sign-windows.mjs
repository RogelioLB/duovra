// Firma aislada de una distribución preparada con `build:windows -- --stage` (DUO-SEC-0005).
//
// Se ejecuta en un trabajo separado del que compila: aquí no se instala ni se ejecuta el código de
// la aplicación ni sus dependencias de build, solo la CLI de Tauri bloqueada en package-lock.json
// (`signer sign`). Antes de firmar comprueba que el artefacto es exactamente el que produjo la
// compilación revisada: commit de origen, árbol limpio y SHA256SUMS esperado.
//
// Uso: node scripts/release/sign-windows.mjs <carpeta-stage> <carpeta-destino>
// Entorno: TAURI_SIGNING_PRIVATE_KEY (+ _PASSWORD), DUOVRA_EXPECTED_COMMIT, DUOVRA_EXPECTED_STAGE_SUMS.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checksums, publicKeyBytes, sha256, updaterManifest, verifyUpdaterSignature } from './updater-signature.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));

/** Comprueba que `directory` contiene exactamente la distribución preparada y la devuelve descrita. */
export function verifyStage(directory, { commit, stageSums }) {
  const build = JSON.parse(readFileSync(join(directory, 'build.json'), 'utf8'));
  const { version } = build;
  assert.match(version, /^\d+\.\d+\.\d+$/);
  assert.equal(build.source?.commit, commit, 'La distribución no procede del commit autorizado');
  assert.equal(build.source?.modified, false, 'La distribución se compiló con cambios sin confirmar');
  const sumsFile = join(directory, 'SHA256SUMS.txt');
  assert.equal(sha256(sumsFile), stageSums, 'SHA256SUMS no coincide con el de la compilación revisada');
  const base = `Duovra-${version}-windows-x64`;
  const installerName = `${base}-setup.exe`;
  const expected = [installerName, `${base}-portable.zip`, 'notes.md'];
  const listed = readFileSync(sumsFile, 'utf8').trim().split('\n').map((line) => {
    const [hash, name] = line.split('  ');
    assert.equal(sha256(join(directory, name)), hash, `Hash incorrecto: ${name}`);
    return name;
  });
  assert.deepEqual(listed, expected, 'La distribución preparada no contiene exactamente los archivos esperados');
  const present = readdirSync(directory).sort();
  assert.deepEqual(present, [...expected, 'SHA256SUMS.txt', 'build.json'].sort(), 'Archivos inesperados en la distribución');
  return { version, installerName, assets: expected.slice(0, 2), notes: readFileSync(join(directory, 'notes.md'), 'utf8').trim() };
}

/** Firma el instalador con la CLI de Tauri ligada a la versión y escribe la distribución final. */
export function signStage(stageDir, outputDir, { commit, stageSums, config, sign }) {
  const stage = verifyStage(stageDir, { commit, stageSums });
  const work = mkdtempSync(join(tmpdir(), 'duovra-sign-'));
  try {
    cpSync(stageDir, work, { recursive: true });
    const installer = join(work, stage.installerName);
    sign(installer, stage.version);
    const signature = readFileSync(installer + '.sig', 'utf8').trim();
    verifyUpdaterSignature({ signature, file: installer, publicKey: publicKeyBytes(config), version: stage.version });
    writeFileSync(join(work, 'latest.json'), updaterManifest({ version: stage.version, notes: stage.notes, signature, installerName: stage.installerName }));
    writeFileSync(installer + '.sig', signature + '\n');
    const assets = [...stage.assets, stage.installerName + '.sig', 'latest.json'];
    writeFileSync(join(work, 'SHA256SUMS.txt'), checksums(work, assets));
    assert(!existsSync(outputDir) || readdirSync(outputDir).length === 0, 'La carpeta de destino debe estar vacía');
    mkdirSync(outputDir, { recursive: true });
    cpSync(work, outputDir, { recursive: true });
    return { ...stage, signature };
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

/** `tauri signer sign` de la CLI instalada (sin scripts de instalación) con la clave del entorno. */
export function tauriSigner(installer, version) {
  const cli = join(root, 'node_modules', '@tauri-apps', 'cli', 'tauri.js');
  execFileSync(process.execPath, [cli, 'signer', 'sign', '--app-version', version, installer], {
    stdio: ['ignore', 'ignore', 'inherit'],
    env: {
      SystemRoot: process.env.SystemRoot ?? '', PATH: process.env.PATH ?? '', TEMP: tmpdir(), TMP: tmpdir(),
      TAURI_SIGNING_PRIVATE_KEY: process.env.TAURI_SIGNING_PRIVATE_KEY ?? '',
      TAURI_SIGNING_PRIVATE_KEY_PASSWORD: process.env.TAURI_SIGNING_PRIVATE_KEY_PASSWORD ?? '',
    },
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [stageDir, outputDir] = process.argv.slice(2);
  assert(stageDir && outputDir, 'Uso: sign-windows.mjs <carpeta-stage> <carpeta-destino>');
  assert(process.env.TAURI_SIGNING_PRIVATE_KEY, 'Falta TAURI_SIGNING_PRIVATE_KEY');
  const commit = process.env.DUOVRA_EXPECTED_COMMIT;
  const stageSums = process.env.DUOVRA_EXPECTED_STAGE_SUMS;
  assert.match(commit ?? '', /^[0-9a-f]{40}$/, 'Falta DUOVRA_EXPECTED_COMMIT');
  assert.match(stageSums ?? '', /^[0-9a-f]{64}$/, 'Falta DUOVRA_EXPECTED_STAGE_SUMS');
  const config = JSON.parse(readFileSync(join(root, 'src-tauri', 'tauri.conf.json'), 'utf8'));
  const result = signStage(resolve(stageDir), resolve(outputDir), { commit, stageSums, config, sign: tauriSigner });
  console.log(`Firmada ${result.installerName} (versión ${result.version})`);
}
