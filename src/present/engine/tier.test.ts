import { describe, expect, it } from 'vitest';
import { FrameProbe, settledTier, storeTier, type Tier } from './tier';

const store = (value: string | null) => ({ getItem: () => value });

function verdict(frame: (index: number) => number): { tier: Tier | null; frames: number } {
  const probe = new FrameProbe();
  for (let i = 0; i < 500; i++) {
    const tier = probe.note(frame(i));
    if (tier) return { tier, frames: i + 1 };
  }
  return { tier: null, frames: 500 };
}

describe('the tier of a machine', () => {
  it('keeps the full picture at a pace that reads as motion, and takes the cheap one below it', () => {
    expect(verdict(() => 1 / 60).tier).toBe('full');
    expect(verdict(() => 1 / 30).tier).toBe('full');
    expect(verdict(() => 1 / 20).tier).toBe('low');
  });

  it('answers within the first second of a slow step, once', () => {
    expect(verdict(() => 1 / 20).frames).toBe(50);
  });

  it('is not fooled by the frames that compile, or by a pause in the middle', () => {
    expect(verdict((i) => (i < 10 ? 1 : 1 / 60)).tier).toBe('full');
    expect(verdict((i) => (i === 25 ? 0.1 : 1 / 60)).tier).toBe('full');
  });

  it('answers from the address first, then from what was kept, and otherwise measures', () => {
    expect(settledTier('?low=1', store('full'))).toBe('low');
    expect(settledTier('?low=0', store('low'))).toBe('full');
    expect(settledTier('', store('low'))).toBe('low');
    expect(settledTier('', store('full'))).toBe('full');
    expect(settledTier('', store(null))).toBeNull();
    expect(settledTier('', store('anything'))).toBeNull();
    expect(settledTier('', null)).toBeNull();
  });

  it('survives a storage that refuses', () => {
    const refusing = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('denied');
      },
    };
    expect(settledTier('', refusing)).toBeNull();
    expect(() => storeTier('low', refusing)).not.toThrow();
  });
});
