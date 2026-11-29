import {test} from 'node:test';
import assert from 'node:assert/strict';
import {watchdogReason as reason,advanceWatchdog} from './managed-watchdog.mjs';
const base={now:40000,lastSample:35000,freeMiB:800,lowSince:null};
test('missing monitor sample',()=>assert.equal(reason({...base,lastSample:0}),'monitor-no-samples'));
test('stale monitor',()=>assert.equal(reason({...base,lastSample:9999}),'monitor-timeout'));
test('critical floor',()=>assert.equal(reason({...base,freeMiB:255}),'critical-physical-memory'));
test('transient low memory',()=>assert.equal(reason({...base,freeMiB:350,lowSince:39000}),null));
test('sustained low memory',()=>assert.equal(reason({...base,freeMiB:350,lowSince:35000}),'sustained-critical-physical-memory'));
test('recovered memory',()=>assert.equal(reason({...base,lowSince:35000}),null));
test('second low-memory burst has a fresh five-second budget',()=>{
  let state=null;
  const sample=(now,freeMiB)=>state=advanceWatchdog(state,{now,lastSample:now,freeMiB});
  assert.equal(sample(1000,350).lowSince,1000);
  assert.equal(sample(5000,350).reason,null);
  assert.equal(sample(5500,800).lowSince,null);
  assert.equal(sample(7000,350).lowSince,7000);
  assert.equal(sample(11999,350).reason,null);
  assert.equal(sample(12000,350).reason,'sustained-critical-physical-memory');
});
test('monitor age between 15 and 30 seconds is tolerated',()=>{
  for(const age of [16000,29999,30000])assert.equal(reason({...base,lastSample:base.now-age}),null);
  assert.equal(reason({...base,lastSample:base.now-30001}),'monitor-timeout');
});
