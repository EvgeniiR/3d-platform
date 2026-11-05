import { describe, expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { vLenSq, vSub } from '../../math/vec3';
import { auxiliaryId } from '../claim/identity';
import { PILOT_PROOF_CONTEXT } from '../claim/policy';
import { replayOrdinaryAcyclicProgram } from '../claim/replay';
import { resolvePoint } from '../claim/truth';
import type { ProofSnapshot } from '../claim/types';
import { solveOrdinaryFixture } from '../claim/ordinaryFixture.testSupport';
import { ordinaryConstructorFrame } from '../planning/ordinaryConstructorFrame';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { ANGLE_RULES } from './registry';

function solveMetric(base: ProofSnapshot, a: string, b: string) {
  const snapshot = ordinaryConstructorFrame(base)!;
  expect(snapshot).not.toBeNull();
  const found = solveOrdinaryFixture({
    snapshot,
    rules: ANGLE_RULES,
    authority: FIGURE_AUTHORITY,
    context: PILOT_PROOF_CONTEXT,
    root: { kind: 'length-sq', segment: [a, b] },
    goal: (claim) => claim.kind === 'length-sq' && claim.segment.includes(a) && claim.segment.includes(b),
  });
  expect(found.status).toBe('proved');
  if (found.status !== 'proved') throw Error(found.status);
  expect(
    replayOrdinaryAcyclicProgram(found.snapshot, found.candidate, found.store, ANGLE_RULES, undefined, FIGURE_AUTHORITY, {
      context: PILOT_PROOF_CONTEXT,
    }).ok,
  ).toBe(true);
  const root = found.proof.applications.find((app) => app.id === found.proof.root.app)!.outputs[found.proof.root.output];
  expect(root.kind === 'length-sq' && root.value).toEqual(vLenSq(vSub(resolvePoint(found.snapshot, a)!, resolvePoint(found.snapshot, b)!)));
  return found;
}
describe('ordinary original-source angle metrics', () => {
  it('derives the octahedral pole diagonal from a central square and literal edges', () => {
    const base = createFigureSnapshot(templateScene('octahedron', { a: 'sqrt(2)' }), ['S', 'S1'], {}, {}, 'definition-arena-v1')!;
    if (base.figure?.kind !== 'regular-octahedron') throw Error('Expected octahedron');
    const found = solveMetric(base, ...base.figure.poles);
    expect(found.proof.quality!.auxiliaryPoints).toBe(0);
    expect(found.proof.applications.some((app) => app.rule === 'metric.pythagoras')).toBe(true);
    expect(found.proof.applications.some((app) => app.rule === 'pyramid.stated-height' || app.rule === 'regular.radius')).toBe(false);
    expect(found.proof.applications.filter((app) => app.rule === 'source.admit')).toHaveLength(2);
  });
  it('replays native box, regular prism and pyramid lengths from literal sources', () => {
    for (const [template, params, a, b] of [
      ['box', { a: '3/2', b: '4', c: 'sqrt(2)' }, 'A', 'C1'],
      ['prism', { n: '6', a: '2', h: '3' }, 'A', 'C1'],
      ['pyramid', { n: '4', a: '6', h: '4' }, 'S', 'A'],
    ] as const)
      solveMetric(createFigureSnapshot(templateScene(template, params), [a, b], {}, {}, 'definition-arena-v1')!, a, b);
  });
  it('retains authored ratio provenance and rejects a coincident coordinate substitute', () => {
    const scene = templateScene('tetrahedron', { a: '6' });
    scene.points.push({ id: 'M', name: 'M', role: 'aux', def: { kind: 'ratio', a: 'B', b: 'C', m: '1', n: '2' } });
    const base = createFigureSnapshot(scene, ['A', 'M'], {}, {}, 'definition-arena-v1')!,
      found = solveMetric(base, 'A', 'M');
    // The authored definition of M is retained either as the admitted source itself or as the division of BC it states (a tie in cost).
    expect(
      found.proof.applications.some(
        (app) =>
          (app.binding.kind === 'source.admit' && app.binding.source === 'definition.M') ||
          (app.binding.kind === 'construction.division' && app.binding.point === 'M' && app.binding.a === 'B' && app.binding.b === 'C'),
      ),
    ).toBe(true);
    const alien = {
      ...base,
      points: {
        ...base.points,
        X: { origin: 'given' as const, definition: { kind: 'fixed' as const, position: resolvePoint(base, 'M')! } },
      },
    };
    expect(FIGURE_AUTHORITY.validate(alien)).toBe(false);
  });
  it('reuses the requested triangular side midpoint without introducing a duplicate', () => {
    const definition = { kind: 'midpoint' as const, a: 'A', b: 'B' },
      midpoint = auxiliaryId(definition);
    const base = createFigureSnapshot(
      templateScene('pyramid', { n: '3', a: '6', h: '4' }),
      ['A', 'S'],
      {},
      { [midpoint]: { origin: 'auxiliary', definition } },
      'definition-arena-v1',
    )!;
    const found = solveMetric(base, 'S', midpoint);
    const matching = found.proof.applications.filter(
      (app) => app.binding.kind === 'construction.midpoint' && [app.binding.a, app.binding.b].every((point) => ['A', 'B'].includes(point)),
    );
    expect(matching).toHaveLength(1);
    expect(matching[0].introduces).toEqual([midpoint]);
    expect(found.proof.quality!.auxiliaryPoints).toBeLessThanOrEqual(3);
  });
  it('replays the median-derived translated length without importing a coordinate metric', () => {
    const translation = { kind: 'translation' as const, origin: 'A', from: 'C', to: 'D' },
      point = auxiliaryId(translation);
    const median = { kind: 'midpoint' as const, a: 'A', b: 'D' },
      midpoint = auxiliaryId(median);
    const base = createFigureSnapshot(
      templateScene('tetrahedron', { a: '6' }),
      ['A', 'B', 'C', 'D'],
      {},
      { [point]: { origin: 'auxiliary', definition: translation }, [midpoint]: { origin: 'auxiliary', definition: median } },
      'definition-arena-v1',
    )!;
    const found = solveMetric(base, 'B', point);
    expect(found.proof.applications.some((app) => app.rule === 'metric.translation-length')).toBe(true);
  });
});
