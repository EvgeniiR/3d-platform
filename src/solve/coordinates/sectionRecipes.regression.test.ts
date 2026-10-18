import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { deserialize, serialize } from 'node:v8';
import { afterAll, describe, expect, it } from 'vitest';
import { parseExact } from '../../math/parse';
import { RAD_ONE, radMul } from '../../math/rad';
import { v3int, vEq } from '../../math/vec3';
import { COORDINATE_C2_FIXTURES, type CoordinateC2Fixture } from '../bench/references.coordinate-c2-fixtures';
import { COORDINATE_C2_REFERENCES } from '../bench/references.coordinate-c2';
import { coordinateFixtureInput } from './coordinateFixtures.testSupport';
import { planeOfSlot } from '../givenPlane';
import { CoordinateBudget } from './budget';
import { prepareCoordinate } from './sources';
import { planCoordinate } from './plan';
import { coordinateApplicationId, evaluateCoordinate, replayCoordinate, replayCoordinateCandidates } from './replay';
import type { CheckedCoordinateProof, CoordinateApplication, CoordinateCandidate } from './types';

const cache = new Map<string, readonly CheckedCoordinateProof[]>();
const fixtures = COORDINATE_C2_FIXTURES.filter((f) => f.template.id === 'cube' || f.template.id === 'box');
function proofs(fixture: CoordinateC2Fixture) {
  const previous = cache.get(fixture.id);
  if (previous) return previous;
  const input = coordinateFixtureInput(fixture),
    given = planeOfSlot(input, 'plane');
  if (typeof given === 'string') throw new Error(given);
  const budget = new CoordinateBudget();
  const prepared = prepareCoordinate(input, { kind: 'section', given }, { slice: 'c2a', budget });
  expect(prepared.status).toBe('ready');
  if (prepared.status !== 'ready') throw new Error(JSON.stringify(prepared));
  const planned = planCoordinate(prepared.source, {}, { slice: 'c2a', budget });
  expect(planned.status).toBe('complete');
  if (planned.status !== 'complete') throw new Error(JSON.stringify(planned));
  const checked = replayCoordinateCandidates(prepared.source, planned.candidates, {}, { budget });
  expect(checked.status).toBe('ok');
  if (checked.status !== 'ok') throw new Error(JSON.stringify(checked));
  cache.set(fixture.id, checked.proofs);
  return checked.proofs;
}
afterAll(() => {
  const path = process.env.COORDINATE_C2_CERTIFICATE_CACHE;
  if (!path) return;
  const previous: { certificates: Map<string, readonly CheckedCoordinateProof[]> } = existsSync(path)
    ? deserialize(readFileSync(path))
    : { certificates: new Map() };
  for (const [id, proofs] of cache) previous.certificates.set(id, proofs);
  writeFileSync(path, serialize({ schema: 1, certificates: previous.certificates }));
});
describe('finite C2a coordinate algebra recipes', () => {
  it.each(fixtures)('$id matches the independent exact area, full boundary and operation costs', (fixture) => {
    const checked = proofs(fixture),
      reference = COORDINATE_C2_REFERENCES.find((r) => r.fixture === fixture.id)!;
    expect(checked.length).toBeGreaterThan(reference.costs.length);
    for (const proof of checked) {
      const family = proof.candidate.recipe === 'box-parallelogram' ? 'parallelogram' : 'fan';
      const expected = reference.costs.find((cost) => cost.recipe === family)!;
      const boundaryCost =
        reference.costs[0].total -
        (reference.fan.length * 5 + reference.fan.length - 1 + 2) +
        reference.boundary.length * 3 +
        reference.boundary.length -
        1 +
        2;
      expect(proof.value.squared).toEqual(reference.expected.squared);
      expect(proof.cost).toBe(proof.candidate.recipe === 'polygon-vector-area' ? boundaryCost : expected.total);
      expect(proof.applications.filter((app) => app.output.kind === 'edge')).toHaveLength(12);
      const boundary = proof.applications.find((app) => app.output.kind === 'boundary')!.output;
      if (boundary.kind !== 'boundary') throw new Error('Missing boundary');
      expect(boundary.cycle).toHaveLength(reference.boundary.length);
      expect(reference.boundary.every((c) => boundary.cycle.some((p) => vEq(p.position, c.at)))).toBe(true);
      expect(proof.applications.flatMap((app) => app.introduces)).toHaveLength(expected.newCorners);
      for (const [id, position] of Object.entries(reference.authored)) {
        expect(proof.source.points[id].position).toEqual(position);
        expect(proof.applications.some((app) => app.binding.kind === 'point.affine' && app.binding.point === id)).toBe(true);
      }
    }
  });
});

function fixtureProof(id: string): CheckedCoordinateProof {
  return proofs(fixtures.find((f) => f.id === id)!)[0];
}
function corrupted(
  proof: CheckedCoordinateProof,
  kind: CoordinateApplication['binding']['kind'],
  change: (app: CoordinateApplication) => CoordinateApplication,
) {
  return { ...proof.candidate, applications: proof.applications.map((app) => (app.binding.kind === kind ? change(app) : app)) };
}
describe('C2a independent replay and shared execution bounds', () => {
  it('rejects altered coefficients, affine parents, frame, geometry, missing edges and fan coverage', () => {
    const proof = fixtureProof('cube-section-hexagon');
    const attacks: CoordinateCandidate[] = [
      corrupted(proof, 'source.division', (app) => ({
        ...app,
        output: app.output.kind === 'division' ? { ...app.output, share: RAD_ONE } : app.output,
      })),
      corrupted(proof, 'point.affine', (app) => ({ ...app, premises: [app.premises[0], app.premises[2], app.premises[1]] })),
      corrupted(proof, 'point.affine', (app) => ({
        ...app,
        output: app.output.kind === 'position' ? { ...app.output, frame: 'coord:foreign' } : app.output,
      })),
      corrupted(proof, 'point.affine', (app) => ({
        ...app,
        output: app.output.kind === 'position' ? { ...app.output, value: v3int(0, 0, 0) } : app.output,
      })),
      corrupted(proof, 'vector.sum', (app) => ({ ...app, premises: [app.premises[0], app.premises[0]] })),
      {
        ...proof.candidate,
        applications: proof.applications.filter((app) => app.id !== proof.applications.find((app) => app.output.kind === 'edge')!.id),
      },
      { ...proof.candidate, applications: [...proof.applications, proof.applications[0]] },
      { ...proof.candidate, recipe: 'box-parallelogram' },
    ];
    for (const candidate of attacks) expect(replayCoordinate(proof.source, candidate).status).toBe('invalid');
    const meeting = proof.applications.find((app) => app.binding.kind === 'edge.meet-authored')!;
    if (meeting.binding.kind !== 'edge.meet-authored') throw new Error('Expected authored meeting');
    const ordinary = { kind: 'edge.meet' as const, plane: meeting.binding.plane, edge: meeting.binding.edge };
    expect(() =>
      evaluateCoordinate(
        proof.source,
        ordinary,
        meeting.premises.slice(0, 5).map((ref) => proof.applications.find((app) => app.id === ref.app)!.output),
        () => {},
      ),
    ).toThrow();
    const copied = corrupted(proof, 'edge.meet-authored', (app) => {
      if (app.output.kind !== 'edge' || app.output.meeting.kind !== 'crossing') return app;
      return {
        ...app,
        output: { ...app.output, meeting: { ...app.output.meeting, corner: { ...app.output.meeting.corner, point: 'copy-M' } } },
      };
    });
    expect(replayCoordinate(proof.source, copied).status).toBe('invalid');
  });
  it('requires both opposite-vector equalities and their exact boundary ancestry for the cheaper root', () => {
    const checked = proofs(fixtures.find((f) => f.id === 'c2-box-horizontal-0')!);
    const proof = checked[1];
    expect(checked.slice(0, 2).map((p) => p.cost)).toEqual([69, 63]);
    expect(proof.applications.some((app) => app.binding.kind === 'area.fan-cross')).toBe(false);
    expect(checked[0].applications.some((app) => app.binding.kind === 'section.parallelogram')).toBe(false);
    for (const candidate of [
      { ...proof.candidate, applications: proof.applications.filter((app) => app.binding.kind !== 'section.parallelogram') },
      corrupted(proof, 'section.parallelogram', (app) => ({
        ...app,
        output:
          app.output.kind === 'parallelogram'
            ? { ...app.output, sides: [v3int(0, 0, 0), app.output.sides[1], app.output.sides[2], app.output.sides[3]] }
            : app.output,
      })),
      corrupted(proof, 'area.parallelogram-cross', (app) => ({ ...app, premises: [app.premises[0]] })),
      corrupted(proof, 'area.from-parallelogram', (app) => ({
        ...app,
        output: app.output.kind === 'area' ? { ...app.output, squared: RAD_ONE } : app.output,
      })),
    ])
      expect(replayCoordinate(proof.source, candidate).status).toBe('invalid');
    const negative = [...cache.values()].find(
      (proofs) =>
        !proofs.some((proof) => proof.candidate.recipe === 'box-parallelogram') &&
        proofs[0].applications.some((app) => app.output.kind === 'boundary' && app.output.cycle.length === 4),
    );
    expect(negative).toBeDefined();
    const boundary = negative![0].applications.find((app) => app.output.kind === 'boundary')!.output;
    if (boundary.kind !== 'boundary') throw new Error('Expected quadrilateral');
    expect(() =>
      evaluateCoordinate(negative![0].source, { kind: 'section.parallelogram', plane: boundary.plane }, [boundary], () => {}),
    ).toThrow();
  });
  it('keeps a complete verifiable fan when any second-candidate resource is exhausted', () => {
    const proof = fixtureProof('c2-box-horizontal-0'),
      source = proof.source;
    for (const [cap, value] of [
      ['candidates', 1],
      ['applications', proof.applications.length],
      ['primitives', 2 * proof.usage.primitives + 200],
    ] as const) {
      const budget = new CoordinateBudget({ [cap]: value });
      const planned = planCoordinate(source, {}, { slice: 'c2a', budget });
      expect(planned).toMatchObject({ status: 'bounded', cap });
      if (planned.status !== 'bounded') throw new Error('Expected allocation bound');
      expect(planned.candidates).toHaveLength(1);
      const spent = budget.usage.primitives;
      const replayed = replayCoordinateCandidates(source, planned.candidates, {}, { budget });
      expect(replayed.status).toBe('ok');
      expect(budget.usage.primitives).toBeGreaterThan(spent);
      expect(budget.usage.candidates).toBe(1);
      expect(budget.usage.applications).toBe(planned.candidates[0].applications.length);
    }
  });
  it('retains no partial candidate at the last edge, last fan application or unreserved oracle boundary', () => {
    const proof = fixtureProof('cube-section-hexagon'),
      source = proof.source;
    const lastEdge = Math.max(...proof.applications.map((app, i) => (app.output.kind === 'edge' ? i : -1)));
    for (const applications of [lastEdge, proof.applications.length - 1]) {
      const planned = planCoordinate(source, { applications }, { slice: 'c2a', budget: new CoordinateBudget({ applications }) });
      expect(planned).toMatchObject({ status: 'bounded', cap: 'applications', candidates: [] });
    }
    for (const primitives of [0, 500, proof.usage.primitives]) {
      const budget = new CoordinateBudget({ primitives });
      const planned = planCoordinate(source, {}, { slice: 'c2a', budget });
      expect(planned).toMatchObject({ status: 'bounded', cap: 'primitives', candidates: [] });
      expect(budget.usage.primitives).toBeLessThanOrEqual(primitives);
    }
  });
  it('bounds all alternative replay work with no fresh allowance per candidate and rejects invalid envelopes', () => {
    const pair = proofs(fixtures.find((f) => f.id === 'c2-box-horizontal-0')!),
      source = pair[0].source;
    expect(replayCoordinateCandidates(source, []).status).toBe('invalid');
    expect(replayCoordinateCandidates(source, [pair[0].candidate, pair[0].candidate])).toMatchObject({
      status: 'invalid',
      reason: 'candidates',
    });
    expect(replayCoordinateCandidates(source, [pair[0].candidate], { primitives: -1 })).toMatchObject({
      status: 'invalid',
      reason: 'limit',
    });
    expect(replayCoordinateCandidates(source, [pair[0].candidate, pair[1].candidate, pair[0].candidate]).status).toBe('invalid');
    const budget = new CoordinateBudget({ primitives: pair[0].usage.primitives + 100 });
    const checked = replayCoordinateCandidates(
      source,
      pair.map((p) => p.candidate),
      {},
      { budget },
    );
    expect(checked).toMatchObject({ status: 'invalid', reason: 'limit' });
    expect(budget.usage.primitives).toBeLessThanOrEqual(budget.limits.primitives);
    const other = fixtureProof('cube-section-triangle');
    expect(replayCoordinateCandidates(source, [pair[0].candidate, other.candidate]).status).toBe('invalid');
    const tight = new CoordinateBudget();
    tight.spend(2);
    expect(replayCoordinateCandidates(source, [pair[0].candidate], { primitives: 1 }, { budget: tight })).toMatchObject({
      status: 'invalid',
      reason: 'limit',
    });
    expect(tight.usage.primitives).toBe(2);
  });
  it('preserves C1 fan identities and cost 57 under the default planner while C2 explicitly admits the cost-55 alternative', () => {
    const reference = fixtureProof('school-box-diagonal-section');
    const legacy = planCoordinate(reference.source);
    expect(legacy.status).toBe('complete');
    if (legacy.status !== 'complete') throw new Error('Expected C1 plan');
    expect(legacy.candidates).toHaveLength(1);
    const retained = replayCoordinate(reference.source, legacy.candidates[0]);
    expect(retained.status).toBe('ok');
    if (retained.status !== 'ok') throw Error('Retained C1 replay failed');
    expect(retained.proof.value).toEqual(reference.value);
    expect(retained.proof.cost).toBe(57);
    expect(legacy.candidates[0].applications.some((app) => app.binding.kind === 'length.from-source')).toBe(false);
    expect(reference.applications.filter((app) => app.binding.kind === 'length.from-source')).toHaveLength(3);
    expect(reference.cost).toBe(61);
    expect(proofs(fixtures.find((f) => f.id === 'school-box-diagonal-section')!)[1].cost).toBe(55);
    const authored = fixtureProof('cube-section-hexagon');
    expect(planCoordinate(authored.source, {}, { budget: new CoordinateBudget() })).toEqual({ status: 'unsupported', reason: 'source' });
    expect(coordinateApplicationId(reference.applications[0].binding)).toBe(reference.applications[0].id);
  });
});

describe('C2a exact affine and role permutations', () => {
  it('keeps coincident demanded identities and reuses the displayed authored corner before its parent alias', () => {
    const base = fixtures.find((f) => f.id === 'c2-box-horizontal-0')!;
    const fixture: CoordinateC2Fixture = {
      ...base,
      id: 'coincident-demanded',
      extras: [
        { name: 'Q', def: { kind: 'midpoint', a: 'A', b: 'A1' } },
        { name: 'M', def: { kind: 'midpoint', a: 'Q', b: 'Q' } },
        ...base.extras.filter((p) => p.name !== 'M'),
      ],
    };
    const proof = proofs(fixture)[0];
    expect(proof.source.points.M.position).toEqual(proof.source.points.Q.position);
    expect(Object.keys(proof.source.divisions!)).toEqual(expect.arrayContaining(['Q', 'M']));
    const boundary = proof.applications.find((app) => app.output.kind === 'boundary')!.output;
    if (boundary.kind !== 'boundary') throw new Error('Boundary');
    expect(boundary.cycle.map((p) => p.point)).toContain('M');
    expect(boundary.cycle.map((p) => p.point)).not.toContain('Q');
    expect(proof.applications.flatMap((app) => app.introduces)).not.toEqual(expect.arrayContaining(['M', 'Q']));
  });
  it.each([0, 1, 2, 3])('retains all plane roles and raw direction evidence under endpoint permutation in form %i', (index) => {
    const base = fixtures.find((f) => f.id === `c2-box-horizontal-${index}`)!;
    const refs =
      index === 0
        ? ['P', 'N', 'M']
        : index === 1
          ? ['N', 'M', 'D', 'A']
          : index === 2
            ? ['M', 'D', 'A', 'B', 'A']
            : ['M', 'D', 'C', 'B', 'A'];
    const changed: CoordinateC2Fixture = {
      ...base,
      id: `reversed-form-${index}`,
      plane: { ...base.plane, refs },
      extras: base.extras.map((p) => (p.def.kind === 'midpoint' ? { ...p, def: { ...p.def, a: p.def.b, b: p.def.a } } : p)),
    };
    expect(proofs(changed).map((p) => p.value.squared)).toEqual(proofs(base).map((p) => p.value.squared));
    const proof = proofs(changed)[0];
    const equation = proof.applications.find((app) => app.output.kind === 'plane')!.output;
    expect(equation.kind).toBe('plane');
    if (index && equation.kind === 'plane') expect('through' in equation).toBe(false);
  });
  it.each([
    { a: '1+sqrt(2)+sqrt(3)', b: '2+sqrt(5)', c: '3/2', t: 'sqrt(2)/2' },
    { a: '(1+sqrt(2))*(1+sqrt(3))*(1+sqrt(5))', b: '1', c: '7/3', t: '1/2' },
    { a: '1+sqrt(2)-sqrt(2)', b: '3/2', c: 'sqrt(3)', t: '2/3' },
  ])('retains exact many-term, radical-share and cancellation arithmetic for $a', (dimensions) => {
    const base = fixtures.find((f) => f.id === 'c2-box-horizontal-3')!;
    const fixture: CoordinateC2Fixture = {
      ...base,
      id: `scalar-${dimensions.a}`,
      template: { id: 'box', params: dimensions },
      extras: [{ name: 'M', def: { kind: 'on-line', a: 'A', b: 'A1', t: dimensions.t } }],
    };
    const area = radMul(parseExact(dimensions.a), parseExact(dimensions.b));
    for (const proof of proofs(fixture)) expect(proof.value.squared).toEqual(radMul(area, area));
  });
});
