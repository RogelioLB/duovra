/**
 * Cota de la salida incremental de comandos en el estado de la interfaz (DUO-AUD-0079).
 *
 * Igual que el acumulador del backend (agents/mod.rs, RunState::append_output), por encima de
 * MAX_LIVE_OUTPUT unidades se conserva solo el final, unas KEEP_LIVE_OUTPUT. El corte no parte un
 * par sustituto UTF-16 y, si hay un salto de línea cerca, empieza en una línea completa. La
 * instantánea final del elemento sigue sustituyendo esta salida viva.
 */
export const MAX_LIVE_OUTPUT = 200_000;
export const KEEP_LIVE_OUTPUT = 150_000;

export function capLiveOutput(text: string): string {
  if (text.length <= MAX_LIVE_OUTPUT) return text;
  let start = text.length - KEEP_LIVE_OUTPUT;
  const newline = text.indexOf('\n', start);
  if (newline >= 0 && newline - start < 1_000) start = newline + 1;
  else {
    const code = text.charCodeAt(start);
    if (code >= 0xdc00 && code <= 0xdfff) start += 1;
  }
  return text.slice(start);
}
