import { describe, expect, it } from 'vitest';
import { claudeWindows, codexWindows, quotaTone, summarize } from './quota';

const NOW = 1_800_000_000_000;
const inSec = (s: number) => Math.floor(NOW / 1000) + s;

describe('cuotas de los orbes Halo', () => {
  it('convierte el uso en porcentaje restante y lo acota', () => {
    const w = codexWindows({ rateLimits: { primary: { usedPercent: 34, windowDurationMins: 300, resetsAt: inSec(60) }, secondary: { usedPercent: 140, windowDurationMins: 10080, resetsAt: null } } });
    expect(w.map((x) => x.remaining)).toEqual([66, 0]);
    expect(w[1].resetsAt).toBeNull();
  });

  it('acepta la notificación sin envoltorio y omite ventanas ausentes', () => {
    expect(codexWindows({ primary: null, secondary: { usedPercent: 10, windowDurationMins: 10080 } })).toHaveLength(1);
    expect(codexWindows(null)).toEqual([]);
    expect(codexWindows({ rateLimits: { primary: { usedPercent: 'x' } } })).toEqual([]);
  });

  it('lee la instantánea de Claude Code sin inventar ventanas', () => {
    const w = claudeWindows({ accountId: null, accountLabel: null, receivedAt: NOW, windows: { five_hour: { usedPercent: 54, resetsAt: inSec(3600) }, seven_day: { usedPercent: 74.5, resetsAt: null } } });
    expect(w.map((x) => [x.key, x.remaining, x.windowDurationMins])).toEqual([['five_hour', 46, 300], ['seven_day', 25.5, 10080]]);
    expect(claudeWindows(undefined)).toEqual([]);
  });

  it('usa los mismos umbrales que Ajustes: rojo ≥ 90 % usado, ámbar ≥ 70 %', () => {
    expect(quotaTone(50)).toBe('ok');
    expect(quotaTone(30)).toBe('warn');
    expect(quotaTone(10)).toBe('low');
  });

  it('distingue sin datos, consultando, error, desactualizado y vigente', () => {
    expect(summarize([], { now: NOW }).state).toBe('empty');
    expect(summarize([], { now: NOW, loading: true }).state).toBe('loading');
    expect(summarize([], { now: NOW, error: true }).state).toBe('error');
    const stale = codexWindows({ primary: { usedPercent: 20, windowDurationMins: 300, resetsAt: inSec(-5) } });
    expect(summarize(stale, { now: NOW }).state).toBe('stale');
    const fresh = codexWindows({ primary: { usedPercent: 20, resetsAt: inSec(5) }, secondary: { usedPercent: 95, resetsAt: null } });
    const s = summarize(fresh, { now: NOW });
    expect([s.state, s.remaining, s.tone]).toEqual(['fresh', 5, 'low']);
  });
});
