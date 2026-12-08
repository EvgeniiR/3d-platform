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
import { prepareOrdinarySection as prepareSection } from './ordinary';
import { solveSection } from './solve';
import { SECTION_RULES } from './registry';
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
// Kinds the solver does not prove (coverage gaps listed with their reasons in the producer inventory); they are not swept.
const REFUSED_KINDS = new Set([
  'migration-rhombus-horizontal',
  'migration-right-trapezoid',
  'supplement1-cube-kind-klm',
  'supplement1-pyramid-kind-abk',
]);
const references = SECTION_MIGRATION_REFERENCES.filter((r) => r.expected.quantity === 'polygon-kind' && !REFUSED_KINDS.has(r.task));
// Six angle transfers and the independent side/congruence work retain their complete paragraphs.
// A kind is proved by its shape theorem alone, so a prism section kind carries the shape's own construction paragraphs.
const reviewedCeiling = (reference: (typeof references)[number]) =>
  reference.task === 'supplement1-cube-kind-klm'
    ? 9
    : ['supplement1-box-kind-a1d1k', 'migration-nonrectangular-parallelogram'].includes(reference.task)
      ? 8
      : reference.teacherSteps.length + 1;
describe('retained section classifications through the enabled public boundary', () => {
  it.each([
    [
      'supplement1-cube-kind-klc1',
      'pentagon',
      'The half turn between parallel sides',
      '\\triangle XBP_{2}\\sim\\triangle XCC_{1}',
      ['XB', 'XC', 'CC₁'],
    ],
    ['supplement1-cube-kind-bdm', 'isosceles triangle', 'share leg CM', 'BM=DM', ['CB', 'CD', 'MC']],
  ] as const)('classifies %s through the traced geometry', (task, kind, reason, equation, segments) => {
    setAppLocale('en');
    const { input } = libraryInput(findLibraryTask(task)!);
    const result = solve('section-kind', { ...input, method: 'traces' });
    if (!result.ok) throw Error(result.error);
    expect(result.diagnostics?.kind).toBe('semantic-proof');
    expect(result.solution.answerText).toContain(kind);
    expect(result.solution.steps.at(-1)?.note).toContain(reason);
    const proof = result.solution.steps.find(({ lines }) => lines.some((line) => line.includes(equation)));
    expect(proof).toBeDefined();
    const cues = proof?.cues.flatMap((cue) => (cue.kind === 'segment' ? [cue.label] : []));
    expect(cues).toEqual(expect.arrayContaining([...segments]));
    expect(result.solution.steps.flatMap(({ lines }) => lines).join(' ')).not.toMatch(/k_\{|\)\^2/);
  });
  it('constructs a face-parallel pyramid section and transfers its equal sides by one dilation', () => {
    const { input } = libraryInput(findLibraryTask('supplement1-pyramid-kind-parallel-sab')!);
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const outcome = solveSection({ ...input, method: 'synthetic', chapter: 'polyhedra' }, 'section-kind');
      expect(outcome.status).toBe('proved');
      if (outcome.status !== 'proved') return;
      expect(outcome.sectionKind).toBe('isosceles-triangle');
      expect(outcome.proof.applications.map((app) => app.rule)).toContain('section.homothetic-lateral-edges');
      const notes = outcome.solution.steps.map((step) => step.note).join(' ');
      expect(notes).toContain(locale === 'ru' ? 'Гомотетия с центром' : 'dilation about');
      expect(notes).toContain('2/3');
      expect(outcome.solution.steps).toHaveLength(3);
      if (locale === 'en') expect(notes).not.toMatch(/[А-Яа-яЁё]/);
    }
  }, 30_000);
  it('proves the trapezoid legs congruent from corresponding lateral cuts', () => {
    const task = findLibraryTask('supplement1-pyramid-kind-abk')!;
    for (const [lengths, locale] of [
      [['1', '2'], 'ru'],
      [['2', '3'], 'en'],
    ] as const) {
      setAppLocale(locale);
      const { input } = libraryInput({
        ...task,
        extras: [{ name: 'K', def: { kind: 'ratio', a: 'S', b: 'C', m: lengths[0], n: lengths[1] } }],
      });
      const outcome = solveSection({ ...input, method: 'traces', chapter: 'polyhedra' }, 'section-kind');
      expect(outcome.status).toBe('proved');
      if (outcome.status !== 'proved') return;
      const rules = outcome.proof.applications.map((app) => app.rule);
      expect(outcome.sectionKind).toBe('isosceles-trapezoid');
      expect(rules).toContain('section.congruent-cevians');
      expect(rules).not.toContain('metric.affine-length');
      const { steps } = outcome.solution;
      const boundary = steps.findIndex(({ lines }) => lines.some((line) => line.includes('\\cap (ABK)=ABKP_{1}')));
      const symmetry = steps.findIndex(({ note }) => note?.includes(locale === 'ru' ? 'Плоскость симметрии' : 'plane of symmetry'));
      expect(boundary).toBe(0);
      expect(symmetry).toBe(boundary + 1);
      expect(steps[symmetry].lines).toContain('AP_{1}=BK');
    }
  }, 30_000);
  it('groups the complement of a radical edge share in the face trace', () => {
    const task = findLibraryTask('supplement1-pyramid-kind-parallel-sab')!;
    const { input } = libraryInput({
      ...task,
      extras: [{ name: 'K', def: { kind: 'on-line', a: 'S', b: 'C', t: 'sqrt(2)-1' } }],
    });
    const outcome = solveSection({ ...input, method: 'synthetic', chapter: 'polyhedra' }, 'section-kind');
    expect(outcome.status).toBe('proved');
    if (outcome.status !== 'proved') return;
    expect(outcome.solution.steps.flatMap((step) => step.lines).join(' ')).toContain('1-\\left(\\sqrt{2}-1\\right)=2-\\sqrt{2}');
  });
  for (const reference of references)
    it(
      reference.task,
      () => {
        const { input } = libraryInput(reference.source ?? findLibraryTask(reference.task)!);
        for (const locale of localesFor(localeTurn++)) {
          setAppLocale(locale);
          const original = { ...input, method: 'synthetic' as const, chapter: 'polyhedra' as const };
          const prepared = prepareSection(original, 'section-kind');
          expect(prepared.status).toBe('ready');
          if (prepared.status !== 'ready') throw Error(prepared.reason);
          const result = solveSection(original, 'section-kind', {});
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
            { auxiliaries: 8, goalCorners: result.snapshot.section!.goalCorners.length },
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
/**
 * Soundness at an equality transition: the classification is either the exact kind or an honest refusal, never a neighbouring kind.
 * Many of these configurations are refused (producer-inventory.md, "Where the section searches stop"); no proof shape is pinned.
 */
function strongest(input: SolveInput, value: SectionKindValue) {
  const result = solveSection(input, 'section-kind', {});
  expect(result.status, result.status === 'render-error' ? result.error : result.status).not.toBe('render-error');
  if (result.status !== 'proved') return;
  expect(result.sectionKind).toBe(value);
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
        );
    for (const t of ['1/5', '1/2', '4/5'])
      for (const angle of ['60', '90'])
        strongest(
          varied('parallelogram-pyramid', { a: '6', b: '4', angle, h: '6', foot: 'center' }, [['K', 'S', 'C', t]], ['A', 'B', 'K']),
          angle === '60' ? (t === '1/2' ? 'right-trapezoid' : 'trapezoid') : 'isosceles-trapezoid',
        );
  }, 120_000);
});

describe('section classification source and proof authority negatives', () => {
  it('refuses changed native sources and an explicit unsupported route before proof search', () => {
    for (const reference of references) {
      const { input } = libraryInput(reference.source ?? findLibraryTask(reference.task)!);
      const original = { ...input, method: 'synthetic' as const, chapter: 'polyhedra' as const };
      expect(prepareSection({ ...original, route: { kind: 'traces', sections: [] } }, 'section-kind').status).toBe('outside-framework');
      const changed = structuredClone(original);
      const native = changed.scene!.points.find((point) => point.def.kind === 'coords')!;
      if (native.def.kind !== 'coords') throw Error('Expected native coordinate definition');
      native.def = { ...native.def, x: `(${native.def.x})+1` };
      expect(prepareSection(changed, 'section-kind').status).not.toBe('ready');
    }
  });
});
