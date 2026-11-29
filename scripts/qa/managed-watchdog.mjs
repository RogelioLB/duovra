// Build: el monitor es la autoridad de presión combinada. El watchdog protege
// el suelo físico crítico y la pérdida de supervisión, sin abortar por una ráfaga.
export function watchdogReason({now,lastSample,freeMiB,lowSince}){
  if(!lastSample)return 'monitor-no-samples';
  if(now-lastSample>30000)return 'monitor-timeout';
  if(freeMiB<256)return 'critical-physical-memory';
  if(freeMiB<384&&lowSince!==null&&now-lowSince>=5000)return 'sustained-critical-physical-memory';
  return null;
}
export function advanceWatchdog(previous,{now,lastSample,freeMiB}){
  const lowSince=freeMiB<384?(previous?.lowSince??now):null;
  const snapshot={now,lastSample,freeMiB,lowSince};
  return {...snapshot,reason:watchdogReason(snapshot)};
}
