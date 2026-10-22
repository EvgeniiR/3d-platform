import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { parseExact as q } from '../../math/parse';
import { radAdd, radDiv, radEq, radMul, radSquare } from '../../math/rad';
import { addPoint } from '../../model/sceneObjects';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { factKey } from '../claim/identity';
import { application, ref } from '../claim/core.testSupport';
import { angleCosine } from '../rules/angleMetric';
import { createMathTemplate } from '../templates/math';
import { createSectionShapesTemplate, sectionShapesProfile } from '../templates/sectionShapes';
import type { NamingContext } from '../claim/types';
import { replay } from '../claim/replay';
import { SECTION_AUTHORITY, sectionCapability } from '../rules/sectionSources';
import { sectionKindGoal } from '../rules/sectionShapes';
import { sectionGoalPolicy } from './goalPolicy';
import { prepareSection } from './prepare';
import { SECTION_AREA_PLANNERS, SECTION_KIND_PLANNERS, SECTION_RULES } from './registry';
import { createSectionRenderPolicy } from './renderPolicy';
import { solveSection } from './solve';
import { renderSectionSolution } from './templates';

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
      const planners = kind === 'section' ? SECTION_AREA_PLANNERS : SECTION_KIND_PLANNERS;
      const prepared = prepareSection(input, kind, planners);
      expect(prepared.status).toBe('ready');
      if (prepared.status !== 'ready') throw Error(prepared.reason);
      const result = solveSection(input, kind, { planners });
      expect(result.status, result.status === 'render-error' ? result.error : result.status).toBe('proved');
      if (result.status !== 'proved') continue;
      if (result.kind === 'section') expect(radEq(result.squaredArea, expectedAreaSquare(params.a, params.b, params.c, '1/3'))).toBe(true);
      else expect(result.sectionKind).toBe('isosceles-triangle');
      expect(sectionCapability(result.snapshot)).toMatchObject({ family: 'native-section', orbit: 'box-edge-point-triangle' });
      expect(result.proof.applications.some((app) => app.rule === 'metric.division-length')).toBe(true);
      expect(result.proof.applications.some((app) => app.rule === 'metric.pythagoras')).toBe(true);
      expect(result.proof.applications.some((app) => app.rule === 'position.division-outside')).toBe(true);
      expect(
        replay(result.snapshot, result.candidate, result.store, SECTION_RULES, prepared.plans[0].limits, SECTION_AUTHORITY, {
          context: prepared.context,
          goalPolicy: sectionGoalPolicy(result.snapshot, prepared.context),
        }).ok,
      ).toBe(true);
      expect(result.visibleSteps).toBeLessThanOrEqual(kind === 'section' ? 9 : 8);
      for (const locale of ['ru', 'en'] as const) {
        setAppLocale(locale);
        const { solution } = renderSectionSolution(
          result.snapshot,
          result.proof,
          SECTION_RULES,
          prepared.plans[0].recipe,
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
          expect(step.lines.reduce((sum, line) => sum + 1 + (line.match(/\\\\/g)?.length ?? 0), 0)).toBeLessThanOrEqual(9);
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
          (claim) =>
            factKey(claim) === factKey({ kind: 'section-boundary', plane: prepared.question.plane, cycle: prepared.plans[0].recipe.cycle }),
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
    for (const params of [
      { a: '3/2', b: '7/3', c: '5/2' },
      { a: '3sqrt(2)', b: '4sqrt(2)', c: '5sqrt(2)' },
    ])
      for (const t of ['1/100', '2/5', 'sqrt(2)/2', '99/100'])
        for (const frame of frames) {
          const input = source('section', params, t, true, true, frame.refs);
          const result = solveSection(input, 'section', { planners: SECTION_AREA_PLANNERS });
          expect(result.status, `${JSON.stringify(params)}:${t}:${frame.refs}`).toBe('proved');
          if (result.status !== 'proved') continue;
          expect(
            radEq(result.squaredArea, expectedAreaSquare(...(frame.axes.map((axis) => params[axis]) as [string, string, string]), t)),
          ).toBe(true);
          expect(result.solution.steps.every((step) => !!step.note && step.note.length <= 340 && step.cues.length > 0)).toBe(true);
        }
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
        const result = solveSection(source('section-kind', params, '1/2', reverse, true), 'section-kind', {
          planners: SECTION_KIND_PLANNERS,
        });
        expect(result.status, JSON.stringify(dimensions)).toBe('proved');
        if (result.status === 'proved') {
          expect(result.sectionKind).toBe(value);
          expect(result.visibleSteps).toBeLessThanOrEqual(8);
        }
      }
    const scalene = source('section-kind', { a: '3', b: '4', c: '10' }, '1/3');
    expect(solveSection(scalene, 'section-kind', { planners: SECTION_KIND_PLANNERS }).status).not.toBe('proved');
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
      const result = solveSection(input, 'section-kind', { planners: SECTION_KIND_PLANNERS });
      expect(result.status).toBe('proved');
      if (result.status === 'proved') {
        expect(result.sectionKind).toBe('isosceles-triangle');
        const metrics = result.proof.applications.flatMap((app) => app.outputs).filter((claim) => claim.kind === 'length-sq');
        for (const [segment, square] of [
          [['A1', 'D'], radAdd(radSquare(q(params.b)), radSquare(q(params.c)))],
          [['D', 'B'], radAdd(radSquare(q(params.a)), radSquare(q(params.b)))],
          [['B', 'A1'], radAdd(radSquare(q(params.a)), radSquare(q(params.c)))],
        ] as const)
          expect(metrics.some((claim) => factKey(claim) === factKey({ kind: 'length-sq', segment, value: square }))).toBe(true);
        expect(result.visibleSteps).toBeLessThanOrEqual(6);
      }
    }
  });
  it('bounds every printed strict-isosceles row when checked exclusions also retain angle evidence', () => {
    for (const c of ['6', '1+sqrt(2)+sqrt(3)']) {
      const result = solveSection(source('section-kind', { a: '1', b: '1', c }, '1/4'), 'section-kind', {
        planners: SECTION_KIND_PLANNERS,
      });
      expect(result.status).toBe('proved');
      if (result.status !== 'proved') continue;
      const root = result.proof.applications.find((app) => app.id === result.proof.root.app)!;
      if (root.binding.kind !== 'section.kind-goal') throw Error('Expected section label');
      const claims = root.premises.map((parent) => result.store[parent.app].outputs[parent.output]);
      const metrics = root.premises.filter((_, at) => claims[at].kind === 'length-sq');
      const angles = root.binding.cycle.map((at, i, cycle) => {
        const binding = { kind: 'angle.cosine', at, a: cycle[(i + 1) % 3], b: cycle[(i + 2) % 3] } as const;
        const parents = [
          [at, binding.a],
          [at, binding.b],
          [binding.a, binding.b],
        ].map((segment) =>
          metrics.find((parent) => {
            const claim = result.store[parent.app].outputs[parent.output];
            return claim.kind === 'length-sq' && factKey({ ...claim, segment: segment as [string, string] }) === factKey(claim);
          })!,
        );
        const checked = angleCosine.check(
          result.snapshot,
          binding,
          parents.map((parent) => result.store[parent.app].outputs[parent.output]),
        );
        expect(checked).not.toBeNull();
        return application(result.snapshot, binding, parents, checked!.outputs);
      });
      if (c !== '6')
        expect(angles.some((app) => app.outputs.some((claim) => claim.kind === 'angle' && claim.value.cosSquared.terms.length > 2))).toBe(
          true,
        );
      const checked = sectionKindGoal.check(result.snapshot, root.binding, [...claims, ...angles.flatMap((app) => app.outputs)]);
      expect(checked).not.toBeNull();
      const mixed = application(result.snapshot, root.binding, [...root.premises, ...angles.map((app) => ref(app))], checked!.outputs);
      const apps = [...result.proof.applications.filter((app) => app.id !== root.id), ...angles, mixed];
      const replayed = replay(
        result.snapshot,
        { root: ref(mixed), applications: apps.map((app) => app.id) },
        Object.fromEntries(apps.map((app) => [app.id, app])),
        SECTION_RULES,
        { auxiliaries: 3, goalCorners: 0 },
        SECTION_AUTHORITY,
        {
          context: result.proof.context,
          goalPolicy: sectionGoalPolicy(result.snapshot, result.proof.context),
        },
      );
      expect(replayed.ok).toBe(true);
      if (!replayed.ok) throw Error(replayed.error);
      const proof = replayed.proof,
        owned = proof.applications.find((app) => app.id === mixed.id)!;
      const naming: NamingContext = {
        names: {},
        point: (id) => ({ id, name: id, position: proof.points[id] }),
        plane: () => {
          throw Error('No plane-name access in shape fragment');
        },
        planeRef: () => {
          throw Error('No plane-reference access in shape fragment');
        },
        forApplication: () => {
          throw Error('Singleton shape fragment');
        },
      };
      const render = createSectionShapesTemplate(result.snapshot, proof, createMathTemplate(result.snapshot, proof));
      for (const locale of ['ru', 'en'] as const) {
        setAppLocale(locale);
        const fragment = render(owned, { block: { id: owned.id, applications: [owned], dependsOn: [] }, naming })!;
        const physicalRows = fragment.lines.reduce((sum, line) => sum + 1 + (line.match(/\\\\/g)?.length ?? 0), 0);
        expect(physicalRows).toBeLessThanOrEqual(sectionShapesProfile(owned, new Map(), proof)!);
        expect(fragment.lines.some((line) => line.includes('cos'))).toBe(true);
        expect(physicalRows).toBeGreaterThan(7);
      }
    }
  }, 120_000);
});
