/** Exact area and provenance contracts exercise ordinary discovery, without a private section executor. */
import { describe, expect, it } from 'vitest';
import { parseExact as q } from '../../math/parse';
import { RAD_ONE, radAdd, radDiv, radEq, radMul, radSquare, radSub } from '../../math/rad';
import { vDot } from '../../math/vec3';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { factKey, planeId, stableKey } from '../claim/identity';
import { replay } from '../claim/replay';
import { holds } from '../claim/truth';
import type { Claim, Triple } from '../claim/types';
import { planeNormal } from '../rules/pilotIncidence';
import { projectionDivision } from '../rules/projectionDivision';
import { SECTION_AUTHORITY, sectionCapability } from '../rules/sectionSources';
import { sectionGoalPolicy } from './goalPolicy';
import { sectionBase, sectionInput, rebuild } from './prepare.testSupport';
import { sectionProofFixture } from './proof.testSupport';
import { SECTION_RULES } from './registry';
import { cubeCornerInventory } from './traceCertificate.testSupport';
import { sectionTraceProofCertificate } from './traceCertificate';

function authenticatedArea(input: ReturnType<typeof sectionInput>, expected: string) {
  const checked = sectionProofFixture({ ...input, chapter: 'perpendicularity' });
  expect(radEq(checked.claim.value, q(expected))).toBe(true);
  expect(SECTION_AUTHORITY.validate(checked.snapshot)).toBe(true);
  expect(sectionTraceProofCertificate(checked.snapshot, checked.proof)).not.toBeNull();
  expect(
    replay(
      checked.snapshot,
      checked.candidate,
      checked.store,
      SECTION_RULES,
      { auxiliaries: 3, goalCorners: checked.snapshot.section!.goalCorners.length },
      SECTION_AUTHORITY,
      { context: checked.context, goalPolicy: sectionGoalPolicy(checked.snapshot, checked.context) },
    ).ok,
  ).toBe(true);
  const root = checked.store[checked.proof.root.app];
  expect(root.outputs[checked.proof.root.output].kind).toBe('section-area-sq');
  const binding = root.binding;
  const premises = root.premises.map((port) => checked.store[port.app].outputs[port.output]);
  const rule = SECTION_RULES.find((rule) => rule.id === binding.kind)!;
  for (let index = 0; index < premises.length; index++)
    expect(
      rule.check(
        checked.snapshot,
        binding,
        premises.filter((_claim, at) => at !== index),
      ),
      `area root missing ${index}`,
    ).toBeNull();
  return checked;
}
function rejectDeletedEvidence(checked: ReturnType<typeof sectionProofFixture>) {
  const boundary = checked.proof.applications.find((app) => app.rule === 'section.boundary')!;
  const divisions = checked.proof.applications.filter((app) =>
    app.outputs.some(
      (claim) => claim.kind === 'division' && checked.snapshot.section!.goalCorners.some((role) => role.point === claim.point),
    ),
  );
  expect(divisions.length).toBeGreaterThan(0);
  for (const removed of [boundary, ...divisions]) {
    const store = { ...checked.store };
    delete store[removed.id];
    expect(
      replay(
        checked.snapshot,
        checked.candidate,
        store,
        SECTION_RULES,
        { auxiliaries: 3, goalCorners: checked.snapshot.section!.goalCorners.length },
        SECTION_AUTHORITY,
        { context: checked.context, goalPolicy: sectionGoalPolicy(checked.snapshot, checked.context) },
      ).ok,
      `deleted ${removed.rule}`,
    ).toBe(false);
  }
}

describe('shared cube area discovery', () => {
  it('replays the complete exact area and cannot replace deleted boundary or corner evidence by coordinates', () => {
    rejectDeletedEvidence(authenticatedArea(sectionInput(), '2028'));
  });
  it('normalizes a reversed authored share without changing the exact area', () => {
    const scene = structuredClone(sectionInput().scene!);
    scene.points.find((point) => point.id === 'K')!.def = { kind: 'on-line', a: 'A1', b: 'A', t: '2/3' };
    authenticatedArea(assembleSolveInput({ scene, slots: { plane: { form: 'parallel-plane', refs: ['K', 'A1', 'B', 'C1'] } } }), '2028');
  });
  it('uses the native role frame when the cutting plane is specified from a different cube edge', () => {
    const scene = structuredClone(sectionInput().scene!);
    scene.points.find((point) => point.id === 'K')!.def = { kind: 'on-line', a: 'A', b: 'B', t: '1/3' };
    authenticatedArea(assembleSolveInput({ scene, slots: { plane: { form: 'parallel-plane', refs: ['K', 'B', 'D', 'C1'] } } }), '2028');
  });
  it('keeps the exact scaled formula as an independent oracle', () => {
    const a = q('5/2'),
      t = q('2/5');
    const factor = radSub(radAdd(q('1/2'), t), radSquare(t));
    const checked = sectionProofFixture(sectionInput('cube', '2/5', '5/2'));
    expect(radEq(checked.claim.value, radMul(q('3'), radMul(radSquare(radSquare(a)), radSquare(factor))))).toBe(true);
    expect(checked.proof.applications.some((app) => app.rule === 'metric.affine-length')).toBe(false);
  });
  it('retains the original signed projection theorem and refuses exchanged endpoint feet or missing correspondences', () => {
    const base = sectionBase(),
      capability = sectionCapability(base)!;
    if (capability.family !== 'cube-parallel-triangle' || base.figure?.kind !== 'box') throw Error('Expected cube roles');
    // Semantic definitions form an independent theorem fixture, never a discovery recipe or accepted proof.
    const inventory = cubeCornerInventory(capability.roles, base.figure),
      p = inventory.points;
    const snapshot = rebuild(base, {
      points: { ...base.points, ...inventory.auxiliaries, ...inventory.areaTail.auxiliaries },
      planes: { ...base.planes, ...inventory.planes },
    });
    const plane = planeId([p.A, p.B, p.C] as Triple);
    const fixtures = [
      { point: p.U, a: p.D1, b: p.C1, foot: inventory.areaTail.points.U0, firstFoot: p.D, secondFoot: p.C, t: '1/3' },
      { point: p.V, a: p.A1, b: p.D1, foot: inventory.areaTail.points.V0, firstFoot: p.A, secondFoot: p.D, t: '2/3' },
    ];
    for (const fixture of fixtures) {
      const { t, ...roles } = fixture;
      const binding = { kind: 'projection.division' as const, ...roles, plane };
      const premises: Claim[] = [
        { kind: 'division', point: roles.point, a: roles.a, b: roles.b, t: q(t) },
        { kind: 'foot-plane', point: roles.a, foot: roles.firstFoot, plane },
        { kind: 'foot-plane', point: roles.b, foot: roles.secondFoot, plane },
        { kind: 'foot-plane', point: roles.point, foot: roles.foot, plane },
      ];
      expect(premises.every((claim) => holds(snapshot, claim))).toBe(true);
      const checked = projectionDivision.check(snapshot, binding, premises);
      expect(checked?.outputs).toHaveLength(1);
      expect(checked?.outputs.every((claim) => holds(snapshot, claim))).toBe(true);
      expect(
        projectionDivision.check(snapshot, { ...binding, firstFoot: binding.secondFoot, secondFoot: binding.firstFoot }, premises),
      ).toBeNull();
      for (let index = 0; index < premises.length; index++)
        expect(
          projectionDivision.check(
            snapshot,
            binding,
            premises.filter((_claim, at) => at !== index),
          ),
        ).toBeNull();
    }
    // These coordinate computations are independent exact oracles for the old projection geometry, never proof premises.
    const first = planeNormal(snapshot, base.section!.plane)!,
      second = planeNormal(snapshot, plane)!;
    expect(radEq(radDiv(radSquare(vDot(first, second)), radMul(vDot(first, first), vDot(second, second)))!, q('1/3'))).toBe(true);
    expect(
      ['5/4', '-1/4'].some((t) => holds(snapshot, { kind: 'division', point: inventory.areaTail.points.H, a: p.P, b: p.Q, t: q(t) })),
    ).toBe(true);
  });
});

describe('shared pyramid area discovery', () => {
  it.each([
    { a: '6', h: '6', midpoint: 'M', expected: '216' },
    { a: '2', h: '5', midpoint: '0', expected: '22/3' },
    { a: 'sqrt(2)', h: '3/2', midpoint: 'M', expected: '25/36' },
  ])('replays the complete pyramid area for $a/$h with authored midpoint $midpoint', ({ a, h, midpoint, expected }) => {
    const scene = templateScene('pyramid', { n: '4', a, h });
    scene.points.push({ id: midpoint, name: 'Authored midpoint', role: 'aux', def: { kind: 'midpoint', a: 'S', b: 'B' } });
    const checked = authenticatedArea(
      assembleSolveInput({ scene, slots: { plane: { form: 'parallel-line', refs: [midpoint, 'C', 'B', 'D'] } } }),
      expected,
    );
    const cycle = checked.recipe.cycle;
    const triangle = cycle.slice(0, 3) as unknown as Triple;
    const fan = SECTION_RULES.find((rule) => rule.id === 'section.area-fan')!;
    expect(
      fan.check(checked.snapshot, { kind: 'section.area-fan', cycle, triangles: [triangle, triangle] }, [
        { kind: 'triangle-area-sq', triangle, value: RAD_ONE },
      ]),
    ).toBeNull();
    rejectDeletedEvidence(checked);
    for (const app of checked.proof.applications.filter((app) =>
      ['area.base-altitude', 'section.area-fan', 'section.area-perpendicular-diagonals'].includes(app.rule),
    )) {
      const rule = SECTION_RULES.find((rule) => rule.id === app.rule)!;
      const premises = app.premises.map((port) => checked.store[port.app].outputs[port.output]);
      for (let index = 0; index < premises.length; index++)
        expect(
          stableKey(
            rule.check(
              checked.snapshot,
              app.binding,
              premises.filter((_claim, at) => at !== index),
            )?.outputs,
          ),
        ).not.toBe(stableKey(app.outputs));
    }
    expect(factKey(checked.claim)).toContain('section-area-sq');
  });
});
