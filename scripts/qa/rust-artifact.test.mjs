import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,readFileSync,readdirSync,rmSync,mkdirSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {publishRustIndex,assertCompileEvidence} from './rust-artifact.mjs';
const base=join(dirname(fileURLToPath(import.meta.url)),'../../output/qa/managed');
function fixture(t){
  mkdirSync(base,{recursive:true});
  const dir=mkdtempSync(join(base,'contract-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  return dir;
}
for(const failure of ['write','rename']){
  test('publicación atómica conserva índice anterior ante fallo de '+failure,t=>{
    const dir=fixture(t),path=join(dir,'rust-proof.json');
    const previous=JSON.stringify({previous:true});
    writeFileSync(path,previous);
    const inject=failure==='write'?{write(temp){writeFileSync(temp,'{"partial":');throw Error('disk full');}}:{rename(){throw Error('rename denied');}};
    assert.throws(()=>publishRustIndex(path,{next:true},inject));
    assert.equal(readFileSync(path,'utf8'),previous);
    assert.deepEqual(readdirSync(dir),['rust-proof.json']);
    publishRustIndex(path,{next:true});
    assert.deepEqual(JSON.parse(readFileSync(path,'utf8')),{next:true});
    assert.deepEqual(readdirSync(dir),['rust-proof.json']);
  });
}
function evidence(){
  return {mode:'managed',task:'rust-compile',status:'rust-compile-passed',exitCode:0,supervisedPid:42,
    cleanup:[{name:'child',ok:true},{name:'monitor',ok:true},{name:'session-scratch',ok:true},
      {name:'job-object',ok:true,accounting:{assigned:true,querySucceeded:true,terminationSucceeded:true,activeProcesses:0,totalProcesses:2,rootPid:42,childExitCode:0}}]};
}
test('acreditación exige tarea, salida, identidad y limpieza completa',()=>{
  assert.doesNotThrow(()=>assertCompileEvidence(evidence()));
  for(const mutate of [
    e=>e.cleanup=[],e=>e.cleanup.pop(),e=>e.cleanup[0].ok=false,e=>e.exitCode=1,
    e=>e.task='rust-tests',e=>e.mode='run',e=>e.status='task-passed',
    e=>e.cleanup[3].accounting.rootPid=43,e=>e.cleanup[3].accounting.activeProcesses=1,
    e=>e.cleanup[3].accounting.childExitCode=2,e=>e.cleanup.push(e.cleanup[0])
  ]){
    const e=evidence();mutate(e);assert.throws(()=>assertCompileEvidence(e));
  }
});
test('rechaza ejecutables alterados, obsoletos o ausentes',async t=>{
  const {verifyRustCandidate,RUST_TEST_EXE}=await import('./rust-artifact.mjs');
  const {createHash}=await import('node:crypto');
  const dir=fixture(t),sha=b=>createHash('sha256').update(b).digest('hex');
  writeFileSync(join(dir,RUST_TEST_EXE),'exe');writeFileSync(join(dir,'WebView2Loader.dll'),'dll');
  const proof={head:'h',branch:'b',sourceHash:'s',invocation:'i',configuration:'c'};
  const manifest={schema:1,proof,files:{[RUST_TEST_EXE]:sha('exe'),'WebView2Loader.dll':sha('dll')}};
  assert.doesNotThrow(()=>verifyRustCandidate(dir,dir,manifest,proof));
  assert.throws(()=>verifyRustCandidate(dir,dir,manifest,{...proof,sourceHash:'changed'}),/obsoleto/);
  writeFileSync(join(dir,RUST_TEST_EXE),'tampered');
  assert.throws(()=>verifyRustCandidate(dir,dir,manifest,proof));
  rmSync(join(dir,RUST_TEST_EXE));
  assert.throws(()=>verifyRustCandidate(dir,dir,manifest,proof));
  assert.throws(()=>verifyRustCandidate(dir,dir,{...manifest,schema:2},proof));
});
