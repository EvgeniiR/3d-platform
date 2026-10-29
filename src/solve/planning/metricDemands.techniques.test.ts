import { describe, expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { factKey } from '../claim/identity';
import { PILOT_PROOF_CONTEXT } from '../claim/policy';
import { search } from '../claim/search';
import { replay } from '../claim/replay';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { ANGLE_RULES as ANGLE_REGISTRY } from '../angles/registry';
import { GENERAL_DEFINITION_RULES } from '../rules/generalDefinitions';
import type { Claim, LineRef } from '../claim/types';
import { MetricSpine, metricLine, orthogonalDemand } from './metricDemands';
import { focusRules } from './focus';
import type { Scene } from '../../model/types';
import { addPoint } from '../../model/sceneObjects';
import { appendIsoscelesAltitude, appendStructuralLength } from './nativeMetric';

const ANGLE_RULES = [...new Map([...ANGLE_REGISTRY, ...GENERAL_DEFINITION_RULES].map((rule) => [rule.id, rule])).values()];

function spineOn(scene: Scene, structural: boolean) {
  return new MetricSpine(createFigureSnapshot(scene, [], {}, {})!, false, structural);
}
function prove(spine: MetricSpine, goal: (claim: Claim) => boolean) {
  const recipe = spine.finish('metric.technique')!;
  expect(recipe).not.toBeNull();
  const snapshot = createFigureSnapshot(spine.base.admission!.scene, spine.base.admission!.selected, recipe.planes, recipe.auxiliaries)!;
  const found = search({
    snapshot,
    rules: focusRules(snapshot, recipe.demands, ANGLE_RULES),
    context: PILOT_PROOF_CONTEXT,
    authority: FIGURE_AUTHORITY,
    goal,
  });
  expect(found.status, JSON.stringify(found.stats)).toBe('proved');
  if (found.status !== 'proved') throw new Error(found.reason);
  expect(
    replay(snapshot, found.candidate, found.store, ANGLE_RULES, undefined, FIGURE_AUTHORITY, { context: PILOT_PROOF_CONTEXT }).ok,
  ).toBe(true);
  return found;
}
function proveOrthogonal(scene: Scene, first: LineRef, second: LineRef) {
  const spine = spineOn(scene, true);
  expect(spine.orthogonal(first, second), `${first} and ${second}`).toBe(true);
  const target = orthogonalDemand(first, second);
  prove(spine, (claim) => claim.kind === 'orthogonal-directions' && factKey(claim) === factKey(target as Claim));
}

describe('fact techniques of the structural metric spine', () => {
  it('proves the perpendiculars of a regular hexagonal prism from the inscribed right angle and a normal of a plane', () => {
    const scene = templateScene('prism', { n: '6', a: '2', h: '5' });
    proveOrthogonal(scene, ['A', 'F'], ['A', 'C']);
    proveOrthogonal(scene, ['A', 'F'], ['A', 'C1']);
    proveOrthogonal(scene, ['A', 'F'], ['B', 'B1']);
  });
  it('proves the perpendicular diagonals of a square base and the perpendicular opposite edges of a regular tetrahedron', () => {
    proveOrthogonal(templateScene('cube', { a: '3' }), ['A', 'C'], ['B', 'D']);
    proveOrthogonal(templateScene('tetrahedron', { a: '2' }), ['A', 'B'], ['C', 'D']);
  });
  it('proves the perpendicular edges of a regular pyramid through the plane of the axis', () => {
    const scene = templateScene('pyramid', { n: '4', a: '4', h: '3' });
    proveOrthogonal(scene, ['A', 'C'], ['B', 'D']);
    proveOrthogonal(templateScene('pyramid', { n: '6', a: '2', h: '3' }), ['A', 'F'], ['A', 'C']);
  });
  it('keeps the derivations of the recipes unless the spine asks for the structural techniques', () => {
    const scene = templateScene('tetrahedron', { a: '2' });
    expect(spineOn(scene, false).orthogonal(['A', 'B'], ['C', 'D'])).toBe(false);
    expect(spineOn(scene, true).orthogonal(['A', 'B'], ['C', 'D'])).toBe(true);
  });
  it('leaves no demand behind when a technique fails, and does not claim a perpendicular that is not exact', () => {
    const scene = templateScene('prism', { n: '6', a: '2', h: '5' });
    const spine = spineOn(scene, true);
    const start = spine.demands.length;
    expect(spine.orthogonal(['A', 'B'], ['A', 'D1'])).toBe(false);
    expect(spine.demands.length).toBe(start);
  });
  it('probes an attempt on a fork, and commits it only when it succeeds', () => {
    const scene = templateScene('prism', { n: '6', a: '2', h: '5' });
    const spine = spineOn(scene, true),
      start = spine.demands.length;
    const probed = spine.probe((fork) => fork.orthogonal(['A', 'F'], ['A', 'C']));
    expect(probed.value).toBe(true);
    expect(probed.cost).toBeGreaterThan(0);
    expect(spine.demands.length).toBe(start);
    expect(spine.commit((s) => s.orthogonal(['A', 'B'], ['A', 'D1']))).toBe(false);
    expect(spine.demands.length).toBe(start);
    expect(spine.commit((s) => s.orthogonal(['A', 'F'], ['A', 'C']))).toBe(true);
    expect(spine.demands.length).toBe(start + probed.cost);
  });
  it('derives the normal of a plane and the foot of a point on it', () => {
    const scene = templateScene('pyramid', { n: '4', a: '4', h: '3' });
    const spine = spineOn(scene, true);
    const base = spine.carrier(['A', 'B', 'C']);
    const foot = spine.foot('S', base);
    expect(foot).not.toBeNull();
    expect(foot).not.toBe('S');
    expect(spine.normal(metricLine('S', foot!), base)).toBe(true);
    expect(spine.normal(metricLine('A', 'B'), base)).toBe(false);
    expect(spine.foot('A', base)).toBe('A');
    prove(spine, (claim) => claim.kind === 'orthogonal-directions' || claim.kind === 'line-perp-plane' || claim.kind === 'in-plane');
  });
  it('reads the median of an isosceles triangle as its altitude, with the right angle at the base', () => {
    let scene = templateScene('pyramid', { n: '4', a: '4', h: '3' });
    scene = addPoint(scene, { name: 'M', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'B' } }).scene;
    const spine = new MetricSpine(createFigureSnapshot(scene, ['M'], {}, {})!, false, true);
    expect(appendIsoscelesAltitude(spine, 'S', 'M', 'A', 'B')).toBe(true);
    expect(spine.demands.some(({ binding }) => binding.kind === 'metric.isosceles-altitude')).toBe(true);
    prove(spine, (claim) => claim.kind === 'length-sq' && claim.segment.join() === 'M,S');
  });
  it('reads the apex height of a general pyramid and the hypotenuse of a right corner', () => {
    const pyramid = templateScene('parallelogram-pyramid', { a: '6', b: '4', h: '9', angle: '60', foot: 'A' });
    const spine = new MetricSpine(createFigureSnapshot(pyramid, [], {}, {})!, false, true);
    expect(spine.ensureLength('A', 'S')).toBe(true);
    prove(spine, (claim) => claim.kind === 'length-sq' && claim.segment.join() === 'A,S');
    const prism = new MetricSpine(createFigureSnapshot(templateScene('prism', { n: '6', a: '2', h: '5' }), [], {}, {})!, false, true);
    expect(appendStructuralLength(prism, 'A', 'D1')).toBe(true);
  });
  it('skips a structural fact technique whose rule the family does not register, and leaves nothing behind', () => {
    const scene = templateScene('tetrahedron', { a: '2' });
    const open = spineOn(scene, true);
    expect(open.orthogonal(['A', 'B'], ['C', 'D'])).toBe(true);
    const used = [...new Set(open.demands.map(({ binding }) => binding.kind))].sort();
    const lacking = (id: string) =>
      new MetricSpine(createFigureSnapshot(scene, [], {}, {})!, false, true, new Set(used.filter((kind) => kind !== id)));
    const plain = new MetricSpine(createFigureSnapshot(scene, [], {}, {})!, false, true, new Set(used));
    expect(plain.orthogonal(['A', 'B'], ['C', 'D'])).toBe(true);
    expect(plain.demands).toEqual(open.demands);
    const structuralRule = 'perpendicular.plane-direction';
    expect(used).toContain(structuralRule);
    const closed = lacking(structuralRule),
      start = closed.demands.length;
    expect(closed.orthogonal(['A', 'B'], ['C', 'D'])).toBe(false);
    expect(closed.demands.length).toBe(start);
  });
});
