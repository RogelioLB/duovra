// Manifiesto de procedencia del paquete sin firmar (1.0.12). Recalcula el hash de cada archivo fuente que
// entra en la compilación de distribución y el digest conjunto (SHA-256 de «ruta\0hash\n» ordenado), lo
// compara con el alcance del manifiesto anterior y comprueba que ningún archivo es posterior al paquete.
// Uso: node scripts/qa/release-provenance.mjs <sesión release> [--write]
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const session = process.argv[2];
if (!session || !existsSync(join(root, session))) throw new Error('Indica la sesión release acreditada');
const ROOTS = ['CHANGELOG.md', 'assets', 'index.html', 'package-lock.json', 'package.json', 'public', 'scripts/release', 'src-tauri', 'src', 'tsconfig.json', 'vite.config.ts'];
const SKIP = new Set(['src-tauri/target', 'src-tauri/gen', 'node_modules']);
const sha = (data) => createHash('sha256').update(data).digest('hex');
const files = [];
const walk = (rel) => {
  if (SKIP.has(rel)) return;
  const abs = join(root, rel);
  const st = statSync(abs);
  if (st.isDirectory()) for (const name of readdirSync(abs)) walk(rel + '/' + name);
  else files.push(rel);
};
for (const r of ROOTS) walk(r);
files.sort();
const sources = Object.fromEntries(files.map((f) => [f, sha(readFileSync(join(root, f)))]));
const sourceDigest = sha(files.map((f) => f + '\0' + sources[f] + '\n').join(''));
const dist = join(root, 'output/distribution/Duovra-1.0.12-unsigned');
const packages = Object.fromEntries(['Duovra-1.0.12-windows-x64-setup.exe', 'Duovra-1.0.12-windows-x64-portable.zip'].map((n) => [n, sha(readFileSync(join(dist, n)))]));
const packaged = Math.min(...Object.keys(packages).map((n) => statSync(join(dist, n)).mtimeMs));
const newer = files.filter((f) => statSync(join(root, f)).mtimeMs > packaged);
const target = join(root, 'output/qa/release-provenance-1.0.12.json');
const previous = existsSync(target) ? JSON.parse(readFileSync(target, 'utf8')) : null;
const before = new Set(Object.keys(previous?.sources ?? {}));
const scope = { added: files.filter((f) => !before.has(f)), removed: [...before].filter((f) => !(f in sources)),
  changed: files.filter((f) => before.has(f) && previous.sources[f] !== sources[f]) };
const sums = readFileSync(join(dist, 'SHA256SUMS.txt'), 'utf8').trim().split(/\r?\n/).map((l) => l.split(/\s+/));
const sumsOk = sums.length === 2 && sums.every(([h, n]) => packages[n.replace(/^\*/, '')] === h);
const manifest = { schema: 1, version: '1.0.12', base: '9b03151d7a52dc5e5bd27bcd911aaec54c1d5e4e', generatedAt: new Date().toISOString(),
  releaseSession: session.replaceAll('\\', '/'), sourceDigest, packages, sources };
console.log(JSON.stringify({ files: files.length, sourceDigest, packages, sumsOk, newerThanPackage: newer, previousDigest: previous?.sourceDigest ?? null, scope }, null, 1));
if (!sumsOk || newer.length) { console.error('Procedencia NO acreditada'); process.exit(1); }
if (process.argv.includes('--write')) writeFileSync(target, JSON.stringify(manifest, null, 1) + '\n');
