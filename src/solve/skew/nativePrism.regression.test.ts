import { afterEach, describe, expect, it } from 'vitest';
import katex from 'katex';
import { setAppLocale } from '../../i18n/locale';
import { radDiv, radEq, radFromRat, radSquare, type Rad } from '../../math/rad';
import { SYMBOL_SCALE, unitScale } from '../../math/dimension';
import { rat } from '../../math/rational';
import { vCross, vDot, vLenSq, vSub } from '../../math/vec3';
import type { Scene } from '../../model/types';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { replay } from '../claim/replay';
import { freezeSnapshot } from '../claim/identity';
import type { LineRef } from '../claim/types';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { NOTE_BUDGET } from '../types';
import { applyMeasureScale } from '../dimensions';
import { skewMethodPolicy } from './methodPolicy';
import { prepareSkew } from './prepare';
import { SKEW_ACTIVATION_ENABLED, SKEW_RULES } from './registry';
import { solveSkew } from './solve';
import { renderSkewSolution } from './templates';

const input = (scene: Scene, first: LineRef, second: LineRef) => ({
  ...assembleSolveInput({ scene, slots: { l1: [...first], l2: [...second] } }),
  method: 'synthetic' as const,
});

function certify(scene: Scene, first: LineRef, second: LineRef, expected?: Rad, ceiling = 9) {
  const task = input(scene, first, second),
    prepared = prepareSkew(task);
  expect(prepared.status).toBe('ready');
  if (prepared.status !== 'ready') throw new Error(JSON.stringify(prepared));
  // The declared recipe competes with goal-driven common-perpendicular alternatives.
  expect(prepared.capability.recipeIds.filter((id) => !id.startsWith('goal.skew-common-perpendicular'))).toEqual([
    'skew.prism-base-chord-lateral-edge',
  ]);
  const result = solveSkew(task, { rules: SKEW_RULES });
  expect(result.status, result.status === 'render-error' ? result.error : result.status).toBe('proved');
  if (result.status !== 'proved') throw new Error(JSON.stringify(result));
  if (expected) expect(radEq(result.squared, expected)).toBe(true);
  const [a, b, c, d] = [...task.slots.l1, ...task.slots.l2].map((point) => point.position),
    normal = vCross(vSub(b, a), vSub(d, c));
  expect(radEq(result.squared, radDiv(radSquare(vDot(vSub(c, a), normal)), vLenSq(normal))!)).toBe(true);
  expect(result.proof.applications.some((app) => app.rule.startsWith('volume.'))).toBe(false);
  expect(result.proof.applications.at(-1)!.rule).toBe('distance.lines-common-perpendicular');
  expect(
    replay(result.snapshot, result.candidate, result.store, SKEW_RULES, undefined, FIGURE_AUTHORITY, {
      context: prepared.context,
      goalPolicy: skewMethodPolicy(result.snapshot, prepared.question, 'geometry'),
    }).ok,
  ).toBe(true);
  for (const locale of ['ru', 'en'] as const) {
    setAppLocale(locale);
    const rendered = renderSkewSolution(result.snapshot, result.proof, SKEW_RULES, prepared.question, result.renderPlan);
    expect(rendered.solution.steps.length).toBeLessThanOrEqual(ceiling);
    expect(new Set(rendered.solution.steps.map((step) => step.title)).size).toBe(rendered.solution.steps.length);
    for (const step of rendered.solution.steps) {
      expect(step.cues.length).toBeGreaterThan(0);
      expect(step.note!.length).toBeLessThanOrEqual(NOTE_BUDGET);
      for (const row of step.lines) expect(() => katex.renderToString(row, { strict: 'error', throwOnError: true })).not.toThrow();
    }
  }
  return { result, prepared };
}

afterEach(() => setAppLocale('ru'));

describe('native right-prism chord and lateral-edge distances', () => {
  // These planar altitudes are independent of the prism height: equilateral altitude,
  // square side, then the two hexagon triangle altitudes.
  it.each([
    { n: '3', a: '6', h: '8', first: ['A', 'B'], second: ['C', 'C1'], squared: 27 },
    { n: '4', a: '5', h: '12', first: ['A', 'B'], second: ['C', 'C1'], squared: 25 },
    { n: '6', a: '4', h: '3', first: ['A', 'C'], second: ['D', 'D1'], squared: 16 },
    { n: '6', a: '4', h: '3', first: ['A', 'B'], second: ['D', 'D1'], squared: 48 },
  ])('proves the independent $n-gon altitude reference', ({ n, a, h, first, second, squared }) => {
    certify(
      templateScene('prism', { n, a, h }),
      first as unknown as LineRef,
      second as unknown as LineRef,
      radFromRat(rat(squared)),
      n === '4' ? 3 : 7,
    );
    expect(SKEW_ACTIVATION_ENABLED).toBe(true);
  });
  it('sweeps every native chord, disjoint lateral edge and both bases', () => {
    for (const n of [3, 4, 6]) {
      const scene = templateScene('prism', { n: String(n), a: '7/3', h: '11/5' }),
        cycle = Array.from({ length: n }, (_, i) => String.fromCharCode(65 + i));
      scene.points.forEach((point, i) => {
        point.name = `U${i}`;
      });
      scene.points.reverse();
      for (let a = 0; a < n; a++)
        for (let b = a + 1; b < n; b++)
          for (let c = 0; c < n; c++) {
            if (c === a || c === b) continue;
            for (const top of [false, true]) {
              const first: LineRef = top ? [`${cycle[a]}1`, `${cycle[b]}1`] : [cycle[a], cycle[b]],
                second: LineRef = [cycle[c], `${cycle[c]}1`];
              const squareSide = n === 4 && [1, 3].includes(b - a);
              const { result } = certify(
                scene,
                c % 2 ? [second[1], second[0]] : first,
                c % 2 ? [first[1], first[0]] : second,
                undefined,
                squareSide ? 3 : 9,
              );
              if (squareSide) {
                expect(Object.values(result.snapshot.points).filter((point) => point.origin === 'auxiliary')).toHaveLength(0);
                expect(
                  result.proof.applications.some((app) => app.rule === 'metric.foot-line-lengths' || app.rule === 'regular.chord'),
                ).toBe(false);
              }
              if (n === 6 && first.some((point) => cycle.indexOf(point.replace(/1$/, '')) === (c + 3) % n)) {
                expect(result.proof.applications.some((app) => app.rule === 'regular.inscribed-right-angle')).toBe(true);
                expect(
                  result.proof.applications.some((app) => app.rule === 'construction.foot-line' || app.rule === 'metric.foot-line-lengths'),
                ).toBe(false);
              }
            }
          }
    }
  });
  // T06 retains its original held-out assignment; after review this is a defect regression.
  it('uses the existing common perpendicular in the exact renamed T06 source and across positive scales', () => {
    for (const a of ['7/2', '1/3', 'sqrt(2)']) {
      const scene = templateScene('prism', { n: '6', a, h: '17/5' });
      scene.points.forEach((point, i) => {
        point.name = `T${i + 1}`;
      });
      scene.points.reverse();
      const { result } = certify(scene, ['D1', 'D'], ['C', 'A'], undefined, 3);
      expect(Object.values(result.snapshot.points).filter((point) => point.origin === 'auxiliary')).toHaveLength(0);
      expect(result.proof.applications.some((app) => app.rule === 'regular.chord' || app.rule === 'regular.central-angle')).toBe(false);
      const cloned = structuredClone({ snapshot: result.snapshot, candidate: result.candidate, store: result.store });
      expect(
        replay(cloned.snapshot, cloned.candidate, cloned.store, SKEW_RULES, undefined, FIGURE_AUTHORITY, { context: result.proof.context })
          .ok,
      ).toBe(true);
      for (const locale of ['ru', 'en'] as const) {
        setAppLocale(locale);
        const solution = renderSkewSolution(
          result.snapshot,
          result.proof,
          SKEW_RULES,
          { kind: 'distance-skew-lines', first: ['D1', 'D'], second: ['C', 'A'] },
          result.renderPlan,
        ).solution;
        expect(solution.steps[0].lines).toContain('\\angle T_{1}T_{3}T_{4}=90^\\circ');
        expect(solution.steps[0].note).toContain(locale === 'en' ? 'diameter' : 'диаметр');
        expect(solution.steps.map((step) => step.note).join(' ')).toContain(
          locale === 'en' ? 'common perpendicular' : 'общий перпендикуляр',
        );
        expect(solution.steps.some((step) => step.defines)).toBe(false);
        expect(solution.steps.flatMap((step) => step.lines).join(' ')).not.toMatch(/\\theta|H/);
        expect(applyMeasureScale(solution, 'distance-skew-lines', SYMBOL_SCALE).answerTex).toContain('a');
        expect(applyMeasureScale(solution, 'distance-skew-lines', unitScale('cm')).answerTex).toContain(locale === 'en' ? 'cm' : 'см');
      }
    }
  });
  it('requires every metric and common-perpendicular premise and the original source authority', () => {
    const { result, prepared } = certify(
      templateScene('prism', { n: '6', a: '4', h: '3' }),
      ['A', 'C'],
      ['D', 'D1'],
      radFromRat(rat(16)),
      7,
    );
    for (const app of result.proof.applications) {
      if (app.binding.kind === 'source.admit') {
        const source = result.snapshot.sources[app.binding.source];
        expect(source.origin).toEqual({ kind: 'template', clause: 'stated-side' });
      }
      if (!['metric.foot-line-lengths', 'distance.lines-common-perpendicular', 'perpendicular.plane-direction'].includes(app.rule))
        continue;
      const rule = SKEW_RULES.find((entry) => entry.id === app.rule)!,
        premises = app.premises.map((ref) => result.store[ref.app].outputs[ref.output]);
      for (let omitted = 0; omitted < premises.length; omitted++)
        expect(
          rule.check(
            result.snapshot,
            app.binding,
            premises.filter((_, i) => i !== omitted),
          ),
        ).toBeNull();
    }
    const prism = result.proof.applications.find((app) => app.rule === 'definition.prism')!,
      withoutPrism = { ...result.store };
    delete withoutPrism[prism.id];
    expect(
      replay(result.snapshot, result.candidate, withoutPrism, SKEW_RULES, undefined, FIGURE_AUTHORITY, { context: prepared.context }).ok,
    ).toBe(false);
    expect(
      replay(
        result.snapshot,
        result.candidate,
        result.store,
        SKEW_RULES,
        undefined,
        { validate: () => false },
        { context: prepared.context },
      ).ok,
    ).toBe(false);
    const { id: _id, ...snapshot } = result.snapshot,
      [key, record] = Object.entries(snapshot.sources).find(([, source]) => source.claim.kind === 'length-sq')!;
    const forged = freezeSnapshot({
      ...snapshot,
      sources: {
        ...snapshot.sources,
        [key]: { ...record, claim: { kind: 'length-sq', segment: ['A', 'C'], value: radFromRat(rat(48)) } },
      },
    });
    expect(FIGURE_AUTHORITY.validate(forged)).toBe(false);
  });
  it('refuses unsupported chords, selected point closures, intersecting carriers, routes and volume arguments', () => {
    const scene = templateScene('prism', { n: '6', a: '4', h: '3' });
    for (const [first, second] of [
      [
        ['A', 'B'],
        ['A', 'A1'],
      ],
      [
        ['A', 'B'],
        ['C', 'D'],
      ],
      [
        ['A', 'B1'],
        ['C', 'C1'],
      ],
    ] as const)
      expect(prepareSkew(input(scene, first, second))).toMatchObject({ status: 'outside-framework', reason: 'configuration' });
    // A chord against a slanted edge and a chord ending at an authored midpoint have no native recipe; only the
    // goal-driven common perpendicular serves them, and its answer is checked against the exact oracle.
    scene.points.push({ id: 'M', name: 'M', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'B' } });
    for (const [first, second, steps] of [
      [['A', 'B'], ['D', 'E1'], 5],
      [['M', 'B'], ['D', 'D1'], 4],
    ] as const) {
      const task = input(scene, first, second),
        prepared = prepareSkew(task);
      expect(prepared.status).toBe('ready');
      if (prepared.status !== 'ready') throw new Error(prepared.status);
      expect(prepared.capability.recipeIds.every((id) => id.startsWith('goal.skew-common-perpendicular'))).toBe(true);
      const result = solveSkew(task, { rules: SKEW_RULES });
      if (result.status !== 'proved') throw new Error(result.status);
      const [a, b, c, d] = [...task.slots.l1, ...task.slots.l2].map((point) => point.position),
        normal = vCross(vSub(b, a), vSub(d, c));
      expect(radEq(result.squared, radDiv(radSquare(vDot(vSub(c, a), normal)), vLenSq(normal))!)).toBe(true);
      expect(
        renderSkewSolution(result.snapshot, result.proof, SKEW_RULES, prepared.question, result.renderPlan).solution.steps,
      ).toHaveLength(steps);
    }
    const native = input(scene, ['A', 'B'], ['D', 'D1']);
    expect(prepareSkew({ ...native, method: 'volume' })).toMatchObject({ status: 'outside-framework', reason: 'configuration' });
    expect(prepareSkew({ ...native, route: { kind: 'plane', points: ['A', 'B', 'C'] } })).toMatchObject({
      status: 'outside-framework',
      reason: 'route',
    });
    for (const n of ['8', '12'])
      expect(prepareSkew(input(templateScene('prism', { n, a: '4', h: '3' }), ['A', 'B'], ['D', 'D1']))).toMatchObject({
        status: 'outside-framework',
        reason: 'configuration',
      });
    const altered = structuredClone(native);
    altered.scene!.template!.params.a = '5';
    expect(prepareSkew(altered)).toMatchObject({ status: 'outside-framework', reason: 'source-mode' });
  });
});
