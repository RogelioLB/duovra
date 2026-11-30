// Solo se ejecuta desde el lanzador PowerShell con preflight propio y reciente.
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, existsSync, mkdirSync, readFileSync, writeFileSync, realpathSync, unlinkSync, copyFileSync } from 'node:fs';
import { resolve, dirname, join, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require=createRequire(import.meta.url);
import { freemem, tmpdir, homedir } from 'node:os';
import { createServer } from 'node:net';
import { createInterface } from 'node:readline';
import { setTimeout as delay } from 'node:timers/promises';
import { validateTicket } from '../visual-stage-c/isolation.mjs';
import { launchSpec, authorizePage, activatePage, validateProof, monitorPhase, startupBurst, origin } from './contract.mjs';
import { connectBridge } from './bridge.mjs';
import { assertProviderRun } from './provider-oracle.mjs';
import { finalStatus } from './cleanup-contract.mjs';
import { advanceWatchdog } from '../managed-watchdog.mjs';

const here=dirname(fileURLToPath(import.meta.url)), root=resolve(here,'../../..');
// Build QA: perfil debug sobre la caché incremental del worktree (mismas dependencias que la suite
// Rust); el binario acreditado se copia a una ruta propia que ninguna otra compilación escribe.
// Sin caché propia en el worktree se reutiliza la de 1.0.12 (mismas dependencias; nunca `cargo clean`).
const out=join(root,'output','qa','native-isolated'), ownTarget=join(root,'src-tauri','target');
const sharedTarget=resolve(root,'..','Duovra-1.0.12','src-tauri','target');
const target=!existsSync(ownTarget)&&existsSync(sharedTarget)?sharedTarget:ownTarget;
const built=join(target,'debug','duovra.exe'), exe=join(out,'bin','duovra-qa.exe'), buildProof=join(out,'build-proof.json');
const get=name=>process.argv.find(a=>a.startsWith('--'+name+'='))?.slice(name.length+3);
const ticket=resolve(get('preflight')??'missing'), mode=get('mode');
assert(process.platform==='win32'&&['build','run'].includes(mode),'QA: plataforma/modo inválido');
assert(dirname(ticket)===out&&/^preflight-\d{8}-\d{6}-\d{3}\.json$/.test(basename(ticket)),'QA: ticket ajeno');
const preflight=JSON.parse(readFileSync(ticket,'utf8').replace(/^\uFEFF/,''));
validateTicket(preflight,{root,parentPid:process.ppid});
const criticalFloor=mode==='build'?384:512;
assert(preflight.profile==='standard'&&preflight.operation===mode&&freemem()>=criticalFloor*1024**2,'QA: preflight incompatible o memoria crítica');
const git=args=>execFileSync('git',args,{cwd:root,encoding:'utf8',windowsHide:true}).trim();
// 1.0.13: rama de Duo Mode sobre la base acreditada (main 4d2b3f9). La procedencia del binario la
// acredita el resumen de fuentes (sourceDigest) del build propio, no un commit fijo.
assert(git(['branch','--show-current'])==='feat/duovra-1.0.13','QA: worktree no autorizado');
execFileSync('git',['merge-base','--is-ancestor','4d2b3f9','HEAD'],{cwd:root,windowsHide:true});
assert(realpathSync(git(['rev-parse','--show-toplevel']))===realpathSync(root));
const hashFile=async path=>{
  const hash=createHash('sha256');
  for await(const part of createReadStream(path))hash.update(part);
  return hash.digest('hex');
};
const sourceDigest=async()=>{
  const files=git(['ls-files','-co','--exclude-standard','--','src','src-tauri','scripts/qa/native-isolated','scripts/qa/execution-queue-agent.mjs','scripts/qa/visual-previews-content.mjs','scripts/qa/interactive-views-content.mjs','package.json','package-lock.json','tsconfig.json','vite.config.ts','index.html','public','assets']).split(/\r?\n/).filter(Boolean);
  const hash=createHash('sha256');
  for(const f of [...new Set(files)].sort()){hash.update(f+'\0');hash.update(await hashFile(join(root,f)));}
  return hash.digest('hex');
};
const evidence=resolve(get('session-evidence')??'missing');
assert(evidence===join(out,basename(ticket,'.json')+'-session.json'),'QA: evidencia de sesión ajena');
const result={mode,preflight:basename(ticket),supervisedPid:process.pid,startedAt:new Date().toISOString(),status:'starting',checks:[],cleanup:[]};
const persist=()=>writeFileSync(evidence,JSON.stringify({...result,status:'awaiting-supervisor',provisionalStatus:result.status},null,2));
persist();
let failPage=null, spawnedAt=0, child, monitor, monitorReader, browser, watchdog, cdpPort, trustedBrowser=false, lastSample=0, pressure=null, stopped=false;
const resourceLog=join(out,basename(evidence,'.json')+'-resources.jsonl');
function killOwned(proc) {
  if(!proc?.pid||proc.exitCode!==null||proc.signalCode!==null)return;
  // The outer Job Object terminates and accounts for all descendants.
  if(!proc.kill())throw Error('QA: no se pudo señalizar el proceso propio');
}
function abort(reason) {
  if(pressure)return;
  pressure=String(reason);
  try{killOwned(child);}catch(e){result.cleanup.push({name:'preventive-stop',ok:false,error:String(e)});}
}
let watchdogState=null;
function safe(floor=criticalFloor) {
  if(pressure)throw Object.assign(Error(pressure),{code:'QA_RESOURCE_STOP'});
  if(mode==='build'){
    // Igual que el arnés gestionado: aborto inmediato < 256 MiB o < 384 MiB sostenido 5 s, o sin supervisión.
    watchdogState=advanceWatchdog(watchdogState,{now:Date.now(),lastSample,freeMiB:freemem()/1024**2});
    if(watchdogState.reason){result.watchdog=watchdogState;abort(watchdogState.reason);throw Object.assign(Error(pressure),{code:'QA_RESOURCE_STOP'});}
    return;
  }
  if(!lastSample||Date.now()-lastSample>15000||freemem()<floor*1024**2){
    abort('QA: recursos insuficientes o monitor sin muestra');
    throw Object.assign(Error(pressure),{code:'QA_RESOURCE_STOP'});
  }
}
async function until(fn,label,ms=15000) {
  const end=Date.now()+ms;
  while(Date.now()<end){safe();const value=await fn();if(value)return value;await delay(200);}
  throw Error('QA timeout: '+label);
}
async function exitOf(proc,ms=10000) {
  if(proc.exitCode!==null||proc.signalCode!==null)return;
  let timer;
  try{await Promise.race([new Promise(r=>proc.once('exit',r)),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('QA: proceso no terminó')),ms);})]);}
  finally{clearTimeout(timer);}
}
async function step(name,fn){safe();const value=await fn();safe();result.checks.push({name,ok:true});persist();return value;}
try {
  // DUO-AUD-0090: perfil de supervisión explícito y derivado solo del modo. Run usa siempre el de
  // la aplicación; cada muestra debe declarar el perfil esperado o la sesión se detiene.
  const phase=monitorPhase(mode);
  result.monitorPhase=phase;
  monitor=spawn('powershell.exe',['-NoProfile','-NonInteractive','-File',resolve(here,'../visual-stage-c/monitor.ps1'),'-Preflight',ticket,'-Owner',String(process.pid),'-Phase',phase,...(phase==='run'?['-Continue']:[])],{windowsHide:true,stdio:['ignore','pipe','pipe']});
  monitor.stderr.resume();
  monitorReader=createInterface({input:monitor.stdout});
  // Ventana del monitor en Run: la línea base del preflight y las muestras recientes.
  let recentSamples=[];
  monitorReader.on('line',line=>{
    if(stopped)return;
    try{const r=JSON.parse(line.replace(/^\uFEFF/,''));writeFileSync(resourceLog,JSON.stringify(r)+'\n',{flag:'a'});const previous=recentSamples.slice(-2);if(r.sample)recentSamples=[...recentSamples,r.sample].slice(-3);if(r.reason&&startupBurst(r,spawnedAt?Date.now()-spawnedAt:NaN,previous)){result.startupBursts=(result.startupBursts??0)+1;lastSample=Date.now();}else if(r.reason)abort(r.reason);else if(r.phase!==result.monitorPhase)abort('QA: perfil de supervisión inesperado');else if(Number.isFinite(r.sample?.AvailableMiB))lastSample=Date.now();else abort('QA: contador inválido');}
    catch(e){abort(e);}
  });
  monitor.on('error',abort);
  monitor.on('exit',()=>{if(!stopped)abort('QA: monitor terminó');});
  const initial=Date.now()+15000;while(!lastSample&&!pressure&&Date.now()<initial)await delay(100);
  safe();
  watchdog=setInterval(()=>{try{safe();}catch{}},1000);
  watchdog.unref();
  if(mode==='build') {
    // La prueba de procedencia anterior deja de ser válida antes de iniciar el build.
    if(existsSync(buildProof))unlinkSync(buildProof);
    const cli=join(root,'node_modules','@tauri-apps','cli','tauri.js');
    assert(existsSync(cli),'QA: dependencias compatibles no disponibles');
    const before=await sourceDigest();
    const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!/^(ANTHROPIC_|OPENAI_|CLAUDE_|CODEX_|DUOVRA_|WEBVIEW2_|TAURI_SIGNING_|TAURI_CONFIG|STUDIO_REPORT_ENDPOINT|VITE_|NODE_OPTIONS)/i.test(k)));
    env.CARGO_TARGET_DIR=target;env.CARGO_BUILD_JOBS='1';env.CARGO_NET_OFFLINE='true';env.CARGO_PROFILE_DEV_DEBUG='0';
    // Mismo enlazador autocontenido que scripts/tauri.mjs para el toolchain GNU.
    env.PATH=join(homedir(),'.cargo','bin')+';'+(env.PATH??env.Path??'');delete env.Path;
    const sysroot=execFileSync('rustc',['--print','sysroot'],{env,encoding:'utf8',windowsHide:true}).trim();
    const linker=join(sysroot,'lib','rustlib','x86_64-pc-windows-gnu','bin','self-contained','x86_64-w64-mingw32-gcc.exe');
    if(existsSync(linker)){env.CARGO_TARGET_X86_64_PC_WINDOWS_GNU_LINKER=linker;env.CARGO_TARGET_X86_64_PC_WINDOWS_GNU_RUSTFLAGS='-C link-self-contained=yes';}
    if(existsSync(exe))unlinkSync(exe);
    child=spawn(process.execPath,[cli,'build','--debug','--no-bundle','--features','qa-isolation','--config',join(here,'tauri.conf.json')],{cwd:root,env,windowsHide:true,stdio:'inherit'});
    const exit=await new Promise((res,rej)=>{child.once('error',rej);child.once('exit',res);});
    safe();assert.equal(exit,0,'QA: build fallido');
    assert(existsSync(built)&&before===await sourceDigest(),'QA: fuente cambió durante build');
    mkdirSync(dirname(exe),{recursive:true});
    copyFileSync(built,exe);
    // Toolchain GNU: WebView2Loader.dll acompaña al ejecutable. Con MSVC (CI) el cargador va enlazado estáticamente.
    const loader=join(target,'debug','WebView2Loader.dll');if(existsSync(loader))copyFileSync(loader,join(dirname(exe),'WebView2Loader.dll'));
    result.buildCandidate={schema:1,feature:'qa-isolation',source:before,sha256:await hashFile(exe)};
    result.status='build-passed';
  } else {
    const build=JSON.parse(readFileSync(buildProof,'utf8'));
    assert(build.schema===1&&build.feature==='qa-isolation'&&build.source===await sourceDigest()&&build.sha256===await hashFile(exe),'QA: binario no acreditado por el build propio');
    assert(typeof build.session==='string'&&/^preflight-\d{8}-\d{6}-\d{3}-session\.json$/.test(build.session),'QA: build sin sesión supervisada');
    const buildSession=JSON.parse(readFileSync(join(out,build.session),'utf8'));
    assert(buildSession.status==='build-passed'&&buildSession.buildCandidate?.sha256===build.sha256&&buildSession.buildCandidate?.source===build.source&&buildSession.cleanup.some(e=>e.name==='job-object'&&e.ok===true),'QA: build sin limpieza acreditada');
    const socket=createServer();await new Promise((res,rej)=>{socket.once('error',rej);socket.listen(0,'127.0.0.1',res);});
    const port=socket.address().port;await new Promise((res,rej)=>socket.close(e=>e?rej(e):res()));
    cdpPort=port;
    const spec=launchSpec({temp:realpathSync(tmpdir()),node:realpathSync(process.execPath),port,parentEnv:process.env});
    assert(!existsSync(spec.root),'QA: raíz ya existente');
    safe();
    child=spawn(exe,[],{cwd:root,env:spec.env,windowsHide:true,stdio:['ignore','ignore','pipe']});
    spawnedAt=Date.now();
    child.once('error',abort);
    // Diagnóstico: código de salida temprano y últimas líneas de stderr (sin datos personales: perfil sintético).
    const appErr=[];child.stderr.on('data',d=>{appErr.push(String(d));if(appErr.length>40)appErr.shift();});
    child.once('exit',(code,signal)=>{result.appExit={code,signal,stderr:appErr.join('').slice(-4000)};});
    result.pid=child.pid;result.root=spec.root;result.nonce=spec.nonce;persist();
    const expected={...spec,pid:child.pid,executable:realpathSync(exe),node:realpathSync(process.execPath)};
    const proofPath=join(spec.root,'attestation.json');
    await step('backend acredita antes de crear ventana',async()=>{
      const proof=await until(()=>existsSync(proofPath)?JSON.parse(readFileSync(proofPath,'utf8')):null,'attestation');
      validateProof(proof,{...expected,activated:false});
      result.attestation=proof;
    });
    // DUO-AUD-0047: puente CDP propio de la compilación QA (CallDevToolsProtocolMethod), no el puerto de
    // depuración remota, que WebView2 158 embebido no abre. Solo loopback y autenticado con el token.
    browser=await until(async()=>{if(result.appExit)throw Error('QA: la aplicación terminó antes del puente CDP');try{return await connectBridge(port,spec.activationToken,{timeout:2000});}catch{return null;}},'puente CDP propio',60000);
    result.cdpTransport='qa-bridge:CallDevToolsProtocolMethod';
    await until(async()=>{await browser.refresh();return browser.page.url().startsWith(origin+'/');},'documento QA cargado',20000);
    const page=await step('identidad nativa, bloqueo externo y activación previa a bootstrap',()=>activatePage(browser,expected,async page=>{
      trustedBrowser=true;
      await assert.rejects(page.evaluate(()=>window.__TAURI_INTERNALS__.invoke('bootstrap')), /sesión sin acreditar/);
      await assert.rejects(page.evaluate(()=>window.__TAURI_INTERNALS__.invoke('set_setting',{key:'ui.lastProjectId',value:'qa-project'})), /sesión sin acreditar/);
      assert(await page.evaluate(()=>window.open('about:blank')===null),'QA: ventana adicional no denegada');
      const blocked=await page.evaluate(async nonce=>{
        const url='https://duovra-qa.invalid/'+nonce;
        const violation=new Promise(resolve=>{
          const fn=e=>{if(e.effectiveDirective==='connect-src'&&new URL(e.blockedURI).origin==='https://duovra-qa.invalid'){document.removeEventListener('securitypolicyviolation',fn);resolve(true);}};
          document.addEventListener('securitypolicyviolation',fn);
          setTimeout(()=>{document.removeEventListener('securitypolicyviolation',fn);resolve(false);},2000);
        });
        let rejected=false;try{await fetch(url,{mode:'no-cors',signal:AbortSignal.timeout(1000)});}catch{rejected=true;}
        return rejected&&await violation;
      },spec.nonce);
      return blocked;
    }));
    failPage=page;
    const invoke=async(command,args={})=>{
      safe();await browser.refresh();assert.equal(await authorizePage(browser,{...expected,activated:true}),page);safe();
      return page.evaluate(([c,a])=>window.__TAURI_INTERNALS__.invoke(c,a),[command,args]);
    };
    const boot=await step('bootstrap aislado',()=>invoke('bootstrap'));
    assert(boot.qaMode==='fixture'&&boot.projects.length===1&&boot.projects[0].id==='qa-project'&&boot.accounts.length===4);
    const distribution=await invoke('distribution_info');
    assert(!distribution.reportingEnabled&&!distribution.updaterEnabled);
    await step('cuenta explícita y cambio persistido',async()=>{
      const a=await invoke('agent_account',{agent:'codex',accountId:'qa-codex-a'});
      await invoke('set_setting',{key:'accounts.active.codex',value:'qa-codex-b'});
      const b=await invoke('agent_account',{agent:'codex',accountId:'qa-codex-b'});
      assert(a.account?.email?.endsWith('@qa.invalid')&&b.account?.email?.endsWith('@qa.invalid')&&a.account.email!==b.account.email);
      await assert.rejects(invoke('agent_account',{agent:'codex',accountId:'missing'}));
      await assert.rejects(invoke('agent_account',{agent:'codex',accountId:'qa-claude-a'}));
      const persisted=await invoke('bootstrap');
      assert.equal(persisted.settings['accounts.active.codex'],'qa-codex-b');
    });
    await step('envío válido al fixture sin proveedor externo',async()=>{
      const c=await invoke('create_conversation',{projectId:'qa-project',title:'QA aislada',worktreeId:null});
      const id=crypto.randomUUID();
      const marker='QA-RUN-'+id;
      const r=await invoke('submit_message',{id,accountId:'qa-codex-b',request:{conversationId:c.id,agent:'codex',model:'gpt-6-luna',effort:'high',text:'[QA:ISOLATION] '+marker,attachments:[],permissions:{sandbox:'read-only',approval:'never'}}});
      assert.equal(r.mode,'started');
      await until(async()=>!(await invoke('bootstrap')).activeRuns.some(x=>x.conversationId===c.id),'turno fixture');
      const history=await invoke('list_messages',{conversationId:c.id,includeSessions:false});
      assert.equal(history.messages.filter(x=>x.role==='assistant').at(-1)?.status,'done');
      const rows=readFileSync(join(spec.root,'provider.ndjson'),'utf8').trim().split(/\r?\n/).map(line=>JSON.parse(line));
      result.provider=assertProviderRun(rows,{marker,agent:'codex',account:'codex-b',sandbox:'readOnly',approval:'never'});
    });
    // ---- Validaciones nativas de 1.0.12 (solo fixtures locales y procesos propios) ----
    const finished=async cid=>until(async()=>!(await invoke('bootstrap')).activeRuns.some(x=>x.conversationId===cid),'fin del turno',30000);
    // 0022/0026 y 0028/0038/0041/0045/0051 se validan con procesos reales en la suite Rust (arnés de Studio
    // y Job Object). El recinto no amplía su superficie: eliminar proyectos y lanzar servidores se deniegan.
    await step('contrato aislado: operaciones destructivas y procesos de servidor denegados',async()=>{
      const c=await invoke('create_conversation',{projectId:'qa-project',title:'QA barrera',worktreeId:null});
      const id=crypto.randomUUID();
      await invoke('submit_message',{id,accountId:'qa-codex-b',request:{conversationId:c.id,agent:'codex',model:'gpt-6-luna',effort:'high',text:'[QA:HOLD-NATIVE-BARRIER] '+id,attachments:[],permissions:{sandbox:'read-only',approval:'never'}}});
      await until(async()=>(await invoke('bootstrap')).activeRuns.some(x=>x.conversationId===c.id),'turno retenido');
      for(const [command,args] of [['delete_project',{id:'qa-project'}],['live_preview_server_start',{space:'qa-project',command:'ping -n 60 127.0.0.1'}],['create_project',{name:'x',path:'C:/qa-no-existe'}]]){
        await assert.rejects(invoke(command,args),/fuera del contrato aislado/,command);
      }
      writeFileSync(join(spec.root,'HOLD-NATIVE-BARRIER.release'),'');
      await finished(c.id);
      const history=await invoke('list_messages',{conversationId:c.id,includeSessions:false});
      assert.equal(history.messages.filter(x=>x.role==='assistant').at(-1)?.status,'done');
      assert((await invoke('bootstrap')).projects.some(p=>p.id==='qa-project'),'el proyecto sintético sigue intacto');
    });
    await step('0043/0049/0086/0037: interfaz real en WebView2',async()=>{
      safe();
      const css=await page.evaluate(()=>{
        const make=(tag,cls,parent=document.body)=>{const el=document.createElement(tag);el.className=cls;parent.appendChild(el);return el;};
        const pop=make('div','surface-popup popover fixed');
        const turn=make('span','turn-op-count');turn.textContent='3 operaciones';
        const badge=make('span','activity-count');badge.textContent='3';
        const tree=make('ul','workspace-tree');tree.setAttribute('data-stale','');
        const st=e=>getComputedStyle(e);
        const out={popMax:st(pop).maxHeight,popOverflow:st(pop).overflowY,viewport:innerHeight,turnBg:st(turn).backgroundColor,turnHeight:st(turn).height,badgeBg:st(badge).backgroundColor,stale:st(tree).opacity};
        for(const e of [pop,turn,badge,tree])e.remove();
        return out;
      });
      assert.equal(css.popMax,(css.viewport-16)+'px');assert.equal(css.popOverflow,'auto');
      assert.equal(css.turnBg,'rgba(0, 0, 0, 0)');assert.notEqual(css.turnHeight,'17px');assert.notEqual(css.badgeBg,'rgba(0, 0, 0, 0)');
      assert.equal(css.stale,'0.62');
      await page.keyboard.press('Control+Comma');
      await until(()=>page.evaluate(()=>document.querySelectorAll('[role="radiogroup"]').length>0),'grupos de radio',10000);
      const groups=await page.evaluate(()=>[...document.querySelectorAll('[role="radiogroup"]')].map(g=>{
        const by=g.getAttribute('aria-labelledby');const name=g.getAttribute('aria-label')||(by&&document.getElementById(by)?.textContent)||'';
        const radios=[...g.querySelectorAll('[role="radio"]')];
        return {name:name.trim(),radios:radios.length,tabbable:radios.filter(r=>r.tabIndex===0).length,checked:radios.findIndex(r=>r.getAttribute('aria-checked')==='true')};
      }));
      assert(groups.length>0,'sin grupos de radio');
      for(const g of groups){assert(g.name,'grupo sin nombre accesible');assert.equal(g.tabbable,1,'un único punto de entrada: '+g.name);}
      result.radioGroups=groups.map(g=>g.name);
      // Segundo grupo con una opción marcada (densidad), como en el recorrido original.
      const radioState=()=>page.evaluate(()=>{
        const g=[...document.querySelectorAll('[role="radiogroup"]')].filter(x=>x.querySelector('[role="radio"][aria-checked="true"]'))[1];
        const rs=[...g.querySelectorAll('[role="radio"]')];
        return {checked:rs.findIndex(r=>r.getAttribute('aria-checked')==='true'),focused:rs.indexOf(document.activeElement),n:rs.length};
      });
      const before=(await radioState()).checked;
      await page.evaluate(()=>[...document.querySelectorAll('[role="radiogroup"]')].filter(x=>x.querySelector('[role="radio"][aria-checked="true"]'))[1].querySelector('[role="radio"][aria-checked="true"]').focus());
      await page.keyboard.press('ArrowRight');
      const after=await until(async()=>{const v=await radioState();return v.checked!==before?v:null;},'flecha derecha',3000);
      assert.equal(after.checked,(before+1)%after.n);assert.equal(after.focused,after.checked);
      await page.keyboard.press('ArrowLeft');
      const restored=await until(async()=>{const v=await radioState();return v.checked===before?v:null;},'flecha izquierda',3000);
      assert.equal(restored.checked,before);
      await page.screenshot({path:join(out,basename(evidence,'.json')+'-settings.png')});
      safe();
    });
    // DUO-AUD-0071: contrato 1.0.9, la aserción corregida de execution-queue-webview.mjs ejecutada en el
    // recinto: una cancelación directa sin encargos pendientes no deja una pausa vacía.
    await step('0071: cancelación directa sin cola no deja pausa',async()=>{
      const c=await invoke('create_conversation',{projectId:'qa-project',title:'QA cancelación',worktreeId:null});
      const id=crypto.randomUUID();
      await invoke('submit_message',{id,accountId:'qa-codex-b',request:{conversationId:c.id,agent:'codex',model:'gpt-6-luna',effort:'high',text:'[QA:HOLD-NATIVE-CANCEL] '+id,attachments:[],permissions:{sandbox:'read-only',approval:'never'}}});
      const run=await until(async()=>(await invoke('bootstrap')).activeRuns.find(x=>x.conversationId===c.id),'turno retenido para cancelar');
      await invoke('cancel_run',{runId:run.runId});
      await finished(c.id);
      const history=await invoke('list_messages',{conversationId:c.id,includeSessions:false});
      const last=history.messages.filter(x=>x.role==='assistant').at(-1);
      assert.notEqual(last?.status,'done','el turno cancelado no puede figurar como completado');
      const queue=await invoke('message_queue',{conversationId:c.id});
      assert.equal(queue.pauseReason,null);assert.equal(queue.entries.length,0);
      const rows=readFileSync(join(spec.root,'provider.ndjson'),'utf8').trim().split(/\r?\n/).map(line=>JSON.parse(line));
      assert(rows.some(r=>r.type==='cancel'&&r.tag==='HOLD-NATIVE-CANCEL'),'el fixture no recibió turn/interrupt');
      result.cancel={status:last?.status??null,pauseReason:queue.pauseReason,entries:queue.entries.length};
    });
    // DUO-AUD-0081: la aserción corregida de agent-insights-webview.mjs en la interfaz real: Workbench muestra
    // solo el último turno, sin selector «Turno».
    await step('0081: Workbench sin selector de turno',async()=>{
      safe();
      await page.keyboard.press('Escape');
      await until(()=>page.evaluate(()=>!document.querySelector('.settings-dialog[open]')),'cierre de ajustes',5000);
      // Recorrido de interfaz real: la conversación se crea y se envía desde la propia UI (una creada por IPC
      // directo no existe en el estado de la interfaz, y recargar la página invalidaría la acreditación).
      // Ctrl+N puede reutilizar un chat provisional vacío (comportamiento correcto): la conversación se
      // localiza después por el marcador del mensaje enviado.
      await page.keyboard.press('Control+n');
      await until(()=>page.evaluate(()=>!!document.querySelector('.composer-input')),'compositor',8000);
      const marker='QA-UI-'+crypto.randomUUID();
      await page.evaluate(text=>{const ta=document.querySelector('.composer-input');ta.focus();
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(ta,text);ta.dispatchEvent(new Event('input',{bubbles:true}));},'[QA:ISOLATION] '+marker);
      await until(()=>page.evaluate(()=>{const b=document.querySelector('.send-btn');return !!b&&!b.disabled;}),'botón de envío disponible',5000);
      await page.evaluate(()=>document.querySelector('.send-btn').click());
      const cid=await until(async()=>(await invoke('search_conversations',{query:marker})).find(r=>r.conversationId)?.conversationId,'mensaje enviado desde la interfaz',15000);
      await until(async()=>(await invoke('list_messages',{conversationId:cid,includeSessions:false})).messages.some(m=>m.role==='assistant'),'turno iniciado desde la interfaz',15000);
      await finished(cid);
      const sent=(await invoke('list_messages',{conversationId:cid,includeSessions:false})).messages;
      assert.equal(sent.filter(x=>x.role==='assistant').at(-1)?.status,'done','el turno de la interfaz no terminó');
      assert(sent.some(m=>m.role==='user'&&m.content.includes(marker)),'el mensaje enviado no es el escrito');
      await page.evaluate(()=>document.querySelector('#workbench-toggle')?.click());
      await until(()=>page.evaluate(()=>!!document.querySelector('#workbench[open]')),'Workbench abierto',8000);
      await page.evaluate(()=>[...document.querySelectorAll('#workbench [role="tab"]')].find(t=>/Actividad|Activity/.test(t.textContent))?.click());
      const view=await until(()=>page.evaluate(()=>{
        const panel=document.querySelector('#workbench');const status=panel?.querySelector('.ap-status');
        if(!status)return null;
        const labelled=[...panel.querySelectorAll('label, [aria-label]')].filter(e=>/^(Turno|Turn)$/.test((e.getAttribute('aria-label')??e.textContent).trim()));
        return {status:status.textContent.trim(),turnPickers:labelled.length+panel.querySelectorAll('select').length};
      }),'actividad del último turno',10000);
      assert.equal(view.turnPickers,0,'Workbench conserva un selector de turno');
      result.workbench=view;
      await page.screenshot({path:join(out,basename(evidence,'.json')+'-workbench.png')});
      safe();
    });
    // ---------------- Duo Mode (1.0.13) en la aplicación compilada ----------------
    // Fixtures locales (`execution-queue-agent.mjs`, etiquetas [QA:DUO-…]); ningún proveedor real.
    const shotDuo=name=>page.screenshot({path:join(out,basename(evidence,'.json')+'-duo-'+name+'.png')});
    const duoRows=()=>readFileSync(join(spec.root,'provider.ndjson'),'utf8').trim().split(/\r?\n/).map(l=>JSON.parse(l));
    const duoRun=async cid=>(await invoke('duo_list',{conversationId:cid})).at(-1);
    const duoUntil=async(cid,states,label,ms=30000)=>until(async()=>{const v=await duoRun(cid);return v&&states.includes(v.run.state)&&!(await invoke('bootstrap')).activeRuns.some(x=>x.conversationId===cid)?v:null;},label,ms);
    const FINAL=['completed','completedWithNotes','incomplete','awaitingIntervention','awaitingApproval','failed','cancelled','paused'];
    const clickText=(selector,re)=>page.evaluate(([s,r])=>{const el=[...document.querySelectorAll(s)].find(e=>new RegExp(r).test(e.textContent.trim())&&!e.disabled);if(!el)return false;el.click();return true;},[selector,re.source]);
    const typeComposer=text=>page.evaluate(t=>{const ta=document.querySelector('.composer-input');ta.focus();Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(ta,t);ta.dispatchEvent(new Event('input',{bubbles:true}));},text);
    const sendComposer=async()=>{await until(()=>page.evaluate(()=>{const b=document.querySelector('.send-btn');return !!b&&!b.disabled;}),'envío disponible',8000);await page.evaluate(()=>document.querySelector('.send-btn').click());};
    // Chat nuevo y vacío (Ctrl+N es asíncrono) y Duo activado en ESE chat: se reintenta el clic hasta verlo encendido.
    const newDuoChat=async()=>{
      await page.keyboard.press('Escape');
      await page.keyboard.press('Control+n');
      await until(()=>page.evaluate(()=>!!document.querySelector('.composer-input')&&!!document.querySelector('.duo-btn')&&!document.querySelector('.msg-user')&&!document.querySelector('.duo-card')),'chat nuevo vacío',10000);
      await until(()=>page.evaluate(()=>{const b=document.querySelector('.duo-btn');if(b.dataset.on)return true;b.click();return false;}),'Duo activado en el chat nuevo',10000);
    };
    const roles={architect:{model:'opus',effort:'high'},builder:{model:'gpt-6.2-sol',effort:'high'},reviewer:{model:'opus',effort:'high'}};
    const ipcDuo=async(tag,modality,extra={})=>{
      const c=await invoke('create_conversation',{projectId:'qa-project',title:'QA Duo '+tag,worktreeId:null});
      const v=await invoke('duo_start',{request:{conversationId:c.id,text:'[QA:'+tag+'] Crea hola.txt con un saludo',modality,config:{...roles,approval:'auto',...extra}}});
      return {cid:c.id,id:v.run.id};
    };
    result.duo={};
    // La raíz QA está canonicalizada (`\\?\D:\…`); Node 22.23 no la resuelve con realpath.
    const plain=p=>p.replace(/^\\\\\?\\(?=[A-Za-z]:)/,'');
    const projectDir=plain(boot.projects[0].path);
    await step('Duo · proyecto sintético con Git',async()=>{
      assert(realpathSync(projectDir).startsWith(realpathSync(spec.root)),'QA: proyecto fuera de la raíz sintética');
      const g=args=>execFileSync('git',args,{cwd:projectDir,encoding:'utf8',windowsHide:true,env:{...process.env,GIT_CEILING_DIRECTORIES:dirname(projectDir)}});
      g(['init','-q']);g(['config','user.email','qa@qa.invalid']);g(['config','user.name','QA']);
      writeFileSync(join(projectDir,'README.md'),'# Proyecto QA de Duo\n');g(['add','.']);g(['commit','-q','-m','inicio']);
    });
    await step('Duo · compositor, modelos y aprobación manual desde la interfaz',async()=>{
      // El Workbench del paso anterior es un diálogo abierto: se cierra antes de usar atajos.
      await until(async()=>{if(!await page.evaluate(()=>!!document.querySelector('#workbench[open]')))return true;
        await page.keyboard.press('Escape');await page.evaluate(()=>{if(document.querySelector('#workbench[open]'))document.querySelector('#workbench-toggle')?.click();});return false;},'cierre del Workbench',8000);
      // El runner usa el idioma de Windows (inglés): el recorrido fija el español desde Ajustes y al final
      // comprueba el cambio a inglés. Así también se ejercita el cambio de idioma en ambos sentidos.
      await page.keyboard.press('Control+Comma');
      await until(()=>page.evaluate(()=>!!document.querySelector('.settings-dialog[open]')),'ajustes',8000);
      await until(()=>clickText('.settings-dialog button, .settings-dialog [role="tab"], .settings-dialog a',/^(Apariencia|Appearance)$/),'Apariencia',5000);
      await until(()=>clickText('.settings-dialog [role="radio"]',/^Español$/),'Español',5000);
      await until(()=>page.evaluate(()=>/Idioma de la interfaz/.test(document.querySelector('.settings-dialog').innerText)),'interfaz en español',5000);
      await page.keyboard.press('Escape');
      await until(()=>page.evaluate(()=>!document.querySelector('.settings-dialog[open]')),'cierre de ajustes',5000);
      await newDuoChat();
      const chain=await until(()=>page.evaluate(()=>{const b=document.querySelector('.duo-btn[data-on]');const t=b?.querySelector('.duo-btn-chain')?.textContent??'';return b&&t&&!t.includes('…')?t:null;}),'cadena de modelos',15000);
      assert.match(chain,/Opus.*Sol.*Opus/,'cadena: '+chain);
      await shotDuo('compositor');
      await page.evaluate(()=>document.querySelector('.duo-btn').click());
      const menu=await until(()=>page.evaluate(()=>{const m=document.querySelector('.duo-menu');const r=m?[...m.querySelectorAll('.duo-role-row')]:[];return r.length?r.map(x=>({status:x.dataset.status,text:x.textContent.trim()})):null;}),'menú Duo',8000);
      assert(menu.length===3&&menu.every(r=>r.status==='ok'),'papeles: '+JSON.stringify(menu));
      assert(await clickText('.duo-menu [role="menuitemradio"]',/^Verificado/),'modalidad Verificado');
      await page.evaluate(()=>{if(!document.querySelector('.duo-menu'))document.querySelector('.duo-btn').click();});
      await until(()=>page.evaluate(()=>!!document.querySelector('.duo-menu')),'menú abierto para la captura',5000);
      await shotDuo('menu');
      await page.keyboard.press('Escape');
      const marker='QA-DUO-UI-'+crypto.randomUUID();
      await typeComposer('[QA:DUO-OK] Crea hola.txt con un saludo · '+marker);
      await sendComposer();
      const cid=await until(async()=>(await invoke('search_conversations',{query:marker})).find(r=>r.conversationId)?.conversationId,'conversación Duo',15000);
      const waiting=await duoUntil(cid,FINAL,'plan para aprobar');
      assert.equal(waiting.run.state,'awaitingApproval','sin aprobación manual: '+waiting.run.state);
      await until(()=>page.evaluate(()=>!!document.querySelector('.duo-card .duo-plan')),'plan visible en la tarjeta',8000);
      await shotDuo('plan-aprobacion');
      assert(await clickText('.duo-card button',/Aprobar y construir con Codex/),'botón Aprobar');
      const done=await duoUntil(cid,['completed','completedWithNotes','incomplete','awaitingIntervention','failed','cancelled'],'Duo verificado completo');
      assert.equal(done.run.state,'completed',JSON.stringify(done.run.detail));
      assert.deepEqual(done.phases.map(p=>p.kind),['plan','build','review']);
      assert.equal(done.run.summary.verification,'reviewed');
      assert.equal(done.run.approval.decision.by,'user');
      const rows=duoRows().filter(r=>r.type==='start'&&r.prompt?.includes(marker));
      assert.deepEqual(rows.map(r=>r.agent),['claude','codex','claude'],'agentes de las fases');
      assert(rows[1].prompt.includes('Fase de construcción')&&rows[1].prompt.includes('<approved_plan')&&rows[1].model==='gpt-6.2-sol','transferencia a Codex');
      assert(rows[2].prompt.includes('<duovra_observed_evidence>')&&rows[2].prompt.includes('hola.txt'),'evidencias al revisor');
      const msgs=(await invoke('list_messages',{conversationId:cid,includeSessions:false})).messages.filter(m=>m.role==='assistant');
      assert.deepEqual(msgs.map(m=>m.agent),['claude','codex','claude']);
      await until(()=>page.evaluate(()=>!!document.querySelector('.duo-card .duo-state[data-tone]')&&/Completad|Completed/.test(document.querySelector('.duo-card .duo-state').textContent)),'estado final en la tarjeta',8000);
      await page.evaluate(()=>document.querySelector('.duo-card .duo-expand')?.click());
      await until(()=>page.evaluate(()=>!!document.querySelector('.duo-card .duo-details')),'detalles',5000);
      await page.evaluate(()=>document.querySelector('.duo-card').scrollIntoView({block:'center'}));
      await shotDuo('completado-detalles');
      result.duo.ui={chain,roles:menu.map(r=>r.text),phases:done.phases.map(p=>p.kind+':'+p.agent+':'+p.model),verification:done.run.summary.verification};
    });
    await step('Duo · construcción retenida: streaming, instrucción, Activity Center y detención desde la interfaz',async()=>{
      await newDuoChat();
      const marker='QA-DUO-HOLD-'+crypto.randomUUID();
      await typeComposer('[QA:DUO-HOLD] Crea hola.txt · '+marker);
      await sendComposer();
      const cid=await until(async()=>(await invoke('search_conversations',{query:marker})).find(r=>r.conversationId)?.conversationId,'conversación Duo retenida',15000);
      await duoUntil(cid,['awaitingApproval'],'plan retenido');
      await until(()=>clickText('.duo-card button',/Aprobar y construir con Codex/),'aprobar',8000);
      await until(async()=>(await duoRun(cid))?.run.state==='building'&&(await invoke('bootstrap')).activeRuns.some(x=>x.conversationId===cid),'construcción activa',15000);
      await until(()=>page.evaluate(()=>document.body.innerText.includes('Implemento el plan aprobado')),'streaming de Codex visible',10000);
      await typeComposer('Usa minúsculas en el saludo');
      await sendComposer();
      const pending=await until(async()=>{const v=await duoRun(cid);return (v?.run.instructions??[]).length?v.run.instructions:null;},'instrucción registrada',8000);
      result.duo.instructionsRecord=pending;
      await page.evaluate(()=>document.querySelector('[data-activity-center]').click());
      const ac=await until(()=>page.evaluate(()=>{const t=[...document.querySelectorAll('.activity-center .ac-duo')].map(e=>e.textContent.trim());return t.length?t:null;}),'Activity Center con Duo',8000);
      assert(ac.some(t=>/Modo Duo|Duo Mode/.test(t)),'fila Duo: '+JSON.stringify(ac));
      await shotDuo('activity-center');
      await page.keyboard.press('Escape');
      await shotDuo('construyendo');
      assert(await clickText('.duo-card button',/Detener Duo/),'botón Detener');
      const stopped=await duoUntil(cid,['cancelled'],'Duo cancelado',20000);
      assert(duoRows().some(r=>r.type==='cancel'&&r.tag==='DUO-HOLD'),'el fixture no recibió turn/interrupt');
      assert(!(await invoke('bootstrap')).activeRuns.length,'sin turnos activos');
      await page.evaluate(()=>document.querySelector('.duo-card')?.scrollIntoView({block:'center'}));
      await shotDuo('cancelado');
      result.duo.hold={activityCenter:ac,instructions:pending.length,state:stopped.run.state};
    });
    await step('Duo · autónomo con un ciclo, agotamiento de ciclos, rápido, bloqueo y plan inválido',async()=>{
      const end=['completed','completedWithNotes','incomplete','awaitingIntervention','failed'];
      const cyc=await ipcDuo('DUO-CYCLE','autonomous');
      const a=await duoUntil(cyc.cid,end,'autónomo con ciclo');
      assert.equal(a.run.state,'completed');assert.deepEqual(a.phases.map(p=>p.kind),['plan','build','review','fix','review']);assert.equal(a.run.cycles,1);
      assert.equal(a.run.summary.fixed,1);
      const fix=duoRows().filter(r=>r.type==='start'&&r.agent==='codex'&&r.tag==='DUO-CYCLE').at(-1);
      assert(fix.prompt.includes('Ciclo de corrección 1 de')&&fix.prompt.includes('Falta el signo de exclamación'),'transferencia de la corrección');
      const lim=await ipcDuo('DUO-ALWAYS','autonomous',{maxCycles:1});
      const b=await duoUntil(lim.cid,end,'agotamiento');
      assert.equal(b.run.state,'incomplete');assert.equal(b.run.limitReached,'cycles');assert.equal(b.run.summary.pending.length,1);
      const q=await ipcDuo('DUO-OK','quick');
      const c=await duoUntil(q.cid,end,'rápido');
      assert.equal(c.run.state,'completed');assert.deepEqual(c.phases.map(p=>p.kind),['plan','build']);assert.equal(c.run.summary.verification,'observed');
      const blk=await ipcDuo('DUO-BLOCK','verified');
      const d=await duoUntil(blk.cid,FINAL,'decisión bloqueante');
      assert.equal(d.run.state,'awaitingApproval','la continuación automática debe detenerse');
      const bad=await ipcDuo('DUO-BADPLAN','verified',{maxRetries:0});
      const e=await duoUntil(bad.cid,FINAL,'plan inválido');
      assert.equal(e.run.state,'awaitingIntervention');
      result.duo.ipc={autonomous:a.phases.map(p=>p.kind),exhausted:{state:b.run.state,pending:b.run.summary.pending.length},quick:c.run.summary.verification,blocking:d.run.state,badPlan:e.run.state};
    });
    await step('Duo · Ajustes y tarjeta en inglés',async()=>{
      const nav=re=>clickText('.settings-dialog button, .settings-dialog [role="tab"], .settings-dialog a',re);
      await page.keyboard.press('Control+Comma');
      await until(()=>page.evaluate(()=>!!document.querySelector('.settings-dialog[open]')),'ajustes',8000);
      await until(()=>nav(/^Duo Mode$/),'sección Duo Mode',5000);
      await until(()=>page.evaluate(()=>/Cómo trabaja Duo/.test(document.querySelector('.settings-dialog').innerText)),'Ajustes de Duo',5000);
      await shotDuo('ajustes');
      await until(()=>nav(/^Apariencia$/),'Apariencia',5000);
      await until(()=>clickText('.settings-dialog [role="radio"]',/^English$/),'English',5000);
      await until(()=>nav(/^Duo Mode$/),'Duo Mode (EN)',5000);
      await until(()=>page.evaluate(()=>/How Duo works/.test(document.querySelector('.settings-dialog').innerText)),'Duo en inglés',5000);
      await shotDuo('ajustes-en');
      await page.keyboard.press('Escape');
      await until(()=>page.evaluate(()=>!document.querySelector('.settings-dialog[open]')),'cierre de ajustes',5000);
      await page.evaluate(()=>document.querySelector('.duo-card')?.scrollIntoView({block:'center'}));
      const label=await until(()=>page.evaluate(()=>document.querySelector('.duo-card .duo-state')?.textContent?.trim()),'tarjeta en inglés',5000);
      assert(/stop|cancel/i.test(label),'estado en inglés: '+label);
      await shotDuo('tarjeta-en');
      result.duo.english=label;
    });
    result.status='native-smoke-passed';
  }
} catch(error) {
  result.status=error.code==='QA_RESOURCE_STOP'||pressure?'blocked-resource':'failed';
  result.error=String(error);
  // Diagnóstico de interfaz: captura y estado del compositor y de Duo en el momento del fallo.
  if(failPage&&trustedBrowser&&!pressure){
    try{
      await failPage.screenshot({path:join(out,basename(evidence,'.json')+'-fallo.png')});
      result.failureDom=await failPage.evaluate(()=>({duoBtn:document.querySelector('.duo-btn')?.outerHTML?.slice(0,1500)??null,
        composer:document.querySelector('.composer')?.innerText?.slice(0,800)??null,cards:document.querySelectorAll('.duo-card').length,
        dialog:!!document.querySelector('dialog[open]'),toasts:[...document.querySelectorAll('[role="status"],[role="alert"]')].map(e=>e.textContent.trim()).filter(Boolean).slice(0,6)}));
    }catch(e){result.failureDom={error:String(e)};}
  }
  // Diagnóstico: si un fixture de proveedor no arranca, se reproduce con el mismo Node y el mismo entorno
  // mínimo que usa la aplicación (qa_isolation::Session::command) y se guarda su salida.
  if(/initialize/.test(result.error)&&result.root&&existsSync(join(result.root,'codex-fixture.mjs'))){
    try{
      const env={SystemRoot:process.env.SystemRoot,WINDIR:process.env.WINDIR,DUOVRA_QUEUE_FIXTURE:result.root,CODEX_HOME:join(result.root,'profiles','codex-default'),
        CLAUDE_CONFIG_DIR:join(result.root,'profiles','claude-default'),HOME:result.root,USERPROFILE:result.root,TMP:join(result.root,'tmp'),TEMP:join(result.root,'tmp')};
      const probe=require('node:child_process').spawnSync(realpathSync(process.execPath),[join(result.root,'codex-fixture.mjs'),'codex','app-server'],
        {cwd:join(result.root,'project'),env,input:'{"id":1,"method":"initialize","params":{}}\n',encoding:'utf8',timeout:10000,windowsHide:true});
      result.fixtureProbe={status:probe.status,signal:probe.signal,stdout:String(probe.stdout).slice(0,2000),stderr:String(probe.stderr).slice(-4000),error:probe.error?String(probe.error):null};
    }catch(e){result.fixtureProbe={error:String(e)};}
  }
} finally {
  stopped=true;
  clearInterval(watchdog);
  if(trustedBrowser&&browser){try{await browser.close();result.cleanup.push({name:'cdp',ok:true});}catch(e){result.cleanup.push({name:'cdp',ok:false,error:String(e)});}}
  for(const [name,proc] of [['child',child],['monitor',monitor]]){
    if(!proc)continue;
    try{killOwned(proc);await exitOf(proc);result.cleanup.push({name,ok:proc.exitCode!==null||proc.signalCode!==null});}
    catch(e){result.cleanup.push({name,ok:false,error:String(e)});}
  }
  monitorReader?.close();
  if(cdpPort){
    const probe=createServer();
    try{
      await new Promise((resolve,reject)=>{probe.once('error',reject);probe.listen(cdpPort,'127.0.0.1',resolve);});
      await new Promise((resolve,reject)=>probe.close(e=>e?reject(e):resolve()));
      result.cleanup.push({name:'cdp-port-released',ok:true});
    }catch(e){result.cleanup.push({name:'cdp-port-released',ok:false,error:String(e)});}
  }
  result.status=finalStatus(result.status,result.cleanup);
  result.endedAt=new Date().toISOString();persist();
}
console.log('Resultado provisional pendiente del supervisor',evidence);
process.exit(['build-passed','native-smoke-passed'].includes(result.status)?0:result.status==='blocked-resource'?2:1);

