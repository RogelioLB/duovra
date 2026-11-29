import assert from 'node:assert/strict';

export class RpcRejection extends Error {
  constructor(method, error) {
    super(method + ': ' + error?.message);
    this.method=method;
    this.rpcCode=error?.code;
    this.rpcMessage=error?.message;
  }
}

export function assertSteerContract({ wrong, ack, turnId, threadId, completion }) {
  assert(wrong instanceof RpcRejection && wrong.method==='turn/steer' && Number.isInteger(wrong.rpcCode) &&
    /expected.?turn|turn.*(?:mismatch|not found|does not match|invalid|unknown|different|active)/i.test(wrong.rpcMessage ?? ''), 'Steer incorrecto no rechazado explícitamente por RPC');
  assert(turnId && threadId, 'Identidad del turno ausente');
  assert.equal(ack?.turnId,turnId,'Acuse de otro turno');
  assert.equal(completion?.params?.threadId,threadId,'Cierre de otro hilo');
  assert.equal(completion?.params?.turn?.id,turnId,'Cierre de otro turno');
  assert.equal(completion?.params?.turn?.status,'completed','Turno no completado');
}

export function assertReviewContract({ reply, threadId, completion, events }) {
  assert(threadId && reply?.turn?.id,'Identidad de revisión ausente');
  assert.equal(reply.reviewThreadId,threadId,'Revisión no inline');
  assert.equal(completion?.params?.threadId,threadId);
  assert.equal(completion?.params?.turn?.id,reply.turn.id);
  assert.equal(completion?.params?.turn?.status,'completed');
  const items=events.filter(n=>n.method==='item/completed'&&n.params?.threadId===threadId&&n.params?.turnId===reply.turn.id).map(n=>n.params.item?.type);
  const entered=items.indexOf('enteredReviewMode');
  assert(entered>=0&&items.indexOf('exitedReviewMode')>entered,'Eventos de revisión correlacionados ausentes');
}

export function assertInterruptContract({ threadId, interruptedTurn, interrupted, nextTurn, nextDone }) {
  assert(threadId && interruptedTurn && nextTurn && interruptedTurn!==nextTurn,'Identidades de turnos no independientes');
  for(const [event,id,status] of [[interrupted,interruptedTurn,'interrupted'],[nextDone,nextTurn,'completed']]){
    assert.equal(event?.params?.threadId,threadId);
    assert.equal(event?.params?.turn?.id,id);
    assert.equal(event?.params?.turn?.status,status);
  }
}

export function assertClaudeManual(log, models) {
  assert(log && !log.timeout && log.exit===0 && log.result?.isError===false,'Claude manual no terminó correctamente');
  assert(models.length>0 && models.every(m=>typeof m==='string'&&m.includes('haiku')),'Peticiones Haiku ausentes o incorrectas');
}

export function assertClaudeCancellation(log, requests) {
  assert(log && !log.timeout && log.exit!==null && log.exit!==undefined,'Cancelación sin cierre acreditado');
  assert(log.controls.some(c=>c.tool==='AskUserQuestion'&&c.id),'Pregunta no observada');
  assert(log.interruptSent && log.interruptAcknowledged,'Interrupción sin acuse correlacionado');
  assert(requests.some(r=>r.scenario==='ask-cancel'),'Sin tráfico del escenario de cancelación');
  assert(!requests.some(r=>r.scenario==='ask-cancel'&&r.toolResult&&!r.toolResult.isError),'Respuesta de pregunta inventada');
}
