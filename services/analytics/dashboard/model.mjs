export const METRICS = Object.freeze({
  opens:['total'], new_installations:['total'],
  models:['claude_haiku','claude_sonnet','claude_opus','codex_gpt6','codex_gpt5','other'],
  messages:['total'], session_seconds:['total'],
  features:['chat','projects','context','activity','workbench','live_preview','settings','plans','questions','worktrees','backup','restore','export'],
  language:['es','en'], startup_ms:['total'], ram_mib:['backend','webview','agents'],
  cpu_percent:['backend','webview','agents'], unexpected_closes:['unclean'],
  errors:['storage','provider','network','internal'],
  failed_operations:['send','queue','backup','restore','worktree','preview','update','export','other']
});
export const DAY_MS=86400000;
export const HOUR_MS=3600000;
export const HISTOGRAM_EDGES=Object.freeze({startup_ms:[250,500,1000,2000,4000,8000,16000,32000],ram_mib:[32,64,128,256,512,1024,2048,4096],cpu_percent:[1,5,10,20,35,50,75,90]});
export const MAX_SAMPLE={startup_ms:600000,ram_mib:1048576,cpu_percent:100};
export const utcDay=(date=new Date())=>date.toISOString().slice(0,10);
export const offsetDay=(day,offset)=>utcDay(new Date(Date.parse(day+'T00:00:00Z')+offset*DAY_MS));
export const validDay=day=>typeof day==='string' && /^\d{4}-\d{2}-\d{2}$/.test(day) && Number.isFinite(Date.parse(day+'T00:00:00Z')) && utcDay(new Date(day+'T00:00:00Z'))===day;
export const validVersion=value=>typeof value==='string' && /^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(value);
export function rangeFor(days,today=utcDay()){
  return {from:offsetDay(today,1-days),to:today};
}
export function hourlyRange(now=Date.now()){
  return {from:utcDay(new Date(now-23*HOUR_MS)),to:utcDay(new Date(now)),hours:24};
}
export function previousRange(range,earliestDay){
  if(!earliestDay||range.from<earliestDay)return null;
  if(range.hours===24){
    if(!Number.isInteger(range.fromHour)||!Number.isInteger(range.toHour))return null;
    const from=offsetDay(range.from,-1),to=offsetDay(range.to,-1);
    return from>=earliestDay?{from,to,hours:24,offset:24,fromHour:range.fromHour,toHour:range.toHour}:null;
  }
  const length=(Date.parse(range.to)-Date.parse(range.from))/DAY_MS+1;
  const from=offsetDay(range.from,-length),to=offsetDay(range.from,-1);
  return from>=earliestDay?{from,to}:null;
}
export function validateRange(from,to,today=utcDay()){
  return validDay(from)&&validDay(to)&&from<=to&&to<=today&&from>=offsetDay(today,-89);
}
export function statsUrl({from,to,version,hours,offset}){
  if(!validateRange(from,to))throw new RangeError('Invalid UTC date range');
  if(version!=='all'&&!validVersion(version))throw new RangeError('Invalid version');
  const query=new URLSearchParams({from,to,version});
  if(hours===24)query.set('hours','24');
  if(hours===24&&offset===24)query.set('offset','24');
  return '/api/v1/stats?'+query;
}
const known=(metric,key)=>Object.hasOwn(METRICS,metric)&&METRICS[metric].includes(key);
const number=value=>typeof value==='number'&&Number.isFinite(value)&&value>=0?value:null;
function rows(input,range=null){
  if(!Array.isArray(input))return [];
  const values=new Map();
  for(const item of input){
    if(!item||!known(item.metric,item.key))continue;
    if(range&&(!validDay(item.day)||item.day<range.from||item.day>range.to))continue;
    const hourly=range?.hours===24;
    if(hourly&&(!Number.isInteger(item.hour)||item.hour<0||item.hour>23||item.day===range.from&&item.hour<range.fromHour||item.day===range.to&&item.hour>range.toHour))continue;
    const id=[range?item.day:'',hourly?item.hour:'',item.metric,item.key].join('|');
    // Duplicate rows are ambiguous; never silently double-count them.
    const value=values.has(id)?null:number(item.value);
    const samples=value===null?null:number(item.samples);
    const counts=Object.hasOwn(HISTOGRAM_EDGES,item.metric)&&Array.isArray(item.counts)&&item.counts.length===9&&item.counts.every(n=>Number.isSafeInteger(n)&&n>=0)&&item.counts.reduce((a,b)=>a+b,0)===samples?item.counts.slice():null;
    values.set(id,{...(range?{day:item.day}:{}),...(hourly?{hour:item.hour}:{}),metric:item.metric,key:item.key,value,samples,counts});
  }
  return [...values.values()];
}
export function normalizeStats(raw,requested){
  if(!raw||!Array.isArray(raw.metrics)||!Array.isArray(raw.series)||!raw.range||
    raw.range.from!==requested.from||raw.range.to!==requested.to)throw new TypeError('Invalid statistics response');
  const range={from:requested.from,to:requested.to};
  if(requested.hours===24){
    const {hours,fromHour,toHour}=raw.range;
    if(hours!==24||!Number.isInteger(fromHour)||!Number.isInteger(toHour)||fromHour<0||toHour<0||fromHour>23||toHour>23||(Date.parse(range.to)-Date.parse(range.from))/HOUR_MS+toHour-fromHour!==23)throw new TypeError('Invalid hourly range');
    if(requested.fromHour!==undefined&&(fromHour!==requested.fromHour||toHour!==requested.toHour))throw new TypeError('Changed hourly boundary');
    Object.assign(range,{hours,fromHour,toHour});
  }else if(raw.range.hours!==undefined)throw new TypeError('Unexpected hourly range');
  const active=new Map();
  for(const row of Array.isArray(raw.activeSeries)?raw.activeSeries:[]){
    if(!row||!validDay(row.day)||row.day<range.from||row.day>range.to)continue;
    if(range.hours===24&&(!Number.isInteger(row.hour)||row.hour<0||row.hour>23||row.day===range.from&&row.hour<range.fromHour||row.day===range.to&&row.hour>range.toHour))continue;
    const id=row.day+'|'+(range.hours===24?row.hour:'');
    active.set(id,{day:row.day,...(range.hours===24?{hour:row.hour}:{}),value:active.has(id)?null:number(row.value)});
  }
  return {
    range,
    versions:[...new Set(Array.isArray(raw.versions)?raw.versions.filter(validVersion):[])].sort().reverse(),
    metrics:rows(raw.metrics),series:rows(raw.series,range),
    activeInstallations:number(raw.activeInstallations),githubDownloads:number(raw.githubDownloads),
    activeSeries:[...active.values()],
    githubObservedAt:typeof raw.githubObservedAt==='string'&&Number.isFinite(Date.parse(raw.githubObservedAt))?new Date(raw.githubObservedAt).toISOString():null,
    earliestDay:validDay(raw.retention?.earliestDay)?raw.retention.earliestDay:null
  };
}
export function metricValue(data,metric,key='total'){
  return data.metrics.find(row=>row.metric===metric&&row.key===key)?.value??null;
}
export const isMean=metric=>['session_seconds','startup_ms','ram_mib','cpu_percent'].includes(metric);
export function displayValue(row,metric){
  if(!row||row.value===null)return null;
  if(!isMean(metric))return row.value;
  return Number.isInteger(row.samples)&&row.samples>0?row.value/row.samples:null;
}
export function metricDisplayValue(data,metric,key='total'){
  return displayValue(data.metrics.find(row=>row.metric===metric&&row.key===key),metric);
}
export function categoryValues(data,metric){
  return (METRICS[metric]||[]).map(key=>({key,value:metricDisplayValue(data,metric,key)}));
}
export function countTotal(data,metric){
  const values=categoryValues(data,metric).map(row=>row.value).filter(value=>value!==null);
  return values.length?values.reduce((a,b)=>a+b,0):null;
}
export function dailyPoints(data,metric,key='total'){
  const points=[];
  const source=metric==='activeInstallations'?(data.activeSeries??[]):data.series.filter(row=>row.metric===metric&&row.key===key);
  const value=row=>metric==='activeInstallations'?row.value:displayValue(row,metric);
  if(data.range.hours===24){
    const found=new Map(source.map(row=>[row.day+'|'+row.hour,value(row)]));
    const start=Date.parse(data.range.from+'T00:00:00Z')+data.range.fromHour*HOUR_MS;
    for(let i=0;i<24;i++){
      const date=new Date(start+i*HOUR_MS),day=utcDay(date),hour=date.getUTCHours();
      points.push({day,hour,value:found.get(day+'|'+hour)??null});
    }
    return points;
  }
  const found=new Map(source.map(row=>[row.day,value(row)]));
  for(let day=data.range.from;day<=data.range.to;day=offsetDay(day,1)){
    points.push({day,value:found.get(day)??null});
  }
  return points;
}
export function percentileRange(row,metric,p){
  if(!row||!row.counts||row.samples<20||!Number.isFinite(p)||p<=0||p>1)return null;
  const edges=HISTOGRAM_EDGES[metric];if(!edges)return null;
  const target=Math.ceil(row.samples*p);
  let n=0;
  for(let i=0;i<9;i++){
    n+=row.counts[i];
    if(n>=target)return {lower:i===0?0:edges[i-1]+1,upper:i===8?MAX_SAMPLE[metric]:edges[i]};
  }
  return null;
}
export function growth(current,previous){
  return Number.isFinite(current)&&Number.isFinite(previous)&&previous>0?(current-previous)/previous*100:null;
}
export function uncleanRate(data){
  const opens=metricValue(data,'opens'),closes=metricValue(data,'unexpected_closes','unclean');
  return opens!==null&&opens>0&&closes!==null?100*closes/opens:null;
}
export const chartState=points=>{
  const observed=points.filter(point=>point.value!==null);
  return observed.length===0?'unavailable':observed.length<2?'insufficient':observed.every(point=>point.value===0)?'zero':'available';
};

