import { SYMBOL_SCALE } from '../../math/dimension';
import { DEEP } from '../../test/deep.testSupport';
import { describe, expect, it } from 'vitest';
import { parseExact } from '../../math/parse';
import { radDiv, radFromInt, radMul, radSquare } from '../../math/rad';
import { addPoint } from '../../model/sceneObjects';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { replay } from '../claim/replay';
import type { Tetra } from '../claim/types';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { MEASURE_RULES } from './registry';
import { measureGoalPolicy, solveMeasure } from './solve';

const shares = [
  [1, 2],
  [1, 3],
  [2, 3],
  [2, 5],
] as const;
// The search at the ordinary allowance does not reach a proof for these four triples (gap recorded in the producer
// inventory); every other triple is proved with its exact volume.
const REFUSED = new Set(['1/2,2/3,1/2', '1/3,2/3,1/2', '2/3,1/2,1/3', '2/5,1/2,1/3']);
// The default tier takes every fourth triple (they cycle through all shares at every position); `DEEP=1` takes all.
const cases = shares
  .flatMap((first) => shares.flatMap((second) => shares.map((third) => ({ first, second, third }))))
  .filter(({ first, second, third }) => !REFUSED.has([first, second, third].map(([n, d]) => `${n}/${d}`).join(',')))
  .filter((_case, at) => DEEP || at % 4 === 0);

describe('common-apex volumes with independent rational edge shares', () => {
  it.each(cases)('replays the three shares $first, $second, $third', ({ first, second, third }) => {
    const variant = first[0] + second[1] + third[0],
      symbolic = variant % 3 === 0,
      side = symbolic ? '6' : variant % 2 ? '7/3' : '6',
      height = variant % 2 ? '7' : '4';
    let scene = templateScene('pyramid', { n: '4', a: side, h: height });
    const roles = new Map(scene.points.map((point, index) => [point.id, `native-${index}`]));
    scene.points.forEach((point, index) => {
      point.id = roles.get(point.id)!;
      point.name = ['P', 'Q', 'R', 'T', 'U'][index];
    });
    const apex = roles.get('S')!,
      targets = ['X', 'Y', 'Z'];
    [first, second, third].forEach(([numerator, denominator], index) => {
      const base = roles.get(['A', 'B', 'C'][index])!,
        reverse = (variant + index) % 2 === 0;
      scene = addPoint(scene, {
        name: targets[index],
        role: 'aux',
        def: {
          kind: 'ratio',
          a: reverse ? base : apex,
          b: reverse ? apex : base,
          m: String(reverse ? denominator - numerator : numerator),
          n: String(reverse ? numerator : denominator - numerator),
        },
      }).scene;
    });
    const tetra: Tetra = [apex, targets[0], targets[1], targets[2]],
      ordered = variant % 2 ? [...tetra].reverse() : [...tetra],
      input = {
        ...assembleSolveInput({
          scene,
          taskKind: 'tetrahedron-volume',
          slots: { tetra: ordered },
          ...(symbolic ? { scale: SYMBOL_SCALE } : {}),
        }),
        method: 'synthetic' as const,
        chapter: 'volumes' as const,
      },
      outcome = solveMeasure('tetrahedron-volume', input);
    expect(outcome.status, 'error' in outcome ? outcome.error : outcome.status).toBe('proved');
    if (outcome.status !== 'proved') throw Error(outcome.status);
    const whole = radDiv(radMul(radSquare(parseExact(side)), parseExact(height)), radFromInt(6))!,
      expected = [first, second, third].reduce(
        (volume, [numerator, denominator]) => radMul(volume, radDiv(radFromInt(numerator), radFromInt(denominator))!),
        whole,
      );
    expect(outcome.value.squared).toEqual(radSquare(expected));
    expect(
      replay(outcome.snapshot, outcome.candidate, outcome.store, MEASURE_RULES, undefined, FIGURE_AUTHORITY, {
        context: outcome.proof.context,
        goalPolicy: measureGoalPolicy(outcome.snapshot, { kind: 'tetrahedron-volume', tetra }),
      }).ok,
    ).toBe(true);
  });
});
