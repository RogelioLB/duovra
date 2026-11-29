import assert from 'node:assert/strict';
import { test } from 'node:test';
import { systemTar } from './system-tar.mjs';

test('resuelve el tar de Windows sin consultar el PATH', () => {
  const seen = [];
  const tar = systemTar({ SystemRoot: 'C:\\Windows', PATH: 'C:\\Program Files\\Git\\usr\\bin' }, (p) => { seen.push(p); return true; });
  assert.equal(tar, 'C:\\Windows\\System32\\tar.exe');
  assert.deepEqual(seen, ['C:\\Windows\\System32\\tar.exe']);
});

test('admite las variables alternativas del directorio de Windows', () => {
  assert.equal(systemTar({ windir: 'D:\\WIN' }, () => true), 'D:\\WIN\\System32\\tar.exe');
});

test('falla de forma explícita si no existe', () => {
  assert.throws(() => systemTar({}, () => true), /directorio de Windows/);
  assert.throws(() => systemTar({ SystemRoot: 'C:\\Windows' }, () => false), /No se encontró/);
});

test('en este equipo existe el tar del sistema', { skip: process.platform !== 'win32' }, () => {
  assert.match(systemTar(), /System32\\tar\.exe$/i);
});
