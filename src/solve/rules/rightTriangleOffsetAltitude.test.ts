import { solve } from '../solvers';
import { captureArgument } from '../argumentSelection/reconstruct';
import { createArgumentOperation } from '../argumentSelection/operation';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { preparePointPlane } from '../pointPlane/prepare';
import { solvePreparedPointPlane } from '../pointPlane/solve';
import { replayOrdinaryAcyclicProgram as replay } from '../claim/replay';
import { FIGURE_AUTHORITY } from './figureSources';
import { METRIC_RULES } from './metricRegistry';
import { describe, expect, it } from 'vitest';
import { parseExact as q } from '../../math/parse';
import { radEq } from '../../math/rad';
import { auxiliaryId, freezeSnapshot } from '../claim/identity';
import { holds } from '../claim/truth';
import type { Claim, PointRecord } from '../claim/types';
import { rightTriangleOffsetAltitude } from './rightTriangleOffsetAltitude';
const fixed = (x: string, y: string): PointRecord => ({
  origin: 'given',
  definition: { kind: 'fixed', position: { x: q(x), y: q(y), z: q('0') } },
});
describe('offset altitude in a right triangle', () => {
  it('retains similarity and foot premises across both ray extensions and exact dimensions', () => {
    for (const w of ['2', '3/2', 'sqrt(2)'])
      for (const h of ['3', '2/3', 'sqrt(3)'])
        for (const t of ['-2', '-1/2', '0', '1/3', '2/3', '2']) {
          const definition = { kind: 'foot-line' as const, point: 'K', line: ['P', 'M'] as const },
            foot = auxiliaryId(definition),
            snapshot = freezeSnapshot({
              points: {
                D: fixed('0', '0'),
                P: fixed(w, '0'),
                M: fixed('0', h),
                K: fixed(`(${t})*(${w})`, '0'),
                [foot]: { origin: 'auxiliary', definition },
              },
              planes: {},
              sources: {},
              reservedNames: [],
            }),
            premises: Claim[] = [
              { kind: 'noncollinear', triangle: ['D', 'P', 'M'] },
              { kind: 'on-line', point: 'K', line: ['P', 'D'] },
              { kind: 'orthogonal-directions', first: ['D', 'P'], second: ['D', 'M'] },
              { kind: 'foot-line', point: 'K', line: ['P', 'M'], foot },
              { kind: 'length-sq', segment: ['K', 'P'], value: q(`(1-(${t}))^2*(${w})^2`) },
              { kind: 'length-sq', segment: ['D', 'M'], value: q(`(${h})^2`) },
              { kind: 'length-sq', segment: ['P', 'M'], value: q(`(${w})^2+(${h})^2`) },
            ],
            binding = { kind: 'metric.right-triangle-offset-altitude' as const, point: 'K', a: 'P', b: 'M', right: 'D', foot },
            result = rightTriangleOffsetAltitude.check(snapshot, binding, premises);
          expect(result).not.toBeNull();
          result!.outputs.forEach((output) => expect(holds(snapshot, output)).toBe(true));
          const proposed = [
            ...rightTriangleOffsetAltitude.backward!({
              goal: { kind: 'length-sq', segment: ['K', foot] },
              snapshot,
              points: Object.keys(snapshot.points),
              spend: () => true,
            }),
          ];
          expect(proposed.some((row) => JSON.stringify(row.binding) === JSON.stringify(binding))).toBe(true);
          expect(proposed.every((row) => row.premises.length === 7)).toBe(true);
          const output = result!.outputs[0];
          if (output.kind !== 'length-sq') throw Error('Expected squared altitude');
          expect(radEq(output.value, q(`(1-(${t}))^2*(${w})^2*(${h})^2/((${w})^2+(${h})^2)`))).toBe(true);
          for (let at = 0; at < premises.length; at++)
            expect(
              rightTriangleOffsetAltitude.check(
                snapshot,
                binding,
                premises.filter((_, i) => i !== at),
              ),
            ).toBeNull();
          expect(rightTriangleOffsetAltitude.check(snapshot, binding, [...premises, premises[0]])).toBeNull();
        }
  });
});

it('uses the original offset-altitude theorem in an independent cube distance argument', () => {
  const input = {
    ...assembleSolveInput({ scene: templateScene('cube', { a: '4' }), slots: { point: ['A'], plane: ['B', 'D', 'C1'] } }),
    method: 'synthetic' as const,
  };
  const published = solve('distance-point-plane', input);
  if (!published.ok) throw Error(published.error);
  expect(published.solution.answerTex).toContain('\\dfrac{4\\sqrt{3}}{3}');
  const captured = captureArgument('distance-point-plane', input, published, createArgumentOperation());
  expect(captured.status, captured.status === 'ready' ? undefined : captured.reason).toBe('ready');

  // Isolate the perpendicular route from the volume and central-symmetry arguments.
  const rules = METRIC_RULES.filter(({ id }) => id !== 'distance.from-volume' && id !== 'distance.central-symmetry');
  const task = preparePointPlane(input);
  if (task.status !== 'ready') throw Error(task.status);
  const outcome = solvePreparedPointPlane(task, { rules });
  if (outcome.status !== 'proved') throw Error(outcome.status);
  expect(outcome.squared).toEqual(q('16/3'));
  expect(outcome.derivation.gaps).toEqual([]);
  const altitude = outcome.checkedProof.applications.find(({ rule }) => rule === 'metric.right-triangle-offset-altitude');
  if (!altitude) throw Error('Missing original offset-altitude application');
  expect(
    replay(outcome.snapshot, outcome.proof, outcome.applications, rules, undefined, FIGURE_AUTHORITY, { context: task.context }).ok,
  ).toBe(true);
  const incomplete = { ...outcome.applications };
  delete incomplete[altitude.id];
  expect(replay(outcome.snapshot, outcome.proof, incomplete, rules, undefined, FIGURE_AUTHORITY, { context: task.context }).ok).toBe(false);
  expect(
    replay(
      outcome.snapshot,
      outcome.proof,
      outcome.applications,
      rules.filter(({ id }) => id !== 'metric.right-triangle-offset-altitude'),
      undefined,
      FIGURE_AUTHORITY,
      { context: task.context },
    ).ok,
  ).toBe(false);
});
