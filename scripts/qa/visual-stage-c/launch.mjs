// Arnés QA web temporal: no inicia Tauri, CLI, proveedor ni perfil personal.
import { freemem } from 'node:os';
import { existsSync, writeFileSync, readFileSync, appendFileSync, statSync, realpathSync } from 'node:fs';
import { dirname, resolve, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync, spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { overlay } from './overlay.mjs';
import { captureOperational, requestAllowed, successfulSession } from './capture.mjs';
import { ORIGIN, fsAllowList, validateInitialProfile, validateTicket, stopBeforeStartup, assertOwnedPage, assertInteractiveFixture, attestPage, cleanupOutcome } from './isolation.mjs';

const here=dirname(fileURLToPath(import.meta.url));
const root=resolve(here,'../../..');
const MiB=1024**2;
const origin=ORIGIN;
const output=resolve(root,'output/qa/visual-stage-c');
const arg=(name,fallback)=>process.argv.find(a=>a.startsWith('--'+name+'='))?.slice(name.length+3)??fallback;
const projects=Number(arg('projects','3')),size=arg('size','1366x768'),lang=arg('lang','es'),scene=arg('scene','inicio');
const [width,height]=size.split('x').map(Number);
const reduced=process.argv.includes('--reduced'),audit=process.argv.includes('--audit');
const expected=scene==='inicio'?'c3':scene==='pregunta'?'c2':'c1';
if(![3,20,30,60].includes(projects)||!['760x520','839x600','840x600','1024x600','1280x720','1366x768','1920x1080'].includes(size)||
 !['es','en'].includes(lang)||!['chat','inicio','pregunta','cola'].includes(scene))throw new Error('Parámetros QA no válidos');
const ticket=resolve(arg('preflight','missing'));
if(dirname(ticket)!==output||!/^preflight-\d{8}-\d{6}-\d{3}\.json$/.test(basename(ticket)))throw new Error('Se requiere un preflight propio emitido por launch.ps1');
const preflight=JSON.parse(readFileSync(ticket,'utf8').replace(/^\uFEFF/,''));
validateInitialProfile({profile:preflight.profile,audit,projects,scene});
validateTicket(preflight,{root,parentPid:process.ppid});
const evidence=resolve(arg('session-evidence','missing'));
const run=dirname(evidence);
if(evidence!==resolve(output,basename(ticket,'.json').replace('preflight-','run-'),'session.json'))throw Error('QA: evidencia de sesión ajena');
const result={mode:'browser-mock-only',tag:null,profile:preflight.profile,preflight:basename(ticket),supervisedPid:process.pid,projects,size,lang,scene,reduced,startedAt:new Date().toISOString(),status:'starting',startup:{},captures:[],scenarios:[],errors:[],networkBlocked:0,cleanup:[]};
const persist=()=>writeFileSync(evidence,JSON.stringify({...result,status:'awaiting-supervisor',provisionalStatus:result.status},null,2));
persist();
if(preflight.operation!=='run')throw Error('QA: operación de preflight incompatible');
const minimum=preflight.profile==='light'?384:512;
if(stopBeforeStartup(result,persist,freemem()/MiB,minimum)){
 console.error(result.reason);process.exit(2);
}
const git=args=>execFileSync('git',args,{cwd:root,encoding:'utf8',windowsHide:true}).trim();
const tag=git(['rev-parse','v1.0.11^{}']);
if(tag!=='9b03151d7a52dc5e5bd27bcd911aaec54c1d5e4e')throw new Error('Tag QA inesperado');
if(git(['branch','--show-current'])!=='feat/duovra-1.0.12'||git(['rev-parse','HEAD'])!==tag||
 realpathSync(git(['rev-parse','--show-toplevel']))!==realpathSync(root)||basename(root)!=='Duovra-1.0.12')throw new Error('Worktree QA no autorizado');
const exe='C:/Program Files/Google/Chrome/Application/chrome.exe';
if(!existsSync(exe))throw new Error('Chrome esperado no disponible');
const probe='https://duovra-stage-c.invalid/'+basename(run);
result.tag=tag;
persist();
let browserServer,browser,server,context,page,monitor,monitorReader,timer,stopping=false,urgentBrowser;
const blocked=new Map();
let lastSample,lastHeartbeat=0,monitorError;
let firstSampleResolve,firstSampleReject;
const firstSample=new Promise((resolve,reject)=>{firstSampleResolve=resolve;firstSampleReject=reject;});
let resolveDone;
const done=new Promise(r=>{resolveDone=r;});
const pressure=reason=>Object.assign(new Error(reason),{code:'QA_RESOURCE_STOP'});
const timeout=(promise,ms,label)=>{let t;return Promise.race([promise,new Promise((_,reject)=>{t=setTimeout(()=>reject(new Error(label)),ms);})]).finally(()=>clearTimeout(t));};
function ensureResources(floor=minimum){
 if(stopping)throw result.status==='isolation-failed'?Object.assign(Error('QA aislamiento incumplido'),{code:'QA_ISOLATION_FAILURE'}):pressure('QA detenido');
 if(result.isolation)assertOwnedPage(context,page,origin);
 if(monitorError||!lastSample||Date.now()-lastHeartbeat>15000)throw pressure(monitorError??'Monitor sin muestra reciente');
 if(freemem()<floor*MiB||lastSample.AvailableMiB<floor)throw pressure('RAM disponible inferior a '+floor+' MiB');
}
async function fixtureSnapshot(){
 if(page&&!page.isClosed())return timeout(page.evaluate(()=>window.__DUOVRA_STAGE_C__??null),1500,'snapshot timeout');
}
async function cleanupStep(name,fn,ms=8000){
 try{await timeout(Promise.resolve().then(fn),ms,name+' timeout');result.cleanup.push({name,ok:true});return true;}
 catch(e){result.cleanup.push({name,ok:false,error:String(e)});return false;}
}
function stop(status,reason){
 if(stopping)return;
 stopping=true;clearInterval(timer);
 result.status=status;result.reason=reason??null;result.endedAt=new Date().toISOString();persist();
 if(browserServer&&['blocked-resource-runtime','monitor-failed','isolation-failed'].includes(status))
  urgentBrowser=cleanupStep('browserServer.signal-own-process',()=>{const proc=browserServer.process();if(proc.exitCode===null&&proc.signalCode===null&&!proc.kill())throw Error('QA: proceso no señalizado');},5000);
 resolveDone();
}
// Cleanup runs after all awaited startup work has settled, including handles
// acquired after a stop request. A cleanup failure is never a successful session.
async function cleanup(){
 if(result.isolation&&!['blocked-resource-runtime','monitor-failed','isolation-failed'].includes(result.status)){
  try{result.fixture=await fixtureSnapshot();}catch{}
 }
 if(urgentBrowser)await urgentBrowser;
 if(context&&browser?.isConnected())await cleanupStep('context.close',()=>context.close(),3000);
 if(browser?.isConnected())await cleanupStep('browser.close',()=>browser.close(),3000);
 if(browserServer){
  const proc=browserServer.process();
  if(proc.exitCode===null&&proc.signalCode===null){
   const closed=await cleanupStep('browserServer.close',()=>browserServer.close(),5000);
   if(!closed)await cleanupStep('browserServer.signal-own-process',()=>{if(proc.exitCode===null&&proc.signalCode===null&&!proc.kill())throw Error('QA: proceso no señalizado');},5000);
  }
  result.browserExited=proc.exitCode!==null||proc.signalCode!==null;
 }
 result.browserConnected=browser?.isConnected()??false;
 result.contextOpen=!!(result.browserConnected&&context?.pages().some(p=>!p.isClosed()));
 if(server){await cleanupStep('vite.close',()=>server.close(),5000);result.serverListening=!!server.httpServer?.listening;}
 if(monitor){
  if(monitor.exitCode===null&&monitor.signalCode===null){
   const onExit=new Promise(r=>monitor.once('exit',r));
   monitor.kill();
   await cleanupStep('monitor.exit',()=>onExit,3000);
  }
  monitorReader?.close();
  result.monitorExited=monitor.exitCode!==null||monitor.signalCode!==null;
 }
 const previous=result.status;result.status=cleanupOutcome(result);
 if(result.status==='cleanup-failed')result.statusBeforeCleanup=previous;
 persist();
}
function startMonitor(){
 monitor=spawn('powershell.exe',['-NoProfile','-NonInteractive','-File',resolve(here,'monitor.ps1'),'-Preflight',ticket,'-Owner',String(process.pid)],{windowsHide:true,stdio:['ignore','pipe','pipe']});
 result.monitorPid=monitor.pid;
 monitorReader=createInterface({input:monitor.stdout});
 monitorReader.on('line',line=>{
  if(stopping)return;
  try{
   const record=JSON.parse(line.replace(/^\uFEFF/,''));
   appendFileSync(resolve(run,'resources.jsonl'),JSON.stringify(record)+'\n');
   if(record.reason){
    monitorError=record.reason;firstSampleReject(pressure(record.reason));
    void stop(record.reason==='monitor-failure'?'monitor-failed':'blocked-resource-runtime',record.reason);return;
   }
   if(!record.sample||!Number.isFinite(record.sample.AvailableMiB))throw new Error('Muestra inválida');
   lastSample=record.sample;lastHeartbeat=Date.now();firstSampleResolve();
  }catch(e){monitorError=String(e);firstSampleReject(pressure(monitorError));void stop('monitor-failed',monitorError);}
 });
 monitor.stderr.on('data',chunk=>{if(!stopping&&result.errors.length<100)result.errors.push('monitor: '+String(chunk).slice(0,1000));});
 monitor.once('error',e=>{monitorError=String(e);firstSampleReject(pressure(monitorError));void stop('monitor-failed',monitorError);});
 monitor.once('exit',(code,signal)=>{if(!stopping){monitorError='Monitor terminado: '+code+'/'+signal;firstSampleReject(pressure(monitorError));void stop('monitor-failed',monitorError);}});
}
process.on('SIGINT',()=>void stop('closed-by-user','SIGINT'));
process.on('SIGTERM',()=>void stop('terminated','SIGTERM'));
timer=setInterval(()=>{
 if(stopping)return;
 if(freemem()<minimum*MiB){void stop('blocked-resource-runtime','RAM crítica');return;}
 if(lastHeartbeat&&Date.now()-lastHeartbeat>15000)void stop('monitor-failed','Sin muestras de recursos durante 15 s');
},1000);
try{
 startMonitor();
 await timeout(firstSample,15000,'Monitor no preparado');
 ensureResources(minimum);
 const {createServer}=await import('vite');
 const {chromium}=await import('playwright-core');
 ensureResources(minimum);
 server=await createServer({
  root,envFile:false,cacheDir:resolve(output,'vite-cache'),
  server:{host:'127.0.0.1',port:14733,strictPort:true,hmr:false,open:false,fs:{strict:true,allow:fsAllowList(root)}},
  plugins:[{name:'stage-c-isolated-fixture-overlay',enforce:'pre',transform(code,id){
   if(!id.replaceAll('\\','/').split('?')[0].endsWith('/src/dev/mockTauri.ts'))return null;
   return {code:overlay(code,projects,audit),map:null};
  }}]
 });
 if(stopping)throw pressure('QA detenido durante Vite');
 await server.listen();ensureResources(minimum);
 browserServer=await chromium.launchServer({host:'127.0.0.1',executablePath:exe,headless:false,timeout:20000,handleSIGINT:false,handleSIGTERM:false,handleSIGHUP:false,args:[
  '--disable-background-networking','--disable-sync','--disable-component-update','--no-first-run',
  '--proxy-server=http://127.0.0.1:1','--proxy-bypass-list=<-loopback>;127.0.0.1',
  '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'
 ]});
 result.browserPid=browserServer.process().pid;persist();
 if(stopping)throw pressure('QA detenido durante Chromium');
 const endpoint=browserServer.wsEndpoint();
 if(new URL(endpoint).hostname!=='127.0.0.1')throw new Error('Control de navegador no limitado a loopback');
 browser=await chromium.connect(endpoint,{timeout:10000});
 if(stopping)throw pressure('QA detenido durante conexión');
 browser.on('disconnected',()=>void stop('browser-closed'));
 context=await browser.newContext({viewport:{width,height},reducedMotion:reduced?'reduce':'no-preference',serviceWorkers:'block',acceptDownloads:false});
 if(stopping)throw pressure('QA detenido durante contexto');
 await context.route('**/*',async route=>{
  if(requestAllowed(route.request().url(),origin))return route.continue();
  const url=route.request().url();
  const aborted=route.abort('blockedbyclient').then(()=>{result.networkBlocked++;return true;});
  if(url===probe)blocked.set(url,aborted);
  await aborted;
 });
 await context.routeWebSocket('**/*',socket=>socket.close());
 await context.addInitScript(({allowed})=>{
  if('__TAURI_INTERNALS__' in window)throw new Error('Entorno nativo no permitido');
  window.open=()=>null;
  document.addEventListener('click',event=>{
   const link=event.target instanceof Element?event.target.closest('a[href]'):null;
   if(link&&new URL(link.href,location.href).origin!==allowed){event.preventDefault();event.stopImmediatePropagation();}
  },true);
 },{allowed:origin});
 page=await context.newPage();
 context.on('page',other=>{if(other!==page)stop('isolation-failed','Se abrió una pestaña inesperada');});
 page.on('pageerror',error=>{if(result.errors.length<100)result.errors.push(String(error));});
 page.on('close',()=>void stop('page-closed'));
 ensureResources();
 const url=new URL(origin);url.searchParams.set('mock','1');url.searchParams.set('lang',lang);
 if(scene!=='chat')url.searchParams.set('escena',scene);
 result.startup.navigationStartedAt=new Date().toISOString();persist();
 await page.goto(url.href,{waitUntil:'domcontentloaded',timeout:30000});
 ensureResources();
 // Attestation must complete before captures and interactive scenarios.
 try{result.isolation=await attestPage({context,page,origin,probe,wasBlocked:url=>blocked.get(url)??false});}
 catch(e){stop('isolation-failed',String(e));throw e;}
 ensureResources();
 page.on('framenavigated',frame=>{
  if(frame===page.mainFrame()&&!requestAllowed(frame.url(),origin))stop('isolation-failed','Navegación fuera del origen autorizado');
 });
 persist();
 result.startup.domContentLoadedAt=new Date().toISOString();
 result.startup.introObserved=await page.locator('.studio-intro').count()>0;
 result.startup.capture=null; // no se captura una cortina como escenario operativo
 const ready=async id=>{await assertInteractiveFixture(context,page,id,origin);if(!await page.evaluate(id=>window.__DUOVRA_STAGE_C_READY__?.(id)===true,id))throw new Error('QA escenario dejó de estar listo: '+id);};
 async function captureScene(id,name){
  assertOwnedPage(context,page,origin);
  const target=resolve(run,name+'.png');let png;
  await captureOperational({
   waitForIntro:async()=>{await page.locator('.studio-intro').waitFor({state:'detached',timeout:30000});result.startup.introGoneAt??=new Date().toISOString();},
   waitForReady:()=>page.waitForFunction(id=>window.__DUOVRA_STAGE_C_READY__?.(id)===true,id,{timeout:30000}),
   verifyReady:()=>ready(id),
   ensureResources,
   screenshot:async()=>{png=await page.screenshot({path:target,timeout:10000});},
   verifyCapture:()=>{if(!png||png.subarray(0,8).toString('hex')!=='89504e470d0a1a0a'||statSync(target).size!==png.length)throw new Error('Captura QA inválida');},
   commit:async()=>{result.captures.push({id,path:basename(target),kind:'operational',at:new Date().toISOString(),bytes:png.length});result.fixture=await fixtureSnapshot();persist();}
  });
 }
 await captureScene(expected,'initial-operational');
 result.status='mock-rendered';result.renderedAt=new Date().toISOString();persist();
 console.log('QA web operativa capturada: '+run);
 if(audit){
  const {auditSession}=await import('./audit-session.mjs');
  await auditSession({page,context,run,result,persist,ensureResources,captureScene,origin});
  stop(result.scenarios.every(s=>s.status==='observed')?'audit-finished':'audit-incomplete');
 }else{
  console.log('Cierra la pestaña o Ctrl+C para terminar la sesión QA.');
  await done;
 }
}catch(error){
 result.errors.push(String(error));persist();
 stop(error?.code==='QA_ISOLATION_FAILURE'?'isolation-failed':error?.code==='QA_RESOURCE_STOP'?'blocked-resource-runtime':'failed-or-blocked',String(error));
}
await done;
try{await cleanup();}
catch(error){result.statusBeforeCleanup=result.status;result.status='cleanup-failed';result.cleanup.push({name:'cleanup',ok:false,error:String(error)});persist();}
if(['blocked-resource-runtime','monitor-failed'].includes(result.status))process.exitCode=2;
else if(!successfulSession(result,audit))process.exitCode=1;
