import { describe, expect, it } from 'vitest';
import { auxiliaryId, factKey, freezeSnapshot } from '../claim/identity';
import { holds } from '../claim/truth';
import { solveOrdinaryFixture } from '../claim/ordinaryFixture.testSupport';
import { replayOrdinaryAcyclicProgram as replay } from '../claim/replay';
import { createFigureSnapshot } from './figureSources';
import { ordinaryConstructorFrame } from '../planning/ordinaryConstructorFrame';
import { declareMetricSourcePlanes } from '../planning/structure/metricSourceCapabilities';
import { PILOT_PROOF_CONTEXT } from '../claim/policy';
import type { Claim, PointRecord, ProofSnapshot, RuleBinding, RuleId, Square } from '../claim/types';
import { parseExact } from '../../math/parse';
import { RAD_ONE, radSub, radEq, radMul } from '../../math/rad';
import { templateScene } from '../../test/scenes';
import { existence as pointEvidence, line, position } from './pilotIncidence';
import { PILOT_RULES } from './pilotRegistry';
import { POINT_PLANE_RULES } from './pointPlaneRegistry';
import { distanceAffineScale, distanceShareScale } from './pilotMetric';
import { PILOT_AUTHORITY, createPilotSnapshot } from './pilotSources';

const number = parseExact;
const I = (point: string, plane: string): Claim => ({ kind: 'in-plane', point, plane });
const rule = (id: RuleId) => PILOT_RULES.find((entry) => entry.id === id)!;

function fixture(a = '6', h = '4', at = 0, sign = 1, authoredCentre = true, extra?: { t: string }) {
  const scene = templateScene('pyramid', { n: '4', a, h });
  const square = [0, 1, 2, 3].map((offset) => ['A', 'B', 'C', 'D'][(at + sign * offset + 4) % 4]) as unknown as Square;
  const [A, B, C] = square;
  const centreDefinition = { kind: 'midpoint' as const, a: A, b: C };
  const centre = authoredCentre ? 'O' : auxiliaryId(centreDefinition);
  if (authoredCentre) scene.points.push({ id: centre, name: 'O', role: 'aux', def: centreDefinition });
  const midpointDefinition = { kind: 'midpoint' as const, a: A, b: B };
  const midpoint = auxiliaryId(midpointDefinition);
  const footDefinition = { kind: 'foot-line' as const, point: centre, line: line('S', midpoint) };
  const foot = auxiliaryId(footDefinition);
  const auxiliaries: Record<string, PointRecord> = {
    [midpoint]: { origin: 'auxiliary', definition: midpointDefinition },
    [foot]: { origin: 'auxiliary', definition: footDefinition },
    ...(!authoredCentre ? { [centre]: { origin: 'auxiliary' as const, definition: centreDefinition } } : {}),
  };
  if (extra) scene.points.push({ id: 'Q', name: 'Q', role: 'aux', def: { kind: 'on-line', a: A, b: centre, t: extra.t } });
  const selected = [...(authoredCentre ? [centre] : []), ...(extra ? ['Q'] : []), 'S', A, B, C];
  const snapshot = createPilotSnapshot(
    scene,
    selected,
    {
      base: { triple: ['A', 'B', 'C'] },
      face: { triple: ['S', A, B] },
      vertical: { triple: ['S', centre, midpoint] },
    },
    auxiliaries,
  )!;
  expect(snapshot).not.toBeNull();
  return { scene, snapshot, selected, square, centre, midpoint, foot, A, B, C };
}

/** Every logical hypothesis is removed independently, even when the output remains coordinate-true. */
function checked(snapshot: ProofSnapshot, binding: RuleBinding, premises: readonly Claim[]): readonly Claim[] {
  const implementation = rule(binding.kind);
  const result = implementation.check(snapshot, binding, premises);
  expect(result, binding.kind).not.toBeNull();
  result!.outputs.forEach((claim) => expect(holds(snapshot, claim), binding.kind).toBe(true));
  premises.forEach((_claim, index) =>
    expect(
      implementation.check(
        snapshot,
        binding,
        premises.filter((_entry, at) => at !== index),
      ),
      `${binding.kind} missing ${index}`,
    ).toBeNull(),
  );
  return result!.outputs;
}

function chain(f: ReturnType<typeof fixture>) {
  const { snapshot: s, square, centre: o, midpoint: m, foot: h, A, B, C } = f;
  const sources = Object.keys(s.sources).flatMap((source) => checked(s, { kind: 'source.admit', source }, []));
  const division =
    sources.find((claim) => claim.kind === 'division' && claim.point === o) ??
    checked(s, { kind: 'construction.midpoint', point: o, a: A, b: C }, [])[0];
  const [centre] = checked(s, { kind: 'square.centre', square, centre: o }, [{ kind: 'square', cycle: square }, division]);
  const [midpoint] = checked(s, { kind: 'construction.midpoint', point: m, a: A, b: B }, []);
  const side = sources.find((claim) => claim.kind === 'length-sq' && factKey(claim) === factKey({ ...claim, segment: line(A, B) }))!;
  const [radiusOrthogonal, radius] = checked(s, { kind: 'square.midpoint-radius', square, centre: o, midpoint: m }, [
    { kind: 'square', cycle: square },
    centre,
    midpoint,
    side,
  ]);
  const [height] = checked(
    s,
    { kind: 'pyramid.stated-height', apex: 'S', centre: o, base: (s.figure as { basePlane: string }).basePlane },
    [centre],
  );
  const [heightPerpendicular] = checked(s, { kind: 'pyramid.height-direction', apex: 'S', centre: o, base: 'base' }, [centre]);
  const [mOnAB] = checked(s, { kind: 'incidence.affine', point: m, carrier: { kind: 'line', line: line(A, B) } }, [
    midpoint,
    ...[A, B].map((point) => checked(s, { kind: 'incidence.definition', point, carrier: { kind: 'line', line: line(A, B) } }, [])[0]),
  ]);
  const [abInBase] = checked(
    s,
    { kind: 'incidence.line-in-plane', line: line(A, B), plane: 'base' },
    line(A, B).map((point) => I(point, 'base')),
  );
  const [heightOrthogonal] = checked(s, { kind: 'perpendicular.plane-direction', normal: line('S', o), line: line(A, B), plane: 'base' }, [
    heightPerpendicular,
    abInBase,
  ]);
  const evidence = (...ids: string[]) => pointEvidence(s, ids, [division, midpoint])!;
  const existence = evidence('S', o, m);
  const inVertical = (point: string) =>
    checked(s, { kind: 'incidence.definition', point, carrier: { kind: 'plane', plane: 'vertical' } }, existence)[0];
  const soInVertical = checked(
    s,
    { kind: 'incidence.line-in-plane', line: line('S', o), plane: 'vertical' },
    line('S', o).map(inVertical),
  )[0];
  const omInVertical = checked(s, { kind: 'incidence.line-in-plane', line: line(o, m), plane: 'vertical' }, line(o, m).map(inVertical))[0];
  const onSO = checked(
    s,
    { kind: 'incidence.definition', point: o, carrier: { kind: 'line', line: line('S', o) } },
    o === 'O' ? [] : [division],
  )[0];
  const onOM = checked(
    s,
    { kind: 'incidence.definition', point: o, carrier: { kind: 'line', line: line(o, m) } },
    evidence(...line(o, m)),
  )[0];
  const [abPerpVertical] = checked(
    s,
    { kind: 'perpendicular.two-directions', line: line(A, B), first: line('S', o), second: line(o, m), plane: 'vertical', intersection: o },
    [heightOrthogonal, radiusOrthogonal, soInVertical, omInVertical, onSO, onOM],
  );
  const [foot, hOnSM, ohOrthogonalSM] = checked(
    s,
    { kind: 'construction.foot-line', point: o, line: line('S', m), foot: h },
    evidence(o, ...line('S', m)),
  );
  const smInVertical = checked(
    s,
    { kind: 'incidence.line-in-plane', line: line('S', m), plane: 'vertical' },
    line('S', m).map(inVertical),
  )[0];
  const hInVertical = checked(s, { kind: 'incidence.point-on-contained-line', point: h, line: line('S', m), plane: 'vertical' }, [
    hOnSM,
    smInVertical,
  ])[0];
  const mInFace = checked(s, { kind: 'incidence.affine', point: m, carrier: { kind: 'plane', plane: 'face' } }, [
    midpoint,
    I(A, 'face'),
    I(B, 'face'),
  ])[0];
  const smInFace = checked(
    s,
    { kind: 'incidence.line-in-plane', line: line('S', m), plane: 'face' },
    line('S', m).map((point) => (point === m ? mInFace : I('S', 'face'))),
  )[0];
  const hInFace = checked(s, { kind: 'incidence.point-on-contained-line', point: h, line: line('S', m), plane: 'face' }, [
    hOnSM,
    smInFace,
  ])[0];
  const ohInVertical = checked(
    s,
    { kind: 'incidence.line-in-plane', line: line(o, h), plane: 'vertical' },
    line(o, h).map((point) => (point === h ? hInVertical : inVertical(o))),
  )[0];
  const ohOrthogonalAB = checked(s, { kind: 'perpendicular.plane-direction', normal: line(A, B), line: line(o, h), plane: 'vertical' }, [
    abPerpVertical,
    ohInVertical,
  ])[0];
  const abInFace = checked(
    s,
    { kind: 'incidence.line-in-plane', line: line(A, B), plane: 'face' },
    line(A, B).map((point) => I(point, 'face')),
  )[0];
  const mOnSM = checked(s, { kind: 'incidence.definition', point: m, carrier: { kind: 'line', line: line('S', m) } }, [midpoint])[0];
  const ohPerpFace = checked(
    s,
    { kind: 'perpendicular.two-directions', line: line(o, h), first: line(A, B), second: line('S', m), plane: 'face', intersection: m },
    [ohOrthogonalAB, ohOrthogonalSM, abInFace, smInFace, mOnAB, mOnSM],
  )[0];
  const oInBase = checked(s, { kind: 'incidence.affine', point: o, carrier: { kind: 'plane', plane: 'base' } }, [
    division,
    I(A, 'base'),
    I(C, 'base'),
  ])[0];
  const mInBase = checked(s, { kind: 'incidence.affine', point: m, carrier: { kind: 'plane', plane: 'base' } }, [
    midpoint,
    I(A, 'base'),
    I(B, 'base'),
  ])[0];
  const omInBase = checked(
    s,
    { kind: 'incidence.line-in-plane', line: line(o, m), plane: 'base' },
    line(o, m).map((point) => (point === o ? oInBase : mInBase)),
  )[0];
  const right = checked(s, { kind: 'perpendicular.plane-direction', normal: line('S', o), line: line(o, m), plane: 'base' }, [
    heightPerpendicular,
    omInBase,
  ])[0];
  const hypotenuse = checked(s, { kind: 'metric.pythagoras', at: o, a: 'S', b: m }, [right, height, radius])[0];
  const altitude = checked(s, { kind: 'metric.right-triangle-altitude', at: o, a: 'S', b: m, foot: h }, [
    right,
    height,
    radius,
    hypotenuse,
    foot,
  ])[0];
  const distance = checked(s, { kind: 'distance.perpendicular', point: o, foot: h, plane: 'face' }, [hInFace, ohPerpFace, altitude])[0];
  const far = checked(s, { kind: 'distance.affine-scale', point: o, a: A, b: C, plane: 'face', inverse: true }, [
    I(A, 'face'),
    division,
    distance,
  ])[0];
  return { distance, far, right, height, radius, hypotenuse, foot, altitude };
}

describe('typed mathematical pilot rules', () => {
  it('finds the far-vertex proof with the shared default budgets', () => {
    const f = fixture();
    const source = ordinaryConstructorFrame(
      declareMetricSourcePlanes(
        createFigureSnapshot(
          f.scene,
          f.selected,
          f.snapshot.planes,
          Object.fromEntries(Object.entries(f.snapshot.points).filter(([, point]) => point.origin === 'auxiliary')),
          'definition-arena-v1',
        )!,
      ),
    )!;
    expect(PILOT_AUTHORITY.validate(source)).toBe(true);
    expect(source.sources).toEqual(f.snapshot.sources);
    expect(source.points).toEqual(f.snapshot.points);
    const found = solveOrdinaryFixture({
      snapshot: source,
      root: { kind: 'distance-sq', point: f.C, plane: 'face' },
      rules: PILOT_RULES,
      authority: PILOT_AUTHORITY,
      context: PILOT_PROOF_CONTEXT,
      goal: (claim) => claim.kind === 'distance-sq' && claim.point === f.C && claim.plane === 'face',
    });
    expect(found.status, JSON.stringify(found.stats)).toBe('proved');
    expect(found.stats.caps.filter((cap) => cap !== 'alternatives')).toEqual([]);
    expect(found.ordinary.agenda.caps).toEqual([]);
    if (found.status !== 'proved') throw Error(found.status);
    expect(found.value).toEqual({ kind: 'distance-sq', point: f.C, plane: 'face', value: number('576/25') });
    expect(found.proof.applications.some((app) => app.rule === 'metric.right-triangle-altitude')).toBe(true);
    expect(
      replay(found.snapshot, found.candidate, found.store, PILOT_RULES, undefined, PILOT_AUTHORITY, { context: PILOT_PROOF_CONTEXT }).ok,
    ).toBe(true);
  });
  it('keeps bounded search identical when semantic record and registry orders are reversed', () => {
    const f = fixture('6', '4', 0, 1, false);
    const { id: _id, ...input } = f.snapshot;
    const reverse = <T>(record: Readonly<Record<string, T>>) => Object.fromEntries(Object.entries(record).reverse());
    const reordered = freezeSnapshot({
      ...input,
      points: reverse(input.points),
      planes: reverse(input.planes),
      sources: reverse(input.sources),
    });
    expect(reordered.id).toBe(f.snapshot.id);
    const root = { kind: 'division' as const, point: f.midpoint, a: f.A, b: f.B, t: number('1/2') };
    const goal = (claim: Claim) => factKey(claim) === factKey(root);
    const run = (snapshot: ProofSnapshot, reversed: boolean) =>
      solveOrdinaryFixture({
        snapshot,
        root,
        rules: reversed ? [...PILOT_RULES].reverse() : PILOT_RULES,
        authority: PILOT_AUTHORITY,
        context: PILOT_PROOF_CONTEXT,
        goal,
        limits: { applications: 1 },
      });
    const first = run(f.snapshot, false),
      second = run(reordered, true);
    expect(first.status).toBe('proved');
    expect(second.status).toBe('proved');
    if (first.status === 'proved' && second.status === 'proved') {
      expect(second.value).toEqual(root);
      expect(second.candidate).toEqual(first.candidate);
      expect(second.proof.applications.map((app) => app.binding)).toEqual(first.proof.applications.map((app) => app.binding));
    }
  });
  it('rejects false or negative metric premises and a foot supplied only by coordinates', () => {
    const f = fixture();
    const proof = chain(f);
    const binding: RuleBinding = { kind: 'metric.right-triangle-altitude', at: f.centre, a: 'S', b: f.midpoint, foot: f.foot };
    for (const value of ['0', '-9', '10']) {
      const falseLeg: Claim = { kind: 'length-sq', segment: line(f.centre, f.midpoint), value: number(value) };
      expect(rule(binding.kind).check(f.snapshot, binding, [proof.right, proof.height, falseLeg, proof.hypotenuse, proof.foot])).toBeNull();
      const falseHypotenuse: Claim = { kind: 'length-sq', segment: line('S', f.midpoint), value: number(value) };
      expect(
        rule(binding.kind).check(f.snapshot, binding, [proof.right, proof.height, proof.radius, falseHypotenuse, proof.foot]),
      ).toBeNull();
    }
    const { id: _id, ...input } = f.snapshot;
    const coordinateFoot = freezeSnapshot({
      ...input,
      points: { ...input.points, [f.foot]: { origin: 'given', definition: { kind: 'fixed', position: position(f.snapshot, f.foot)! } } },
    });
    const midpoint = rule('construction.midpoint').check(
      f.snapshot,
      { kind: 'construction.midpoint', point: f.midpoint, a: f.A, b: f.B },
      [],
    )!.outputs[0];
    expect(
      rule('construction.foot-line').check(
        coordinateFoot,
        { kind: 'construction.foot-line', point: f.centre, line: line('S', f.midpoint), foot: f.foot },
        [midpoint],
      ),
    ).toBeNull();
    expect(rule(binding.kind).check(coordinateFoot, binding, [proof.right, proof.height, proof.radius, proof.hypotenuse])).toBeNull();
  });
  it('derives the full perpendicular and area argument for every side, orientation, scale and dimension', () => {
    for (const [a, h] of [
      ['6', '4'],
      ['1', '1'],
      ['2', '3'],
      ['10', '7'],
      ['2*sqrt(2)', 'sqrt(3)'],
    ])
      for (let at = 0; at < 4; at++)
        for (const sign of [1, -1])
          for (const authored of [true, false]) {
            const f = fixture(a, h, at, sign, authored);
            const proof = chain(f);
            expect(proof.distance.kind).toBe('distance-sq');
            if (a === '6' && h === '4' && proof.distance.kind === 'distance-sq')
              expect(radEq(proof.distance.value, number('144/25'))).toBe(true);
            if (proof.distance.kind === 'distance-sq' && proof.far.kind === 'distance-sq')
              expect(radEq(proof.far.value, radMul(number('4'), proof.distance.value))).toBe(true);
          }
  });
  it('scales signed directed distances forward and inversely without a same-side assumption', () => {
    for (const t of ['-5', '-2', '-sqrt(2)', '-1/2', '0', '1/3', '1', '2', '7/2']) {
      const f = fixture('6', '4', 0, 1, true, { t });
      const division: Claim = { kind: 'division', point: 'Q', a: f.A, b: f.centre, t: number(t) };
      const distance: Claim = { kind: 'distance-sq', point: f.centre, plane: 'face', value: number('144/25') };
      const forward = checked(f.snapshot, { kind: 'distance.share-scale', point: 'Q', a: f.A, b: f.centre, plane: 'face' }, [
        I(f.A, 'face'),
        division,
        distance,
      ])[0];
      if (forward.kind !== 'distance-sq') throw new Error('Expected squared distance');
      const reversed: Claim = { kind: 'division', point: 'Q', a: f.centre, b: f.A, t: radSub(RAD_ONE, number(t)) };
      expect(
        checked(f.snapshot, { kind: 'distance.share-scale', point: 'Q', a: f.A, b: f.centre, plane: 'face' }, [
          I(f.A, 'face'),
          reversed,
          distance,
        ]),
      ).toEqual([forward]);
      expect(radEq(forward.value, radMul(radMul(number(t), number(t)), number('144/25')))).toBe(true);
      const inverse: RuleBinding = { kind: 'distance.affine-scale', point: 'Q', a: f.A, b: f.centre, plane: 'face', inverse: true };
      if (t === '0') expect(rule(inverse.kind).check(f.snapshot, inverse, [I(f.A, 'face'), division, forward])).toBeNull();
      else expect(checked(f.snapshot, inverse, [I(f.A, 'face'), division, forward])).toEqual([distance]);
    }
  });
  it('uses membership for zero distance and rejects invalid planes', () => {
    const f = fixture();
    expect(
      rule('incidence.definition').check(
        f.snapshot,
        { kind: 'incidence.definition', point: 'A', carrier: { kind: 'line', line: ['A', 'A'] } },
        [],
      ),
    ).toBeNull();
    checked(f.snapshot, { kind: 'distance.zero', point: f.A, plane: 'face' }, [I(f.A, 'face')]);
    const bad = freezeSnapshot({ ...f.snapshot, planes: { ...f.snapshot.planes, face: { triple: ['A', 'A', 'B'] } } });
    expect(rule('distance.zero').check(bad, { kind: 'distance.zero', point: 'A', plane: 'face' }, [I('A', 'face')])).toBeNull();
    expect(
      rule('distance.zero').check(f.snapshot, { kind: 'distance.zero', point: f.centre, plane: 'missing' }, [I(f.centre, 'missing')]),
    ).toBeNull();
  });
});

describe('the two prices of scaling a distance along a line', () => {
  it('prices the height share as the derivation it abbreviates and the distance scaling as one step', () => {
    const rules = new Map(POINT_PLANE_RULES.map((entry) => [entry.id, entry.cost]));
    // introduction (2) + similarity + parallel transfer + the projection lemma (1); a later reprice of the
    // derivation cannot silently put the abbreviation below it.
    expect(distanceShareScale.cost).toBe(2 + rules.get('similarity.parallel-division')! + rules.get('perpendicular.parallel-normal')! + 1);
    expect(distanceAffineScale.cost).toBe(1);
  });
});
