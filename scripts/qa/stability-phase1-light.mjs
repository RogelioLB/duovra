// Pruebas parciales de producción sin servidor Vite, navegador, CLI ni copia de dependencias.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { readFileSync, readdirSync, existsSync, statSync, realpathSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolve, join, extname, dirname } from 'node:path';
import { createHash } from 'node:crypto';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const previous=resolve(root,'../Duovra-1.0.11');
const sha=file=>createHash('sha256').update(readFileSync(file)).digest('hex');
assert.equal(sha(join(root,'package-lock.json')),sha(join(previous,'package-lock.json')),'Dependencias incompatibles');
assert(existsSync(join(previous,'node_modules','parse5','package.json')));
const dependencyParent=pathToFileURL(join(previous,'package.json')).href;
registerHooks({
  resolve(specifier,context,next){
    if(context.parentURL?.startsWith(pathToFileURL(join(root,'src')+'/').href) && specifier.startsWith('.')){
      const p=fileURLToPath(new URL(specifier,context.parentURL));
      for(const candidate of [p,p+'.ts',join(p,'index.ts')]){
        if(existsSync(candidate)&&statSync(candidate).isFile())return {url:pathToFileURL(candidate).href,shortCircuit:true};
      }
    }
    try{return next(specifier,context);}
    catch(e){
      if(e.code!=='ERR_MODULE_NOT_FOUND'||specifier.startsWith('.')||specifier.startsWith('node:')||specifier.startsWith('file:'))throw e;
      return next(specifier,{...context,parentURL:dependencyParent});
    }
  },
  load(url,context,next){
    if(url.startsWith('file:')&&extname(fileURLToPath(url))==='.ts'){
      const file=fileURLToPath(url);
      assert(realpathSync(file).startsWith(realpathSync(join(root,'src'))),'Solo fuentes TS propias');
      return {format:'module',source:stripTypeScriptTypes(readFileSync(file,'utf8'),{mode:'strip'}),shortCircuit:true};
    }
    return next(url,context);
  }
});
const own=async path=>import(pathToFileURL(join(root,'src',path)).href);
const {EN}=await own('i18n/en.ts');
const {setLocale,tr,asLanguagePref}=await own('i18n/index.ts');
const {trBackend}=await own('i18n/backend.ts');
const {RequestEpoch}=await own('lib/requestEpoch.ts');
const {sanitizeElementInfo}=await own('lib/livePreviewSanitize.ts');
const {contextText,refAttachments}=await own('lib/livePreview.ts');
const {installFixtureTransport}=await own('lib/tauriTransport.ts');
const {useStore,accountSelectionPending}=await own('state/store.ts');

const paths=(dir)=>readdirSync(dir,{withFileTypes:true}).flatMap(entry=>entry.isDirectory()?paths(join(dir,entry.name)):[join(dir,entry.name)]);
test('i18n: catálogo completo, sin claves huérfanas y con parámetros conservados',()=>{
  const sources=paths(join(root,'src')).filter(f=>/\.tsx?$/.test(f)&&! /\.test\.tsx?$/.test(f)&&!f.startsWith(join(root,'src','i18n')+'\\'));
  const keys=new Map(), dynamic=[];
  const re=/\btr\(\s*(['"])((?:\\.|(?!\1).)*)\1/g;
  for(const f of sources){
    const code=readFileSync(f,'utf8');
    for(const m of code.matchAll(re))keys.set(m[2].replace(/\\(['"\\])/g,'$1'),f);
    if(/\btr\(\s*\x60/.test(code))dynamic.push(f);
  }
  const params=s=>[...s.matchAll(/\{(\w+)\}/g)].map(m=>m[1]).sort().join();
  assert.deepEqual([...keys].filter(([k])=>!Object.hasOwn(EN,k)).map(([k,f])=>[k,f]),[]);
  assert.deepEqual(Object.keys(EN).filter(k=>!keys.has(k)),[]);
  assert.deepEqual(Object.entries(EN).filter(([es,en])=>params(es)!==params(en)),[]);
  assert.deepEqual(dynamic,[]);
  console.log('i18n sources='+sources.length+' keys='+keys.size);
});
test('i18n: errores de identidad y permisos mantienen ES/EN y datos variables',()=>{
  setLocale('es');assert.equal(tr('Para {agent}',{agent:'Codex'}),'Para Codex');
  setLocale('en');assert.equal(tr('Para {agent}',{agent:'Codex'}),'To Codex');
  assert.equal(trBackend('La selección de cuenta no es válida.'),'The account selection is invalid.');
  assert.equal(trBackend('Selecciona otra cuenta antes de quitar la cuenta activa.'),'Select another account before removing the active account.');
  assert.equal(trBackend('No se pudo resolver la referencia: src/rèsumé.md'),'The reference could not be resolved: src/rèsumé.md');
  assert.equal(asLanguagePref('fr'),'system');setLocale('es');
});
const deferred=()=>{let resolve,reject;const promise=new Promise((ok,fail)=>{resolve=ok;reject=fail;});return {promise,resolve,reject}};
test('RequestEpoch: éxito y error tardíos no publican ni cierran la lectura vigente',async()=>{
  const reads=new RequestEpoch(), a=deferred(),b=deferred(),published=[];
  const load=async p=>{const t=reads.begin();try{const v=await p;if(reads.isCurrent(t))published.push(v)}catch(e){if(reads.isCurrent(t))published.push(String(e))}finally{reads.finish(t)}};
  const first=load(a.promise);reads.invalidate();const second=load(b.promise);
  a.reject(Error('A tardía'));await first;assert(reads.pending);assert.deepEqual(published,[]);
  b.resolve('B');await second;assert(!reads.pending);assert.deepEqual(published,['B']);
});
const info={tag:'form',id:null,classes:[],text:'FIXTURE_RAW',selector:'main form',unique:true,
 attrs:{secret:'FIXTURE_ATTR'},styles:{color:'rgb(1, 2, 3)','background-image':'url("https://example.test/?secret=FIXTURE_CSS")'},
 html:'<form data-token="FIXTURE_DATA"><p>Texto visible</p><input type="password" value="FIXTURE_VALUE"><textarea>FIXTURE_TEXTAREA</textarea><select><option selected value="FIXTURE_OPTION">FIXTURE_OPT</option></select><div contenteditable="true"><span>FIXTURE_EDIT</span></div><template>FIXTURE_TEMPLATE</template><script>FIXTURE_SCRIPT</script><!--FIXTURE_COMMENT--><a href="/next?token=FIXTURE_LINK#FIXTURE_HASH">Siguiente</a></form>',
 rect:{x:10,y:20,width:120,height:40},viewport:{width:390,height:844,dpr:2},hasParent:true,hasChild:true,frameworks:[],component:null,source:null,url:'https://user:FIXTURE_PASSWORD@example.test/form?token=FIXTURE_QUERY#FIXTURE_FRAGMENT'};
test('Live Preview: saneamiento real parse5 y serialización final sin valores de fixture',()=>{
 const sanitized=sanitizeElementInfo(info),ref={id:'x',space:'s',kind:'element',info,capture:null};
 const final=contextText([ref],{label:'fixture',root:undefined});
 for(const text of [JSON.stringify(sanitized),final]){
   assert(!text.includes('FIXTURE_'),text);assert(text.includes('Texto visible'));assert(/https:\/\/example\.test\/next(?![\w.-])/.test(text));assert(text.includes('rgb(1, 2, 3)'));
 }
 assert.deepEqual(sanitizeElementInfo(sanitized),sanitized);assert.deepEqual(refAttachments([ref]),[]);
 assert(info.html.includes('FIXTURE_TEXTAREA'));
 const explicit={...ref,capture:{path:'C:/QA/synthetic.png',width:100,height:100,bytes:100,kind:'element',dataUrl:''}};
 assert.deepEqual(refAttachments([explicit]),['C:/QA/synthetic.png']);
});
const key='accounts.active.codex', state=useStore.getState;
const catalog={source:'fixture',models:[{id:'luna',label:'luna',efforts:['high'],defaultEffort:'high',isDefault:true}]};
const queue={entries:[],pauseReason:null,reviewMessageId:null};
const conversation={id:'chat',projectId:'project',title:'FIXTURE_PRIVATE_TITLE',createdAt:0,updatedAt:0,lastAgent:'codex',lastModel:'luna',lastEffort:'high',draft:''};
const original=state();
const message=(id,role)=>({id,conversationId:'chat',seq:role==='user'?1:2,role,agent:'codex',status:role==='user'?'done':'running',model:'luna',effort:'high',content:'FIXTURE_PRIVATE_PROMPT',items:[],error:null,completedAt:null,contextNote:null,usage:null,attachments:[],createdAt:1});
function fixture(overrides={}){
 const calls=[];
 useStore.setState({...original,accounts:['A','B'].map(id=>({id,agent:'codex',label:id,configDir:null,createdAt:0})),conversations:[conversation],
   settings:{[key]:'A','notify.taskAttention':false,'notify.taskToast':false,'codex.sandbox':'read-only','codex.approvalPolicy':'never'},
   prefs:{chat:{agent:'codex',model:'luna',effort:'high'}},catalogs:{codex:catalog},runs:{},messages:{},queues:{},view:'projects',toast:()=>{}});
 const handlers={agent_models:()=>catalog,message_queue:()=>queue,list_messages:()=>({messages:[],sessions:[]}),set_setting:()=>undefined,
  submit_message:()=>({mode:'queued',queue}),enqueue_message:()=>queue,notify_native:()=>true,...overrides};
 installFixtureTransport((command,args)=>{calls.push({command,args});assert(Object.hasOwn(handlers,command),'IPC no permitido: '+command);return handlers[command](args);});
 return calls;
}
test('DUO-AUD-0075: lectores compatibles y recuperación de importación confirmada',async()=>{
 const {useContextStore}=await own('state/context.ts');
 const s=useContextStore.getState;
 const {activeGoal}=await own('lib/context.ts');
 const first=deferred(), stale=deferred(), reconciliation=deferred();
 const base={conversationId:'chat',scope:'conversation',archived:false,category:'note',priority:0,author:'user',origin:'manual',sourceAgent:null,sourceModel:null,sourceMessages:[],anchorSeq:1,revision:1,createdAt:1,updatedAt:1};
 const old={...base,id:'old',content:'old'}, goal={...base,id:'goal',category:'goal',priority:2,content:'goal'}, added={...base,id:'new',content:'new',author:'agent',origin:'summary',sourceAgent:'codex',sourceModel:'luna',sourceMessages:['source']};
 let reads=0;
 const calls=fixture({memory_list:()=>{reads++;if(reads===1)return first.promise;if(reads===2)return stale.promise;if(reads===3)return reconciliation.promise;if(reads===4)throw Error('fixture read');return [ {...old,archived:true,revision:2},goal,added ];},memory_import:args=>{assert.equal(args.items.length,1);return [added]}});
 const a=s().loadMemories('chat'),b=s().loadMemories('chat');
 await Promise.resolve();await Promise.resolve();
 assert.equal(reads,1);
 first.resolve([old,goal]);await Promise.all([a,b]);
 assert.equal(s().memoriesComplete.chat,true);
 const version=s().version.chat??0;
 const pending=s().loadMemories('chat');
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(reads,2);
 const importing=s().importMemories('chat','source',[{category:'note',content:'new',priority:0}],['old']);
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(reads,3);
 stale.resolve([old,goal]);await pending;
 assert.equal(s().memoryLoadState.chat,'loading');
 assert(s().memories.chat.some(m=>m.id==='new'));
 assert.equal(s().memories.chat.find(m=>m.id==='old').archived,true);
 reconciliation.reject(Error('fixture reconciliation'));
 assert.equal(await importing,true);
 assert.equal(s().version.chat,version+1);
 assert.equal(s().memoryLoadState.chat,'error');
 assert.equal(s().memoriesComplete.chat,false);
 assert.equal(s().memories.chat.find(m=>m.id==='old').archived,true);
 assert.equal(activeGoal(s().memories.chat)?.id,'goal');
 assert(s().memories.chat.some(m=>m.id==='new'));
 await s().loadMemories('chat');
 assert.equal(s().memoriesComplete.chat,true);assert.equal(s().memoryLoadState.chat,'ready');
 assert.equal(calls.filter(c=>c.command==='memory_import').length,1);
 assert.equal(reads,5);
});
test('store/IPC: persistencia fallida conserva A, bloquea envíos y no permite otro cambio',async()=>{
 const write=deferred(),calls=fixture({set_setting:()=>write.promise});
 const switching=state().setSetting(key,'B');
 assert.equal(state().settings[key],'A');assert(accountSelectionPending('codex'));
 assert.equal(await state().send('chat','no enviar',[]),false);
 assert.equal(await state().enqueue('chat','no encolar',[],false),false);
 await assert.rejects(state().setSetting(key,null));
 const failure=assert.rejects(switching,/SQLite/);write.reject(Error('SQLite'));await failure;
 assert.equal(state().settings[key],'A');assert(!accountSelectionPending('codex'));
 assert.equal(await state().send('chat','A visible',[]),true);
 const dispatched=calls.filter(x=>x.command==='submit_message');
 assert.equal(dispatched.length,1);assert.equal(dispatched[0].args.accountId,'A');
 assert.deepEqual(dispatched[0].args.request.permissions,{sandbox:'read-only',approval:'never'});
});
test('store/IPC: cuenta B confirmada y respuesta A tardía; conserva selección explícita en cola',async()=>{
 const late=deferred();
 const calls=fixture({agent_models:args=>args.accountSelection.accountId==='A'?late.promise:{...catalog,models:[{...catalog.models[0],label:'B'}]}});
 const stale=state().refreshCatalog('codex',true);await state().setSetting(key,'B');
 await new Promise(resolve=>setImmediate(resolve));
 late.resolve({...catalog,models:[{...catalog.models[0],label:'A'}]});await stale;
 assert.equal(state().catalogs.codex.models[0].label,'B');
 assert.equal(await state().send('chat','directo',[]),true);assert.equal(await state().enqueue('chat','cola',[],true),true);
 assert.deepEqual(calls.filter(x=>x.command==='agent_models').map(x=>x.args.accountSelection.accountId),['A','B']);
 assert.deepEqual(calls.filter(x=>['submit_message','enqueue_message'].includes(x.command)).map(x=>x.args.accountId),['B','B']);
});
test('store/IPC: selección corrupta no despacha; null explícito sí es válido',async()=>{
 const calls=fixture();
 useStore.setState(s=>({settings:{...s.settings,[key]:42}}));
 assert.equal(await state().send('chat','no enviar',[]),false);assert.equal(await state().enqueue('chat','no encolar',[],false),false);
 assert.equal(calls.filter(x=>['submit_message','enqueue_message'].includes(x.command)).length,0);
 await state().setSetting(key,null);await new Promise(resolve=>setImmediate(resolve));
 assert.equal(await state().send('chat','predeterminada',[]),true);
 assert.equal(calls.find(x=>x.command==='submit_message').args.accountId,null);
});
test('store/IPC: aviso externo conserva ruta y tipo sin prompt ni título',async()=>{
 const started={runId:'run',renamedTitle:null,userMessage:message('user','user'),assistantMessage:message('assistant','assistant')};
 const calls=fixture({submit_message:()=>({mode:'started',started})});
 assert.equal(await state().send('chat','FIXTURE_PRIVATE_PROMPT',[]),true);
 state().handleRunEvent({type:'approval',conversationId:'chat',runId:'run',approvalId:'approval-qa',approval:{command:'FIXTURE_PRIVATE_COMMAND'}});
 state().handleRunEvent({type:'finished',conversationId:'chat',runId:'run',status:'done'});
 await new Promise(resolve=>setImmediate(resolve));
 const notices=calls.filter(x=>x.command==='notify_native').map(x=>x.args.notice);
 assert.deepEqual(notices.map(x=>x.kind),['approval','finished']);
 for(const notice of notices){
   assert.equal(notice.conversationId,'chat');assert(!JSON.stringify(notice).includes('FIXTURE_'));
   assert.deepEqual(Object.keys(notice).sort(),['agent','conversationId','key','kind','locale']);
 }
});

test('F2: respuesta no guardada conserva la cronología, bloquea el cierre y se reconcilia con el mensaje persistido',async()=>{
 const started={runId:'run-persistence',renamedTitle:null,userMessage:message('user-p','user'),assistantMessage:message('assistant-p','assistant')};
 fixture({submit_message:()=>({mode:'started',started})});
 assert.equal(await state().send('chat','fixture',[]),true);
 const items=[{id:'text-1',kind:'text',status:'completed',text:'Respuesta sintética completa'}];
 state().handleRunEvent({type:'persistencePending',conversationId:'chat',runId:'run-persistence',items});
 assert.equal(state().runs.chat.persistencePending,true);
 assert.deepEqual(state().runs.chat.items,items);
 await assert.rejects(state().flushDrafts(),/pendientes de guardar/);
 state().handleRunEvent({type:'finished',conversationId:'chat',runId:'run-persistence',status:'done',
   message:{...started.assistantMessage,content:items[0].text,items,status:'done',completedAt:2}});
 assert.equal(state().runs.chat,undefined);
 assert.equal(state().messages.chat.find(m=>m.id==='assistant-p').content,items[0].text);
 await state().flushDrafts();
});

test('F2: adjuntos del borrador sobreviven al fallo de escritura y reintento',async()=>{
 let writable=false;
 const calls=fixture({set_draft_attachments:()=>{if(!writable)throw Error('SQLite ocupado');}});
 state().saveDraftAttachments('chat',()=>['C:/QA/fixture.txt']);
 await assert.rejects(state().flushDrafts(),/No se pudieron guardar los adjuntos/);
 assert.deepEqual(state().conversations[0].draftAttachments,['C:/QA/fixture.txt']);
 writable=true;
 await state().flushDrafts();
 assert.deepEqual(calls.filter(c=>c.command==='set_draft_attachments').at(-1).args.paths,['C:/QA/fixture.txt']);
});

test('F2: cierre rechazado por fallo de persistencia; reintento y cancelación simultánea',async()=>{
 const {createWindowCloseGuard}=await own('lib/windowClose.ts');
 const first=deferred(), failures=[];
 let attempts=0;
 const guard=createWindowCloseGuard({confirm:()=>true,flush:()=>++attempts===1?first.promise:Promise.resolve(),report:e=>failures.push(e)});
 const event=()=>({prevented:false,preventDefault(){this.prevented=true;}});
 const a=event(),b=event();
 const pending=guard(a);await guard(b);assert(b.prevented);
 first.reject(Error('SQLite'));await pending;assert(a.prevented);assert.equal(failures.length,1);
 const c=event();await guard(c);assert(!c.prevented);
});

