import { describe, expect, it } from 'vitest';
import { kindsAwaitingActivation, offeredTaskSpecs } from './kindActivation';
import { PARTS_ACTIVATION_ENABLED } from './partsPublic';
import { PERPENDICULAR_ACTIVATION_ENABLED } from './perpendicularPublic';
import { TASK_SPECS } from './types';

describe('the kinds awaiting activation', () => {
  it('follow the two flags: a kind is listed exactly while its family is off', () => {
    const awaiting = kindsAwaitingActivation();
    expect(awaiting.includes('volume-ratio')).toBe(!PARTS_ACTIVATION_ENABLED);
    for (const kind of ['prove-lines-perpendicular', 'prove-line-plane-perpendicular', 'prove-planes-perpendicular'] as const)
      expect(awaiting.includes(kind), kind).toBe(!PERPENDICULAR_ACTIVATION_ENABLED);
  });

  it('are not offered to a teacher, except the kind a document already holds', () => {
    const awaiting = kindsAwaitingActivation();
    const offered = offeredTaskSpecs().map((spec) => spec.kind);
    expect(offered.filter((kind) => awaiting.includes(kind))).toEqual([]);
    expect(offered).toHaveLength(TASK_SPECS.length - awaiting.length);
    for (const kind of awaiting) expect(offeredTaskSpecs(kind).map((spec) => spec.kind)).toContain(kind);
  });
});
