import { describe, expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { parseExact } from '../../math/parse';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { solveOrdinaryFixture } from '../claim/ordinaryFixture.testSupport';
import { PILOT_PROOF_CONTEXT } from '../claim/policy';
import { replayOrdinaryAcyclicProgram } from '../claim/replay';
import { ordinaryConstructorFrame } from '../planning/ordinaryConstructorFrame';
import { MEASURE_RULES } from './registry';
import { prepareMeasure } from './prepare';

describe('regular tetrahedron source volume', () => {
  it('keeps authored midpoint identity while proving the exact native volume', () => {
    const scene = templateScene('tetrahedron', { a: '6' });
    scene.points.push({ id: 'M', name: 'M', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'B' } });
    const base = createFigureSnapshot(scene, ['A', 'B', 'C', 'D', 'M'], {}, {}, 'definition-arena-v1')!;
    const snapshot = ordinaryConstructorFrame(base)!;
    const found = solveOrdinaryFixture({
      snapshot,
      rules: MEASURE_RULES,
      authority: FIGURE_AUTHORITY,
      context: PILOT_PROOF_CONTEXT,
      root: { kind: 'tetra-volume-sq', tetra: ['A', 'B', 'C', 'D'] },
      goal: (claim) => claim.kind === 'tetra-volume-sq' && ['A', 'B', 'C', 'D'].every((point) => claim.tetra.includes(point)),
    });
    expect(found.status).toBe('proved');
    if (found.status !== 'proved') throw Error(found.status);
    expect(found.value).toMatchObject({ kind: 'tetra-volume-sq', value: parseExact('648') });
    expect(found.proof.applications.some((app) => app.rule === 'volume.base-height')).toBe(true);
    // The foot of the height is the centroid of the base: a midpoint of CD and the point two thirds along the median from B.
    // The proof with no construction at all costs 27 (30 operations, 6 computations); this one costs 19 (11 operations, 4).
    expect(found.proof.quality!.auxiliaryPoints).toBeLessThanOrEqual(2);
    expect(found.proof.quality!.cost).toBeLessThanOrEqual(19);
    expect(found.snapshot.points.M).toEqual(base.points.M);
    expect(
      found.proof.applications.filter(
        (app) =>
          app.binding.kind === 'construction.midpoint' && [app.binding.a, app.binding.b].every((point) => ['A', 'B'].includes(point)),
      ),
    ).toEqual([]);
    expect(
      replayOrdinaryAcyclicProgram(found.snapshot, found.candidate, found.store, MEASURE_RULES, undefined, FIGURE_AUTHORITY, {
        context: PILOT_PROOF_CONTEXT,
      }).ok,
    ).toBe(true);
    expect(
      prepareMeasure(
        'tetrahedron-volume',
        assembleSolveInput({ scene, taskKind: 'tetrahedron-volume', slots: { tetra: ['A', 'B', 'C', 'M'] } }),
      ).status,
    ).not.toBe('ready');
  });
});
