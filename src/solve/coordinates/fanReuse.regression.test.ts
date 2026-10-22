/**
 * A fan triangle of a coordinate section takes a side or the whole cross product from the plane's own
 * directions only by point identity, with the sign it has; equal vectors of other points are computed again.
 */
import { describe, expect, it } from 'vitest';
import { vecToTex } from '../../math/format';
import { vEq, vNeg, vSub, vCross } from '../../math/vec3';
import { COORDINATE_C2_FIXTURES, type CoordinateC2Fixture } from '../bench/references.coordinate-c2-fixtures';
import { planeOfSlot } from '../givenPlane';
import { solve } from '../solvers';
import { coordinateWork } from '../coordinateWork.testSupport';
import { coordinateFixtureInput } from './coordinateFixtures.testSupport';
import { CoordinateBudget } from './budget';
import { coordinateFanIndices } from './areaAlgebra';
import { planCoordinate } from './plan';
import { replayCoordinateCandidates } from './replay';
import { coordinateDefinition, coordinateDirections } from './semanticPlanes';
import { prepareCoordinate } from './sources';
import { fanReuse } from './templates';
import type { CheckedCoordinateProof, CoordinateApplication, CoordinateOutput } from './types';

const fixtures = COORDINATE_C2_FIXTURES.filter((fixture) => fixture.template.id === 'cube' || fixture.template.id === 'box');

function proofs(fixture: CoordinateC2Fixture): readonly CheckedCoordinateProof[] {
  const input = coordinateFixtureInput(fixture),
    given = planeOfSlot(input, 'plane');
  if (typeof given === 'string') throw new Error(given);
  const budget = new CoordinateBudget();
  const prepared = prepareCoordinate(input, { kind: 'section', given }, { slice: 'c2a', budget });
  if (prepared.status !== 'ready') throw new Error(prepared.status);
  const planned = planCoordinate(prepared.source, {}, { slice: 'c2a', budget });
  if (planned.status !== 'complete') throw new Error(planned.status);
  const checked = replayCoordinateCandidates(prepared.source, planned.candidates, {}, { budget });
  if (checked.status !== 'ok') throw new Error(checked.status);
  return checked.proofs;
}
const boundaryOf = (proof: CheckedCoordinateProof): Extract<CoordinateOutput, { kind: 'boundary' }> => {
  const output = proof.applications.find((app) => app.output.kind === 'boundary')?.output;
  if (output?.kind !== 'boundary') throw new Error('No boundary');
  return output;
};
const fans = (proof: CheckedCoordinateProof): CoordinateApplication[] =>
  proof.applications.filter((app) => app.binding.kind === 'area.fan-cross');

describe('fan triangles read the plane directions by point identity', () => {
  it('reuses exactly the sides whose points are the ends of a plane direction, with their sign, and never an equal vector of other points', () => {
    let reusedSides = 0,
      coincidences = 0,
      reusedCrosses = 0;
    for (const fixture of fixtures)
      for (const proof of proofs(fixture)) {
        const cycle = boundaryOf(proof).cycle;
        const position = (id: string) => (proof.source.points[id] ?? cycle.find((corner) => corner.point === id)!).position;
        const directions = coordinateDirections(coordinateDefinition(proof.source.target));
        const [u, v] = directions.map(([a, b]) => vSub(position(b), position(a)));
        for (const app of fans(proof)) {
          if (app.binding.kind !== 'area.fan-cross' || app.output.kind !== 'vector') throw new Error('Not a fan');
          const [p, q, r] = coordinateFanIndices(app.binding, cycle.length).map((index) => cycle[index].point);
          const reuse = fanReuse(proof, app, boundaryOf(proof));
          const matches = [q, r].map((end) => {
            const at = directions.findIndex(([a, b]) => (a === p && b === end) || (a === end && b === p));
            return at < 0 ? null : { at, sign: directions[at][0] === p ? 1 : -1 };
          });
          matches.forEach((expected, side) => {
            const side_ = reuse.sides[side];
            const vector = vSub(position([q, r][side]), position(p));
            expect(!!side_, `${fixture.id} ${p}→${[q, r][side]}`).toBe(!!expected);
            if (side_ && expected) {
              reusedSides++;
              expect(side_.sign).toBe(expected.sign);
              // The reused vector, with its sign, is the side itself.
              expect(vEq(expected.sign === 1 ? [u, v][expected.at] : vNeg([u, v][expected.at]), vector)).toBe(true);
            } else if ([u, v].some((direction) => vEq(direction, vector) || vEq(vNeg(direction), vector))) coincidences++;
          });
          if (reuse.cross) {
            reusedCrosses++;
            const raw = vCross(u, v);
            expect(vEq(app.output.value, reuse.cross.sign === 1 ? raw : vNeg(raw))).toBe(true);
            expect(matches.every(Boolean)).toBe(true);
          } else if (matches.every(Boolean) && matches[0]!.at !== matches[1]!.at)
            throw new Error(`${fixture.id}: the plane's own triangle is not reused`);
        }
      }
    // The sweep exercises all three outcomes: a reused side, a reused product and an equal vector of other points.
    expect(reusedSides).toBeGreaterThan(0);
    expect(reusedCrosses).toBeGreaterThan(0);
    expect(coincidences).toBeGreaterThan(0);
  });
  it('prints the public explanation without a repeated difference or cross product and with the exact fan vectors', () => {
    let reusing = 0;
    for (const fixture of fixtures) {
      const result = solve('section', { ...coordinateFixtureInput(fixture), method: 'coordinate' });
      if (!result.ok || result.diagnostics?.kind !== 'coordinate-proof') throw new Error(`${fixture.id}: no coordinate proof`);
      const { proof } = result.diagnostics;
      const lines = result.solution.steps.flatMap((step) => step.lines);
      expect(
        coordinateWork(result.solution.steps).repeats.filter((repeat) => repeat.kind !== 'norm' && repeat.kind !== 'dot'),
        fixture.id,
      ).toEqual([]);
      for (const app of fans(proof)) {
        const output = app.output;
        if (output.kind !== 'vector') continue;
        const reuse = fanReuse(proof, app, boundaryOf(proof));
        const line = lines.find((candidate) => candidate.startsWith(`\\mathbf w_{${output.triangles![0]}}=`));
        // Expanded fans are printed in fragments, so only whole lines are read back.
        if (!line) continue;
        expect(line, fixture.id).toContain(`=${vecToTex(output.value)}`);
        if (reuse.cross) expect(line).toMatch(/^\\mathbf w_\{\d+\}=-?\\mathbf [mn]=/);
        else if (reuse.sides.some(Boolean)) expect(line).toMatch(/\\mathbf [uv]/);
        if (reuse.cross || reuse.sides.some(Boolean)) reusing++;
      }
    }
    expect(reusing).toBeGreaterThan(0);
  });
});
