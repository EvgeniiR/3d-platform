import { describe, expect, it } from 'vitest';
import { ordinaryConstructorFrame } from './ordinaryConstructorFrame';
import { declareMetricSourcePlanes } from './structure/metricSourceCapabilities';
import { templateScene } from '../../test/scenes';
import { parseExact } from '../../math/parse';
import { toolClassOf } from '../claim/toolClasses';
import { factShape } from '../claim/factShape';
import { planeId } from '../claim/identity';
import { PILOT_PROOF_CONTEXT } from '../claim/policy';
import { replayOrdinaryAcyclicProgram as replay } from '../claim/replay';
import { solveOrdinaryFixture } from '../claim/ordinaryFixture.testSupport';
import { holds } from '../claim/truth';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { ANGLE_RULES } from '../angles/registry';
import type { ClaimPattern, LineRef, PlaneRecord, ProofSnapshot, RuleRegistry } from '../claim/types';
import type { Scene } from '../../model/types';
import { addPoint } from '../../model/sceneObjects';

const source = (scene: Scene, selected: readonly string[] = [], planes: Record<string, PlaneRecord> = {}) =>
  ordinaryConstructorFrame(declareMetricSourcePlanes(createFigureSnapshot(scene, selected, planes, {}, 'definition-arena-v1')!))!;
function attempt(snapshot: ProofSnapshot, root: ClaimPattern, rules: RuleRegistry = ANGLE_RULES) {
  return solveOrdinaryFixture({
    snapshot,
    root,
    rules,
    authority: FIGURE_AUTHORITY,
    context: PILOT_PROOF_CONTEXT,
    goal: (claim) => factShape(claim) === factShape(root),
  });
}
function prove(snapshot: ProofSnapshot, root: ClaimPattern) {
  const found = attempt(snapshot, root);
  expect(found.status, JSON.stringify({ root, status: found.status, reason: found.status === 'not-found' ? found.reason : '' })).toBe(
    'proved',
  );
  if (found.status !== 'proved') throw Error(found.status);
  expect(replay(found.snapshot, found.candidate, found.store, ANGLE_RULES, {}, FIGURE_AUTHORITY, { context: PILOT_PROOF_CONTEXT }).ok).toBe(
    true,
  );
  expect(holds(found.snapshot, found.value)).toBe(true);
  return found;
}
function proveOrthogonal(scene: Scene, first: LineRef, second: LineRef) {
  const result = prove(source(scene, [...first, ...second]), { kind: 'orthogonal-directions', first, second });
  expect(result.proof.applications.filter(({ rule }) => toolClassOf(rule)).map(({ rule }) => rule)).toEqual([]);
  return result;
}

describe('ordinary structural metric facts', () => {
  it.each([
    [
      ['A', 'F'],
      ['A', 'C'],
    ],
    [
      ['A', 'F'],
      ['A', 'C1'],
    ],
    [
      ['A', 'F'],
      ['B', 'B1'],
    ],
  ] as const)('proves regular hexagonal prism perpendiculars %s and %s from school rules', (first, second) => {
    proveOrthogonal(templateScene('prism', { n: '6', a: '2', h: '5' }), first, second);
  });
  it('proves square diagonals and the opposite edges of a regular tetrahedron perpendicular', () => {
    proveOrthogonal(templateScene('cube', { a: '3' }), ['A', 'C'], ['B', 'D']);
    proveOrthogonal(templateScene('tetrahedron', { a: '2' }), ['A', 'B'], ['C', 'D']);
  });
  it('proves regular pyramid perpendiculars through the axial plane', () => {
    proveOrthogonal(templateScene('pyramid', { n: '4', a: '4', h: '3' }), ['A', 'C'], ['B', 'D']);
    proveOrthogonal(templateScene('pyramid', { n: '6', a: '2', h: '3' }), ['A', 'F'], ['A', 'C']);
  });
  it('requires original theorem evidence for the structural tetrahedron argument', () => {
    const result = proveOrthogonal(templateScene('tetrahedron', { a: '2' }), ['A', 'B'], ['C', 'D']);
    const source = result.proof.applications.find(({ rule }) => rule === 'source.admit')!;
    expect(
      replay(
        result.snapshot,
        { ...result.candidate, applications: result.candidate.applications.filter((id) => id !== source.id) },
        result.store,
        ANGLE_RULES,
        {},
        FIGURE_AUTHORITY,
        { context: PILOT_PROOF_CONTEXT },
      ).ok,
    ).toBe(false);
  });
  it('rejects a false perpendicular without changing the source or poisoning a later true argument', () => {
    const scene = templateScene('prism', { n: '6', a: '2', h: '5' }),
      original = structuredClone(scene),
      snapshot = source(scene);
    const before = structuredClone(snapshot);
    expect(attempt(snapshot, { kind: 'orthogonal-directions', first: ['A', 'B'], second: ['A', 'D1'] }).status).not.toBe('proved');
    expect(snapshot).toEqual(before);
    prove(snapshot, { kind: 'orthogonal-directions', first: ['A', 'F'], second: ['A', 'C'] });
    expect(scene).toEqual(original);
  });
  it('derives the plane normal and both a proper and an in-plane projection foot', () => {
    const triple = ['A', 'B', 'C'] as const,
      plane = planeId(triple);
    // The apex distance is the stated height, read through the normal of the base; a foot claim is not needed for it.
    const plain = prove(source(templateScene('pyramid', { n: '4', a: '4', h: '3' }), ['S', ...triple], { [plane]: { triple } }), {
      kind: 'distance-sq',
      point: 'S',
      plane,
    });
    expect(plain.value).toMatchObject({ kind: 'distance-sq', value: parseExact('9') });
    // The proper foot of the apex is the centre of the base: the plane normal and the foot claim are demanded of the named centre.
    const scene = addPoint(templateScene('pyramid', { n: '4', a: '4', h: '3' }), {
      name: 'O',
      role: 'aux',
      def: { kind: 'midpoint', a: 'A', b: 'C' },
    }).scene;
    const snapshot = source(scene, ['S', 'O', ...triple], { [plane]: { triple } });
    const result = prove(snapshot, { kind: 'foot-plane', point: 'S', plane, foot: 'O' });
    const foot = result.proof.applications
      .flatMap(({ outputs }) => outputs)
      .find((claim) => claim.kind === 'foot-plane' && claim.point === 'S' && claim.plane === plane);
    if (!foot || foot.kind !== 'foot-plane') throw Error('Expected the proved pyramid altitude foot');
    expect(foot.foot).toBe('O');
    prove(result.snapshot, { kind: 'line-perp-plane', line: ['S', 'O'], plane });
    expect(attempt(snapshot, { kind: 'line-perp-plane', line: ['A', 'B'], plane }).status).not.toBe('proved');
    // A point of the plane is its own foot; the claim language states it as membership, never as a degenerate foot.
    prove(snapshot, { kind: 'in-plane', point: 'A', plane });
  });
  it('reads the isosceles median as an altitude with the right angle at the base', () => {
    let scene = templateScene('pyramid', { n: '4', a: '4', h: '3' });
    scene = addPoint(scene, { name: 'M', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'B' } }).scene;
    const snapshot = source(scene, ['M', 'S']);
    const length = prove(snapshot, { kind: 'length-sq', segment: ['M', 'S'] });
    expect(length.value).toMatchObject({ kind: 'length-sq', value: parseExact('13') });
    const altitude = prove(snapshot, { kind: 'orthogonal-directions', first: ['M', 'S'], second: ['A', 'B'] });
    for (const result of [length, altitude])
      expect(result.proof.applications.filter(({ rule }) => toolClassOf(rule)).map(({ rule }) => rule)).toEqual([]);
  });
  it('reads a general pyramid apex height and a right-prism hypotenuse from their actual source', () => {
    const pyramid = templateScene('parallelogram-pyramid', { a: '6', b: '4', h: '9', angle: '60', foot: 'A' });
    const height = prove(source(pyramid), { kind: 'length-sq', segment: ['A', 'S'] });
    expect(height.value).toMatchObject({ kind: 'length-sq', value: parseExact('81') });
    const hypotenuse = prove(source(templateScene('prism', { n: '6', a: '2', h: '5' })), { kind: 'length-sq', segment: ['A', 'D1'] });
    expect(hypotenuse.value).toMatchObject({ kind: 'length-sq', value: parseExact('41') });
  });
  it('does not replay a structural fact after its original theorem is removed from the family registry', () => {
    const result = proveOrthogonal(templateScene('tetrahedron', { a: '2' }), ['A', 'B'], ['C', 'D']);
    const structural = result.proof.applications.find((app) => app.id === result.proof.root.app)!;
    expect(structural.rule).not.toBe('source.admit');
    const lacking = ANGLE_RULES.filter(({ id }) => id !== structural.rule);
    expect(
      replay(result.snapshot, result.candidate, result.store, lacking, {}, FIGURE_AUTHORITY, { context: PILOT_PROOF_CONTEXT }).ok,
    ).toBe(false);
  });
});
