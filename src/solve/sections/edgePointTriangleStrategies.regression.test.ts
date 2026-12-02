import { afterEach, describe, expect, it } from 'vitest';
import { sweepSize, localesFor } from '../../test/deep.testSupport';
import { setAppLocale } from '../../i18n/locale';
import { parseExact as q } from '../../math/parse';
import { radAdd, radDiv, radEq, radMul, radSquare } from '../../math/rad';
import { addPoint } from '../../model/sceneObjects';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { factKey } from '../claim/identity';
import { replay } from '../claim/replay';
import { SECTION_AUTHORITY, sectionCapability } from '../rules/sectionSources';
import { sectionKindGoal } from '../rules/sectionShapes';
import { sectionGoalPolicy } from './goalPolicy';
import { sectionArgumentFrame } from './argumentSource';
import { prepareOrdinarySection as prepareSection } from './ordinary';
import { SECTION_RULES } from './registry';
import { createSectionRenderPolicy } from './renderPolicy';
import { solveSection } from './solve';
import { renderSectionSolution } from './templates';

/** The default tier renders the first use in both languages and each later one in one, alternating (`localesFor`); `DEEP=1` renders both everywhere. */
let localeTurn = 0;

// Independent reference: the cross product of DB=(-a,b,0) and KB=(0,b,z)
// gives 4 S²=a²b²+z²(a²+b²). No solver output enters this reference.
function expectedAreaSquare(a: string, b: string, c: string, t: string) {
  const x = radSquare(q(a)),
    y = radSquare(q(b)),
    z = radSquare(radMul(q(c), q(t)));
  return radDiv(radAdd(radMul(x, y), radMul(z, radAdd(x, y))), q('4'))!;
}
function source(
  kind: 'section' | 'section-kind',
  params: { a: string; b: string; c: string },
  t: string,
  reverse = false,
  order = false,
  frame: readonly [string, string, string, string] = ['B', 'D', 'C', 'C1'],
) {
  let scene = templateScene('box', params);
  scene = addPoint(scene, {
    name: 'K',
    role: 'aux',
    def: { kind: 'on-line', a: frame[reverse ? 3 : 2], b: frame[reverse ? 2 : 3], t: reverse ? `1-(${t})` : t },
  }).scene;
  const input = {
    ...assembleSolveInput({
      scene,
      taskKind: kind,
      slots: { target: ['figure'], plane: order ? ['K', frame[1], frame[0]] : [frame[0], frame[1], 'K'] },
    }),
    method: 'synthetic' as const,
    chapter: 'polyhedra' as const,
  };
  if (order) {
    input.scene!.points.forEach((point, at) => (point.name = `V${at + 1}`));
    input.faces = [...input.faces!].reverse();
  }
  return input;
}
afterEach(() => setAppLocale('ru'));

describe('authored box edge-point triangular sections', () => {
  it('searches and replays a scalene area and a strict isosceles classification from original givens', () => {
    for (const kind of ['section', 'section-kind'] as const) {
      const params = kind === 'section' ? { a: '3', b: '4', c: '10' } : { a: '4', b: '4', c: '6' };
      const input = source(kind, params, '1/3');
      const prepared = prepareSection(input, kind);
      expect(prepared.status).toBe('ready');
      if (prepared.status !== 'ready') throw Error(prepared.reason);
      const result = solveSection(input, kind);
      expect(result.status, result.status === 'render-error' ? result.error : result.status).toBe('proved');
      if (result.status !== 'proved') continue;
      const frame = sectionArgumentFrame(result.snapshot, result.proof);
      if (result.kind === 'section') expect(radEq(result.squaredArea, expectedAreaSquare(params.a, params.b, params.c, '1/3'))).toBe(true);
      else expect(result.sectionKind).toBe('isosceles-triangle');
      expect(sectionCapability(result.snapshot)).toMatchObject({ family: 'native-section', orbit: 'box-edge-point-triangle' });
      // The triangle's sides come from the authored shares by Pythagoras, and the triangle is shown nondegenerate.
      expect(result.proof.applications.some((app) => ['metric.division-length', 'metric.affine-length'].includes(app.rule))).toBe(true);
      expect(result.proof.applications.some((app) => app.rule === 'metric.pythagoras')).toBe(true);
      expect(result.proof.applications.some((app) => app.rule === 'incidence.noncollinear')).toBe(true);
      expect(
        replay(
          result.snapshot,
          result.candidate,
          result.store,
          SECTION_RULES,
          { auxiliaries: 8, goalCorners: result.snapshot.section!.goalCorners.length },
          SECTION_AUTHORITY,
          {
            context: prepared.context,
            goalPolicy: sectionGoalPolicy(result.snapshot, prepared.context),
          },
        ).ok,
      ).toBe(true);
      expect(result.visibleSteps).toBeLessThanOrEqual(kind === 'section' ? 9 : 8);
      for (const locale of localesFor(localeTurn++)) {
        setAppLocale(locale);
        const { solution } = renderSectionSolution(
          result.snapshot,
          result.proof,
          SECTION_RULES,
          frame,
          createSectionRenderPolicy([result.snapshot]),
          result.renderPlan,
        );
        expect(solution.answerTex).toBeTruthy();
        if (locale === 'en') expect(solution.steps.flatMap((step) => [step.title, step.note]).join(' ')).not.toMatch(/[А-Яа-яЁё]/);
        expect(new Set(solution.steps.map((step) => step.title)).size, solution.steps.map((step) => step.title).join('; ')).toBe(
          solution.steps.length,
        );
        for (const step of solution.steps) {
          expect(step.note!.length).toBeGreaterThan(0);
          expect(step.note!.length).toBeLessThanOrEqual(340);
          expect(step.cues.length).toBeGreaterThan(0);
          // Ceiling in printed rows: Heron's formula and its substitution each take three rows when written out in an aligned block.
          expect(step.lines.reduce((sum, line) => sum + 1 + (line.match(/\\\\/g)?.length ?? 0), 0)).toBeLessThanOrEqual(10);
        }
      }
      for (const app of result.proof.applications.filter((app) =>
        ['metric.division-length', 'section.boundary', 'section.kind-goal', 'section.area-goal'].includes(app.rule),
      )) {
        const rule = SECTION_RULES.find((rule) => rule.id === app.rule)!;
        const premises = app.premises.map((ref) => result.store[ref.app].outputs[ref.output]);
        for (let at = 0; at < premises.length; at++)
          expect(
            rule.check(
              result.snapshot,
              app.binding,
              premises.filter((_, i) => i !== at),
            ),
            app.rule,
          ).toBeNull();
      }
      const root = result.store[result.proof.root.app];
      if (root.binding.kind === 'section.kind-goal') {
        const premises = root.premises.map((ref) => result.store[ref.app].outputs[ref.output]);
        expect(sectionKindGoal.check(result.snapshot, { ...root.binding, value: 'equilateral-triangle' }, premises)).toBeNull();
      }
      const boundary = result.proof.applications.find((app) => app.rule === 'section.boundary')!;
      expect(
        boundary.outputs.some(
          (claim) => factKey(claim) === factKey({ kind: 'section-boundary', plane: prepared.question.plane, cycle: frame.cycle }),
        ),
      ).toBe(true);
    }
  }, 120_000);
  it('sweeps interior shares, rational and radical dimensions in all six box face frames', () => {
    const frames = [
      { refs: ['B', 'D', 'C', 'C1'], axes: ['a', 'b', 'c'] },
      { refs: ['B1', 'D1', 'C1', 'C'], axes: ['a', 'b', 'c'] },
      { refs: ['B', 'A1', 'B1', 'C1'], axes: ['a', 'c', 'b'] },
      { refs: ['C', 'D1', 'C1', 'B1'], axes: ['a', 'c', 'b'] },
      { refs: ['D', 'A1', 'D1', 'C1'], axes: ['b', 'c', 'a'] },
      { refs: ['C', 'B1', 'C1', 'D1'], axes: ['b', 'c', 'a'] },
    ] as const;
    let proved = 0,
      refused = 0;
    for (const params of [
      { a: '3/2', b: '7/3', c: '5/2' },
      { a: '3sqrt(2)', b: '4sqrt(2)', c: '5sqrt(2)' },
    ])
      // The default tier takes the shares nearest an endpoint and the irrational one; `DEEP=1` takes all four.
      for (const t of sweepSize(['1/100', 'sqrt(2)/2'], ['1/100', '2/5', 'sqrt(2)/2', '99/100']))
        for (const frame of frames) {
          const input = source('section', params, t, true, true, frame.refs);
          const result = solveSection(input, 'section', {});
          // A refusal is honest (the search has a work bound); a wrong or unreadable answer is the defect this sweep looks for.
          if (result.status !== 'proved') {
            refused += 1;
            continue;
          }
          proved += 1;
          expect(
            radEq(result.squaredArea, expectedAreaSquare(...(frame.axes.map((axis) => params[axis]) as [string, string, string]), t)),
          ).toBe(true);
          expect(result.solution.steps.every((step) => !!step.note && step.note.length <= 340 && step.cues.length > 0)).toBe(true);
        }
    expect(proved, `${refused} cells refused`).toBeGreaterThan(refused);
  }, 120_000);

  it('keeps the strongest label over each equality surface and both sides of the equilateral transition', () => {
    for (const reverse of [false, true])
      for (const dimensions of [
        { a: '4', b: '4', c: '6', value: 'isosceles-triangle' },
        { a: '3', b: '4', c: '6', value: 'isosceles-triangle' },
        { a: '4', b: '3', c: '6', value: 'isosceles-triangle' },
        { a: '3', b: '299/100', c: '6', value: 'isosceles-triangle' },
        { a: '3', b: '3', c: '6', value: 'equilateral-triangle' },
        { a: '3', b: '301/100', c: '6', value: 'isosceles-triangle' },
        { a: '3sqrt(2)', b: '3sqrt(2)', c: '6sqrt(2)', value: 'equilateral-triangle' },
      ] as const) {
        const { value, ...params } = dimensions;
        const result = solveSection(source('section-kind', params, '1/2', reverse, true), 'section-kind', {});
        expect(result.status, JSON.stringify(dimensions)).toBe('proved');
        if (result.status === 'proved') {
          expect(result.sectionKind).toBe(value);
          expect(result.visibleSteps).toBeLessThanOrEqual(8);
        }
      }
    const scalene = source('section-kind', { a: '3', b: '4', c: '10' }, '1/3');
    expect(solveSection(scalene, 'section-kind', {}).status).not.toBe('proved');
  }, 120_000);

  it('also classifies native isosceles corner cuts through three derived face diagonals', () => {
    for (const params of [
      { a: '3', b: '3', c: '4' },
      { a: '3', b: '4', c: '3' },
      { a: '4', b: '3', c: '3' },
    ]) {
      const scene = templateScene('box', params);
      const input = {
        ...assembleSolveInput({ scene, taskKind: 'section-kind', slots: { target: ['figure'], plane: ['A1', 'D', 'B'] } }),
        method: 'synthetic' as const,
        chapter: 'polyhedra' as const,
      };
      const result = solveSection(input, 'section-kind', {});
      expect(result.status).toBe('proved');
      if (result.status === 'proved') {
        expect(result.sectionKind).toBe('isosceles-triangle');
        const metrics = result.proof.applications.flatMap((app) => app.outputs).filter((claim) => claim.kind === 'length-sq');
        // The isosceles shape needs the two equal sides: each is measured, or equated with another face diagonal by the
        // congruent right triangles of two equal faces. The third side is not measured.
        const equalities = result.proof.applications.flatMap((app) => app.outputs).filter((claim) => claim.kind === 'equal-length');
        const established = (
          [
            [['A1', 'D'], radAdd(radSquare(q(params.b)), radSquare(q(params.c)))],
            [['D', 'B'], radAdd(radSquare(q(params.a)), radSquare(q(params.b)))],
            [['B', 'A1'], radAdd(radSquare(q(params.a)), radSquare(q(params.c)))],
          ] as const
        ).filter(([segment, square]) => {
          const key = factKey({ kind: 'length-sq', segment, value: square });
          return (
            metrics.some((claim) => factKey(claim) === key) ||
            equalities.some(
              (claim) =>
                claim.kind === 'equal-length' &&
                [claim.first, claim.second].some(
                  (side) => factKey({ kind: 'length-sq', segment: [side[0], side[1]], value: square }) === key,
                ),
            )
          );
        });
        expect(established.length).toBeGreaterThanOrEqual(2);
        expect(result.visibleSteps).toBeLessThanOrEqual(6);
      }
    }
  });
});
