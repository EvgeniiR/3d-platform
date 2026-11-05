import { describe, expect, it } from 'vitest';
import { reconcileProgress } from './steps';

const base = ['coords', 'direction-vectors', 'dot-product', 'lengths', 'cos-angle'];

describe('reconcileProgress', () => {
  it('leaves everything unchanged for the same set of steps', () => {
    expect(reconcileProgress(base, base, { revealed: 3, activeStepId: 'dot-product', stage: 'full' })).toEqual({
      revealed: 3,
      activeStepId: 'dot-product',
      stage: 'full',
      dropped: false,
    });
  });

  it('shifts the counter for a scale step inserted at the start instead of collapsing what is shown', () => {
    const next = ['scale-normalization', ...base];
    expect(reconcileProgress(base, next, { revealed: 2, activeStepId: 'direction-vectors', stage: 'full' })).toEqual({
      revealed: 3,
      activeStepId: 'direction-vectors',
      stage: 'full',
      dropped: false,
    });
  });

  it('leaves the counter alone for a step added at the end', () => {
    const next = [...base, 'scale-restore'];
    expect(reconcileProgress(base, next, { revealed: 2, activeStepId: null, stage: 'full' })).toEqual({
      revealed: 2,
      activeStepId: null,
      stage: 'full',
      dropped: false,
    });
  });

  it('keeps what is shown on the reverse transition too, when the scale is switched off', () => {
    const previous = ['scale-normalization', ...base];
    expect(reconcileProgress(previous, base, { revealed: 3, activeStepId: 'direction-vectors', stage: 'full' })).toEqual({
      revealed: 2,
      activeStepId: 'direction-vectors',
      stage: 'full',
      dropped: false,
    });
  });

  it('clears the highlight and requires an explanation when the active step disappears', () => {
    const next = base.filter((id) => id !== 'dot-product');
    const result = reconcileProgress(base, next, { revealed: 4, activeStepId: 'dot-product', stage: 'full' });
    expect(result.activeStepId).toBeNull();
    expect(result.dropped).toBe(true);
    // The other shown steps stay revealed.
    expect(result.revealed).toBe(3);
  });

  it('gives no message when a step without a highlight disappears', () => {
    // The list of steps is in front of the teacher, who asked for this change themselves: a
    // message for every such edit would be noise.
    const next = base.filter((id) => id !== 'dot-product');
    expect(reconcileProgress(base, next, { revealed: 4, activeStepId: null, stage: 'full' })).toEqual({
      revealed: 3,
      activeStepId: null,
      stage: 'full',
      dropped: false,
    });
  });

  it('collapses everything and says so for another branch of the solution', () => {
    const result = reconcileProgress(base, ['section-polygon', 'section-area'], {
      revealed: 3,
      activeStepId: 'lengths',
      stage: 'full',
    });
    expect(result).toEqual({ revealed: 0, activeStepId: null, stage: 'full', dropped: true });
  });

  it('keeps an unrevealed solution unrevealed', () => {
    expect(reconcileProgress(base, base, { revealed: 0, activeStepId: null, stage: 'full' })).toEqual({
      revealed: 0,
      activeStepId: null,
      stage: 'full',
      dropped: false,
    });
  });
});

describe('reconcileProgress carries the question stage of the last revealed step', () => {
  it('keeps a step waiting at its question when it is still the last revealed one', () => {
    expect(reconcileProgress(base, base, { revealed: 3, activeStepId: 'dot-product', stage: 'question' })).toEqual({
      revealed: 3,
      activeStepId: 'dot-product',
      stage: 'question',
      dropped: false,
    });
    // A scale step inserted in front shifts the counter; the waiting step still waits.
    const scaled = ['scale-normalization', ...base];
    expect(reconcileProgress(base, scaled, { revealed: 3, activeStepId: 'dot-product', stage: 'question' }).stage).toBe('question');
  });

  it('opens in full a step that was already opened in full, whatever became of the waiting one', () => {
    // The waiting step vanished: the range now ends on a step the class has read in full.
    const next = base.filter((id) => id !== 'dot-product');
    expect(reconcileProgress(base, next, { revealed: 3, activeStepId: 'dot-product', stage: 'question' })).toEqual({
      revealed: 2,
      activeStepId: null,
      stage: 'full',
      dropped: true,
    });
  });

  it('never leaves a stage without a revealed step', () => {
    expect(reconcileProgress(base, ['other'], { revealed: 2, activeStepId: null, stage: 'question' }).stage).toBe('full');
    expect(reconcileProgress(base, base, { revealed: 0, activeStepId: null, stage: 'question' }).stage).toBe('full');
  });

  it('keeps every stage of a sweep over the same list, and moves none', () => {
    for (let revealed = 0; revealed <= base.length; revealed += 1) {
      for (const stage of ['question', 'full'] as const) {
        const result = reconcileProgress(base, base, { revealed, activeStepId: null, stage });
        expect(result.revealed).toBe(revealed);
        expect(result.stage).toBe(revealed > 0 ? stage : 'full');
      }
    }
  });

  it('keeps a reveal that already names the new list and none of the old one', () => {
    const before = ['proof-1', 'proof-2', 'proof-3'];
    const after = ['proof-a', 'proof-b'];
    expect(reconcileProgress(before, after, { revealed: 2, activeStepId: 'proof-b', stage: 'full' })).toEqual({
      revealed: 2,
      activeStepId: 'proof-b',
      stage: 'full',
      dropped: false,
    });
  });
});
