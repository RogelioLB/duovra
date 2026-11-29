import assert from 'node:assert/strict';

// Fail closed: the supervisor must provide an authoritative job accounting sample.
export function assertJobReleased(sample) {
  assert(sample && sample.querySucceeded === true, 'QA: contabilidad de procesos no acreditada');
  assert.equal(sample.activeProcesses, 0, 'QA: procesos propios todavía activos');
  assert.equal(sample.terminationSucceeded, true, 'QA: terminación del Job Object no acreditada');
  return true;
}

export function finalStatus(status, cleanup) {
  return cleanup.every(entry=>entry.ok===true) ? status : 'cleanup-failed';
}

export function assertSupervisedRelease(sample, pid) {
  assertJobReleased(sample);
  assert(sample.assigned===true && !sample.error && Number.isInteger(pid) && pid>0 && sample.rootPid===pid,
    'QA: identidad/supervisión no acreditada');
  assert(Number.isInteger(sample.totalProcesses)&&sample.totalProcesses>=1,'QA: contabilidad vacía');
  return true;
}

export function reconcileSessionRelease(result, sample, cleanupScratch) {
  const provisional = result.provisionalStatus ?? result.status;
  result.cleanup ??= [];
  try {
    assertSupervisedRelease(sample, result.supervisedPid);
    if (provisional === 'blocked-resource-before-start') {
      assert.equal(sample.childExitCode, 2, 'QA: salida preventiva no acreditada');
      assert.equal(sample.totalProcesses, 1, 'QA: se iniciaron procesos antes de la parada preventiva');
    }
    result.cleanup.push({name:'job-object',ok:true,accounting:sample});
  } catch(error) {
    result.cleanup.push({name:'job-object',ok:false,error:String(error),accounting:sample});
    result.status = 'cleanup-failed';
    return;
  }
  try {
    cleanupScratch();
    result.cleanup.push({name:'session-scratch',ok:true});
  } catch(error) {
    result.cleanup.push({name:'session-scratch',ok:false,error:String(error)});
  }
  result.status = finalStatus(provisional,result.cleanup);
}
