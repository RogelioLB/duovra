import assert from 'node:assert/strict';

export function assertProviderRun(rows, expected) {
  const {marker,agent,account,sandbox,approval,status='completed'}=expected;
  assert(typeof marker==='string'&&marker.length>=32,'QA: marcador insuficiente');
  const starts=rows.filter(r=>r.type==='start'&&typeof r.prompt==='string'&&r.prompt.split(/\s+/).includes(marker));
  assert.equal(starts.length,1,'QA: inicio no inequívoco');
  const start=starts[0];
  assert.equal(start.agent,agent);
  assert.equal(start.account,account);
  assert(start.threadId&&start.turnId,'QA: identidad del turno ausente');
  // Duovra fija la política en thread/start y turn/start solo la repite cuando cambia: se acepta de
  // cualquiera de los dos, pero debe existir y coincidir. El modo de hilo read-only/workspace-write no
  // concede red en Codex; danger-full-access nunca se acepta como sustituto de otra política.
  const thread=rows.filter(r=>r.type==='thread'&&r.threadId===start.threadId);
  assert(thread.length<=1,'QA: hilo duplicado');
  const modes={'read-only':'readOnly','workspace-write':'workspaceWrite','danger-full-access':'dangerFullAccess'};
  const policy=start.sandboxPolicy??(thread[0]&&modes[thread[0].sandbox]?{type:modes[thread[0].sandbox],networkAccess:thread[0].sandbox==='danger-full-access'?undefined:false}:undefined);
  assert.equal(policy?.type,sandbox,'QA: política de sandbox no transmitida');
  if(['readOnly','workspaceWrite'].includes(sandbox)) assert.equal(policy.networkAccess,false,'QA: red no denegada explícitamente');
  assert.equal(start.approvalPolicy??thread[0]?.approvalPolicy,approval,'QA: política de aprobación no transmitida');
  const related=rows.filter(r=>r.turnId===start.turnId);
  assert.equal(related.filter(r=>r.type==='start').length,1,'QA: inicio contradictorio del mismo turno');
  for(const row of related){
    assert.equal(row.agent,agent);
    assert.equal(row.account,account);
    assert.equal(row.threadId,start.threadId);
  }
  const terminals=related.filter(r=>r.type==='terminal');
  assert.equal(terminals.length,1,'QA: terminal ausente o duplicado');
  assert.equal(terminals[0].status,status);
  assert.equal(terminals[0].tag,start.tag);
  assert(rows.indexOf(terminals[0])>rows.indexOf(start),'QA: terminal obsoleto');
  const cancels=related.filter(r=>r.type==='cancel');
  assert.equal(cancels.length,status==='interrupted'?1:0);
  for(const cancel of cancels){
    assert.equal(cancel.tag,start.tag);
    assert(rows.indexOf(cancel)>rows.indexOf(start)&&rows.indexOf(cancel)<rows.indexOf(terminals[0]));
  }
  return {threadId:start.threadId,turnId:start.turnId,agent,account,status};
}
