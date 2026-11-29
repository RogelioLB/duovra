import assert from 'node:assert/strict';
import {readdirSync,readFileSync} from 'node:fs';
import {test} from 'node:test';

test('historical QA hard-fails without attaching to a browser or invoking a CLI',async()=>{
  await assert.rejects(import('./native-qa-blocked.mjs'),{code:'QA_NATIVE_ISOLATION_REQUIRED'});
});

test('known historical CDP and provider entrypoints import the gate first',()=>{
  const files=readdirSync(new URL('.',import.meta.url)).filter(n=>n.endsWith('.mjs')&&!n.endsWith('.test.mjs'));
  const gated=files.filter(n=>readFileSync(new URL(n,import.meta.url),'utf8').includes("import './native-qa-blocked.mjs';"));
  assert.equal(gated.length,35);
  for(const name of gated){
    const source=readFileSync(new URL(name,import.meta.url),'utf8').replace(/^#![^\n]*\n/,'');
    assert.match(source,/^import '\.\/native-qa-blocked\.mjs';/,name);
  }
});
