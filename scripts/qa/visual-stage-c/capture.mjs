export function requestAllowed(url, origin) {
  try { return new URL(url).origin === origin && /^https?:\/\//.test(url); } catch { return false; }
}
export function fixtureIntegrity({store,fixture,expected}) {
  return !!(fixture?.marker === 'DUOVRA_STAGE_C_BROWSER_ONLY' && fixture.native === false && fixture.transport === 'memory-only' && fixture.bootstraps > 0 &&
    store.qaMode === 'fixture' &&
    ['claude','codex'].every(agent=>store.accounts?.some(a=>a.id==='qa-'+agent && a.agent===agent && a.configDir==='C:/QA/'+(agent==='claude'?'claude-config':'codex-home'))) &&
    store.accounts?.some(a=>a.id==='qa-codex-b' && a.agent==='codex' && a.configDir==='C:/QA/codex-home-b') &&
    store.accounts?.length===3 &&
    store.ready && !store.bootError && store.activeConversationId === expected &&
    Array.isArray(store.messages[expected]) && fixture.histories.includes(expected));
}
export function scenarioReady({store,fixture,expected,intro,main,composer,title}) {
  return fixtureIntegrity({store,fixture,expected}) && !intro && main && composer && title;
}
export function successfulSession(result,audit) {
  if(!result.renderedAt)return false;
  return audit ? result.status==='audit-finished' : ['page-closed','browser-closed','closed-by-user'].includes(result.status);
}
export async function captureOperational({waitForIntro,waitForReady,verifyReady,ensureResources,screenshot,verifyCapture,commit}) {
  await waitForIntro();
  await waitForReady();
  ensureResources();
  await verifyReady();
  await screenshot();
  ensureResources();
  await verifyReady();
  await verifyCapture();
  await commit();
}
