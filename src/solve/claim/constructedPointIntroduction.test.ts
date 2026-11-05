/** A constructed point is introduced by its whole definition: both lines of an intersection, or the carrier and the parallel. */
import { afterEach, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { reviewedTraceInput } from '../traceOptimization.testSupport';
import { solve } from '../solvers';
import { LIBRARY } from '../../tasks/library';
import { libraryInput } from '../../tasks/libraryCorpus.testSupport';
import { radFromRat } from '../../math/rad';
import { rat } from '../../math/rational';
import { schoolIntroduction } from './schoolProofNames';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';

afterEach(() => setAppLocale('ru'));

/** The replayed proof the introductions describe: its length and constructions are those checked before the wording. */
const CASES = [
  {
    id: 'supplement1-cube-plane-c1m-bd1',
    applications: 36,
    ru: ['Пусть X — точка пересечения прямых C₁M и CD₁.', 'Пусть K — точка прямой CB, для которой XK ∥ BD₁.'],
    en: ['Let X be the intersection point of the lines C₁M and CD₁.', 'Let K be the point of the line CB with XK ∥ BD₁.'],
  },
  {
    id: 'supplement1-box-plane-cm-b1d',
    applications: 37,
    ru: ['Пусть X — точка пересечения прямых CM и BD.', 'Пусть K — точка прямой BB₁, для которой XK ∥ B₁D.'],
    en: ['Let X be the intersection point of the lines CM and BD.', 'Let K be the point of the line BB₁ with XK ∥ B₁D.'],
  },
  {
    id: 'supplement1-tetrahedron-plane-dm-parallel-an',
    applications: 32,
    ru: ['Пусть X — точка прямой AB, для которой DX ∥ AN.', 'Пусть K — точка пересечения прямых MX и AC.'],
    en: ['Let X be the point of the line AB with DX ∥ AN.', 'Let K be the intersection point of the lines MX and AC.'],
  },
  {
    id: 'supplement1-prism-plane-bm-parallel-nk',
    applications: 61,
    ru: ['Пусть X — точка прямой CC₁, для которой BX ∥ NK.', 'Пусть L — точка пересечения прямых MX и CA.'],
    en: ['Let X be the point of the line CC₁ with BX ∥ NK.', 'Let L be the intersection point of the lines MX and CA.'],
  },
] as const;

for (const { id, applications, ru, en } of CASES)
  it(`introduces every constructed point of ${id} by both of its defining roles in both locales`, () => {
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const { task, input } = reviewedTraceInput(id);
      for (const method of ['synthetic', 'traces'] as const) {
        const out = solve(task.kind, { ...input, method });
        if (!out.ok || out.diagnostics?.kind !== 'semantic-proof') throw Error('Expected a checked argument');
        // The presentation never changes what was replayed: the same constructions, checked by the same original rules.
        expect(out.diagnostics.proof.applications).toHaveLength(applications);
        const rules = out.diagnostics.proof.applications.map((app) => app.binding.kind);
        expect(rules.filter((rule) => rule === 'construction.line-intersection')).toHaveLength(1);
        expect(rules.filter((rule) => rule === 'construction.parallel-intersection')).toHaveLength(1);
        expect(rules.at(-1)).toBe('measure.trace-meeting');
        const notes = out.solution.steps.map((step) => step.note ?? '').join(' ');
        for (const sentence of locale === 'ru' ? ru : en) expect(notes).toContain(sentence);
        expect(notes).not.toMatch(locale === 'ru' ? /Отметим точку [XKL] на прямой/ : /Mark the point [XKL] on the line/);
      }
    }
  });

it('states the share of a point that divides a segment as a ratio, an exterior share with its sign, and a translated point as a vector', () => {
  const goalNames = { points: (ids: readonly string[]) => ids.join(''), plane: () => undefined };
  const division = (t: ReturnType<typeof radFromRat>) => ({ kind: 'division' as const, point: 'H', a: 'O', b: 'B', t });
  const say = (locale: 'ru' | 'en') => {
    setAppLocale(locale);
    return [
      schoolIntroduction(division(radFromRat(rat(1, 3))), 'H', goalNames),
      schoolIntroduction(division(radFromRat(rat(-1, 2))), 'H', goalNames),
      schoolIntroduction(division(radFromRat(rat(3, 2))), 'H', goalNames),
      schoolIntroduction({ kind: 'equal-directed-segments', first: ['O', 'T'], second: ['A', 'B'] }, 'T', goalNames, {
        kind: 'translation',
        origin: 'O',
        from: 'A',
        to: 'B',
      }),
    ];
  };
  expect(say('ru')).toEqual([
    'Отметим точку H на отрезке OB так, что OH : HB = 1 : 2.',
    'Отметим точку H на прямой OB так, что →OH = −1/2·→OB.',
    'Отметим точку H на прямой OB так, что →OH = 3/2·→OB.',
    'Отложим от точки O вектор OT, равный вектору AB.',
  ]);
  expect(say('en')).toEqual([
    'Mark the point H on the segment OB so that OH : HB = 1 : 2.',
    'Mark the point H on the line OB so that →OH = −1/2·→OB.',
    'Mark the point H on the line OB so that →OH = 3/2·→OB.',
    'Lay off from the point O the vector OT equal to the vector AB.',
  ]);
});

it('derives the foot of a perpendicular by the cosine rule before Pythagoras in the distance from a point to a line', () => {
  const expected = {
    ru: 'Отношение B₁H/B₁D₁ = (AB₁² + B₁D₁² − AD₁²)/(2·B₁D₁²) по теореме косинусов; AH² = AB₁² − B₁H² по теореме Пифагора.',
    en: 'The ratio B₁H/B₁D₁ = (AB₁² + B₁D₁² − AD₁²)/(2·B₁D₁²) by the law of cosines; AH² = AB₁² − B₁H² by the Pythagorean theorem.',
  };
  for (const locale of ['ru', 'en'] as const) {
    setAppLocale(locale);
    // A scalene triangle: in an isosceles one the median of the base rates better than this tool.
    const scene = templateScene('box', { a: '3', b: '4', c: '5' });
    const out = solve('distance-point-line', { ...assembleSolveInput({ scene, slots: { point: ['A'], line: ['B1', 'D1'] } }), method: 'synthetic' });
    if (!out.ok) throw Error('Expected a checked argument');
    const notes = out.solution.steps.map((step) => step.note ?? '');
    expect(notes.some((note) => note.includes(expected[locale]))).toBe(true);
  }
});

it('does not call a section that is one triangle a partition into triangles', () => {
  const task = LIBRARY.find((entry) => entry.id === 'school-box-triangular-section')!;
  for (const locale of ['ru', 'en'] as const) {
    setAppLocale(locale);
    const out = solve(task.kind, { ...libraryInput(task).input, method: task.methods?.[0] ?? 'synthetic' });
    if (!out.ok || out.diagnostics?.kind !== 'semantic-proof') throw Error('Expected a checked argument');
    const notes = out.solution.steps.map((step) => step.note ?? '').join(' ');
    expect(notes).not.toMatch(locale === 'ru' ? /разбиени/ : /partition|triangulat/i);
    // The search may close the area of the triangle by another theorem; the fan of one triangle has its own wording.
    const fan = out.diagnostics.proof.applications.some(
      (app) => app.binding.kind === 'section.area-fan' && app.binding.triangles.length === 1,
    );
    if (fan) expect(notes).toContain(locale === 'ru' ? 'как площадь самого треугольника сечения' : 'as the area of the triangle that is the section itself');
  }
});

it('announces the point at two thirds of a median of a proved triangle with its ratio of the parts', () => {
  const task = LIBRARY.find((entry) => entry.id === 'school-pyramid3-base-dihedral')!;
  for (const locale of ['ru', 'en'] as const) {
    setAppLocale(locale);
    const out = solve(task.kind, { ...libraryInput(task).input, method: task.methods?.[0] ?? 'synthetic' });
    if (!out.ok) throw Error('Expected a checked argument');
    const notes = out.solution.steps.map((step) => step.note ?? '').join(' ');
    expect(notes).toContain(
      locale === 'ru'
        ? 'Отметим точку O₁ на медиане AO треугольника ABC так, что AO₁ : O₁O = 2 : 1.'
        : 'Mark the point O₁ on the median AO of the triangle ABC so that AO₁ : O₁O = 2 : 1.',
    );
  }
});
