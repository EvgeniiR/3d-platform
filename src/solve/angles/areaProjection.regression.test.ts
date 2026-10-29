/** Real source admission and inverse projection proof, with independently chosen held-out parameters. */
import { DEEP, localesFor } from '../../test/deep.testSupport';
import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { RAD_ONE, radAdd, radDiv, radEq, radMul, radSquare, radSub } from '../../math/rad';
import { radToPlain } from '../../math/format';
import { parseExact } from '../../math/parse';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { ANGLE_RULES } from './registry';
import { prepareAngle } from './prepare';
import { solvePreparedAngle } from './solve';
import { solve } from '../solvers';
import type { Triple } from '../claim/types';
import { renderAngleSolution } from './templates';
import { replay } from '../claim/replay';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { angleMethodPolicy } from './methodPolicy';

/** The default tier renders the first use in both languages and each later one in one, alternating (`localesFor`); `DEEP=1` renders both everywhere. */
let localeTurn = 0;

const frames = [
  { cycle: ['A', 'B', 'C', 'D'], across: ['A1', 'B1', 'C1', 'D1'], width: '3', depth: '4', height: '12' },
  { cycle: ['A1', 'B1', 'C1', 'D1'], across: ['A', 'B', 'C', 'D'], width: '3', depth: '4', height: '12' },
  { cycle: ['A', 'B', 'B1', 'A1'], across: ['D', 'C', 'C1', 'D1'], width: '3', depth: '12', height: '4' },
  { cycle: ['B', 'C', 'C1', 'B1'], across: ['A', 'D', 'D1', 'A1'], width: '4', depth: '12', height: '3' },
  { cycle: ['C', 'D', 'D1', 'C1'], across: ['B', 'A', 'A1', 'B1'], width: '3', depth: '12', height: '4' },
  { cycle: ['D', 'A', 'A1', 'D1'], across: ['C', 'B', 'B1', 'C1'], width: '4', depth: '12', height: '3' },
];
function source(dimensions: readonly string[], shares: readonly string[], reversed = false, frame = frames[0], reverseDefinitions = false) {
  const scene = templateScene('box', { a: dimensions[0], b: dimensions[1], c: dimensions[2] });
  for (const [at, name] of ['M', 'N', 'P'].entries()) {
    const index = [0, 1, 3][at],
      bottom = frame.cycle[index],
      top = frame.across[index];
    scene.points.push({
      id: name,
      name,
      role: 'aux',
      def: {
        kind: 'on-line',
        a: reverseDefinitions ? top : bottom,
        b: reverseDefinitions ? bottom : top,
        t: reverseDefinitions ? radToPlain(radSub(RAD_ONE, parseExact(shares[at]))) : shares[at],
      },
    });
  }
  const first: Triple = ['M', 'N', 'P'],
    second = [frame.cycle[0], frame.cycle[1], frame.cycle[3]] as unknown as Triple;
  return {
    ...assembleSolveInput({
      scene,
      taskKind: 'angle-planes',
      slots: {
        plane1: [...(reversed ? second : first)],
        plane2: [...(reversed ? first : second)],
      },
    }),
    method: 'synthetic' as const,
  };
}
afterEach(() => setAppLocale('ru'));
describe('triangle area projection angle source acceptance', () => {
  // Independent source-only review fixes nine final steps before recipe or grouping tuning.
  const CEILING = 9;
  it('replays held-out face orientations, reversed authoring, signed and equal heights within the fixed ceiling', () => {
    for (const [at, frame] of frames.entries())
      // The default tier takes the signed shares and the equal heights; `DEEP=1` takes the four share sets.
      for (const shares of [
        ['2/5', '4/5', '1/5'],
        ['-1/3', '1/2', '4/3'],
        ['1/3', '1/3', '1/3'],
        ['1/3', '1/3', '3/4'],
      ].filter((_shares, index) => DEEP || index === 1 || index === 2)) {
        const input = source(['3', '4', '12'], shares, at % 2 === 1, frame, at % 2 === 0);
        const prepared = prepareAngle('angle-planes', input);
        expect(prepared.status).toBe('ready');
        if (prepared.status !== 'ready') throw Error(prepared.reason);
        const outcome = solvePreparedAngle(prepared, { rules: ANGLE_RULES });
        expect(outcome.status, JSON.stringify({ at, shares })).toBe('proved');
        if (outcome.status !== 'proved') continue;
        const dx = radDiv(radMul(parseExact(frame.height), radSub(parseExact(shares[1]), parseExact(shares[0]))), parseExact(frame.width))!,
          dy = radDiv(radMul(parseExact(frame.height), radSub(parseExact(shares[2]), parseExact(shares[0]))), parseExact(frame.depth))!,
          expected = radDiv(RAD_ONE, radAdd(RAD_ONE, radAdd(radSquare(dx), radSquare(dy))))!;
        expect(radEq(outcome.value.cosSquared, expected)).toBe(true);
        expect(outcome.solution.steps.length).toBeLessThanOrEqual(CEILING);
        expect(new Set(outcome.solution.steps.map((step) => step.title)).size).toBe(outcome.solution.steps.length);
        expect(Object.values(outcome.rendered.diagnostics).flat().sort()).toEqual(outcome.proof.applications.map((app) => app.id).sort());
      }
  });
  it('replays native box and triangular prism triangle projections from their own sources', () => {
    for (const [scene, first, second, expected] of [
      [templateScene('box', { a: '3', b: '4', c: '12' }), ['A', 'B1', 'D1'], ['A', 'B', 'D'], '1/26'],
      [templateScene('prism', { n: '3', a: '6', h: '4' }), ['A', 'B1', 'C1'], ['A', 'B', 'C'], '27/43'],
    ] as const) {
      const input = {
        ...assembleSolveInput({ scene, taskKind: 'angle-planes', slots: { plane1: [...first], plane2: [...second] } }),
        method: 'synthetic' as const,
      };
      const prepared = prepareAngle('angle-planes', input);
      expect(prepared.status).toBe('ready');
      if (prepared.status !== 'ready') throw Error(prepared.reason);
      expect(ANGLE_RULES.find((rule) => rule.id === 'angle.area-projection')?.theorem?.inverse).toBeTypeOf('function');
      const outcome = solvePreparedAngle(prepared, { rules: ANGLE_RULES });
      expect(outcome.status, JSON.stringify(outcome.status)).toBe('proved');
      if (outcome.status !== 'proved') continue;
      expect(outcome.proof.applications.some((application) => application.rule === 'angle.area-projection')).toBe(true);
      expect(radEq(outcome.value.cosSquared, parseExact(expected))).toBe(true);
      expect(outcome.solution.steps.length).toBeLessThanOrEqual(CEILING);
      expect(new Set(outcome.solution.steps.map((step) => step.title)).size).toBe(outcome.solution.steps.length);
    }
  });
  it('prints the independently assigned exterior-share box example within the fixed ceiling', () => {
    const input = source(['5', '12', '13'], ['-1/2', '1/3', '5/4']);
    const prepared = prepareAngle('angle-planes', input);
    expect(prepared.status).toBe('ready');
    if (prepared.status !== 'ready') throw Error(prepared.reason);
    const outcome = solvePreparedAngle(prepared, { rules: ANGLE_RULES });
    expect(outcome.status, 'error' in outcome ? outcome.error : outcome.status).toBe('proved');
    if (outcome.status !== 'proved') return;
    expect(radEq(outcome.value.cosSquared, parseExact('2304/21401'))).toBe(true);
    for (const locale of localesFor(localeTurn++)) {
      setAppLocale(locale);
      const publicResult = solve('angle-planes', { ...input });
      expect(publicResult.ok, !publicResult.ok ? publicResult.error : '').toBe(true);
      if (publicResult.ok) expect(publicResult.solution.steps.length).toBeLessThanOrEqual(CEILING);
    }
  });
  it('composes the staggered proof with an inverse space diagonal and preserves teacher names and plane order', () => {
    const direct = source(['3', '4', '12'], ['1/4', '1/2', '3/4']);
    for (const reversed of [false, true]) {
      const scene = templateScene('box', { definition: 'space-diagonal', a: '3', b: '4', spaceDiagonal: '13' });
      scene.points.push(...structuredClone(direct.scene!.points.filter((point) => ['M', 'N', 'P'].includes(point.id))));
      if (reversed)
        for (const point of scene.points) {
          const names: Record<string, string> = { M: 'K', N: 'L', P: 'T' };
          const name = names[point.id];
          if (name) point.name = name;
        }
      const input = {
        ...assembleSolveInput({
          scene,
          taskKind: 'angle-planes',
          slots: {
            plane1: reversed ? ['P', 'N', 'M'] : ['M', 'N', 'P'],
            plane2: reversed ? ['D', 'B', 'A'] : ['A', 'B', 'D'],
          },
        }),
        method: 'synthetic' as const,
      };
      const prepared = prepareAngle('angle-planes', input);
      expect(prepared.status).toBe('ready');
      if (prepared.status !== 'ready') throw Error(prepared.reason);
      const outcome = solvePreparedAngle(prepared, { rules: ANGLE_RULES });
      expect(outcome.status, 'error' in outcome ? outcome.error : outcome.status).toBe('proved');
      if (outcome.status !== 'proved') continue;
      expect(radEq(outcome.value.cosSquared, parseExact('4/17'))).toBe(true);
      expect(outcome.proof.applications.some((app) => app.rule === 'inverse.box-edge')).toBe(true);
      for (const locale of localesFor(localeTurn++)) {
        setAppLocale(locale);
        const geometric = solve('angle-planes', { ...input });
        const coordinate = solve('angle-planes', { ...input, method: 'coordinate' });
        expect(geometric.ok, !geometric.ok ? geometric.error : '').toBe(true);
        expect(geometric.ok && coordinate.ok && geometric.solution.answerTex === coordinate.solution.answerTex).toBe(true);
        if (!geometric.ok) continue;
        expect(geometric.solution.steps.length).toBeLessThanOrEqual(CEILING);
        if (reversed)
          expect(
            geometric.solution.steps
              .at(-1)!
              .cues.filter((cue) => cue.kind === 'polygon')
              .map((cue) => cue.label),
          ).toContain('TLK');
      }
    }
  });
  it('derives the staggered triangle areas and recovers the angle from original authored divisions', () => {
    const input = source(['3', '4', '12'], ['1/4', '1/2', '3/4']);
    const prepared = prepareAngle('angle-planes', input);
    expect(prepared.status).toBe('ready');
    if (prepared.status !== 'ready') throw Error(prepared.reason);
    const outcome = solvePreparedAngle(prepared, { rules: ANGLE_RULES });
    expect(
      outcome.status,
      'error' in outcome
        ? outcome.error
        : JSON.stringify(
            outcome.status === 'not-found'
              ? outcome.attempts.map((a) => ({ id: a.id, status: a.found.status, errors: a.found.agenda?.renderRejected }))
              : outcome.status,
          ),
    ).toBe('proved');
    if (outcome.status !== 'proved') return;
    expect(outcome.proof.applications.find((application) => application.id === outcome.proof.root.app)?.rule).toBe('angle.area-projection');
    const areas = outcome.proof.applications.flatMap((app) => app.outputs).filter((claim) => claim.kind === 'triangle-area-sq');
    expect(areas.some((claim) => claim.triangle.includes('M') && radEq(claim.value, parseExact('153')))).toBe(true);
    expect(areas.some((claim) => claim.triangle.includes('A') && radEq(claim.value, parseExact('36')))).toBe(true);
    const root = outcome.proof.applications.find((app) => app.id === outcome.proof.root.app)!.outputs[outcome.proof.root.output];
    expect(root.kind === 'angle' && radEq(root.value.cosSquared, parseExact('4/17'))).toBe(true);
    const attempt = outcome.attempts.find((attempt) => attempt.id === outcome.planId)!;
    if (attempt.found.status !== 'proved') throw Error('Missing found proof');
    expect(
      replay(outcome.snapshot, attempt.found.candidate, attempt.found.store, ANGLE_RULES, attempt.allocatedLimits, FIGURE_AUTHORITY, {
        context: outcome.proof.context,
        goalPolicy: angleMethodPolicy(outcome.snapshot, prepared.question, 'geometry'),
      }).ok,
    ).toBe(true);
    for (const locale of localesFor(localeTurn++)) {
      setAppLocale(locale);
      const rendered = renderAngleSolution(outcome.snapshot, outcome.proof, ANGLE_RULES, prepared.question, outcome.renderPlan);
      expect(rendered.solution.steps.length).toBeLessThanOrEqual(CEILING);
      for (const step of rendered.solution.steps) {
        expect(step.lines.reduce((sum, line) => sum + 1 + (line.match(/\\\\/g)?.length ?? 0), 0)).toBeLessThanOrEqual(9);
        expect(step.note?.length, step.note).toBeLessThanOrEqual(340);
      }
      if (locale === 'en') for (const step of rendered.solution.steps) expect(step.note).not.toMatch(/[\u0400-\u04ff]/);
    }
    expect(
      angleMethodPolicy(outcome.snapshot, prepared.question, 'geometry').accept(outcome.snapshot, {
        ...outcome.proof,
        applications: outcome.proof.applications.map((app) =>
          app.rule === 'area.heron' || app.rule === 'area.right-triangle' ? { ...app, rule: 'section.area-projection' as const } : app,
        ),
      }),
    ).toBe(false);
    const finalPolygons = outcome.solution.steps
      .at(-1)!
      .cues.filter((cue) => cue.kind === 'polygon')
      .map((cue) => cue.label);
    expect(finalPolygons).toEqual(['MNP', 'ABD']);
    const publicResult = solve('angle-planes', input);
    expect(publicResult.ok, !publicResult.ok ? publicResult.error : '').toBe(true);
    const coordinate = solve('angle-planes', { ...input, method: 'coordinate' });
    expect(publicResult.ok && coordinate.ok && publicResult.solution.answerTex === coordinate.solution.answerTex).toBe(true);
  });
});
