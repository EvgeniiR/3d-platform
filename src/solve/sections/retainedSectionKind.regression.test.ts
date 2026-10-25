import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { sectionKindGoal } from '../rules/sectionShapes';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { templateScene } from '../../test/scenes';
import { addPoint } from '../../model/sceneObjects';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import type { SectionKindValue } from '../claim/types';
import { setAppLocale } from '../../i18n/locale';
import { libraryInput } from '../../tasks/libraryCorpus.testSupport';
import { findLibraryTask } from '../../tasks/library';
import { SECTION_MIGRATION_REFERENCES } from '../bench/references.section-migration';
import { replay } from '../claim/replay';
import { solve } from '../solvers';
import { answerKey, type SolveInput } from '../types';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { prepareSection } from './prepare';
import { solveSection } from './solve';
import { SECTION_KIND_PLANNERS, SECTION_RULES } from './registry';
import { sectionGoalPolicy } from './goalPolicy';
import { localesFor } from '../../test/deep.testSupport';

/** The default tier renders the first use in both languages and each later one in one, alternating (`localesFor`); `DEEP=1` renders both everywhere. */
let localeTurn = 0;

vi.mock('./publicAdapter', async (original) => {
  const actual = await original<typeof import('./publicAdapter')>();
  return {
    ...actual,
    sectionOutcome: (kind: Parameters<typeof actual.sectionOutcome>[0], input: SolveInput) => actual.sectionOutcome(kind, input, true),
  };
});
afterEach(() => setAppLocale('ru'));
const references = SECTION_MIGRATION_REFERENCES.filter((r) => r.expected.quantity === 'polygon-kind');
// Six angle transfers and the independent side/congruence work retain their complete paragraphs.
// A kind is proved by its shape theorem alone, so a prism section kind carries the shape's own construction paragraphs.
const reviewedCeiling = (reference: (typeof references)[number]) =>
  reference.task === 'supplement1-cube-kind-klm'
    ? 9
    : ['supplement1-box-kind-a1d1k', 'migration-nonrectangular-parallelogram'].includes(reference.task)
      ? 8
      : reference.teacherSteps.length + 1;
describe('retained section classifications through the enabled public boundary', () => {
  for (const reference of references)
    it(
      reference.task,
      () => {
        const { input } = libraryInput(reference.source ?? findLibraryTask(reference.task)!);
        for (const locale of localesFor(localeTurn++)) {
          setAppLocale(locale);
          const original = { ...input, method: 'synthetic' as const, chapter: 'polyhedra' as const };
          const prepared = prepareSection(original, 'section-kind', SECTION_KIND_PLANNERS);
          expect(prepared.status).toBe('ready');
          if (prepared.status !== 'ready') throw Error(prepared.reason);
          const result = solveSection(original, 'section-kind', { planners: SECTION_KIND_PLANNERS });
          expect(result.status, result.status === 'render-error' ? result.error : result.status).toBe('proved');
          if (result.status !== 'proved') return;
          if (reference.expected.quantity !== 'polygon-kind') throw Error('Expected polygon kind');
          expect(result.sectionKind).toBe(reference.expected.kind);
          expect(result.visibleSteps).toBeLessThanOrEqual(reviewedCeiling(reference));
          const checked = replay(
            result.snapshot,
            result.candidate,
            result.store,
            SECTION_RULES,
            prepared.plans[0].limits,
            SECTION_AUTHORITY,
            { context: prepared.context, goalPolicy: sectionGoalPolicy(result.snapshot, prepared.context) },
          );
          expect(checked.ok).toBe(true);
          expect(new Set(Object.values(result.rendered.diagnostics).flat())).toEqual(
            new Set(result.proof.applications.map((app) => app.id)),
          );
          for (const step of result.solution.steps) {
            expect(step.note?.length).toBeGreaterThan(0);
            expect(step.note!.length).toBeLessThanOrEqual(340);
            expect(step.cues.length).toBeGreaterThan(0);
            expect(step.lines.reduce((sum, line) => sum + 1 + (line.match(/\\\\/g)?.length ?? 0), 0)).toBeLessThanOrEqual(9);
          }
          if (locale === 'en') expect(result.solution.steps.flatMap((step) => [step.title, step.note]).join(' ')).not.toMatch(/[А-Яа-яЁё]/);
          const publicResult = solve('section-kind', original);
          expect(publicResult.ok).toBe(true);
          if (!publicResult.ok) throw Error(publicResult.error);
          // The public answer names the section the way the coordinate method does, in the vertex order of the task.
          const coordinate = solve('section-kind', { ...original, method: 'coordinate' });
          expect(coordinate.ok).toBe(true);
          if (coordinate.ok) expect(answerKey(publicResult.solution)).toBe(answerKey(coordinate.solution));
          // The ceiling of the teacher's paragraphs plus the closing sentence; a closing stage that prints no formula joins the one before it.
          expect(publicResult.solution.steps.length).toBeLessThanOrEqual(reviewedCeiling(reference));
          expect(publicResult.diagnostics?.kind).toBe('semantic-proof');
          const root = result.store[result.proof.root.app],
            premises = root.premises.map((ref) => result.store[ref.app].outputs[ref.output]);
          for (let i = 0; i < premises.length; i++)
            expect(
              sectionKindGoal.check(
                result.snapshot,
                root.binding,
                premises.filter((_, at) => at !== i),
              ),
            ).toBeNull();
          const evidence = process.env.SECTION_KIND_EVIDENCE_DIR;
          if (evidence) {
            mkdirSync(evidence, { recursive: true });
            writeFileSync(
              join(evidence, `${reference.task}.${locale}.json`),
              JSON.stringify(
                {
                  task: reference.task,
                  locale,
                  snapshot: result.snapshot.id,
                  value: result.sectionKind,
                  teacherParagraphs: reference.teacherSteps.length,
                  ceiling: reviewedCeiling(reference),
                  visibleSteps: result.visibleSteps,
                  replay: checked.ok,
                  public: true,
                  stats: result.stats,
                  rules: result.proof.applications.map((app) => app.rule),
                  applications: result.proof.applications,
                  steps: result.solution.steps,
                },
                (_key, value) => (typeof value === 'bigint' ? String(value) : value),
                2,
              ),
            );
          }
        }
      },
      120_000,
    );
});

function varied(
  shape: string,
  params: Record<string, string>,
  carriers: readonly (readonly [string, string, string, string])[],
  anchors: readonly string[],
  reverse = false,
) {
  let scene = templateScene(shape, params);
  for (const [name, a, b, t] of carriers)
    scene = addPoint(scene, {
      name,
      role: 'aux',
      def: { kind: 'on-line', a: reverse ? b : a, b: reverse ? a : b, t: reverse ? `1-(${t})` : t },
    }).scene;
  scene.points.forEach((point, i) => {
    point.name = `V${i + 1}`;
  });
  const input = assembleSolveInput({
    scene,
    taskKind: 'section-kind',
    slots: { target: ['figure'], plane: reverse ? [...anchors].reverse() : [...anchors] },
  });
  return { ...input, faces: [...input.faces!].reverse(), method: 'synthetic' as const, chapter: 'polyhedra' as const };
}
function strongest(input: SolveInput, value: SectionKindValue, ceiling = 8) {
  const result = solveSection(input, 'section-kind', { planners: SECTION_KIND_PLANNERS });
  expect(
    result.status,
    result.status === 'render-error'
      ? result.error
      : JSON.stringify({
          status: result.status,
          template: input.scene?.template,
          points: input.scene?.points.filter((p) => p.def.kind === 'on-line').map((p) => p.def),
          value,
        }),
  ).toBe('proved');
  if (result.status !== 'proved') return;
  expect(result.sectionKind).toBe(value);
  expect(
    result.visibleSteps,
    JSON.stringify({
      params: input.scene?.template?.params,
      value,
      divisions: input.scene?.points.filter((p) => p.def.kind === 'on-line').map((p) => p.def),
      stages: result.solution.steps.map((step) => step.title),
    }),
  ).toBeLessThanOrEqual(ceiling);
  expect(result.solution.answerText).toContain('V');
}
describe('strongest section kinds at exact equality transitions and authored source symmetries', () => {
  it('sweeps each original source across names, plane order and face order', () => {
    for (const reference of references) {
      const source = reference.source ?? findLibraryTask(reference.task)!;
      const { input } = libraryInput(source);
      const scene = structuredClone(input.scene!);
      scene.points.forEach((point, i) => {
        point.name = `V${i + 1}`;
      });
      const anchors = input.slots.plane.map((point) => point.id).reverse();
      const assembled = assembleSolveInput({ scene, taskKind: 'section-kind', slots: { target: ['figure'], plane: anchors } });
      if (reference.expected.quantity !== 'polygon-kind') throw Error('Expected kind');
      strongest(
        { ...assembled, faces: [...assembled.faces!].reverse(), method: 'synthetic', chapter: 'polyhedra' },
        reference.expected.kind as SectionKindValue,
        reviewedCeiling(reference),
      );
    }
  }, 120_000);
  it('sweeps triangle and rectangle equalities from both sides', () => {
    for (const reverse of [false, true]) {
      for (const [c, value] of [
        ['799/100', 'isosceles-triangle'],
        ['8', 'equilateral-triangle'],
        ['801/100', 'isosceles-triangle'],
      ] as const)
        strongest(varied('box', { a: '4', b: '4', c }, [['M', 'C', 'C1', '1/2']], ['B', 'D', 'M'], reverse), value);
      for (const [b, value] of [
        ['499/100', 'rectangle'],
        ['5', 'square'],
        ['501/100', 'rectangle'],
      ] as const)
        strongest(varied('box', { a: '3', b, c: '8' }, [['K', 'C', 'C1', '1/2']], ['A1', 'D1', 'K'], reverse), value);
    }
  }, 120_000);
  it('sweeps translated and sloping parallelograms through rectangle, rhombus and square', () => {
    for (const reverse of [false, true])
      for (const angle of ['60', '90']) {
        for (const [a, b, value] of [
          ['3', '4', angle === '60' ? 'parallelogram' : 'rectangle'],
          ['4', '4', angle === '60' ? 'rhombus' : 'square'],
        ] as const)
          strongest(
            varied(
              'parallelepiped',
              { a, b, angle, h: 'sqrt(2)', foot: 'A' },
              [
                ['K', 'A', 'A1', '1/3'],
                ['L', 'B', 'B1', '1/3'],
                ['M', 'C', 'C1', '1/3'],
              ],
              ['K', 'L', 'M'],
              reverse,
            ),
            value,
          );
        for (const [b, value] of [
          ['499/100', angle === '60' ? 'parallelogram' : 'rectangle'],
          ['5', angle === '60' ? 'rhombus' : 'square'],
          ['501/100', angle === '60' ? 'parallelogram' : 'rectangle'],
        ] as const)
          strongest(
            varied('parallelepiped', { a: '3', b, angle, h: '8', foot: 'A' }, [['K', 'C', 'C1', '1/2']], ['A1', 'D1', 'K'], reverse),
            value,
            4,
          );
      }
  }, 120_000);
  it('sweeps trapezoid subtypes through the exact leg-equality and right-angle shares', () => {
    for (const reverse of [false, true])
      for (const [t, value] of [
        ['59/100', 'trapezoid'],
        ['3/5', 'isosceles-trapezoid'],
        ['61/100', 'trapezoid'],
        ['3/4', 'right-trapezoid'],
        ['4/5', 'trapezoid'],
      ] as const)
        strongest(
          varied(
            'parallelogram-pyramid',
            { a: '6', b: '4', angle: '60', h: '6', foot: 'A' },
            [['K', 'S', 'C', t]],
            ['A', 'B', 'K'],
            reverse,
          ),
          value,
          4,
        );
    for (const t of ['1/5', '1/2', '4/5'])
      for (const angle of ['60', '90'])
        strongest(
          varied('parallelogram-pyramid', { a: '6', b: '4', angle, h: '6', foot: 'center' }, [['K', 'S', 'C', t]], ['A', 'B', 'K']),
          angle === '60' ? (t === '1/2' ? 'right-trapezoid' : 'trapezoid') : 'isosceles-trapezoid',
          4,
        );
  }, 120_000);
});

describe('section classification source and proof authority negatives', () => {
  it('refuses changed native sources and an explicit unsupported route before proof search', () => {
    for (const reference of references) {
      const { input } = libraryInput(reference.source ?? findLibraryTask(reference.task)!);
      const original = { ...input, method: 'synthetic' as const, chapter: 'polyhedra' as const };
      expect(prepareSection({ ...original, route: { kind: 'traces', sections: [] } }, 'section-kind', SECTION_KIND_PLANNERS).status).toBe(
        'outside-framework',
      );
      const changed = structuredClone(original);
      const native = changed.scene!.points.find((point) => point.def.kind === 'coords')!;
      if (native.def.kind !== 'coords') throw Error('Expected native coordinate definition');
      native.def = { ...native.def, x: `(${native.def.x})+1` };
      expect(prepareSection(changed, 'section-kind', SECTION_KIND_PLANNERS).status).not.toBe('ready');
    }
  });
});
