// Firma del actualizador de Tauri (minisign Ed25519 con prehash BLAKE2b) y manifiesto latest.json.
// Compartido por build-windows.mjs (firma local en un paso) y sign-windows.mjs (firma aislada en CI).
import assert from 'node:assert/strict';
import { createHash, createPublicKey, verify } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export const RELEASES = 'https://github.com/yagues1/duovra/releases';

/** Bytes de la clave pública minisign integrada en tauri.conf.json (42 bytes: algoritmo, id y clave). */
export function publicKeyBytes(config) {
  const publicKey = Buffer.from(config.plugins.updater.pubkey, 'base64').toString('utf8');
  const bytes = Buffer.from(publicKey.trim().split(/\r?\n/).at(-1), 'base64');
  assert(publicKey.startsWith('untrusted comment: ') && bytes.length === 42, 'Falta la clave pública de Tauri');
  return bytes;
}

/**
 * Comprueba que `signature` (contenido del .sig de Tauri, en base64) firma `file` con la clave pública
 * dada y que su comentario de confianza, también firmado, declara `version`.
 */
export function verifyUpdaterSignature({ signature, file, publicKey, version }) {
  const signatureText = Buffer.from(signature, 'base64').toString('utf8');
  const [, encodedSignature, trustedComment, encodedCommentSignature] = signatureText.trim().split(/\r?\n/);
  const signatureBytes = Buffer.from(encodedSignature ?? '', 'base64');
  const commentPrefix = 'trusted comment: ';
  assert(signatureBytes.length === 74 && signatureBytes.toString('ascii', 0, 2) === 'ED'
    && signatureBytes.subarray(2, 10).equals(publicKey.subarray(2, 10)),
    'La firma no corresponde a la clave pública integrada');
  assert(trustedComment?.startsWith(commentPrefix) && trustedComment.split(/\s/).includes(`version:${version}`),
    'La firma debe incluir la versión de esta release');
  const key = createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: publicKey.subarray(10).toString('base64url') }, format: 'jwk' });
  const hash = createHash('blake2b512').update(readFileSync(file)).digest();
  const messageSignature = signatureBytes.subarray(10);
  const signedComment = Buffer.concat([messageSignature, Buffer.from(trustedComment.slice(commentPrefix.length))]);
  assert(verify(null, hash, key, messageSignature) &&
    verify(null, signedComment, key, Buffer.from(encodedCommentSignature ?? '', 'base64')),
    'La firma de Tauri y su versión deben ser verificables con la clave pública integrada');
}

/** Notas de la versión tomadas de CHANGELOG.md. */
export function releaseNotes(root, version) {
  const changelog = readFileSync(join(root, 'CHANGELOG.md'), 'utf8').replace(/\r\n/g, '\n');
  const notes = changelog.split(`\n## ${version}\n`)[1]?.split(/^## /m)[0].trim();
  assert(notes, 'Faltan las notas de esta versión en CHANGELOG.md');
  return notes;
}

export function updaterManifest({ version, notes, signature, installerName, date = new Date() }) {
  return JSON.stringify({
    version,
    notes,
    pub_date: date.toISOString(),
    platforms: { 'windows-x86_64': { signature, url: `${RELEASES}/download/v${version}/${installerName}` } },
  }, null, 2) + '\n';
}

export function sha256(file) {
  return createHash('sha256').update(readFileSync(file)).digest('hex');
}

export function checksums(directory, names) {
  return names.map((name) => `${sha256(join(directory, name))}  ${name}`).join('\n') + '\n';
}
