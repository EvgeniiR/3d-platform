import { expect, it, vi } from 'vitest';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { parseExact } from '../../math/parse';
import { replay } from '../claim/replay';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { METRIC_RULES } from '../rules/metricRegistry';
import { POINT_PLANE_RULES } from '../rules/pointPlaneRegistry';
import { POINT_LINE_RULES } from '../pointLine/registry';
import { ANGLE_RULES } from '../angles/registry';
import { MEASURE_RULES } from '../measures/registry';
import { SECTION_RULES } from '../sections/registry';
import { SOLID_RULES } from '../solids/registry';
import { solvePreparedMeasure } from '../measures/solve';
import { prepareMeasure } from '../measures/prepare';
import { solveSolid } from '../solids/solve';
import { solvePointPlane } from '../pointPlane/solve';
import { inverseVolumeFixture } from '../solids/inverseVolume.testSupport';

it('shares each original common checker across metric consumers without family registration', () => {
  for (const registry of [POINT_PLANE_RULES, POINT_LINE_RULES, ANGLE_RULES, MEASURE_RULES, SECTION_RULES, SOLID_RULES])
    for (const rule of METRIC_RULES) expect(registry.find(({ id }) => id === rule.id)).toBe(rule);
});

it.each([
  ['6', '4', '72', '16'],
  ['3', '2', '9/2', '4'],
])('uses the original apothem-height theorem across ordinary consumers at %s/%s', (a, h, squaredArea, squaredDistance) => {
  const fixture = inverseVolumeFixture(4, a, h);
  fixture.scene.points.push({ id: 'O', name: 'O', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'C' } });
  const input = (taskKind: 'triangle-area' | 'distance-point-plane', slots: Record<string, string[]>) => ({
    ...assembleSolveInput({ scene: fixture.scene, taskKind, slots }),
    method: 'synthetic' as const,
  });
  const areaTask = prepareMeasure('triangle-area', input('triangle-area', { tri: ['S', 'O', 'A'] }));
  if (areaTask.status !== 'ready') throw Error(areaTask.status);
  const area = solvePreparedMeasure(areaTask);
  const distance = solvePointPlane(input('distance-point-plane', { point: ['S'], plane: ['A', 'B', 'C'] }), { rules: POINT_PLANE_RULES });
  const solid = solveSolid('solid-volume', { ...fixture.input, scene: fixture.scene });
  for (const [family, result] of [
    ['area', area],
    ['distance', distance],
    ['solid', solid],
  ] as const) {
    expect(
      result.status,
      family +
        JSON.stringify({
          reason: 'reason' in result ? result.reason : '',
          stats: 'stats' in result ? result.stats : result,
          rejected: 'finalizationRejected' in result ? result.finalizationRejected?.slice(0, 2) : [],
        }),
    ).toBe('proved');
    if (result.status !== 'proved') throw Error(result.status);
    const proof = 'checkedProof' in result ? result.checkedProof : result.proof;
    expect(
      proof.applications.some(({ rule }) => rule === 'pyramid.apothem-height'),
      proof.applications.map(({ rule }) => rule).join(','),
    ).toBe(true);
    expect(result.derivation.gaps).toEqual([]);
    if (family !== 'distance' && 'proof' in result) {
      const registry = family === 'area' ? MEASURE_RULES : SOLID_RULES;
      expect(
        replay(result.snapshot, result.candidate, result.store, registry, undefined, FIGURE_AUTHORITY, { context: result.proof.context })
          .ok,
      ).toBe(true);
      const withoutAltitude = registry.map((rule) => (rule.id === 'pyramid.apothem-height' ? { ...rule, check: () => null } : rule));
      expect(
        replay(result.snapshot, result.candidate, result.store, withoutAltitude, undefined, FIGURE_AUTHORITY, {
          context: result.proof.context,
        }).ok,
      ).toBe(false);
      const source = result.proof.applications.find(({ rule }) => rule === 'source.admit')!;
      const store = { ...result.store };
      delete store[source.id];
      expect(
        replay(result.snapshot, result.candidate, store, registry, undefined, FIGURE_AUTHORITY, { context: result.proof.context }).ok,
      ).toBe(false);
    }
  }
  if (area.status === 'proved') expect(area.value.squared).toEqual(parseExact(squaredArea));
  if (distance.status === 'proved') expect(distance.squared).toEqual(parseExact(squaredDistance));
  if (solid.status === 'proved') expect('squared' in solid.value && solid.value.squared).toEqual(fixture.expectedSquared);
});

it('adds no proposal work when an unrelated checked theorem enters a production solid query', () => {
  const input = {
    ...assembleSolveInput({ scene: templateScene('cube', { a: '6' }), taskKind: 'solid-volume', slots: {} }),
    method: 'synthetic' as const,
  };
  const normal = SOLID_RULES.find(({ id }) => id === 'incidence.normal-projection')!;
  const propose = vi.fn(normal.propose);
  const withRule = SOLID_RULES.map((rule) => (rule === normal ? { ...rule, propose } : rule));
  const base = solveSolid('solid-volume', input, { rules: SOLID_RULES.filter(({ id }) => id !== normal.id) });
  const expanded = solveSolid('solid-volume', input, { rules: withRule });
  expect(base.status).toBe('proved');
  expect(expanded.status).toBe('proved');
  if (base.status !== 'proved' || expanded.status !== 'proved') throw Error('Expected both production certificates');
  expect(expanded.stats).toEqual(base.stats);
  expect(expanded.proof.quality).toBeDefined();
  expect(expanded.proof.quality!.cost).toBe(base.proof.quality!.cost);
  expect(propose).not.toHaveBeenCalled();
});

it('keeps authenticated source admission separate from bounded proof completion', async () => {
  const { createFigureSnapshot, FIGURE_AUTHORITY } = await import('../rules/figureSources');
  const { PILOT_PROOF_CONTEXT } = await import('../claim/policy');
  const { freezeSnapshot } = await import('../claim/identity');
  const { solveOrdinaryFixture } = await import('../claim/ordinaryFixture.testSupport');
  const snapshot = createFigureSnapshot(templateScene('cube', { a: '6' }), ['A', 'B'], {}, {}, 'definition-arena-v1')!;
  const request = {
    snapshot,
    rules: METRIC_RULES,
    authority: FIGURE_AUTHORITY,
    context: PILOT_PROOF_CONTEXT,
    root: { kind: 'length-sq' as const, segment: ['A', 'B'] as const },
    goal: (claim: import('../claim/types').Claim) =>
      claim.kind === 'length-sq' && claim.segment.includes('A') && claim.segment.includes('B'),
  };
  expect(FIGURE_AUTHORITY.validate(snapshot)).toBe(true);
  const stopped = solveOrdinaryFixture({ ...request, limits: { proposals: 0 } });
  expect(stopped).toMatchObject({ status: 'not-found', reason: 'budget' });
  const found = solveOrdinaryFixture(request);
  expect(found.status).toBe('proved');
  if (found.status !== 'proved') throw Error(found.status);
  expect(found.value).toMatchObject({ kind: 'length-sq', value: parseExact('36') });
  expect(
    replay(found.snapshot, found.candidate, found.store, METRIC_RULES, undefined, FIGURE_AUTHORITY, { context: PILOT_PROOF_CONTEXT }).ok,
  ).toBe(true);
  const { id: _id, figure: _figure, ...data } = snapshot;
  expect(FIGURE_AUTHORITY.validate(freezeSnapshot(data))).toBe(false);
});
