import { describe, expect, it } from 'vitest';
import { v3int } from '../../math/vec3';
import type { SolutionStep } from '../../solve/types';
import { reconcileLiveProgress, reconcileLiveStepPlane } from './stepProgress';

describe('live answer disclosure across a different current proof', () => {
  it('retains disclosure and a valid current highlight over changes of proof length and identity', () => {
    for (let before = 1; before <= 6; before++)
      for (let after = 1; after <= 6; after++)
        for (let shown = 0; shown <= before; shown++)
          for (const stage of ['question', 'full'] as const)
            for (const focused of [false, true]) {
              const previous = Array.from({ length: before }, (_, i) => `old-${i}`);
              const next = Array.from({ length: after }, (_, i) => `new-${i}`);
              const result = reconcileLiveProgress(
                previous,
                next,
                {
                  revealed: shown,
                  activeStepId: focused && shown > 0 ? previous[shown - 1] : null,
                  stage,
                },
                true,
              );
              expect(result.revealed).toBe(Math.min(shown, after));
              expect(result.stage).toBe(shown > 0 ? stage : 'full');
              expect(result.activeStepId).toBe(focused && shown > 0 ? next[Math.min(shown, after) - 1] : null);
              expect(result.dropped).toBe(false);
            }
  });

  it('retains identity-based shifts when a displayed step survives while following', () => {
    expect(
      reconcileLiveProgress(
        ['given', 'answer'],
        ['normalization', 'given', 'answer'],
        {
          revealed: 1,
          activeStepId: 'given',
          stage: 'question',
        },
        true,
      ),
    ).toEqual({ revealed: 2, activeStepId: 'given', stage: 'question', dropped: false });
  });

  it('keeps ordinary changed arguments hidden instead of transferring their disclosure by position', () => {
    expect(
      reconcileLiveProgress(
        ['old-a', 'old-b'],
        ['new-a', 'new-b', 'new-c'],
        {
          revealed: 1,
          activeStepId: 'old-a',
          stage: 'question',
        },
        false,
      ),
    ).toEqual({ revealed: 0, activeStepId: null, stage: 'full', dropped: true });
  });
});

describe('the selected plane across a live proof change', () => {
  const plane = (id: string, through = v3int(0, 0, 0), direction = v3int(0, 0, 1)) => ({
    id,
    view: { trueShape: true as const, direction, along: 'plane', plane: { through, name: 'plane', short: 'P' } },
  });

  it('rebinds only to a disclosed certified copy of the exact plane across proof lengths and positions', () => {
    for (let before = 1; before <= 6; before++)
      for (let after = 1; after <= 6; after++)
        for (let selected = 0; selected < before; selected++)
          for (let target = 0; target < after; target++)
            for (let revealed = 0; revealed <= after; revealed++) {
              const previous: Pick<SolutionStep, 'id' | 'view'>[] = Array.from({ length: before }, (_, i) => ({ id: `old-${i}` }));
              previous[selected] = plane(`old-${selected}`);
              const next: Pick<SolutionStep, 'id' | 'view'>[] = Array.from({ length: after }, (_, i) => ({ id: `new-${i}` }));
              next[target] = plane(`new-${target}`, v3int(3, -2, 0), v3int(0, 0, -7));
              expect(reconcileLiveStepPlane(previous, next, `old-${selected}`, revealed, true)).toBe(
                target < revealed ? `new-${target}` : null,
              );
              expect(reconcileLiveStepPlane(previous, next, `old-${selected}`, revealed, false)).toBeNull();
            }
  });

  it('prefers the surviving selected identity, including a plane that moves with the point', () => {
    const previous = [plane('selected')];
    const next = [plane('same-plane'), plane('selected', v3int(0, 0, 5))];
    expect(reconcileLiveStepPlane(previous, next, 'selected', 2, true)).toBe('selected');
    expect(reconcileLiveStepPlane(previous, next, 'selected', 1, true)).toBeNull();
    expect(reconcileLiveStepPlane(previous, [{ id: 'selected' }, plane('replacement')], 'selected', 2, true)).toBeNull();
  });

  it('releases a missing plane instead of substituting parallel displaced, intersecting or uncertified views', () => {
    const previous = [plane('selected')];
    for (const replacement of [
      plane('parallel', v3int(0, 0, 1)),
      plane('intersecting', v3int(0, 0, 0), v3int(1, 0, 0)),
      { id: 'look', view: { trueShape: false as const, direction: v3int(0, 0, 1), along: 'look' } },
      plane('zero', v3int(0, 0, 0), v3int(0, 0, 0)),
    ])
      expect(reconcileLiveStepPlane(previous, [replacement], 'selected', 1, true)).toBeNull();
    expect(reconcileLiveStepPlane(previous, [plane('replacement')], null, 1, true)).toBeNull();
    expect(reconcileLiveStepPlane([{ id: 'selected' }], [plane('replacement')], 'selected', 1, true)).toBeNull();
  });
});
