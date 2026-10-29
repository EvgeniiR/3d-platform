import { describe, expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { parseExact } from '../../math/parse';
import { factKey, stableKey } from '../claim/identity';
import { PILOT_PROOF_CONTEXT } from '../claim/policy';
import { replay } from '../claim/replay';
import { search } from '../claim/search';
import { ANGLE_RULES } from '../angles/registry';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { MetricSpine, lengthDemand } from './metricDemands';
import { focusRules } from './focus';
import { appendIsoscelesBaseAltitudeArea } from './isoscelesArea';
import { planarAltitude, retainedPlanarAltitude, type PlanarAltitude } from './planeProjection';
import { appendSlantHeight } from './techniques/imperativeTriangleArea';

function fixture() {
  const scene = templateScene('cube', { a: '6' });
  scene.points.push(
    { id: 'K', name: 'K', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'B' } },
    { id: 'L', name: 'L', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'D' } },
    { id: 'P', name: 'P', role: 'aux', def: { kind: 'midpoint', a: 'C', b: 'C1' } },
  );
  const base = createFigureSnapshot(scene, ['K', 'L', 'P'], {}, {})!;
  return new MetricSpine(base, false, true, new Set(ANGLE_RULES.map((rule) => rule.id)));
}

function proveArea(s: MetricSpine, projection?: PlanarAltitude['projection']) {
  const recipe = s.finish('shared-planar-altitude')!,
    snapshot = createFigureSnapshot(s.base.admission!.scene, s.base.admission!.selected, recipe.planes, recipe.auxiliaries)!;
  const found = search({
    snapshot,
    rules: focusRules(snapshot, recipe.demands, ANGLE_RULES, recipe.ruleIds, { finiteOnly: true }),
    context: PILOT_PROOF_CONTEXT,
    authority: FIGURE_AUTHORITY,
    goal: (claim) =>
      projection
        ? claim.kind === 'foot-line' && factKey(claim) === factKey(projection)
        : claim.kind === 'triangle-area-sq' &&
          factKey(claim) === factKey({ kind: 'triangle-area-sq', triangle: ['C', 'K', 'L'], value: parseExact('729/4') }),
  });
  expect(found.status, JSON.stringify(found.stats)).toBe('proved');
  if (found.status !== 'proved') throw Error(found.reason);
  expect(
    replay(snapshot, found.candidate, found.store, ANGLE_RULES, undefined, FIGURE_AUTHORITY, { context: PILOT_PROOF_CONTEXT }).ok,
  ).toBe(true);
  return { snapshot, found };
}

describe('theorem-demand-backed planar altitudes', () => {
  it.each([false, true])('shares the same isosceles altitude with the inclination, area first=%s', (areaFirst) => {
    const s = fixture();
    if (areaFirst) expect(appendIsoscelesBaseAltitudeArea(s, ['C', 'K', 'L'], 'C')).toBe(true);
    const foot = appendSlantHeight(s, 'P', areaFirst ? ['K', 'L'] : ['L', 'K'], 'C');
    expect(foot).not.toBeNull();
    if (!areaFirst) expect(appendIsoscelesBaseAltitudeArea(s, ['C', 'K', 'L'], 'C')).toBe(true);
    expect(Object.keys(s.auxiliaries)).toEqual([foot]);
    expect(s.auxiliaries[foot!].definition).toMatchObject({ kind: 'midpoint' });
    const retained = retainedPlanarAltitude(s, 'C', ['L', 'K']);
    expect(retained?.foot).toBe(foot);
    expect(retained?.premises.map((claim) => claim.kind)).toEqual(['on-line', 'orthogonal-directions', 'length-sq']);
    expect(s.demands.some((demand) => demand.binding.kind === 'metric.foot-line-lengths')).toBe(false);
    // This root consumes the original projection proposer, not merely the same altitude length.
    proveArea(s, retained!.projection);
    const { snapshot, found } = proveArea(s),
      checked = replay(snapshot, found.candidate, found.store, ANGLE_RULES, undefined, FIGURE_AUTHORITY, { context: PILOT_PROOF_CONTEXT });
    if (!checked.ok) throw Error(checked.error);
    const altitude = checked.proof.applications.find((app) => app.rule === 'metric.isosceles-altitude')!;
    const incomplete = { ...found.store };
    delete incomplete[altitude.id];
    expect(
      replay(snapshot, found.candidate, incomplete, ANGLE_RULES, undefined, FIGURE_AUTHORITY, { context: PILOT_PROOF_CONTEXT }).ok,
    ).toBe(false);
  });

  it('keeps an existing foot definition and its constructor cooutputs instead of replacing it by a coincident midpoint', () => {
    const s = fixture(),
      foot = s.addAux({ kind: 'foot-line', point: 'C', line: ['K', 'L'] }, 'H');
    expect(s.construct(foot)).toBe(true);
    for (const [a, b] of [
      ['K', 'L'],
      ['C', 'K'],
      ['C', 'L'],
    ])
      expect(s.ensureLength(a, b)).toBe(true);
    s.add({ kind: 'metric.foot-line-lengths', point: 'C', a: 'K', b: 'L', foot }, [
      { kind: 'foot-line', point: 'C', line: ['K', 'L'], foot },
      lengthDemand('K', 'L'),
      lengthDemand('C', 'K'),
      lengthDemand('C', 'L'),
    ]);
    s.registerLength('C', foot);
    expect(appendIsoscelesBaseAltitudeArea(s, ['C', 'K', 'L'], 'C')).toBe(true);
    expect(appendSlantHeight(s, 'P', ['K', 'L'], 'C')).toBe(foot);
    expect(Object.keys(s.auxiliaries)).toEqual([foot]);
    expect(s.demands.some(({ binding }) => binding.kind === 'projection.foot-line' && binding.foot === foot)).toBe(false);
    proveArea(s);
  });

  it('neither treats coincidence as a foot witness nor retains failed or unregistered attempts', () => {
    const s = fixture(),
      midpoint = s.addAux({ kind: 'midpoint', a: 'K', b: 'L' });
    expect(s.construct(midpoint)).toBe(true);
    expect(retainedPlanarAltitude(s, 'C', ['K', 'L'])).toBeNull();
    const before = stableKey([s.snapshot, s.demands]);
    expect(planarAltitude(s, 'B', ['A', 'C1'])).toBeNull();
    expect(stableKey([s.snapshot, s.demands])).toBe(before);
    const rules = new Set<string>(),
      limited = new MetricSpine(s.base, false, true, rules),
      initial = stableKey([limited.snapshot, limited.demands]);
    expect(planarAltitude(limited, 'C', ['K', 'L'])).toBeNull();
    expect(stableKey([limited.snapshot, limited.demands])).toBe(initial);
    ANGLE_RULES.forEach((rule) => rules.add(rule.id));
    expect(planarAltitude(limited, 'C', ['K', 'L'])).not.toBeNull();
    rules.delete('projection.foot-line');
    const retained = stableKey([limited.snapshot, limited.demands]);
    expect(retainedPlanarAltitude(limited, 'C', ['K', 'L'])).toBeNull();
    expect(stableKey([limited.snapshot, limited.demands])).toBe(retained);
  });
});
