// Recorrido secuencial y acotado. La captura demuestra representación; no certifica corrección.
import assert from 'node:assert/strict';
import {assertOwnedPage,assertInteractiveFixture,assertActivityRows} from './isolation.mjs';
export async function auditSession({page,result,persist,ensureResources,captureScene,context,origin}) {
 if(!result.isolation?.externalBlocked)throw new Error('QA sin acreditación obligatoria');
 assertOwnedPage(context,page,origin);
 const observations=result.scenarios;
 const beforeInteraction=async()=>{ensureResources();await assertInteractiveFixture(context,page,current,origin);ensureResources();};
 const step=async(name,fn)=>{
  await beforeInteraction();
  const entry={name,startedAt:new Date().toISOString(),status:'running'};observations.push(entry);persist();
  try{entry.evidence=await fn();ensureResources();entry.status='observed';}
  catch(e){if(['QA_RESOURCE_STOP','QA_ISOLATION_FAILURE'].includes(e?.code)){entry.status=e.code==='QA_ISOLATION_FAILURE'?'interrupted-isolation':'interrupted-resource';entry.error=String(e);persist();throw e;}entry.status='incomplete';entry.error=String(e);}
  entry.endedAt=new Date().toISOString();persist();
  assertOwnedPage(context,page,origin);
 };
 const wait=loc=>loc.waitFor({state:'visible',timeout:6000});
 const click=async loc=>{await wait(loc);await beforeInteraction();await loc.click({timeout:4000});};
 const press=async key=>{await beforeInteraction();await page.keyboard.press(key);};
 const viewport=async size=>{await beforeInteraction();await page.setViewportSize(size);};
 const projectCount=async count=>{await beforeInteraction();await page.evaluate(n=>window.__DUOVRA_STAGE_C_PROJECTS__(n),count);};
 const state=()=>page.evaluate(()=>window.__DUOVRA_STAGE_C__??null);
 const rects=()=>page.evaluate(()=>{
  const box=e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,right:r.right,bottom:r.bottom,scrollHeight:e.scrollHeight,clientHeight:e.clientHeight};};
  const selectors=['.sidebar','.title-capsule','.composer','.chat-scroll','#workbench','.popover[data-state="open"]'];
  return {viewport:[innerWidth,innerHeight],lang:document.documentElement.lang,focus:document.activeElement?.outerHTML.slice(0,400),boxes:Object.fromEntries(selectors.flatMap(s=>{const e=document.querySelector(s);return e?[[s,box(e)]]:[];}))};
 });
 let current='c3';
 async function select(id,title){
  const row=page.locator('.tree-conv').filter({hasText:title}).first();
  await click(row);
  await page.waitForFunction(id=>window.__DUOVRA_STAGE_C_READY__?.(id)===true,id,{timeout:6000});
  current=id;
 }
 const escape=()=>press('Escape');
 const capture=(name)=>captureScene(current,name);
 const openSettings=async()=>{await click(page.locator('.sidebar').getByRole('button',{name:/^(Ajustes|Settings)$/}).first());await wait(page.locator('.settings-dialog[open]'));};
 const closeSettings=async()=>{await click(page.locator('.settings-close'));await page.locator('.settings-dialog').waitFor({state:'detached',timeout:6000});};
 await step('Compositor: expansión, adjuntos y escritura sintética',async()=>{
  const input=page.locator('.composer-input');await wait(input);
  const before=await input.boundingBox();
  const s0=await state();
  await beforeInteraction();await input.fill('Borrador QA sintético\nSegunda línea\nTercera línea\nCuarta línea\nQuinta línea');
  await page.waitForFunction(n=>window.__DUOVRA_STAGE_C__?.writes>n,s0.writes,{timeout:3000});
  await click(page.locator('.composer-attach'));
  await capture('composer-expanded');
  return {before,after:await input.boundingBox(),writes:(await state()).writes-s0.writes,geometry:await rects()};
 });
 await step('Menús del compositor, Escape y foco',async()=>{
  const traces=[];
  for(const selector of ['.agent-btn','.model-btn','.effort-btn','.perm-btn','.mode-btn','.fast-btn']){
   ensureResources();const button=page.locator(selector).first();
   if(!await button.isVisible()){traces.push({selector,visible:false});continue;}
   // Un control deshabilitado (p. ej. modo rápido con un modelo que no lo admite) debe explicarlo y no abrir menú.
   if(await button.isDisabled()){traces.push({selector,disabled:true,reason:await button.getAttribute('aria-label')});assert(await button.getAttribute('aria-label'),'control deshabilitado sin explicación');continue;}
   await click(button);
   const menu=page.locator('.composer-popup[data-state="open"]').first();
   await wait(menu);
   const opened=await menu.evaluate(e=>({rect:e.getBoundingClientRect().toJSON(),duration:getComputedStyle(e).transitionDuration,animation:getComputedStyle(e).animationDuration}));
   await escape();
   const closed=await page.evaluate(sel=>({expanded:document.querySelector(sel)?.getAttribute('aria-expanded'),focus:document.activeElement?.className,exiting:[...document.querySelectorAll('.composer-popup[data-state="closed"]')].map(e=>({pointer:getComputedStyle(e).pointerEvents,inert:e.inert}))}),selector);
   traces.push({selector,opened,closed});
  }
  return traces;
 });
 await step('Barra lateral, barra superior y menú de proyectos (0049)',async()=>{
  const button=page.locator('.titlebar-leading button').first();await click(button);await click(button);
  const results=[];
  for(const [n,w,h] of [[20,760,520],[30,1366,768],[60,1920,1080]]){
   ensureResources();
   await projectCount(n);
   await viewport({width:w,height:h});
   await click(page.locator('.title-capsule'));
   const menu=page.locator('.popover[data-state="open"]').first();await wait(menu);
   const measurement=await menu.evaluate(e=>{const r=e.getBoundingClientRect();const last=[...e.querySelectorAll('[role="menuitem"],button')].at(-1);const b=last?.getBoundingClientRect();return {menu:r.toJSON(),scrollHeight:e.scrollHeight,clientHeight:e.clientHeight,overflowY:getComputedStyle(e).overflowY,last:b?.toJSON(),viewport:[innerWidth,innerHeight],items:e.querySelectorAll('[role="menuitem"],button').length};});
   await capture('projects-'+n);
   await escape();results.push({n,...measurement});
  }
  await projectCount(3);await viewport({width:1366,height:768});return results;
 });
 await step('Historial, Markdown, herramientas y contadores (0086)',async()=>{
  await select('c1','Añade una función resta');
  await capture('history-tools');
  const counters=await page.locator('.activity-count').evaluateAll(es=>es.map(e=>({text:e.textContent,rect:e.getBoundingClientRect().toJSON(),style:{background:getComputedStyle(e).backgroundColor,height:getComputedStyle(e).height,fontSize:getComputedStyle(e).fontSize},parent:e.parentElement?.className})));
  return {counters,geometry:await rects()};
 });
 await step('Activity Center y elementos pendientes',async()=>{
  await click(page.locator('[data-activity-center]').first());await wait(page.locator('.activity-center[data-state="open"]'));
  const list=page.locator('.activity-center[data-state="open"] .ac-row');
  for(const title of ['QA · Plan y decisiones','QA · Preguntas y opciones','QA · Cola en espera','QA · Cola pausada'])await wait(list.filter({hasText:title}));
  const rows=await list.evaluateAll(es=>es.map(e=>({title:e.querySelector('.ac-line strong')?.textContent,status:e.getAttribute('data-status'),text:e.innerText})));
  assertActivityRows(rows);await capture('activity-center');await escape();return {rows};
 });
 await step('Planes',async()=>{await select('qa-plan','QA · Plan y decisiones');await wait(page.locator('.ia-card[data-kind="plan"]').first());await capture('plan');return {cards:await page.locator('.ia-card[data-kind="plan"]').count()};});
 await step('Preguntas',async()=>{await select('qa-question','QA · Preguntas y opciones');await wait(page.locator('.ia-card[data-kind="question"]').first());await capture('question');return {cards:await page.locator('.ia-card[data-kind="question"]').count()};});
 await step('Context Engine y objetivo',async()=>{await select('qa-context','QA · Contexto, memoria y objetivo');await capture('context-goal');return {geometry:await rects(),limit:'captura de conversación; controles de memoria requieren recorrido adicional'};});
 await step('Workbench: Archivos, Cambios, Live Preview y overlay',async()=>{
  await select('c1','Añade una función resta');await click(page.locator('#workbench-toggle'));await wait(page.locator('#workbench[open]'));
  const panes=[];
  for(const title of [/Archivos|Files/,/Cambios|Changes/,/Live Preview/]){
   ensureResources();const tab=page.locator('#workbench').getByRole('tab',{name:title}).first();await click(tab);
   if(String(title).includes('Live Preview'))await wait(page.locator('.lp-root'));
   panes.push({title:String(title),geometry:await rects()});
  }
  await capture('workbench-preview-shell');await viewport({width:1024,height:600});
  await capture('workbench-overlay');await escape();await viewport({width:1366,height:768});return {panes,native:'no verificado'};
 });
 await step('Visualizaciones estáticas',async()=>{await select('qa-visual','QA · Mermaid, SVG y HTML');const previews=page.getByRole('button',{name:/^(Vista previa|Preview)$/});await wait(previews.first());const offered=await previews.count();await click(previews.last());await wait(page.locator('.visual-inline, .visual-canvas, .visual-viewer').first());await page.waitForTimeout(800);await capture('visualizations');return {offered,inline:await page.locator('.visual-inline').count(),canvas:await page.locator('.visual-canvas').count(),viewer:await page.locator('.visual-viewer').count(),notes:await page.locator('.visual-note').allInnerTexts()};});
 await step('Widgets, formularios, gráficos y tablas',async()=>{await select('qa-widgets','QA · Widgets, gráficos y formularios');await wait(page.locator('.widget-frame').first());await capture('widgets');return {widgets:await page.locator('.widget-frame').count()};});
 await step('Ajustes, accesibilidad e internacionalización (0043, 0053, 0077)',async()=>{
  await select('c1','Añade una función resta');await openSettings();
  const tabs=page.locator('.settings-nav-list [role="tab"]');const ids=await tabs.evaluateAll(es=>es.map(e=>({id:e.id,label:e.innerText})));
  const sections=[];
  for(const tab of ids){ensureResources();const el=page.locator('.settings-nav-list [role="tab"]').filter({hasText:tab.label}).first();await click(el);sections.push({label:tab.label,selected:await el.getAttribute('aria-selected')});}
  const appearance=page.locator('.settings-nav-list [role="tab"]').filter({hasText:/Apariencia|Appearance/}).first();await click(appearance);
  const group=page.locator('.settings-dialog [role="radiogroup"]').first();await wait(group);
  const radio=group.locator('[role="radio"]').first();await beforeInteraction();await radio.focus();
  const groupLabel=await group.getAttribute('aria-label'),groupLabelledBy=await group.getAttribute('aria-labelledby');
  const before=await page.evaluate(()=>document.activeElement?.outerHTML.slice(0,500));await press('ArrowRight');
  const after=await page.evaluate(()=>document.activeElement?.outerHTML.slice(0,500));await capture('settings-appearance');
  const english=page.locator('.settings-dialog').getByRole('radio',{name:/English|Inglés/i}).first();
  let switched=false;if(await english.isVisible()){await click(english);switched=true;await capture('settings-english');}
  await closeSettings();
  return {sections,groupLabel,groupLabelledBy,before,after,switched,composerLabel:await page.locator('.composer-input').getAttribute('aria-label'),nativeZoom:'not tested'};
 });
 await step('Ventanas estrechas y accesibilidad por teclado',async()=>{
  const rows=[];
  for(const [w,h] of [[839,600],[840,600],[1280,720]]){
   ensureResources();await viewport({width:w,height:h});
   await press('Tab');await press('Shift+Tab');
   rows.push(await rects());
  }
  await viewport({width:1366,height:768});return rows;
 });
 await step('Estados de error',async()=>{await select('qa-errors','QA · Markdown, tabla y errores');await capture('error-state');return {geometry:await rects()};});
 // Recorridos funcionales F7. Tras el paso de ajustes la interfaz puede estar en inglés: selectores bilingües.
 const calls=async cmd=>((await state())?.calls??[]).filter(c=>c.cmd===cmd);
 const evaluate=(fn,arg)=>page.evaluate(fn,arg);
 const settle=async()=>{
  await page.waitForFunction(()=>{const s=window.__DUOVRA_STAGE_C_SPACE__();return !!s.activeConversationId&&window.__DUOVRA_STAGE_C_READY__?.(s.activeConversationId)===true;},null,{timeout:6000});
  current=(await evaluate(()=>window.__DUOVRA_STAGE_C_SPACE__())).activeConversationId;
 };
 const openQueueEditor=async()=>{
  await select('qa-queue-wait','QA · Cola en espera');
  const head=page.locator('.execution-queue .queue-next');await wait(head);if(await head.getAttribute('aria-expanded')!=='true')await click(head);
  await click(page.locator('.queue-entry').first().locator('[data-action="edit"]'));
  const form=page.locator('form.queue-editor');await wait(form);return form;
 };
 const options=form=>form.locator('select').nth(1).locator('option').evaluateAll(es=>es.map(e=>e.value).filter(Boolean));
 await step('Editor de cola: catálogo de la cuenta de destino y respuesta tardía descartada (0073)',async()=>{
  const form=await openQueueEditor();
  const before=(await calls('agent_models')).length;
  await beforeInteraction();await evaluate(()=>window.__DUOVRA_STAGE_C_HOLD__('agent_models:qa-codex'));
  await click(form.locator('input[type="checkbox"]').first());
  await page.waitForFunction(()=>window.__DUOVRA_STAGE_C_WAITING__('agent_models:qa-codex')===1,null,{timeout:6000});
  const account=form.locator('select').nth(3);
  await beforeInteraction();await account.selectOption('qa-codex-b');
  await page.waitForFunction(()=>[...document.querySelectorAll('form.queue-editor select')][1]?.querySelector('option[value="gpt-qa-cuenta-b"]'),null,{timeout:6000});
  const withB=await options(form);
  await beforeInteraction();const released=await evaluate(()=>window.__DUOVRA_STAGE_C_RELEASE__('agent_models:qa-codex'));
  await page.waitForTimeout(600);
  const afterLate=await options(form);
  assert.ok(withB.includes('gpt-qa-cuenta-b')&&!withB.includes('gpt-6.1-sol'),'el editor no muestra el catálogo de la cuenta B: '+withB);
  assert.deepEqual(afterLate,withB,'la respuesta tardía de la cuenta A sustituyó el catálogo de B');
  await beforeInteraction();await account.selectOption('qa-codex');
  await page.waitForFunction(()=>[...document.querySelectorAll('form.queue-editor select')][1]?.querySelector('option[value="gpt-6.1-sol"]'),null,{timeout:6000});
  const backToA=await options(form);
  assert.ok(!backToA.includes('gpt-qa-cuenta-b'),'el catálogo de B persiste al volver a A');
  const requested=(await calls('agent_models')).slice(before).map(c=>({agent:c.args.agent,account:c.args.accountSelection?.accountId??null}));
  assert.ok(requested.some(r=>r.agent==='codex'&&r.account==='qa-codex-b'),'no se consultó la cuenta de destino');
  await capture('queue-editor-account-b');
  await click(form.locator('button[type="button"]').filter({hasText:/^(Cancelar edición|Cancel editing)$/}).first());
  await form.waitFor({state:'detached',timeout:6000});
  return {requested,released,withB,afterLate,backToA};
 });
 await step('Editor de cola: edición durante el guardado (0074)',async()=>{
  const form=await openQueueEditor();
  const text=form.locator('textarea');
  await beforeInteraction();await text.fill('Encargo QA editado v1');
  await beforeInteraction();await evaluate(()=>window.__DUOVRA_STAGE_C_HOLD__('edit_queued_message'));
  await click(form.locator('button[type="submit"]'));
  await page.waitForFunction(()=>window.__DUOVRA_STAGE_C_WAITING__('edit_queued_message')===1,null,{timeout:6000});
  await beforeInteraction();await text.fill('Encargo QA editado v2 durante el guardado');
  await beforeInteraction();await evaluate(()=>window.__DUOVRA_STAGE_C_RELEASE__('edit_queued_message'));
  const toast=page.getByText(/Se guardó el encargo; los cambios posteriores siguen sin guardar|later changes are still unsaved/i).first();
  await wait(toast);
  await page.waitForTimeout(300);
  const stillOpen=await form.isVisible(),kept=await text.inputValue();
  const saved=(await calls('edit_queued_message')).at(-1)?.args.request.text;
  assert.equal(stillOpen,true,'el editor se cerró y descartó la edición posterior');
  assert.equal(kept,'Encargo QA editado v2 durante el guardado');
  assert.equal(saved,'Encargo QA editado v1');
  await capture('queue-editor-saving-edit');
  await click(form.locator('button[type="submit"]'));
  await form.waitFor({state:'detached',timeout:6000});
  const final=(await calls('edit_queued_message')).at(-1)?.args.request.text;
  assert.equal(final,'Encargo QA editado v2 durante el guardado');
  return {stillOpen,kept,saved,final,toast:await toast.innerText().catch(()=>null)};
 });
 await step('Nueva conversación del proyecto con un worktree activo (0052)',async()=>{
  await click(page.locator('.tree-worktree').filter({hasText:'pagos'}).first());
  await page.waitForFunction(()=>window.__DUOVRA_STAGE_C_SPACE__().activeWorktreeId==='w1',null,{timeout:6000});
  await settle();
  const before=await evaluate(()=>window.__DUOVRA_STAGE_C_SPACE__());
  assert.equal(before.conversationWorktreeId,'w1');
  const created=(await calls('create_conversation')).length;
  const group=page.locator('.tree-group').filter({has:page.locator('.tree-project-name',{hasText:/^Demo$/})}).first();
  await click(group.locator('.tree-row').first().locator('.tree-actions'));
  await click(page.getByRole('menuitem',{name:/^(Nueva conversación|New conversation)$/}).first());
  await page.waitForFunction(()=>window.__DUOVRA_STAGE_C_SPACE__().activeWorktreeId===null,null,{timeout:6000});
  await settle();
  const after=await evaluate(()=>window.__DUOVRA_STAGE_C_SPACE__());
  const requests=(await calls('create_conversation')).slice(created).map(c=>c.args);
  assert.equal(after.activeProjectId,'p1');assert.equal(after.conversationWorktreeId,null);
  assert.ok(requests.every(r=>(r.worktreeId??null)===null),'se pidió crear la conversación en un worktree');
  await capture('project-new-conversation-root');
  return {before,after,requests,reused:requests.length===0};
 });
 result.fixture=await state();persist();
}
