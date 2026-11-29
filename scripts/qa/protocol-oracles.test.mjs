import assert from 'node:assert/strict';
import {test} from 'node:test';
import {RpcRejection,assertSteerContract,assertReviewContract,assertInterruptContract,assertClaudeManual,assertClaudeCancellation} from './protocol-oracles.mjs';
import {assertSteerDelivery} from './phase7-integration-helpers.mjs';

const end=(id,status='completed',threadId='thread')=>({params:{threadId,turn:{id,status}}});
test('steer requires explicit mismatch, correlated acknowledgement and terminal success',()=>{
 const good={wrong:new RpcRejection('turn/steer',{code:-32602,message:'expectedTurnId mismatch'}),ack:{turnId:'t'},turnId:'t',threadId:'thread',completion:end('t')};
 assert.doesNotThrow(()=>assertSteerContract(good));
 for(const change of [{wrong:null},{wrong:new RpcRejection('turn/steer',{code:-32603,message:'internal error'})},{ack:{turnId:'old'}},{completion:end('old')},{completion:end('t','failed')}])
  assert.throws(()=>assertSteerContract({...good,...change}));
});
test('review and interruption require matching events and terminal status',()=>{
 const item=(type,turnId='r')=>({method:'item/completed',params:{threadId:'thread',turnId,item:{type}}});
 const good={reply:{reviewThreadId:'thread',turn:{id:'r'}},threadId:'thread',completion:end('r'),events:[item('enteredReviewMode'),item('exitedReviewMode')]};
 assert.doesNotThrow(()=>assertReviewContract(good));
 assert.throws(()=>assertReviewContract({...good,events:[item('enteredReviewMode','old'),item('exitedReviewMode')]}));
 const interrupt={threadId:'thread',interruptedTurn:'a',interrupted:end('a','interrupted'),nextTurn:'b',nextDone:end('b')};
 assert.doesNotThrow(()=>assertInterruptContract(interrupt));
 assert.throws(()=>assertInterruptContract({...interrupt,interrupted:end('a')}));
 assert.throws(()=>assertInterruptContract({...interrupt,nextDone:end('b','completed','other')}));
});
test('Claude manual and cancellation cannot pass with missing evidence',()=>{
 const manual={exit:0,result:{isError:false}};
 assertClaudeManual(manual,['haiku']);
 assert.throws(()=>assertClaudeManual(manual,[]));
 assert.throws(()=>assertClaudeManual({...manual,result:{}},['haiku']));
 assert.throws(()=>assertClaudeManual(manual,['sonnet']));
 const log={exit:0,controls:[{tool:'AskUserQuestion',id:'q'}],interruptSent:true,interruptAcknowledged:true};
 const req=[{scenario:'ask-cancel'}];
 assertClaudeCancellation(log,req);
 for(const change of [{timeout:true},{controls:[]},{interruptAcknowledged:false}])
  assert.throws(()=>assertClaudeCancellation({...log,...change},req));
 assert.throws(()=>assertClaudeCancellation(log,[]));
 assert.throws(()=>assertClaudeCancellation(log,[{scenario:'ask-cancel',toolResult:{isError:false}}]));
});
test('integration steer excludes stale traffic, uncertainty and incorrect parent',()=>{
 const args={conversationId:'c',parentMessageId:'p',requestText:'unique-marker',from:1};
 const message={conversationId:'c',role:'user',content:args.requestText,contextNote:{steer:'accepted',parentMessageId:'p'}};
 const wire={api:'responses',last:args.requestText};
 assertSteerDelivery([message],[wire,wire],args);
 assert.throws(()=>assertSteerDelivery([message],[wire],args));
 assert.throws(()=>assertSteerDelivery([message,message],[wire,wire],args));
 assert.throws(()=>assertSteerDelivery([{...message,contextNote:{steer:'uncertain',parentMessageId:'p'}}],[wire,wire],args));
 assert.throws(()=>assertSteerDelivery([{...message,contextNote:{steer:'accepted',parentMessageId:'old'}}],[wire,wire],args));
});
