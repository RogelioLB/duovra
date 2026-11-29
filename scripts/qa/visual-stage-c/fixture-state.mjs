// Datos exclusivamente sintéticos, compartidos con las regresiones del arnés.
const clone = value => structuredClone(value);
export const writes = ['set_draft','set_draft_attachments','set_conversation_prefs','set_conversation_permissions','set_conversation_work_mode'];
export function writeConversation(conversations, cmd, a) {
  const c = conversations.find(c => c.id === a.conversationId);
  if (!c) throw new Error('QA conversación inexistente: ' + a.conversationId);
  if (cmd === 'set_draft') {
    if (typeof a.draft !== 'string') throw new Error('QA draft inválido');
    c.draft = a.draft;
  } else if (cmd === 'set_draft_attachments') {
    if (!Array.isArray(a.paths) || !a.paths.every(p => typeof p === 'string')) throw new Error('QA adjuntos inválidos');
    c.draftAttachments = clone(a.paths);
  } else {
    const agent = a.agent;
    if (!['claude','codex'].includes(agent)) throw new Error('QA agente inválido');
    if (cmd === 'set_conversation_prefs') {
      if (typeof a.model !== 'string' || (a.effort !== null && typeof a.effort !== 'string')) throw new Error('QA preferencias inválidas');
      if (a.model) c.agentPrefs = {...c.agentPrefs,[agent]:{model:a.model,effort:a.effort}};
      const saved = c.agentPrefs?.[agent];
      c.lastAgent = agent; c.lastModel = saved?.model ?? null; c.lastEffort = saved?.effort ?? null;
    } else if (cmd === 'set_conversation_permissions') {
      if (!a.permissions || typeof a.permissions !== 'object' || Array.isArray(a.permissions)) throw new Error('QA permisos inválidos');
      c.permissionPrefs = {...c.permissionPrefs,[agent]:clone(a.permissions)};
    } else if (cmd === 'set_conversation_work_mode') {
      if (!['build','plan'].includes(a.mode)) throw new Error('QA modo inválido');
      c.workModes = {...c.workModes,[agent]:a.mode};
    } else throw new Error('QA escritura no implementada: ' + cmd);
  }
}
export function createScenarios({conversations, messages, extra, conv, now, P, DIFF, visualResponse, widgets, fence, emit, startRun, queues={}}) {
  const make = (id,title,content,items=null) => {
    conversations.push({...conv(id,title,30,'codex','gpt-6-luna','high'),started:true});
    extra[id] = [
      {...messages[0],id:id+'-u',conversationId:id,seq:1,content:title},
      {...messages[3],id:id+'-a',conversationId:id,seq:2,content,items,createdAt:now-60000,completedAt:now-59000}
    ];
  };
  make('qa-visual','QA · Mermaid, SVG y HTML',visualResponse('HOLD-VISUAL-CODEX')+'\n'+visualResponse('VISUAL-CLAUDE'));
  make('qa-widgets','QA · Widgets, gráficos y formularios',Object.values(widgets).map(w=>fence(JSON.stringify(w))).join('\n'));
  make('qa-plan','QA · Plan y decisiones','Propuesta de plan sintético.',[{id:'qa-plan-item',kind:'plan_proposal',status:'completed',text:'## Plan de revisión\n\n1. Inspección\n2. Pruebas\n3. Documentación'}]);
  make('qa-question','QA · Preguntas y opciones','Confirma la opción de prueba.',[{id:'qa-question-item',kind:'question',status:'completed',text:'Selecciona el alcance.'}]);
  make('qa-context','QA · Contexto, memoria y objetivo','Objetivo y memoria compartida ficticios.');
  make('qa-errors','QA · Markdown, tabla y errores','## Tabla\n\n| Caso | Estado |\n|---|---|\n| A | Correcto |\n| B | Error |\n\n```js\nconst prueba = "texto largo".repeat(20);\n```');
  make('qa-queue-wait','QA · Cola en espera','Conversación sintética con dos mensajes pendientes.');
  make('qa-queue-paused','QA · Cola pausada','Conversación sintética con un mensaje pendiente y cola pausada.');
  extra['qa-errors'][1].status='failed'; extra['qa-errors'][1].error='QA: fallo sintético de ejecución';
  const base=(id,kind)=>({id,kind,conversationId:'qa-'+kind,messageId:'qa-'+kind+'-a',runId:null,agent:'codex',itemId:'qa-'+kind+'-item',version:1,native:kind==='question',createdAt:now-60000,resolvedAt:null,status:'pending',response:null});
  const interactions=[
    {...base('qa-plan-1','plan'),payload:{text:'## Plan de revisión\n\n1. Inspección\n2. Pruebas\n3. Documentación',title:'Plan de revisión',source:'QA sintética'}},
    {...base('qa-question-1','question'),payload:{source:'QA sintética',questions:[{id:'q',question:'¿Qué alcance quieres revisar?',header:'Alcance',options:[{label:'Interfaz',description:'Componentes y foco'},{label:'Completo',description:'Todas las familias'}],multiSelect:false,custom:true,secret:false}]}}
  ];
  for(const [cid,count,pauseReason] of [['qa-queue-wait',2,null],['qa-queue-paused',1,'manual']]){
    queues[cid]={pauseReason,entries:Array.from({length:count},(_,position)=>({
      id:cid+'-'+position,projectId:'p1',position,state:'pending',detail:null,messageId:null,createdAt:now,
      input:{request:{conversationId:cid,agent:'codex',model:'gpt-6-luna',effort:'high',text:'Encargo QA '+(position+1),attachments:[]},
        target:{accountId:'qa-codex',label:'QA simulada Codex'},attachments:[],captureError:null,effectiveEffort:'high'}
    }))};
  }
  const memoryTemplate={scope:'conversation',category:'note',content:'',priority:0,author:'user',origin:'manual',sourceAgent:null,sourceModel:null,sourceMessages:[],anchorSeq:0,revision:1,archived:false,createdAt:now,updatedAt:now};
  const memories=[{...memoryTemplate,id:'qa-memory',conversationId:'qa-context',category:'goal',content:'Revisar la interfaz ficticia',priority:2}];
  let memorySeq=1;
  const findConv=id=>{const c=conversations.find(c=>c.id===id); if(!c)throw new Error('QA conversación inexistente: '+id); return c;};
  const findMemory=id=>{const m=memories.find(m=>m.id===id);if(!m)throw new Error('QA memoria inexistente');return m;};
  const interaction=id=>{const i=interactions.find(i=>i.id===id);if(!i)throw new Error('QA interacción inexistente');return i;};
  const list=cid=>interactions.filter(i=>i.conversationId===cid);
  const entries=[{name:'src',path:'src',directory:true},{name:'math.js',path:'math.js',directory:false},{name:'README.md',path:'README.md',directory:false}];
  const preview=new Map();
  const lp=space=>preview.get(space)??{space,alive:false,detached:false,notices:[],counts:{errors:0,warnings:0,failed:0}};
  const savePreview=(space,patch)=>{const s={...lp(space),...patch};preview.set(space,s);return clone(s);};
  // Recorridos F7 (0052, 0073, 0074): registro acotado de llamadas y retenciones controladas por el
  // auditor para reproducir respuestas tardías. Solo datos sintéticos; nada sale del proceso.
  const calls=[];
  const holds=new Map();
  const record=(cmd,a)=>{if(calls.length<200)calls.push({cmd,args:clone(a),at:Date.now()});};
  const held=(key,value)=>{const h=holds.get(key);return h?new Promise(resolve=>h.push(()=>resolve(value))):value;};
  const hold=key=>{if(holds.has(key))throw new Error('QA retención duplicada: '+key);holds.set(key,[]);};
  const release=key=>{const h=holds.get(key);if(!h)throw new Error('QA retención inexistente: '+key);holds.delete(key);h.forEach(f=>f());return h.length;};
  const waiting=key=>holds.get(key)?.length??0;
  const accountCatalog={source:'QA cuenta B',models:[{id:'gpt-qa-cuenta-b',label:'GPT-QA cuenta B',description:'Modelo exclusivo de la cuenta B',efforts:['low','high'],defaultEffort:'low',isDefault:true,inputModalities:['text']}]};
  return {interactions,memories,calls,hold,release,waiting,handle(cmd,a,catalogs,projects) {
    if(['create_conversation','agent_models','edit_queued_message'].includes(cmd))record(cmd,a);
    if(writes.includes(cmd)){writeConversation(conversations,cmd,a);return {handled:true};}
    let result;
    switch(cmd){
      case 'agent_models':{
        if(!['claude','codex'].includes(a.agent))throw new Error('QA agente inválido');
        const account=a.accountSelection?.accountId??null;
        const catalog=clone(a.agent==='codex'&&account==='qa-codex-b'?accountCatalog:catalogs[a.agent]);
        return {handled:true,result:held('agent_models:'+(account??'default'),catalog)};
      }
      case 'edit_queued_message':{
        const r=a.request;const q=queues[r?.conversationId];
        const entry=q?.entries.find(e=>e.id===a.id);
        if(!entry)return {handled:false};
        if(typeof r.text!=='string')throw new Error('QA encargo inválido');
        entry.input.request={...entry.input.request,...clone(r)};
        if(a.replaceTarget)entry.input.target=a.accountId?{accountId:a.accountId,label:a.accountId==='qa-codex-b'?'QA simulada Codex B':'QA simulada Codex'}:{accountId:null,label:'Cuenta predeterminada'};
        const view={entries:q.entries.map((e,position)=>({...clone(e),position})),pauseReason:q.pauseReason,reviewMessageId:null};
        return {handled:true,result:held('edit_queued_message',view)};
      }
      case 'pending_interactions': result=conversations.map(c=>({conversationId:c.id,count:list(c.id).filter(i=>i.status==='pending').length})).filter(x=>x.count);break;
      case 'queue_overview': result=conversations.flatMap(c=>{
        const q=queues[c.id];if(!q)return [];
        const pending=q.entries.filter(e=>['pending','blocked','review'].includes(e.state)).length;
        return pending?[{conversationId:c.id,pending,pauseReason:q.pauseReason}]:[];
      });break;
      case 'distribution_info':result={version:'1.0.12',platform:'QA browser mock',reportingEnabled:false,updaterEnabled:false};break;
      case 'check_update':result=null;break;
      case 'download_update':case 'install_update':case 'submit_report':throw new Error('Distribución deshabilitada en QA');
      case 'list_interactions':result=clone(list(a.conversationId));break;
      case 'answer_question':case 'dismiss_question':{const i=interaction(a.interactionId);if(i.kind!=='question'||i.status!=='pending')throw new Error('QA pregunta no disponible');i.status=cmd==='answer_question'?'answered':'dismissed';i.response=cmd==='answer_question'?{answers:clone(a.answers)}:null;i.resolvedAt=Date.now();emit('run-event',{type:'interaction',conversationId:i.conversationId,interaction:clone(i)});break;}
      case 'decide_plan':{const i=interaction(a.interactionId);const status=({approve:'approved',changes:'changes_requested',reject:'rejected'})[a.action];if(!status||i.kind!=='plan'||i.status!=='pending')throw new Error('QA acción inválida');i.status=status;i.response={action:a.action,feedback:a.feedback};i.resolvedAt=Date.now();emit('run-event',{type:'interaction',conversationId:i.conversationId,interaction:clone(i)});result=a.request?{mode:'started',started:startRun(a.request)}:{mode:'resolved'};break;}
      case 'agent_capabilities':result={agent:a.agent,checkedAt:now,stale:false,error:null,source:'QA',installation:{agent:a.agent,path:'C:/QA/mock-'+a.agent+'.exe',available:true,auth:{state:'signedIn'}},models:catalogs[a.agent].models,capabilities:[],commands:a.agent==='claude'?[{name:'help',description:'Comando ficticio',builtin:true}]:[]};break;
      case 'rename_project':{const p=projects.find(p=>p.id===a.id);if(!p)throw new Error('QA proyecto inexistente');p.name=a.name;break;}
      case 'set_conversation_pinned':case 'set_conversation_archived':{const c=findConv(a.id);if(cmd.endsWith('pinned'))c.pinnedAt=a.pinned?Date.now():null;else c.archivedAt=a.archived?Date.now():null;result=clone(c);break;}
      case 'search_conversations':result=conversations.flatMap(c=>[...(c.id==='c1'?messages:[]),...(extra[c.id]??[])].filter(m=>m.content.toLowerCase().includes(String(a.query).toLowerCase())).map(m=>({conversationId:c.id,messageId:m.id,title:c.title,project:'Demo',snippet:m.content.slice(0,160)})));break;
      case 'workspace_list':result={entries:a.path==='src'?[{name:'example.ts',path:'src/example.ts',directory:false}]:a.path?[]:entries,limited:false};break;
      case 'workspace_catalog':result={entries:[...entries,{name:'example.ts',path:'src/example.ts',directory:false}],limited:false};break;
      case 'workspace_git_status':result={repository:true,branch:'qa/visual',initial:false,limited:false,entries:[{path:'math.js',index:' ',worktree:'M'}]};break;
      case 'workspace_git_diff':result={diff:DIFF,limited:false};break;
      case 'workspace_read':{const path=String(a.path).replaceAll('\\','/');const name=path.split('/').pop();const content=name==='README.md'?'# Proyecto QA\nDocumento sintético.':name==='example.ts'?'export const qa = true;':name==='math.js'?'export function suma(a,b) { return a+b; }':null;result=content===null?null:{path:P+'/'+path,relative:path,revision:a.revision??null,size:content.length,truncated:false,binary:false,content};break;}
      case 'memory_list':result=clone(memories.filter(m=>m.conversationId===a.conversationId&&(a.includeArchived||!m.archived)));break;
      case 'memory_save':{const input=a.input;findConv(input.conversationId);const m=input.id?findMemory(input.id):{...memoryTemplate,id:'qa-memory-'+(++memorySeq),conversationId:input.conversationId,createdAt:Date.now(),revision:0};Object.assign(m,{...input,id:m.id,updatedAt:Date.now(),revision:m.revision+1});if(!input.id)memories.push(m);result=clone(m);break;}
      case 'goal_set':{findConv(a.conversationId);let m=memories.find(m=>m.conversationId===a.conversationId&&m.category==='goal'&&!m.archived);if(!m){m={...memoryTemplate,id:'qa-memory-'+(++memorySeq),conversationId:a.conversationId,category:'goal',priority:2,revision:0};memories.push(m);}m.content=a.content;m.updatedAt=Date.now();m.revision++;result=clone(m);break;}
      case 'memory_archive':{const m=findMemory(a.id);m.archived=a.archived;m.updatedAt=Date.now();result=clone(m);break;}
      case 'memory_delete':{const m=findMemory(a.id);memories.splice(memories.indexOf(m),1);break;}
      case 'set_context_prefs':{const c=findConv(a.conversationId);c.contextPrefs={...c.contextPrefs,...clone(a.prefs)};result=clone(c.contextPrefs);break;}
      case 'context_status':{const c=findConv(a.conversationId);result={conversationId:c.id,agent:a.agent,native:{hasSession:false,otherAccount:false,model:null,contextTokens:null,contextWindow:null,percent:null,source:'none',updatedAt:null,compaction:null,uncertain:false},activeCompaction:null,shared:{prefs:{mode:'auto',memories:[],messages:[],...c.contextPrefs},override:!!c.contextPrefs,memories:memories.filter(m=>m.conversationId===c.id&&!m.archived).length,pinned:0,instructions:0,byCategory:{},next:{mode:'shared',messages:2},block:a.includeBlock?'Contexto QA ficticio':null}};break;}
      case 'live_preview_state':result=clone(lp(a.space));break;
      case 'live_preview_server':result=null;break;
      case 'live_preview_port_open':result=false;break;
      case 'live_preview_console':result=[{seq:1,level:'warn',origin:'console',text:'Aviso QA simulado',source:null,line:null,column:null,stack:null,time:now}];break;
      case 'live_preview_network':result=[{seq:1,url:'http://127.0.0.1:14733/qa-demo',method:'GET',kind:'document',status:404,statusText:'QA',mime:'text/html',durationMs:10,failed:true,error:'QA error simulado',done:true}];break;
      case 'live_preview_open':{const u=new URL(a.url);if(!['127.0.0.1','localhost'].includes(u.hostname)||!['http:','https:'].includes(u.protocol))throw new Error('QA URL no local');result=savePreview(a.space,{alive:false,nav:{url:a.url,title:'QA · sin WebView nativa',canGoBack:false,canGoForward:false,loading:false,error:'QA: WebView nativa no disponible'},counts:{errors:1,warnings:1,failed:1}});break;}
      case 'live_preview_bounds':break; // no hay superficie nativa que mover
      case 'live_preview_close':preview.delete(a.space);break;
      case 'notify_native':result=false;break;
      case 'backup_pick_restore':result={createdAt:now,appVersion:'1.0.11',projects:3,conversations:6,messages:20,backgrounds:0};break;
      default:return {handled:false};
    }
    return {handled:true,result};
  }};
}
