import assert from 'node:assert/strict';
import {test} from 'node:test';
import {win32 as path} from 'node:path';
import {identifier,origin,launchSpec,validateProof,authorizePage,activatePage,startupBurst,STARTUP_GRACE_MS} from './contract.mjs';
import {assertProviderRun} from './provider-oracle.mjs';
import {assertJobReleased,assertSupervisedRelease,finalStatus,reconcileSessionRelease} from './cleanup-contract.mjs';
import {stopBeforeStartup} from '../visual-stage-c/isolation.mjs';

const spec=launchSpec({temp:'C:/QA/temp',node:'C:/Program Files/nodejs/node.exe',port:49221,
  nonce:'2a9aeb9d-c6d6-421d-a276-57a9402b8397',parentEnv:{SystemRoot:'C:/Windows',CODEX_HOME:'C:/personal',OPENAI_API_KEY:'synthetic-secret',WEBVIEW2_BROWSER_EXECUTABLE_FOLDER:'C:/personal',PATH:'C:/personal'}});
const expected={root:spec.root,nonce:spec.nonce,pid:1234,executable:'C:/QA/build/duovra.exe',node:'C:/Program Files/nodejs/node.exe'};
const proof=()=>({schema:1,identifier,nonce:spec.nonce,pid:1234,root:spec.root,
  database:path.join(spec.root,'data','studio.sqlite3'),webview:path.join(spec.root,'webview'),project:path.join(spec.root,'project'),
  executable:expected.executable,node:expected.node,
  accounts:['claude','codex'].flatMap(agent=>['a','b'].map(suffix=>({agent,id:`qa-${agent}-${suffix}`,configDir:path.join(spec.root,'profiles',agent+'-'+suffix)}))),
  executables:Object.fromEntries(['claude','codex'].map(a=>[a,path.join(spec.root,a+'-fixture.mjs')])),
  defaultProfiles:Object.fromEntries(['claude','codex'].map(a=>[a,path.join(spec.root,'profiles',a+'-default')])),
  providerTransport:'local-stdio-fixtures',reportingEnabled:false,updaterEnabled:false,personalFallback:false,webviewDirectoryConfigured:true,activated:false});
test('page replacement at same origin invalidates accreditation',async()=>{
  let current;
  const replacement={url:()=>origin};
  const original={url:()=>origin,evaluate:async fn=>{
    if(fn.toString().includes('plugin:app|identifier'))return identifier;
    current=replacement;return proof();
  }};
  current=original;
  await assert.rejects(authorizePage({contexts:()=>[{pages:()=>[current]}]},expected),/página cambió/);
});
const marker='QA-RUN-2a9aeb9d-c6d6-421d-a276-57a9402b8397';
test('cleanup cannot report success with surviving descendants or missing accounting',()=>{
  assert(assertJobReleased({querySucceeded:true,activeProcesses:0,terminationSucceeded:true}));
  for(const sample of [null,{querySucceeded:false,activeProcesses:0,terminationSucceeded:true},{querySucceeded:true,activeProcesses:1,terminationSucceeded:true},{querySucceeded:true,activeProcesses:0,terminationSucceeded:false}]){
    assert.throws(()=>assertJobReleased(sample));
  }
  assert.equal(finalStatus('native-smoke-passed',[{ok:true},{ok:false}]),'cleanup-failed');
  assert.equal(finalStatus('blocked-resource',[{ok:false}]),'cleanup-failed');
});
test('job accounting must belong to the actual suspended-and-assigned launcher',()=>{
  const sample={querySucceeded:true,terminationSucceeded:true,activeProcesses:0,assigned:true,rootPid:42,totalProcesses:3};
  assert(assertSupervisedRelease(sample,42));
  for(const change of [{assigned:false},{rootPid:43},{totalProcesses:0},{error:'wait timeout'},{activeProcesses:1}]){
    assert.throws(()=>assertSupervisedRelease({...sample,...change},42));
  }
  assert.throws(()=>assertSupervisedRelease(sample,undefined));
});
test('resource decline after preflight preserves early-stop identity and cleans scratch',()=>{
  const result={supervisedPid:42,status:'starting',cleanup:[]};
  let evidence;
  const persist=()=>{evidence=structuredClone({...result,status:'awaiting-supervisor',provisionalStatus:result.status});};
  persist();
  assert.equal(stopBeforeStartup(result,persist,1024,1024),false);
  assert.equal(stopBeforeStartup(result,persist,1023,1024),true);
  assert.equal(evidence.provisionalStatus,'blocked-resource-before-start');
  assert.equal(evidence.supervisedPid,42);
  const sample={querySucceeded:true,terminationSucceeded:true,activeProcesses:0,assigned:true,rootPid:42,totalProcesses:1,childExitCode:2};
  let released=0;
  const finish=(changes={},remove=()=>{released++;})=>{
    const copy=structuredClone(evidence);
    reconcileSessionRelease(copy,{...sample,...changes},remove);
    return copy.status;
  };
  assert.equal(finish(),'blocked-resource-before-start');
  assert.equal(released,1);
  for(const bad of [{rootPid:43},{activeProcesses:1},{assigned:false},{totalProcesses:2},{childExitCode:0}])
    assert.equal(finish(bad),'cleanup-failed');
  assert.equal(released,1);
  assert.equal(finish({},()=>{throw Error('locked scratch');}),'cleanup-failed');
});
const runExpected={marker,agent:'codex',account:'codex-b',sandbox:'readOnly',approval:'never'};
const records=()=>[
  {type:'start',tag:'ISOLATION',agent:'codex',account:'codex-b',threadId:'thread-1',turnId:'turn-1',prompt:marker,sandboxPolicy:{type:'readOnly',networkAccess:false},approvalPolicy:'never'},
  {type:'terminal',tag:'ISOLATION',agent:'codex',account:'codex-b',threadId:'thread-1',turnId:'turn-1',status:'completed'}
];
test('provider oracle requires correlated policy, identity and terminal',()=>{
  assert.equal(assertProviderRun(records(),runExpected).turnId,'turn-1');
  for(const change of [{account:'codex-a'},{agent:'claude'},{threadId:'wrong'},{tag:'OLD'},{status:'failed'},{turnId:'old'}]){
    const rows=records();Object.assign(rows[1],change);
    assert.throws(()=>assertProviderRun(rows,runExpected));
  }
  for(const change of [{approvalPolicy:'on-request'},{sandboxPolicy:{type:'dangerFullAccess'}},{turnId:null},{prompt:'old'}]){
    const rows=records();Object.assign(rows[0],change);
    assert.throws(()=>assertProviderRun(rows,runExpected));
  }
  assert.throws(()=>assertProviderRun(records().reverse(),runExpected));
  assert.throws(()=>assertProviderRun(records().slice(0,1),runExpected));
  assert.throws(()=>assertProviderRun([...records(),records()[1]],runExpected));
  assert.throws(()=>assertProviderRun([...records(),records()[0]],runExpected));
});
test('restricted sandbox requires explicit denial of network access',()=>{
  for(const sandbox of ['readOnly','workspaceWrite']){
    const rows=records();
    rows[0].sandboxPolicy={type:sandbox,networkAccess:false};
    assertProviderRun(rows,{...runExpected,sandbox});
    rows[0].sandboxPolicy.networkAccess=true;
    assert.throws(()=>assertProviderRun(rows,{...runExpected,sandbox}),/red no denegada/);
    delete rows[0].sandboxPolicy.networkAccess;
    assert.throws(()=>assertProviderRun(rows,{...runExpected,sandbox}),/red no denegada/);
  }
});
test('interrupted run requires exactly one correlated cancellation before terminal',()=>{
  const rows=records();rows[1].status='interrupted';
  const cancel={...rows[1],type:'cancel'};
  rows.splice(1,0,cancel);
  assertProviderRun(rows,{...runExpected,status:'interrupted'});
  assert.throws(()=>assertProviderRun(rows.filter(r=>r.type!=='cancel'),{...runExpected,status:'interrupted'}));
  assert.throws(()=>assertProviderRun([rows[0],rows[2],rows[1]],{...runExpected,status:'interrupted'}));
});
test('launcher never inherits credentials, CLI overrides or personal profiles',()=>{
  for(const key of ['CODEX_HOME','OPENAI_API_KEY','WEBVIEW2_BROWSER_EXECUTABLE_FOLDER','PATH']) assert.equal(spec.env[key],undefined);
  assert.equal(spec.env.USERPROFILE,spec.root);
  assert.equal(spec.env.WEBVIEW2_USER_DATA_FOLDER,path.join(spec.root,'webview'));
  assert.notEqual(spec.activationToken,spec.nonce);
  assert.equal(spec.env.DUOVRA_ISOLATED_QA_TOKEN,spec.activationToken);
  assert.throws(()=>launchSpec({temp:'relative',node:'C:/node.exe',port:49221}));
  assert.throws(()=>launchSpec({temp:'C:/QA',node:'C:/codex.exe',port:49221}));
});
test('proof binds native identity, PID, nonce and every isolated resource',()=>{
  assert(validateProof(proof(),expected));
  for(const change of [{identifier:'dev.duovra.studio.beta'},{pid:1235},{nonce:'old'},{database:'C:/personal/studio.sqlite3'},
    {executable:'C:/personal/duovra.exe'},{node:'C:/personal/node.exe'},
    {project:'C:/personal'},{webview:'C:/personal'},{personalFallback:true},{reportingEnabled:true},{updaterEnabled:true},{providerTransport:'http'},
    {accounts:proof().accounts.slice(1)},{executables:{...proof().executables,codex:'C:/real/codex.exe'}},{defaultProfiles:{...proof().defaultProfiles,claude:'C:/personal'}}])
    assert.throws(()=>validateProof({...proof(),...change},expected));
  const wrong=proof();wrong.accounts[0].configDir='C:/personal';
  assert.throws(()=>validateProof(wrong,expected));
});
test('only read-only IPC runs before full accreditation; wrong page never bootstraps',async()=>{
  const calls=[];
  let id=identifier, nativeProof=proof(), url=origin, count=1;
  const page={url:()=>url,evaluate:async fn=>{const s=fn.toString();calls.push(s);return s.includes('plugin:app|identifier')?id:nativeProof;}};
  const browser={contexts:()=>[{pages:()=>Array(count).fill(page)}]};
  assert.equal(await authorizePage(browser,expected),page);
  assert.equal(calls.length,2);assert(calls.every(s=>!s.includes('bootstrap')));
  calls.length=0;id='dev.duovra.studio.beta';await assert.rejects(authorizePage(browser,expected));assert.equal(calls.length,1);
  calls.length=0;id=identifier;url='http://tauri.localhost.invalid';await assert.rejects(authorizePage(browser,expected));assert.equal(calls.length,0);
  url=origin;count=2;await assert.rejects(authorizePage(browser,expected));assert.equal(calls.length,0);
  count=1;nativeProof={...proof(),pid:999};await assert.rejects(authorizePage(browser,expected));assert.equal(calls.length,2);
});

test('activation follows identity and network proof, never precedes them',async()=>{
  let activated=false, probeOk=false, count=1;
  const calls=[];
  const page={url:()=>origin,evaluate:async(fn,arg)=>{
    const s=fn.toString();
    if(s.includes('plugin:app|identifier'))return identifier;
    if(s.includes('qa_attestation'))return {...proof(),activated};
    assert(s.includes('qa_activate'));assert.equal(arg,spec.activationToken);
    assert(probeOk);calls.push('activation');activated=true;
  }};
  const browser={contexts:()=>[{pages:()=>Array(count).fill(page)}]};
  const expectedWithToken={...expected,activationToken:spec.activationToken};
  await assert.rejects(activatePage(browser,expectedWithToken,async()=>false));
  assert.equal(activated,false);assert.deepEqual(calls,[]);
  await assert.rejects(activatePage(browser,expectedWithToken,async()=>{count=2;return true;}));
  assert.equal(activated,false);count=1;
  assert.equal(await activatePage(browser,expectedWithToken,async()=>{probeOk=true;return true;}),page);
  assert.deepEqual(calls,['activation']);
  assert.throws(()=>validateProof({...proof(),activated:true},{...expected,activated:false}));
});
test('entorno QA hereda solo variables de sistema, incluida ProgramData para DevTools',()=>{
  const s=launchSpec({temp:'C:/QA/temp',node:'C:/Program Files/nodejs/node.exe',port:49222,
    parentEnv:{SystemRoot:'C:/Windows',ProgramData:'C:/ProgramData',PATH:'C:/personal',CODEX_HOME:'C:/personal',USERNAME:'persona'}});
  assert.equal(s.env.ProgramData,'C:/ProgramData');
  for(const key of ['PATH','CODEX_HOME','USERNAME'])assert.equal(s.env[key],undefined);
});

test('arranque en frío de WebView2: solo lecturas sin escrituras, con margen y dentro de la ventana',()=>{
  const real={reason:'severe-paging',phase:'run',sample:{AvailableMiB:1655,CommittedMiB:15600,CommitLimitMiB:19518,CommitPercent:80,PagesSec:11459,PageReadsSec:1404,PageWritesSec:0,CounterMs:900,PageFileFreeMiB:10000}};
  assert.equal(startupBurst(real,6000),true);
  assert.equal(startupBurst(real,STARTUP_GRACE_MS),false,'fuera de la ventana');
  assert.equal(startupBurst(real,NaN),false,'antes de crear el proceso');
  assert.equal(startupBurst({...real,sample:{...real.sample,PageWritesSec:1}},6000),false,'cualquier escritura');
  assert.equal(startupBurst({...real,sample:{...real.sample,AvailableMiB:1023}},6000),false,'RAM ajustada');
  assert.equal(startupBurst({...real,sample:{...real.sample,CommittedMiB:18000}},6000),false,'margen comprometido');
  assert.equal(startupBurst({...real,reason:'ram-below-512'},6000),false,'otro motivo');
  assert.equal(startupBurst({...real,phase:'build'},6000),false,'solo la sesión de la aplicación');
  // El primer motivo puede ocultar otros: la tolerancia nunca silencia fallos del supervisor,
  // compromiso elevado, archivo de paginación agotado ni escrituras de la muestra previa.
  assert.equal(startupBurst({...real,sample:{...real.sample,CounterMs:15000}},6000),false,'contadores bloqueados');
  assert.equal(startupBurst({...real,sample:{...real.sample,CommitPercent:91}},6000),false,'compromiso >= 90 %');
  assert.equal(startupBurst({...real,sample:{...real.sample,CommitPercent:undefined}},6000),false,'contador ausente');
  assert.equal(startupBurst({...real,sample:{...real.sample,PageFileFreeMiB:100}},6000),false,'archivo de paginación casi lleno');
  const earlier={...real.sample,PagesSec:4000,PageWritesSec:350};
  assert.equal(startupBurst({...real,reason:'sustained-paging'},6000,[earlier]),false,'escrituras en la muestra previa');
  assert.equal(startupBurst({...real,reason:'sustained-paging'},6000,[{...earlier,PageWritesSec:0}]),true,'dos muestras de lectura con margen');
  assert.equal(startupBurst({...real,reason:'sustained-paging'},6000,[{...earlier,PageWritesSec:0,AvailableMiB:700}]),false,'RAM ajustada en la muestra previa');
});

test('política del hilo: se acepta de thread/start si turn/start no la repite, y debe coincidir',()=>{
  const rows=()=>{const r=records();delete r[0].sandboxPolicy;delete r[0].approvalPolicy;
    return [{type:'thread',agent:'codex',account:'codex-b',threadId:'thread-1',sandbox:'read-only',approvalPolicy:'never'},...r];};
  assert.equal(assertProviderRun(rows(),runExpected).turnId,'turn-1');
  for(const change of [{sandbox:'danger-full-access'},{sandbox:'workspace-write'},{approvalPolicy:'on-request'},{threadId:'otro'},{sandbox:undefined}]){
    const r=rows();Object.assign(r[0],change);
    assert.throws(()=>assertProviderRun(r,runExpected));
  }
  assert.throws(()=>assertProviderRun([rows()[0],...rows()],runExpected),/hilo duplicado/);
  // Si turn/start la repite, manda la del turno.
  const r=rows();r[1].sandboxPolicy={type:'dangerFullAccess'};
  assert.throws(()=>assertProviderRun(r,runExpected));
});
