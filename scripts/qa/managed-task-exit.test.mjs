import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {readFileSync} from 'node:fs';

// Al abortar se mata al hijo directo, pero sus descendientes (cargo, rustc) conservan las tuberías
// heredadas: si el proceso gestionado espera a que se cierren, el Job Object no se cierra y la carga
// sigue viva minutos después de la orden de parada (sesiones 194851-715 y 200042-692).
// El descendiente escribe sin parar, como cargo, durante 15 s. El código viaja por variables de entorno, sin comillas anidadas.
const env={...process.env,
  QA_GRANDCHILD:"const t=setInterval(()=>console.log('compilando'),100);setTimeout(()=>clearInterval(t),15000)",
  // libuv mata a los hijos directos de Node, no a los procesos que lanza un programa intermedio (la CLI de Tauri con cargo).
  QA_CHILD:"require('child_process').spawnSync('cmd.exe',['/d','/c','node','-e','eval(process.env.QA_GRANDCHILD)'],{stdio:'inherit'})",
  QA_MANAGED:"const c=require('child_process').spawn(process.execPath,['-e',process.env.QA_CHILD],{stdio:['ignore','pipe','pipe']});let seen=false;c.stdout.on('data',()=>{seen=true});c.stderr.on('data',()=>{});c.once('exit',()=>{process.exitCode=seen?2:9;if(process.env.QA_EXPLICIT)process.exit(process.exitCode)});setTimeout(()=>c.kill(),2000)"};
const run=explicit=>new Promise(resolve=>{const started=Date.now();const p=spawn(process.execPath,['-e',env.QA_MANAGED],{stdio:'ignore',env:{...env,QA_EXPLICIT:explicit?'1':''}});p.once('exit',code=>resolve({code,ms:Date.now()-started}));});

test('un proceso gestionado sin salida explícita queda retenido por los nietos',async()=>{
  const {code,ms}=await run(false);assert.equal(code,2);assert(ms>10000,`terminó en ${ms} ms`);
});
test('la salida explícita termina enseguida y conserva el código',async()=>{
  const {code,ms}=await run(true);assert.equal(code,2);assert(ms<8000,`terminó en ${ms} ms`);
});
test('managed-task.mjs termina de forma explícita después de persistir la evidencia',()=>{
  const source=readFileSync(new URL('./managed-task.mjs',import.meta.url),'utf8');
  assert(source.lastIndexOf('process.exit(process.exitCode)')>source.lastIndexOf('persist();'));
});
