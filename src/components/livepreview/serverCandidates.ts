import { isLocalUrl } from '../../lib/livePreview';

/** Solo direcciones locales observadas en este espacio; conserva la prioridad del servidor propio. */
export function serverCandidates(announced: readonly string[], mentioned: readonly string[]) {
  return [...new Set([...announced, ...mentioned])].filter((address) => /^https?:\/\//i.test(address) && isLocalUrl(address)).slice(0, 5);
}
