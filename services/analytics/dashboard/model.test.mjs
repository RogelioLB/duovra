import test from 'node:test';
import assert from 'node:assert/strict';
import {rangeFor,hourlyRange,previousRange,validateRange,normalizeStats,metricDisplayValue,categoryValues,countTotal,dailyPoints,chartState,statsUrl,utcDay,percentileRange,growth} from './model.mjs';
import {dictionaries} from './i18n.mjs';
import {parseRange,METRICS as serverMetrics} from '../contract.mjs';
import {METRICS as clientMetrics} from './model.mjs';
const range={from:'2026-11-26',to:'2026-11-28'};
const raw={range,versions:['1.0.12','1.0.12','<private>'],metrics:[
  {metric:'opens',key:'total',value:0},
  {metric:'startup_ms',key:'total',value:420,samples:3},
  {metric:'ram_mib',key:'backend',value:150,samples:2},
  {metric:'ram_mib',key:'webview',value:100,samples:0},
  {metric:'models',key:'claude_haiku',value:4},
  {metric:'models',key:'codex_gpt6',value:2},
  {metric:'models',key:'arbitrary private name',value:5}
],series:[
  {day:'2026-11-26',metric:'opens',key:'total',value:0},
  {day:'2026-11-28',metric:'opens',key:'total',value:0},
  {day:'2026-11-26',metric:'startup_ms',key:'total',value:300,samples:2},
  {day:'2026-11-28',metric:'startup_ms',key:'total',value:120,samples:1},
  {day:'2026-11-25',metric:'opens',key:'total',value:999}
],activeInstallations:0,githubDownloads:null,retention:{liveDays:82,earliestDay:'2026-09-08'}};
const data=normalizeStats(raw,range);
test('inclusive UTC date filters enforce retention maximum and calendar validity',()=>{
  assert.deepEqual(rangeFor(7,'2026-03-02'),{from:'2026-02-24',to:'2026-03-02'});
  assert.equal(validateRange('2026-03-02','2026-03-02','2026-03-02'),true);
  assert.equal(validateRange('2026-02-30','2026-03-02','2026-03-02'),false);
  assert.equal(validateRange('2025-12-02','2026-03-02','2026-03-02'),false);
  assert.equal(validateRange('2025-12-03','2026-03-02','2026-03-02'),true);
  assert.equal(validateRange('2026-03-02','2026-03-03','2026-03-02'),false);
  assert.equal(validateRange('2026-03-02','2026-03-01','2026-03-02'),false);
});
test('stats path is same origin and constrained to version and dates',()=>{
  const current=rangeFor(7,utcDay());
  assert.equal(new URL(statsUrl({...current,version:'1.0.12'}),'https://example.invalid').searchParams.get('version'),'1.0.12');
  assert.deepEqual(parseRange(new URL(statsUrl({...current,version:'all'}),'https://example.invalid')),{...current,version:'all'});
  assert.throws(()=>statsUrl({...current,version:'../private'}),RangeError);
});
test('zero is distinct from absent data and missing days remain gaps',()=>{
  assert.equal(metricDisplayValue(data,'opens'),0);
  assert.equal(metricDisplayValue(data,'messages'),null);
  assert.deepEqual(dailyPoints(data,'opens').map(p=>p.value),[0,null,0]);
  assert.equal(chartState(dailyPoints(data,'opens')),'zero');
  assert.equal(chartState(dailyPoints(data,'messages')),'unavailable');
  assert.equal(chartState([{value:null},{value:0}]),'insufficient');
  assert.equal(data.activeInstallations,0);
  assert.equal(data.githubDownloads,null);
});
test('sample-weighted means use the denominator, including daily values',()=>{
  assert.equal(metricDisplayValue(data,'startup_ms'),140);
  assert.deepEqual(dailyPoints(data,'startup_ms').map(p=>p.value),[150,null,120]);
  assert.equal(metricDisplayValue(data,'ram_mib','backend'),75);
  assert.equal(metricDisplayValue(data,'ram_mib','webview'),null);
});
test('only closed metric keys and semantic versions are accepted',()=>{
  assert.deepEqual(clientMetrics,serverMetrics);
  assert.deepEqual(data.versions,['1.0.12']);
  assert.equal(countTotal(data,'models'),6);
  assert.equal(categoryValues(data,'models').some(row=>row.key.includes('private')),false);
  assert.equal(data.earliestDay,'2026-09-08');
});
test('wrong-range response rejected and duplicates not double counted',()=>{
  assert.throws(()=>normalizeStats({...raw,range:{...range,to:'2026-11-27'}},range),TypeError);
  const duplicate=normalizeStats({...raw,metrics:[...raw.metrics,{metric:'opens',key:'total',value:7}]},range);
  assert.equal(metricDisplayValue(duplicate,'opens'),null);
});
test('ES and EN contain matching keys',()=>{
  assert.deepEqual(Object.keys(dictionaries.es).sort(),Object.keys(dictionaries.en).sort());
});
test('hourly range has 24 distinct UTC buckets across midnight',()=>{
  const req=hourlyRange(Date.parse('2026-11-28T03:14:00Z'));
  const bounds={...req,fromHour:4,toHour:3};
  const hourly=normalizeStats({...raw,range:bounds,series:[
    {day:'2026-11-27',hour:4,metric:'opens',key:'total',value:2},
    {day:'2026-11-28',hour:3,metric:'opens',key:'total',value:3},
    {day:'2026-11-27',hour:3,metric:'opens',key:'total',value:999}
  ]},req);
  const points=dailyPoints(hourly,'opens');
  assert.equal(points.length,24);
  assert.deepEqual(points[0],{day:'2026-11-27',hour:4,value:2});
  assert.deepEqual(points.at(-1),{day:'2026-11-28',hour:3,value:3});
  assert.equal(points[1].value,null);
  assert.throws(()=>normalizeStats({...raw,range:{...bounds,fromHour:3}},req),TypeError);
});
test('histogram quantiles are ranges only with sufficient valid samples',()=>{
  const normalized=normalizeStats({...raw,metrics:[{metric:'cpu_percent',key:'backend',value:300,samples:20,counts:[0,10,0,5,3,0,0,0,2]}]},range);
  const row=normalized.metrics[0];
  assert.deepEqual(percentileRange(row,'cpu_percent',.5),{lower:2,upper:5});
  assert.deepEqual(percentileRange(row,'cpu_percent',.95),{lower:91,upper:100});
  assert.equal(percentileRange({...row,samples:19},'cpu_percent',.5),null);
  const malformed=normalizeStats({...raw,metrics:[{metric:'cpu_percent',key:'backend',value:300,samples:20,counts:[0,9,0,5,3,0,0,0,2]}]},range);
  assert.equal(percentileRange(malformed.metrics[0],'cpu_percent',.95),null);
});
test('comparison never divides by zero or uses an uncovered period',()=>{
  assert.deepEqual(previousRange(range,'2026-09-08'),{from:'2026-11-23',to:'2026-11-25'});
  assert.equal(previousRange(range,'2026-11-24'),null);
  assert.equal(previousRange({...range,hours:24},'2026-09-08'),null);
  assert.deepEqual(previousRange({from:'2026-11-27',to:'2026-11-28',hours:24,fromHour:4,toHour:3},'2026-09-08'),{from:'2026-11-26',to:'2026-11-27',hours:24,offset:24,fromHour:4,toHour:3});
  assert.equal(growth(20,0),null);
  assert.equal(growth(null,20),null);
  assert.equal(growth(30,20),50);
});
test('active installations are distinct totals and bucket counts, not summed',()=>{
  const observed=normalizeStats({...raw,activeInstallations:3,activeSeries:[
    {day:'2026-11-26',value:2},{day:'2026-11-28',value:3}
  ]},range);
  assert.equal(observed.activeInstallations,3);
  assert.deepEqual(dailyPoints(observed,'activeInstallations').map(p=>p.value),[2,null,3]);
  const duplicate=normalizeStats({...raw,activeSeries:[
    {day:'2026-11-26',value:2},{day:'2026-11-26',value:3}
  ]},range);
  assert.equal(dailyPoints(duplicate,'activeInstallations')[0].value,null);
});
test('session duration is sample weighted while raw sum remains available',()=>{
  const observed=normalizeStats({...raw,metrics:[{metric:'session_seconds',key:'total',value:300,samples:2}]},range);
  assert.equal(metricDisplayValue(observed,'session_seconds'),150);
  assert.equal(observed.metrics[0].value,300);
});

