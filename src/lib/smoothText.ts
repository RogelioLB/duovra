// Revelado progresivo del texto en streaming (1.0.14).
//
// El proveedor entrega el texto a ráfagas: varios cientos de caracteres de golpe y luego una pausa.
// En lugar de pintar cada ráfaga entera, la interfaz avanza un prefijo visible a un ritmo que depende
// del retraso acumulado: si queda poco por mostrar avanza despacio (lectura natural) y si se acumula
// mucho acelera para no quedarse atrás. Nunca muestra texto que no haya llegado (es streaming real) y,
// al terminar el turno, alcanza el final en un tiempo acotado.

/** Caracteres por segundo con el retraso mínimo. */
export const MIN_CPS = 90;
/** Tiempo objetivo para absorber el retraso acumulado mientras sigue el streaming. */
export const CATCH_UP_MS = 260;
/** Tiempo máximo para mostrar lo que falta cuando el streaming ya terminó. */
export const FINISH_MS = 160;

/**
 * Siguiente longitud visible. `shown` y `target` en caracteres; `dtMs`, tiempo desde el fotograma anterior.
 */
export function nextLength(shown: number, target: number, dtMs: number, streaming: boolean): number {
  if (shown >= target) return target;
  const backlog = target - shown;
  const dt = Math.min(dtMs, 64);
  // Mientras llega texto: absorbe el retraso en ~CATCH_UP_MS. Al terminar: alcanza el final en ~FINISH_MS
  // (cada fotograma cubre una fracción fija de lo que falta, con un mínimo de 4 caracteres por ms).
  const rate = streaming
    ? Math.max(MIN_CPS / 1000, backlog / CATCH_UP_MS)
    : Math.max(4, (backlog * 3) / FINISH_MS);
  const step = Math.max(1, Math.round(rate * dt));
  return Math.min(target, shown + step);
}

/**
 * Ajusta el corte a un límite cómodo: no parte un par sustituto UTF-16 ni deja a medias el marcador
 * de apertura de un bloque de código (``` ), que haría parpadear el formato.
 */
export function safeCut(text: string, length: number): number {
  let n = Math.min(length, text.length);
  if (n > 0 && n < text.length) {
    const code = text.charCodeAt(n - 1);
    if (code >= 0xd800 && code <= 0xdbff) n -= 1;
  }
  const lineStart = text.lastIndexOf('\n', n - 1) + 1;
  const partial = text.slice(lineStart, n);
  if (n < text.length && (/^\s{0,3}`{1,2}$/.test(partial) || /^\s*\|/.test(partial))) return lineStart;
  return n;
}
