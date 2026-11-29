export function nextProjectCount(current, requested, audit) {
  const steps=[3,20,30,60];
  if(!audit || !steps.includes(current) || !steps.includes(requested) ||
     (requested!==3 && steps.indexOf(requested)!==steps.indexOf(current)+1))
    throw new Error('Ampliación QA no progresiva o sin supervisión');
  return requested;
}
