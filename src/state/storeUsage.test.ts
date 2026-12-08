import { afterEach, describe, expect, it } from 'vitest';
import { mergeRunUsage, useStore } from './store';

const initialState = useStore.getState();

afterEach(() => {
  useStore.setState(initialState);
});

describe('mergeRunUsage y medidor de contexto en streaming', () => {
  it('mantiene contextTokens positivo ante eventos intermedios con 0 o null', () => {
    const first = { source: 'claude' as const, contextTokens: 48_500, contextWindow: 200_000, outputTokens: 120 };
    const zeroEvent = mergeRunUsage(first, { source: 'claude', contextTokens: 0, outputTokens: 180 });
    expect(zeroEvent?.contextTokens).toBe(48_500);
    expect(zeroEvent?.contextWindow).toBe(200_000);
    expect(zeroEvent?.outputTokens).toBe(180);

    const smallerEvent = mergeRunUsage(zeroEvent, { source: 'claude', contextTokens: 1_200, contextWindow: null });
    expect(smallerEvent?.contextTokens).toBe(48_500);
    expect(smallerEvent?.contextWindow).toBe(200_000);

    const largerEvent = mergeRunUsage(smallerEvent, { source: 'claude', contextTokens: 52_300 });
    expect(largerEvent?.contextTokens).toBe(52_300);
  });

  it('permite descender contextTokens solo cuando llega marca de compactación', () => {
    const prev = { source: 'claude' as const, contextTokens: 160_000, contextWindow: 200_000 };
    const compacted = mergeRunUsage(prev, { source: 'claude', contextTokens: 14_200, compacted: true } as never);
    expect(compacted?.contextTokens).toBe(14_200);
  });

  it('maneja eventos usage del run sin degradar el medidor en vivo', () => {
    useStore.setState({
      conversations: [
        {
          id: 'c1',
          projectId: 'p1',
          title: 'c1',
          createdAt: 1,
          updatedAt: 1,
          lastAgent: 'google',
          lastModel: 'gemini-4-neon',
          lastEffort: null,
          draft: '',
          started: true,
        },
      ],
      runs: {
        c1: {
          runId: 'r1',
          agent: 'google',
          model: 'gemini-4-neon',
          messageId: 'a1',
          conversationId: 'c1',
          approvals: [],
          items: [],
          startedAt: 1,
          usage: { source: 'google', contextTokens: 42_000, contextWindow: 1_000_000 },
        },
      },
    });
    useStore.getState().handleRunEvent({
      type: 'usage',
      runId: 'r1',
      conversationId: 'c1',
      usage: { source: 'google', contextTokens: 0, outputTokens: 320 },
    });
    const runUsage = useStore.getState().runs.c1?.usage;
    expect(runUsage?.contextTokens).toBe(42_000);
    expect(runUsage?.contextWindow).toBe(1_000_000);
    expect(runUsage?.outputTokens).toBe(320);
  });
});
