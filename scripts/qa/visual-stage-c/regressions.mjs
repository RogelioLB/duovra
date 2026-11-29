import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {writeConversation,createScenarios} from './fixture-state.mjs';
import {requestAllowed,scenarioReady,captureOperational,successfulSession} from './capture.mjs';
import {overlay} from './overlay.mjs';
import {validateInitialProfile,validateTicket,attestPage,assertInteractiveFixture,assertActivityRows,cleanupOutcome,ORIGIN,fsAllowList,FONT_PACKAGES} from './isolation.mjs';
import {nextProjectCount} from './progression.mjs';
import {visualResponse} from '../../../scripts/qa/visual-previews-content.mjs';
import {examples,fence} from '../../../scripts/qa/interactive-views-content.mjs';
let passed=0;
async function check(name,fn){await fn();passed++;console.log('PASS '+name);}
const conv=(id,title)=>({id,title,projectId:'p1',draft:'',lastAgent:null,lastModel:null,lastEffort:null,agentPrefs:{}});
const base=[conv('a','A'),conv('b','B')];
await check('draft y adjuntos persistentes, separados por conversación',()=>{
 writeConversation(base,'set_draft',{conversationId:'a',draft:'Texto QA'});
 writeConversation(base,'set_draft_attachments',{conversationId:'a',paths:['C:/QA/a.txt']});
 assert.equal(base[0].draft,'Texto QA');assert.equal(base[1].draft,'');
 assert.deepEqual(base[0].draftAttachments,['C:/QA/a.txt']);
 writeConversation(base,'set_draft',{conversationId:'a',draft:''});assert.equal(base[0].draft,'');
});
await check('preferencias: selección por agente y modelo vacío conserva selección anterior',()=>{
 for(const [agent,model,effort] of [['claude','haiku','medium'],['codex','gpt-6-luna','high']])writeConversation(base,'set_conversation_prefs',{conversationId:'a',agent,model,effort});
 writeConversation(base,'set_conversation_prefs',{conversationId:'a',agent:'claude',model:'',effort:null});
 assert.equal(base[0].lastAgent,'claude');assert.equal(base[0].lastModel,'haiku');assert.equal(base[0].lastEffort,'medium');
 assert.equal(base[0].agentPrefs.codex.model,'gpt-6-luna');assert.equal(base[1].lastAgent,null);
});
await check('permisos y modo de trabajo independientes y clonados',()=>{
 const permissions={mode:'manual'};
 writeConversation(base,'set_conversation_permissions',{conversationId:'a',agent:'claude',permissions});
 permissions.mode='auto';
 writeConversation(base,'set_conversation_permissions',{conversationId:'a',agent:'codex',permissions:{sandbox:'read-only',approval:'untrusted'}});
 writeConversation(base,'set_conversation_work_mode',{conversationId:'a',agent:'codex',mode:'plan'});
 assert.equal(base[0].permissionPrefs.claude.mode,'manual');assert.equal(base[0].permissionPrefs.codex.sandbox,'read-only');
 assert.equal(base[0].workModes.codex,'plan');assert.equal(base[1].permissionPrefs,undefined);
 assert.throws(()=>writeConversation(base,'set_draft',{conversationId:'missing',draft:'x'}));
 assert.throws(()=>writeConversation(base,'set_conversation_work_mode',{conversationId:'a',agent:'codex',mode:'unknown'}));
});
await check('colección de escenarios y comandos explícitos',()=>{
 const conversations=[conv('c1','Base')],extra={},events=[];
 const messages=[{content:'Usuario',role:'user'}, {}, {},{content:'Asistente',role:'assistant',status:'done'}];
 const qa=createScenarios({conversations,messages,extra,conv,now:Date.now(),P:'C:/QA',DIFF:'diff',visualResponse,widgets:examples,fence,emit:(...v)=>events.push(v),startRun:()=>({runId:'synthetic'})});
 assert.equal(conversations.length,9);assert.match(extra['qa-visual'][1].content,/mermaid/);assert.match(extra['qa-widgets'][1].content,/duovra-widget/);
 const h=(cmd,a={})=>qa.handle(cmd,a,{claude:{models:[]},codex:{models:[]}},[]);
 assert.equal(h('set_draft',{conversationId:'c1',draft:'persistido'}).handled,true);assert.equal(conversations[0].draft,'persistido');
 assert.equal(h('pending_interactions').result.length,2);
 h('answer_question',{interactionId:'qa-question-1',answers:[{selected:['Interfaz']}]});
 assert.equal(h('list_interactions',{conversationId:'qa-question'}).result[0].status,'answered');
 assert.equal(events[0][1].type,'interaction');
 assert.equal(h('decide_plan',{interactionId:'qa-plan-1',action:'approve',request:{conversationId:'qa-plan'}}).result.mode,'started');
 assert.equal(h('workspace_list',{projectId:'p1',path:''}).result.entries.length,3);
 assert.equal(h('live_preview_state',{space:'p1'}).result.alive,false);
 assert.throws(()=>h('live_preview_open',{space:'p1',url:'https://example.invalid/'}));
 assert.equal(h('unknown_command').handled,false);
 const queues=h('queue_overview').result;
 assert.equal(queues.length,2);
 assert.equal(h('distribution_info').result.updaterEnabled,false);
 assert.equal(h('distribution_info').result.reportingEnabled,false);
});
const good={store:{ready:true,qaMode:'fixture',accounts:[{id:'qa-claude',agent:'claude',configDir:'C:/QA/claude-config'},{id:'qa-codex',agent:'codex',configDir:'C:/QA/codex-home'},{id:'qa-codex-b',agent:'codex',configDir:'C:/QA/codex-home-b'}],bootError:null,activeConversationId:'c3',messages:{c3:[]}},fixture:{marker:'DUOVRA_STAGE_C_BROWSER_ONLY',native:false,transport:'memory-only',bootstraps:1,histories:['c3']},expected:'c3',intro:false,main:true,composer:true,title:true};
await check('recorridos F7: catálogo por cuenta, retenciones y registro de llamadas',async()=>{
 const conversations=[conv('c1','Base')],extra={},queues={};
 const messages=[{content:'Usuario',role:'user'}, {}, {},{content:'Asistente',role:'assistant',status:'done'}];
 const qa=createScenarios({conversations,messages,extra,conv,now:Date.now(),P:'C:/QA',DIFF:'diff',visualResponse,widgets:examples,fence,emit:()=>{},startRun:()=>({runId:'synthetic'}),queues});
 const catalogs={claude:{models:[{id:'haiku'}]},codex:{models:[{id:'gpt-6-luna'}]}};
 const h=(cmd,a={})=>qa.handle(cmd,a,catalogs,[]);
 assert.equal(h('agent_models',{agent:'codex',accountSelection:{accountId:'qa-codex-b'}}).result.models[0].id,'gpt-qa-cuenta-b');
 assert.equal(h('agent_models',{agent:'codex',accountSelection:{accountId:'qa-codex'}}).result.models[0].id,'gpt-6-luna');
 assert.equal(h('agent_models',{agent:'codex',accountSelection:{accountId:null}}).result.models[0].id,'gpt-6-luna');
 assert.throws(()=>h('agent_models',{agent:'otro'}));
 qa.hold('agent_models:qa-codex');assert.throws(()=>qa.hold('agent_models:qa-codex'));
 const late=h('agent_models',{agent:'codex',accountSelection:{accountId:'qa-codex'}}).result;
 assert.ok(late instanceof Promise);assert.equal(qa.waiting('agent_models:qa-codex'),1);
 assert.equal(qa.release('agent_models:qa-codex'),1);assert.equal((await late).models[0].id,'gpt-6-luna');
 assert.throws(()=>qa.release('agent_models:qa-codex'));
 const entry=queues['qa-queue-wait'].entries[0];
 qa.hold('edit_queued_message');
 const saving=h('edit_queued_message',{id:entry.id,request:{...entry.input.request,text:'Editado QA'},replaceTarget:true,accountId:'qa-codex-b'}).result;
 assert.equal(entry.input.request.text,'Editado QA');assert.equal(entry.input.target.accountId,'qa-codex-b');
 qa.release('edit_queued_message');assert.equal((await saving).entries[0].input.request.text,'Editado QA');
 assert.equal(h('edit_queued_message',{id:'missing',request:{conversationId:'otra',text:'x'}}).handled,false);
 assert.equal(h('create_conversation',{projectId:'p1',worktreeId:null}).handled,false);
 assert.deepEqual(qa.calls.map(c=>c.cmd),['agent_models','agent_models','agent_models','agent_models','agent_models','edit_queued_message','edit_queued_message','create_conversation']);
 assert.equal(qa.calls.at(-1).args.worktreeId,null);
});
await check('señal de escenario: intro, historial y conversación correctos',()=>{
 assert.equal(scenarioReady(good),true);assert.equal(scenarioReady({...good,intro:true}),false);
 assert.equal(scenarioReady({...good,fixture:{...good.fixture,histories:[]}}),false);
 assert.equal(scenarioReady({...good,store:{...good.store,activeConversationId:'c1'}}),false);
 assert.equal(scenarioReady({...good,store:{...good.store,bootError:'failure'}}),false);
 assert.equal(scenarioReady({...good,fixture:{...good.fixture,native:true}}),false);
 assert.equal(scenarioReady({...good,store:{...good.store,qaMode:'native'}}),false);
 assert.equal(scenarioReady({...good,store:{...good.store,accounts:[]}}),false);
 assert.equal(scenarioReady({...good,store:{...good.store,accounts:good.store.accounts.slice(0,2)}}),false);
 assert.equal(scenarioReady({...good,fixture:{...good.fixture,transport:'native'}}),false);
});
await check('captura operativa no se declara antes de la captura verificada',async()=>{
 const order=[];
 const callbacks=Object.fromEntries(['waitForIntro','waitForReady','verifyReady','ensureResources','screenshot','verifyCapture','commit'].map(name=>[name,()=>order.push(name)]));
 await captureOperational(callbacks);
 assert.deepEqual(order,['waitForIntro','waitForReady','ensureResources','verifyReady','screenshot','ensureResources','verifyReady','verifyCapture','commit']);
 for(const failure of ['waitForIntro','waitForReady','screenshot','verifyCapture']){
  order.length=0;await assert.rejects(()=>captureOperational({...callbacks,[failure]:()=>{throw Error(failure);}}));assert.equal(order.includes('commit'),false);
 }
 order.length=0;let checks=0;
 await assert.rejects(()=>captureOperational({...callbacks,ensureResources:()=>{if(++checks===2)throw Error('pressure');}}));assert.equal(order.includes('commit'),false);
});
await check('origen exacto: rechazo de red externa, otros puertos y esquemas',()=>{
 const origin='http://127.0.0.1:14733';
 assert.equal(requestAllowed(origin+'/src/main.tsx',origin),true);
 for(const url of ['https://example.invalid','http://localhost:14733/','http://127.0.0.1:14734/','file:///C:/QA/a','data:text/html,test','http://127.0.0.1:14733.evil.invalid/','not-url'])assert.equal(requestAllowed(url,origin),false,url);
});
await check('overlay real del tag: anclas y sintaxis TS',()=>{
 const source=readFileSync(new URL('../../../src/dev/mockTauri.ts',import.meta.url),'utf8');
 const transformed=overlay(source,3);
 assert.match(transformed,/stageQa\.handle/);assert.match(transformed,/qaState\.histories\.push/);
 assert.match(transformed,/qaReject\(cmd\)/);assert.match(transformed,/__DUOVRA_STAGE_C_PROJECTS__/);
 assert.match(transformed,/native \|\| location\.origin/);
 assert.doesNotThrow(()=>stripTypeScriptTypes(transformed,{mode:'strip'}));
 assert.throws(()=>overlay('no source',3));
});
await check('perfil y crecimiento progresivo supervisado',()=>{
 validateInitialProfile({profile:'light',projects:3,scene:'inicio'});
 assert.throws(()=>validateInitialProfile({profile:'light',projects:20,scene:'inicio'}));
 assert.throws(()=>validateInitialProfile({profile:'light',projects:3,scene:'plan'}));
 assert.throws(()=>validateInitialProfile({profile:'standard',audit:true,projects:20,scene:'inicio'}));
 assert.equal(nextProjectCount(3,20,true),20);
 assert.equal(nextProjectCount(20,30,true),30);
 assert.throws(()=>nextProjectCount(3,60,true));
 assert.throws(()=>nextProjectCount(3,20,false));
});
await check('ticket de otro lanzador, otro worktree o vencido se rechaza',()=>{
 const now=Date.now(), root=process.cwd(), parentPid=42;
 const ticket={status:'passed',profile:'light',root,ownerPid:42,issuedAt:new Date(now).toISOString(),samples:Array(7).fill({})};
 const options={root,parentPid,now};
 validateTicket(ticket,options);
 for(const change of [{root:root+'/other'},{ownerPid:43},{issuedAt:new Date(now-60001).toISOString()},{status:'failed'},{samples:[]}])
   assert.throws(()=>validateTicket({...ticket,...change},options));
});
await check('origen, pestaña y bloqueo efectivo antes de autorizar',async()=>{
 let url=ORIGIN, evaluations=0, pages, networkRejected=true;
 const page={url:()=>url,isClosed:()=>false,evaluate:async()=>{evaluations++;return networkRejected;}};
 pages=[page];
 const probe='https://qa.invalid/probe-unique';
 const opts={context:{pages:()=>pages},page,probe,wasBlocked:p=>p===probe};
 assert.equal((await attestPage(opts)).externalBlocked,true);
 await assert.rejects(()=>attestPage({...opts,wasBlocked:()=>false}));
 networkRejected=false;await assert.rejects(()=>attestPage(opts));networkRejected=true;
 const before=evaluations;url=ORIGIN+'.invalid';
 await assert.rejects(()=>attestPage(opts));assert.equal(evaluations,before);
 url=ORIGIN;pages=[page,{}];await assert.rejects(()=>attestPage(opts));assert.equal(evaluations,before);
});
await check('Activity Center exige filas, estados y contadores esperados',()=>{
 const rows=[
 {title:'QA · Plan y decisiones',status:'answer',text:''},
 {title:'QA · Preguntas y opciones',status:'answer',text:''},
 {title:'QA · Cola en espera',status:'queued',text:'2 mensajes'},
 {title:'QA · Cola pausada',status:'queued',text:'1 mensajes en pausa'}];
 assertActivityRows(rows);
 assert.throws(()=>assertActivityRows(rows.slice(0,3)));
 assert.throws(()=>assertActivityRows([...rows,rows[0]]));
 assert.throws(()=>assertActivityRows(rows.map((r,i)=>i===2?{...r,text:'12 mensajes'}:r)));
 assert.throws(()=>assertActivityRows(rows.map((r,i)=>i===3?{...r,text:'1 mensajes'}:r)));
});
await check('interacción abortada antes de mutar si cambian el fixture o la página',async()=>{
 let valid=true, pages;
 const page={url:()=>ORIGIN,isClosed:()=>false,evaluate:async()=>valid};
 pages=[page];const context={pages:()=>pages};
 await assertInteractiveFixture(context,page,'c3');
 valid=false;await assert.rejects(()=>assertInteractiveFixture(context,page,'c3'),{code:'QA_ISOLATION_FAILURE'});
 valid=true;pages=[page,{}];await assert.rejects(()=>assertInteractiveFixture(context,page,'c3'),{code:'QA_ISOLATION_FAILURE'});
});
await check('limpieza fallida no puede producir éxito',()=>{
 const ok={status:'audit-completed',cleanup:[{ok:true}],browserExited:true,monitorExited:true,serverListening:false,contextOpen:false,browserConnected:false};
 assert.equal(cleanupOutcome(ok),ok.status);
 for(const change of [{cleanup:[{ok:false}]},{browserExited:false},{monitorExited:false},{serverListening:true},{contextOpen:true},{browserConnected:true}])
  assert.equal(cleanupOutcome({...ok,...change}),'cleanup-failed');
 assert.equal(successfulSession({renderedAt:'now',status:'page-closed'},true),false);
 assert.equal(successfulSession({renderedAt:'now',status:'audit-finished'},true),true);
 assert.equal(successfulSession({renderedAt:'now',status:'cleanup-failed'},true),false);
 assert.equal(successfulSession({renderedAt:'now',status:'page-closed'},false),true);
});
await check('tipografías de una junction: solo sus carpetas files, nunca node_modules completo',()=>{
 const root='C:\\qa\\wt';
 const dir=()=>({isDirectory:()=>true});
 const junction=p=>p.replace('C:\\qa\\wt\\node_modules','D:\\otro\\node_modules');
 const allow=fsAllowList(root,{realpath:junction,stat:dir});
 assert.deepEqual(allow,[root,...FONT_PACKAGES.map(n=>'D:\\otro\\node_modules\\@fontsource-variable\\'+n+'\\files')]);
 assert(!allow.some(p=>/node_modules$/i.test(p)||p==='D:\\otro'));
 // Sin junction no se añade nada: la raíz ya lo cubre.
 assert.deepEqual(fsAllowList(root,{realpath:p=>p,stat:dir}),[root]);
 // Un enlace que apunta fuera de la estructura de un paquete de tipografía se rechaza.
 assert.throws(()=>fsAllowList(root,{realpath:()=>'C:\\Users\\qa',stat:dir}),/estructura esperada/);
 assert.throws(()=>fsAllowList(root,{realpath:p=>p,stat:()=>({isDirectory:()=>false}),packages:['geist']}),/no es un directorio/);
 assert.throws(()=>fsAllowList(root,{realpath:p=>p,stat:dir,packages:['..\\..']}),/no válido/);
});
console.log('TOTAL '+passed+' regresiones QA completadas; sin navegador ni proveedores.');
