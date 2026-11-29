export const marker = 'DUOVRA_STAGE_C_BROWSER_ONLY';
const replaceOnce = (text,before,after) => {
  if(text.split(before).length!==2) throw new Error('QA fixture no coincide: '+before);
  return text.replace(before,()=>after);
};
export function overlay(source,projects,audit=false) {
  let out=source.replace(/\r\n/g,'\n');
  out=replaceOnce(out,'const conversations: Array<',
    'for (let n=4;n<='+projects+';n++) projects.push({...projects[0],id:"qa-p"+n,name:"QA proyecto "+n+" — nombre sintético extenso",path:P+"/QA-"+n});\nconst conversations: Array<');
  out=replaceOnce(out,'export function install(native = false) {',[
    'export function install(native = false) {',
    '  if(native || location.origin !== "http://127.0.0.1:14733" || QS.has("persistencia") || QS.has("update") || QS.has("lp")) throw new Error("QA requiere navegador no nativo, origen aislado y mock local");',
    '  const qaState = {marker:"'+marker+'",native:false,transport:"memory-only",bootstraps:0,histories:[] as string[],unsupported:[] as string[],writes:0};',
    '  const stageQa = createScenarios({conversations,messages,extra,conv,now,P,DIFF,visualResponse,widgets:examples,fence,emit:emitFixture,startRun,queues});',
    '  const qaReject = (cmd:string) => { if(qaState.unsupported.length<200)qaState.unsupported.push(cmd);throw new Error("QA fixture no implementado: "+cmd); };',
    '  Object.defineProperty(window,"__DUOVRA_STAGE_C__", {value:qaState,configurable:false});',
    '  const qaBaseProjects=projects.slice(0,3);',
    '  Object.defineProperty(window,"__DUOVRA_STAGE_C_PROJECTS__", {value:(n:number)=>{nextProjectCount(projects.length,n,'+audit+');projects.splice(0,projects.length,...qaBaseProjects);for(let i=4;i<=n;i++)projects.push({...projects[0],id:"qa-p"+i,name:"QA proyecto "+i+" — nombre sintético extenso",path:P+"/QA-"+i});useStore.setState({projects:projects.map(p=>({...p}))});},configurable:false});',
    '  Object.defineProperty(window,"__DUOVRA_STAGE_C_READY__", {value:(id:string)=>scenarioReady({store:useStore.getState(),fixture:qaState,expected:id,intro:!!document.querySelector(".studio-intro"),main:!!document.querySelector("#workspace-main")?.getClientRects().length,composer:!!document.querySelector(".composer-input")?.getClientRects().length,title:!!document.querySelector("#conversation-title")}),configurable:false});'
    ,'  Object.defineProperty(window,"__DUOVRA_STAGE_C_INTEGRITY__", {value:(id:string)=>fixtureIntegrity({store:useStore.getState(),fixture:qaState,expected:id}),configurable:false});'
    ,'  (qaState as any).calls=stageQa.calls;'
    ,'  Object.defineProperty(window,"__DUOVRA_STAGE_C_SPACE__", {value:()=>{const s=useStore.getState();const c=s.conversations.find(c=>c.id===s.activeConversationId);return {activeProjectId:s.activeProjectId,activeWorktreeId:s.activeWorktreeId??null,activeConversationId:s.activeConversationId,conversationWorktreeId:c?(c.worktreeId??null):undefined,conversationStarted:c?.started??null};},configurable:false});'
    ,'  Object.defineProperty(window,"__DUOVRA_STAGE_C_HOLD__", {value:(key:string)=>stageQa.hold(key),configurable:false});'
    ,'  Object.defineProperty(window,"__DUOVRA_STAGE_C_RELEASE__", {value:(key:string)=>stageQa.release(key),configurable:false});'
    ,'  Object.defineProperty(window,"__DUOVRA_STAGE_C_WAITING__", {value:(key:string)=>stageQa.waiting(key),configurable:false});'
  ].join('\n'));
  out=replaceOnce(out,"mockIPC((cmd, args) => cmd === 'plugin:dialog|open'\n      ? (args as { options?: { directory?: boolean } })?.options?.directory ? 'C:\\\\Users\\\\Demo\\\\Proyectos\\\\Proyecto QA' : fixtures\n      : null, { shouldMockEvents: true });",[
    'mockIPC((cmd,args) => {',
    '  if(cmd==="plugin:dialog|open") return (args as any)?.options?.directory ? "C:/QA/Proyecto ficticio" : fixtures;',
    '  if(["plugin:window|is_maximized","plugin:window|is_minimized"].includes(cmd)) return false;',
    '  if(["plugin:window|is_focused","plugin:window|is_visible"].includes(cmd)) return true;',
    '  return qaReject(cmd);',
    '}, { shouldMockEvents: true });'
  ].join('\n'));
  out=replaceOnce(out,'const a = (args ?? {}) as Record<string, unknown>;',[
    'const a = (args ?? {}) as Record<string, unknown>;',
    '      const handled = stageQa.handle(cmd,a,{claude:claudeRaw,codex:codexCatalog},projects);',
    '      if(handled.handled){if(cmd.startsWith("set_"))qaState.writes++;return handled.result;}'
  ].join('\n'));
  out=replaceOnce(out,"case 'bootstrap':","case 'bootstrap':\n          qaState.bootstraps++;");
  out=replaceOnce(out,"case 'list_messages':","case 'list_messages':\n          if(!qaState.histories.includes(String(a.conversationId)))qaState.histories.push(String(a.conversationId));");
  out=replaceOnce(out,"appVersion: '0.1.0-dev',","appVersion: '1.0.12', qaMode: 'fixture',");
  out=replaceOnce(out,"accounts: [],","accounts: [{id:'qa-claude',agent:'claude',label:'QA simulada Claude',configDir:'C:/QA/claude-config',createdAt:now},{id:'qa-codex',agent:'codex',label:'QA simulada Codex',configDir:'C:/QA/codex-home',createdAt:now},{id:'qa-codex-b',agent:'codex',label:'QA simulada Codex B',configDir:'C:/QA/codex-home-b',createdAt:now}],");
  out=replaceOnce(out,"settings: { ...settings, 'ui.lastProjectId':","settings: { ...settings, 'accounts.active.claude':'qa-claude', 'accounts.active.codex':'qa-codex', 'ui.lastProjectId':");
  out=replaceOnce(out,"projectId: String(a.projectId), started: false","projectId: String(a.projectId), worktreeId:a.worktreeId ?? null, started: false");
  out=replaceOnce(out,'default:\n          return null;','default:\n          return qaReject(cmd);');
  return [
    'import {createScenarios} from "/scripts/qa/visual-stage-c/fixture-state.mjs";',
    'import {scenarioReady,fixtureIntegrity} from "/scripts/qa/visual-stage-c/capture.mjs";',
    'import {nextProjectCount} from "/scripts/qa/visual-stage-c/progression.mjs";',
    'import {useStore} from "../state/store";',
    'import {visualResponse} from "/scripts/qa/visual-previews-content.mjs";',
    'import {examples,fence} from "/scripts/qa/interactive-views-content.mjs";',
    out
  ].join('\n');
}
