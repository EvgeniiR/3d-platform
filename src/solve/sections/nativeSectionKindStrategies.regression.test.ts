import { afterEach, describe, expect, it } from 'vitest';
import { escapeName } from '../../math/format';
import { setAppLocale } from '../../i18n/locale';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { replay } from '../claim/replay';
import { factKey } from '../claim/identity';
import { renderSectionSolution } from './templates';
import { createSectionRenderPolicy } from './renderPolicy';
import { sectionKindGoal } from '../rules/sectionShapes';
import { sectionKindValue, sectionAreaValue } from './solve';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { sectionGoalPolicy } from './goalPolicy';
import { SECTION_KIND_PLANNERS, SECTION_RULES } from './registry';
import { prepareSection } from './prepare';
import { solveSection } from './solve';
import type { SectionKindValue } from '../claim/types';
import { localesFor } from '../../test/deep.testSupport';

/** The default tier renders the first use in both languages and each later one in one, alternating (`localesFor`); `DEEP=1` renders both everywhere. */
let localeTurn = 0;

function nativeKindInput(shape: string, params: Record<string, string>, anchors: readonly string[]) {
  const scene = templateScene(shape, params);
  return {
    ...assembleSolveInput({ scene, taskKind: 'section-kind', slots: { target: ['figure'], plane: [...anchors] } }),
    method: 'synthetic' as const,
    chapter: 'polyhedra' as const,
  };
}
afterEach(() => setAppLocale('ru'));

// Source references and ceilings precede search tuning. Held-out membership is separate
// from human teaching approval; these assertions do not confer that approval.
const references: readonly {
  id: string;
  shape: string;
  params: Record<string, string>;
  plane: string[];
  value: SectionKindValue;
  ceiling: number;
}[] = [
  { id: 'cube-corner', shape: 'cube', params: { a: '4' }, plane: ['B', 'D', 'A1'], value: 'equilateral-triangle', ceiling: 6 },
  { id: 'box-diagonal-square', shape: 'box', params: { a: '3', b: '4', c: '5' }, plane: ['A', 'C', 'A1'], value: 'square', ceiling: 6 },
  {
    id: 'box-diagonal-rectangle',
    shape: 'box',
    params: { a: '3', b: '4', c: '6' },
    plane: ['A', 'C', 'A1'],
    value: 'rectangle',
    ceiling: 6,
  },
];

describe('native section classification source, search, replay and final presentation', () => {
  it.each(references)(
    '$id derives the strongest label in the original source',
    (c) => {
      const input = nativeKindInput(c.shape, c.params, c.plane);
      const task = prepareSection(input, 'section-kind', SECTION_KIND_PLANNERS);
      expect(task.status).toBe('ready');
      if (task.status !== 'ready') throw Error(task.reason);
      const result = solveSection(input, 'section-kind', { planners: SECTION_KIND_PLANNERS });
      expect(result.status, result.status === 'render-error' ? result.error : result.status).toBe('proved');
      if (result.status !== 'proved') return;
      expect(result.kind).toBe('section-kind');
      expect(result.sectionKind).toBe(c.value);
      expect(result).not.toHaveProperty('squaredArea');
      expect(result.proof.applications.some((a) => a.rule === 'section.boundary')).toBe(true);
      expect(result.proof.root.fact).toBe(
        factKey({ kind: 'section-kind', plane: task.question.plane, cycle: task.plans[0].recipe.cycle, value: c.value }),
      );
      const checked = replay(result.snapshot, result.candidate, result.store, SECTION_RULES, task.plans[0].limits, SECTION_AUTHORITY, {
        context: task.context,
        goalPolicy: sectionGoalPolicy(result.snapshot, task.context),
      });
      expect(checked.ok).toBe(true);
      expect(result.visibleSteps).toBeLessThanOrEqual(c.ceiling);
      expect(result.solution.answerText).toBeTruthy();
      expect(result.solution.cues.some((cue) => cue.kind === 'polygon')).toBe(true);
      for (const locale of localesFor(localeTurn++)) {
        setAppLocale(locale);
        const rendered = renderSectionSolution(
          result.snapshot,
          result.proof,
          SECTION_RULES,
          task.plans[0].recipe,
          createSectionRenderPolicy([result.snapshot]),
          result.renderPlan,
        );
        if (c.shape === 'box') {
          const lines = rendered.solution.steps.flatMap((step) => step.lines),
            names = rendered.rendered.names,
            line = (points: readonly string[]) => points.map((id) => escapeName(names[id])).join(''),
            boundary = result.proof.applications.find((app) => app.binding.kind === 'section.boundary')!,
            parallelogram = result.proof.applications.find((app) => app.binding.kind === 'section.parallelogram')!,
            membership = result.proof.applications.find((app) => app.binding.kind === 'section.parallel-membership')!;
          if (
            boundary.binding.kind !== 'section.boundary' ||
            parallelogram.binding.kind !== 'section.parallelogram' ||
            membership.binding.kind !== 'section.parallel-membership'
          )
            throw Error('Missing rectangle premises');
          boundary.binding.faces.forEach((face, at) => {
            const cycle = boundary.binding.kind === 'section.boundary' ? boundary.binding.cycle : [];
            expect(lines).toContain(`${line([cycle[at], cycle[(at + 1) % 4]])}\\subset (${line(face)})`);
          });
          expect(lines.join(' ')).toContain(`${escapeName(names[membership.binding.point])}\\in (`);
          const [a, b, c1, d] = parallelogram.binding.cycle;
          expect(lines).toContain(`${line([a, b])}\\parallel ${line([d, c1])},\\quad ${line([a, b])}=${line([d, c1])}`);
          expect(lines).toContain(`${line([a, d])}\\parallel ${line([b, c1])},\\quad ${line([a, d])}=${line([b, c1])}`);
          const cycle = boundary.binding.cycle;
          // A square states that the adjacent sides are equal; a rectangle does not.
          const adjacent = `${line([cycle[0], cycle[1]])}=${line([cycle[0], cycle[3]])}`;
          expect(lines.includes(adjacent), adjacent).toBe(c.value === 'square');
          expect(rendered.solution.steps.map((step) => step.note).join(' ')).not.toMatch(/given shares|Заданные доли/);
        }
        expect(rendered.solution.answerTex).toBeTruthy();
        expect(rendered.solution.answerText).toBeTruthy();
        if (locale === 'en')
          expect(
            [rendered.solution.answerText, ...rendered.solution.steps.flatMap((step) => [step.title, step.note])].join(' '),
          ).not.toMatch(/[А-Яа-яЁё]/);
        expect(new Set(rendered.solution.steps.map((step) => step.title)).size).toBe(rendered.solution.steps.length);
        for (const step of rendered.solution.steps) {
          if (c.value === 'equilateral-triangle')
            for (const id of rendered.rendered.diagnostics[step.id]) {
              const app = result.store[id];
              if (app.rule !== 'metric.pythagoras') continue;
              for (const claim of app.outputs)
                if (claim.kind === 'length-sq')
                  expect(step.lines.join(' ')).toContain(claim.segment.map((point) => escapeName(rendered.rendered.names[point])).join(''));
            }
          expect(step.note!.length).toBeGreaterThan(0);
          expect(step.note!.length).toBeLessThanOrEqual(340);
          expect(step.cues.length).toBeGreaterThan(0);
          expect(step.lines.reduce((n, line) => n + 1 + (line.match(/\\\\/g)?.length ?? 0), 0)).toBeLessThanOrEqual(9);
        }
      }
      const rootApp = result.store[result.proof.root.app];
      const premises = rootApp.premises.map((ref) => result.store[ref.app].outputs[ref.output]);
      for (let i = 0; i < premises.length; i++)
        expect(
          sectionKindGoal.check(
            result.snapshot,
            rootApp.binding,
            premises.filter((_, j) => j !== i),
          ),
        ).toBeNull();
      const wrong = c.value === 'square' ? 'rectangle' : c.value === 'rectangle' ? 'square' : 'isosceles-triangle';
      if (rootApp.binding.kind !== 'section.kind-goal') throw Error('Expected label theorem');
      expect(sectionKindGoal.check(result.snapshot, { ...rootApp.binding, value: wrong }, premises)).toBeNull();
      const claim = rootApp.outputs[result.proof.root.output];
      expect(sectionKindValue(task.plans[0].recipe, { ...claim, plane: 'foreign' } as typeof claim)).toBeNull();
      expect(sectionKindValue(task.plans[0].recipe, { ...claim, cycle: [] } as typeof claim)).toBeNull();
      expect(sectionAreaValue(task.plans[0].recipe, claim)).toBeNull();
    },
    120_000,
  );
});

// Independently assigned before tuning: exact equality and both sides of it.
const heldOut = [
  { a: '5', b: '12', c: '13', value: 'square' },
  { a: '5', b: '12', c: '14', value: 'rectangle' },
  { a: '5', b: '12', c: '1299/100', value: 'rectangle' },
] as const;
describe('classification held-outs and native symmetry orbits', () => {
  it.each(heldOut)('holds out box $a,$b,$c without weakening the label', (c) => {
    const input = nativeKindInput('box', { a: c.a, b: c.b, c: c.c }, ['A1', 'C', 'A']);
    // The authored names live in the scene and in every point list the task input derives from it.
    const renamed = new Map(input.scene!.points.map((p, i) => [p.id, `V${i + 1}`] as const));
    input.scene!.points.forEach((p) => (p.name = renamed.get(p.id)!));
    for (const list of [input.allPoints ?? [], ...Object.values(input.slots)])
      for (const p of list as { id: string; name?: string }[]) if (renamed.has(p.id)) p.name = renamed.get(p.id);
    input.faces = [...input.faces!].reverse();
    const result = solveSection(input, 'section-kind', { planners: SECTION_KIND_PLANNERS });
    expect(result.status).toBe('proved');
    if (result.status !== 'proved') return;
    expect(result.sectionKind).toBe(c.value);
    expect(result.visibleSteps).toBeLessThanOrEqual(6);
    expect(result.solution.answerText).toContain('V');
  });
  it('sweeps every cube corner, plane order and exact scale', () => {
    const corners = [
      ['B', 'D', 'A1'],
      ['A', 'C', 'B1'],
      ['B', 'D', 'C1'],
      ['A', 'C', 'D1'],
      ['B1', 'D1', 'A'],
      ['A1', 'C1', 'B'],
      ['B1', 'D1', 'C'],
      ['A1', 'C1', 'D'],
    ];
    for (const a of ['1/2', 'sqrt(2)'])
      for (const p of corners)
        for (const plane of [p, [p[1], p[2], p[0]], [...p].reverse()]) {
          const result = solveSection(nativeKindInput('cube', { a }, plane), 'section-kind', { planners: SECTION_KIND_PLANNERS });
          expect(result.status, `${a}:${plane}`).toBe('proved');
          if (result.status === 'proved') expect(result.sectionKind).toBe('equilateral-triangle');
        }
  }, 120_000);
  it('sweeps rectangle orbits, radical scales and exact square transitions', () => {
    for (const params of [
      { a: '3', b: '4', c: '499/100' },
      { a: '3', b: '4', c: '5' },
      { a: '3', b: '4', c: '501/100' },
      { a: '3*sqrt(2)', b: '4*sqrt(2)', c: '5*sqrt(2)' },
    ])
      for (const plane of [
        ['A', 'C', 'A1'],
        ['B1', 'B', 'D'],
        ['A1', 'C1', 'A'],
        ['D', 'B', 'D1'],
      ]) {
        const result = solveSection(nativeKindInput('box', params, plane), 'section-kind', { planners: SECTION_KIND_PLANNERS });
        expect(result.status, `${JSON.stringify(params)}:${plane}`).toBe('proved');
        if (result.status === 'proved')
          expect(result.sectionKind).toBe(params.c === '5' || params.c === '5*sqrt(2)' ? 'square' : 'rectangle');
      }
  }, 120_000);
  it('classifies the opposite-edge rectangle orbit through its own right angle and side lengths', () => {
    for (const c of [
      { params: { a: '3', b: '4', c: '5' }, value: 'rectangle' },
      { params: { a: '5', b: '3', c: '4' }, value: 'square' },
    ])
      for (const plane of [
        ['A', 'B', 'C1'],
        ['C1', 'D1', 'A'],
        ['C', 'D', 'A1'],
        ['C1', 'B', 'D1'],
      ]) {
        const result = solveSection(nativeKindInput('box', c.params, plane), 'section-kind', { planners: SECTION_KIND_PLANNERS });
        expect(result.status, `${JSON.stringify(c.params)}:${plane}`).toBe('proved');
        if (result.status === 'proved') expect(result.sectionKind).toBe(c.value);
      }
  });
  it('refuses unsupported native triangles, routes and changed sources, and classifies the plane of a face', () => {
    const outside = nativeKindInput('box', { a: '3', b: '4', c: '5' }, ['B', 'D', 'A1']);
    expect(solveSection(outside, 'section-kind', { planners: SECTION_KIND_PLANNERS }).status).not.toBe('proved');
    const face = nativeKindInput('cube', { a: '4' }, ['A', 'B', 'C']);
    // The plane of a face is classified by the generated source-boundary proof: the face itself is a square.
    expect(prepareSection(face, 'section-kind', SECTION_KIND_PLANNERS).status).toBe('ready');
    const faceResult = solveSection(face, 'section-kind', { planners: SECTION_KIND_PLANNERS });
    expect(faceResult.status).toBe('proved');
    if (faceResult.status === 'proved') expect(faceResult.sectionKind).toBe('square');
    const routed = { ...nativeKindInput('cube', { a: '4' }, ['B', 'D', 'A1']), route: { kind: 'traces' as const, sections: [] } };
    expect(prepareSection(routed, 'section-kind', SECTION_KIND_PLANNERS)).toMatchObject({ status: 'outside-framework', reason: 'route' });
    const changed = nativeKindInput('cube', { a: '4' }, ['B', 'D', 'A1']);
    changed.slots.plane[0] = { ...changed.slots.plane[0], position: changed.slots.plane[1].position };
    expect(prepareSection(changed, 'section-kind', SECTION_KIND_PLANNERS).status).toBe('invalid-input');
  });
});
