import { expect, it } from 'vitest';
import { templateScene } from '../../../test/scenes';
import { assembleSolveInput } from '../../../tasks/taskSolveInput';
import { radAdd, radDiv, radMul } from '../../../math/rad';
import { parseExact } from '../../../math/parse';
import { withCompetitionScope } from '../../claim/competitionScope';
import { replay } from '../../claim/replay';
import { FIGURE_AUTHORITY } from '../../rules/figureSources';
import { withMetricFamilyGoals } from '../metricFamilyGoals';
import { withTechniques } from './registry';
import { pointLineThree, withPointLineSchemes } from '../../pointLine/goals';
import { preparePointLine } from '../../pointLine/prepare';
import { POINT_LINE_RULES } from '../../pointLine/registry';
import { pointLineGoalPolicy, solvePreparedPointLine } from '../../pointLine/solve';

const configurations = [
  { a: '4', b: '4', h: '4', shift: 0, reverse: false, renamed: false },
  { a: '2', b: '2', h: '3', shift: 1, reverse: true, renamed: true },
  { a: '3/2', b: '3/2', h: '5/2', shift: 2, reverse: false, renamed: true },
  { a: '3', b: '4', h: '5', shift: 0, reverse: true, renamed: false },
  { a: '4', b: '9/2', h: '3', shift: 3, reverse: false, renamed: true },
];
it.each(configurations.flatMap((configuration) => [true, false].map((guidance) => ({ ...configuration, guidance }))))(
  'keeps the demanded altitude carrier under exact dimensions/orientation/names: $a/$b/$h/$shift/$reverse/$guidance',
  ({ a, b, h, shift, reverse, renamed, guidance }) => {
    const scene = templateScene('box', { a, b, c: h });
    if (renamed) for (const [at, point] of scene.points.entries()) point.name = `V${at + 1}`;
    const cycle = ['A', 'B', 'C', 'D'],
      point = `${cycle[shift]}1`,
      projection = cycle[shift];
    const carrier = [cycle[(shift + 1) % 4], cycle[(shift + 3) % 4]];
    const input = {
      ...assembleSolveInput({ scene, slots: { point: [point], line: reverse ? [...carrier].reverse() : carrier } }),
      method: 'synthetic' as const,
    };
    const prepared = withMetricFamilyGoals(false, () =>
      withTechniques([], () => withPointLineSchemes([pointLineThree], () => preparePointLine(input))),
    );
    if (prepared.status !== 'ready') throw Error(prepared.reason);
    expect(Object.values(prepared.source.points).every(({ origin }) => origin === 'given')).toBe(true);
    const result = withCompetitionScope(
      {
        id: `carrier-share-${guidance}`,
        guidance,
        accept: (_owner, snapshot, proof) =>
          proof.applications.some(({ binding }) => {
            if (binding.kind !== 'perpendicular.three') return false;
            const definition = snapshot.points[binding.foot]?.definition;
            return a === b
              ? definition?.kind === 'midpoint' &&
                  proof.applications.some(
                    ({ binding: median }) =>
                      median.kind === 'metric.isosceles-altitude' && median.vertex === projection && median.midpoint === binding.foot,
                  )
              : definition?.kind === 'foot-line' && definition.point === projection;
          }),
      },
      () => solvePreparedPointLine(prepared, { rules: POINT_LINE_RULES }),
    );
    expect(result.status).toBe('proved');
    if (result.status !== 'proved') throw Error(result.status);
    const a2 = radMul(parseExact(a), parseExact(a)),
      b2 = radMul(parseExact(b), parseExact(b));
    const expected = radAdd(radDiv(radMul(a2, b2), radAdd(a2, b2))!, radMul(parseExact(h), parseExact(h)));
    expect(result.squared).toEqual(expected);
    expect(result.derivation.gaps).toEqual([]);
    const three = result.proof.applications.find(({ rule }) => rule === 'perpendicular.three');
    expect(three).toBeDefined();
    if (three?.binding.kind !== 'perpendicular.three') throw Error('Missing three-perpendiculars binding');
    const foot = three.binding.foot;
    if (a === b) {
      const definition = result.snapshot.points[foot].definition;
      expect(definition.kind).toBe('midpoint');
      if (definition.kind !== 'midpoint') throw Error('Expected the original other-diagonal midpoint');
      expect(cycle.includes(definition.a) && cycle.includes(definition.b)).toBe(true);
      expect(Math.abs(cycle.indexOf(definition.a) - cycle.indexOf(definition.b))).toBe(2);
      const constructor = result.proof.applications.find(
        ({ rule, introduces }) => rule === 'construction.midpoint' && introduces.includes(foot),
      );
      expect(constructor?.binding).toEqual({ kind: 'construction.midpoint', point: foot, a: definition.a, b: definition.b });
      const median = result.proof.applications.find(
        ({ binding }) => binding.kind === 'metric.isosceles-altitude' && binding.vertex === projection && binding.midpoint === foot,
      );
      expect(median).toBeDefined();
      if (!median || median.binding.kind !== 'metric.isosceles-altitude') throw Error('Missing projected-triangle altitude argument');
      expect(new Set([median.binding.a, median.binding.b])).toEqual(new Set(carrier));
      const shareRef = median.premises[0];
      const shareProducer = result.proof.applications.find(({ id }) => id === shareRef.app);
      expect(shareProducer?.rule).toBe(
        [definition.a, definition.b].every((point) => carrier.includes(point)) ? 'construction.midpoint' : 'section.diagonal-midpoints',
      );
      const share = shareProducer?.outputs[shareRef.output];
      expect(share?.kind).toBe('division');
      if (share?.kind !== 'division') throw Error('Missing checked target-carrier share');
      expect(share.point).toBe(foot);
      expect(new Set([share.a, share.b])).toEqual(new Set(carrier));
      expect(share.t).toEqual(parseExact('1/2'));
    } else {
      expect(result.snapshot.points[foot].definition).toMatchObject({ kind: 'foot-line', point: projection });
    }
    expect(result.proof.applications.some(({ rule }) => rule === 'metric.pythagoras')).toBe(true);
    expect(
      replay(result.snapshot, result.candidate, result.store, POINT_LINE_RULES, undefined, FIGURE_AUTHORITY, {
        context: prepared.context,
        goalPolicy: pointLineGoalPolicy(result.snapshot, prepared.question),
      }).ok,
    ).toBe(true);
  },
);
