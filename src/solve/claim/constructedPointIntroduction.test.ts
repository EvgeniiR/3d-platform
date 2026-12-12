/** A constructed point is introduced by its whole definition: both lines of an intersection, or the carrier and the parallel. */
import { afterEach, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { displayName } from '../../math/format';
import { reviewedTraceInput } from '../traceOptimization.testSupport';
import { solve } from '../solvers';
import { LIBRARY } from '../../tasks/library';
import { libraryInput } from '../../tasks/libraryCorpus.testSupport';
import { radEq, radFromRat } from '../../math/rad';
import { rat } from '../../math/rational';
import { schoolIntroduction } from './schoolProofNames';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';

afterEach(() => setAppLocale('ru'));

function meetCarrierWithParallel(point: string, through: string, direction: string, carrier: string) {
  return {
    point,
    ru: [`Через ${through} проводим`, `прямую, параллельную ${direction}, до пересечения с ${carrier} в ${point}.`],
    en: [`line through ${through} parallel to ${direction} until it meets ${carrier} at ${point}.`],
  };
}

/** The introductions describe the defining roles of the replayed constructions. */
const CASES = [
  {
    id: 'supplement1-cube-plane-c1m-bd1',
    applications: 36,
    definitions: [
      {
        point: 'X',
        ru: ['Обозначим через X точку пересечения диагоналей D₁C и C₁M.'],
        en: ['Call the intersection of diagonals D₁C and C₁M point X.'],
      },
      meetCarrierWithParallel('K', 'X', 'BD₁', 'CB'),
    ],
  },
  {
    id: 'supplement1-box-plane-cm-b1d',
    applications: 37,
    definitions: [
      {
        point: 'X',
        ru: ['Обозначим через X точку пересечения диагоналей BD и CM.'],
        en: ['Call the intersection of diagonals BD and CM point X.'],
      },
      meetCarrierWithParallel('K', 'X', 'B₁D', 'BB₁'),
    ],
  },
  {
    id: 'supplement1-pyramid-plane-bn-ac',
    lineIntersections: 0,
    definitions: [
      {
        point: 'K',
        ru: ['Прямая AC параллельна α.', 'через точку N плоскости α', 'пересекает сторону SA треугольника SCA в точке K.'],
        en: ['Line AC is parallel to α.', 'through point N of α', 'meets side SA of triangle SCA at K.'],
      },
    ],
  },
  {
    id: 'supplement1-tetrahedron-plane-dm-parallel-an',
    definitions: [
      {
        point: 'T',
        ru: ['Пусть T — точка пересечения прямых DM и CN.', 'DM и CN — медианы'],
        en: ['Let T be the intersection point of the lines DM and CN.', 'DM and CN are medians'],
      },
      {
        point: 'K',
        ru: [
          'Прямая AN параллельна α.',
          'через точку T плоскости α',
          'пересекает сторону AC треугольника CNA в точке K.',
          'Вершина A лежит на AN вне α, поэтому пересечение единственно.',
        ],
        en: [
          'Line AN is parallel to α.',
          'through point T of α',
          'meets side AC of triangle CNA at K.',
          'Vertex A lies on AN outside α, so the intersection is unique.',
        ],
      },
    ],
  },
  {
    id: 'supplement1-prism-plane-bm-parallel-nk',
    applications: 61,
    definitions: [
      {
        point: 'X',
        ru: ['параллель к NK через B пересекает CC₁ в X.'],
        en: ['The parallel to NK through B therefore meets the line CC₁ at X.'],
      },
      {
        point: 'L',
        ru: ['MX пересекает отрезок AC в L.'],
        en: ['MX crosses segment AC at L.'],
      },
    ],
  },
] as const;

for (const fixture of CASES) {
  const { id, definitions } = fixture;
  it(`introduces every constructed point of ${id} by both of its defining roles in both locales`, () => {
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const { task, input } = reviewedTraceInput(id);
      for (const method of ['synthetic', 'traces'] as const) {
        const out = solve(task.kind, { ...input, method });
        if (!out.ok || out.diagnostics?.kind !== 'semantic-proof') throw Error('Expected a checked argument');
        const { proof, blocks, names, derivation } = out.diagnostics;
        const { applications } = proof;
        const root = applications.find(({ id }) => id === proof.root.app);
        const rules = applications.map((app) => app.binding.kind);
        if ('applications' in fixture) expect(applications).toHaveLength(fixture.applications);
        expect(rules.filter((rule) => rule === 'construction.line-intersection')).toHaveLength(
          'lineIntersections' in fixture ? fixture.lineIntersections : 1,
        );
        expect(rules.filter((rule) => rule === 'construction.parallel-intersection')).toHaveLength(1);
        expect(root?.binding.kind).toBe('measure.trace-meeting');
        let shownAuxiliary = 'X';
        if (id === 'supplement1-box-plane-cm-b1d') {
          const line = (ids: readonly string[]) => [...ids].sort().join('');
          const intersection = applications.find(
            ({ binding }) =>
              binding.kind === 'construction.line-intersection' && [line(binding.first), line(binding.second)].sort().join('/') === 'BD/CM',
          );
          if (!names || intersection?.binding.kind !== 'construction.line-intersection')
            throw Error('Expected the named intersection of the trapezoid diagonals');
          shownAuxiliary = displayName(names[intersection.binding.point]);
        }
        if (id === 'supplement1-tetrahedron-plane-dm-parallel-an') {
          if (!names || root?.binding.kind !== 'measure.trace-meeting') throw Error('Expected the named proof of the ratio');
          const name = (id: string) => displayName(names[id]);
          const authors = applications.filter(({ introduces }) => introduces.length > 0);
          expect(authors.flatMap(({ introduces }) => introduces.map(name)).sort()).toEqual(['K', 'T']);
          const intersection = authors.find(({ binding }) => binding.kind === 'construction.line-intersection');
          const parallel = authors.find(({ binding }) => binding.kind === 'construction.parallel-intersection');
          if (
            intersection?.binding.kind !== 'construction.line-intersection' ||
            parallel?.binding.kind !== 'construction.parallel-intersection'
          )
            throw Error('Expected the two named constructions');
          const line = (ids: readonly string[]) => ids.map(name).sort().join('');
          expect(name(intersection.binding.point)).toBe('T');
          expect([line(intersection.binding.first), line(intersection.binding.second)].sort()).toEqual(['CN', 'DM']);
          expect(name(parallel.binding.point)).toBe('K');
          expect(name(parallel.binding.through)).toBe('T');
          expect(line(parallel.binding.direction)).toBe('AN');
          expect(line(parallel.binding.carrier)).toBe('AC');
          expect(root.binding).toMatchObject({ point: parallel.binding.point, a: 'A', b: 'C', measure: 'ratio' });
          const median = applications.find(({ binding }) => binding.kind === 'centre.medians-cross');
          const transfer = applications.find(({ binding }) => binding.kind === 'section.thales');
          expect(transfer?.premises.some(({ app }) => app === median?.id)).toBe(true);
          expect(root.premises.some(({ app }) => app === transfer?.id)).toBe(true);
          const ratio = root.outputs[proof.root.output];
          expect(ratio.kind === 'length-ratio-sq' && radEq(ratio.value, radFromRat(rat(1, 4)))).toBe(true);
          expect(derivation?.gaps).toEqual([]);
        }
        for (const definition of definitions) {
          const point = definition.point === 'X' ? shownAuxiliary : definition.point;
          // Include labels inside segments (MX, XK) but exclude ordinary words such as “Let”.
          const label = new RegExp(`(?<![a-z])${point}(?![a-z])`);
          const firstUse = out.solution.steps.find((step) =>
            [step.title, step.note, ...step.lines].some((part) => part && label.test(part)),
          );
          if (id === 'supplement1-tetrahedron-plane-dm-parallel-an') {
            if (!firstUse || !names) throw Error('Expected an explicit point introduction');
            const author = applications.find(({ introduces }) =>
              introduces.some((point) => displayName(names[point]) === definition.point),
            );
            expect(blocks[firstUse.id]).toContain(author?.id);
            expect([firstUse.defines, ...(firstUse.definedPoints ?? [])]).toContain(definition.point);
          }
          for (const clause of definition[locale])
            expect(firstUse?.note, `${method}, ${locale}: first use of ${point}`).toContain(clause.replaceAll('X', shownAuxiliary));
        }
        const notes = out.solution.steps.map((step) => step.note ?? '').join(' ');
        expect(notes).not.toMatch(locale === 'ru' ? /Отметим точку [XKLT] на прямой/ : /Mark the point [XKLT] on the line/);
      }
    }
  });
}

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
    'From point O, construct the vector OT equal to the vector AB.',
  ]);
});

it('derives the foot of a perpendicular by the cosine rule before Pythagoras in the distance from a point to a line', () => {
  const expected = {
    ru: ['По теореме косинусов в треугольнике AB₁D₁', 'квадрат длины проекции B₁A на B₁D₁.', 'По теореме Пифагора вычитаем'],
    en: ['Use the cosine rule in triangle AB₁D₁', 'the squared projection length of B₁A onto B₁D₁.', 'By Pythagoras, subtract'],
  };
  for (const locale of ['ru', 'en'] as const) {
    setAppLocale(locale);
    // A scalene triangle: in an isosceles one the median of the base rates better than this tool.
    const scene = templateScene('box', { a: '3', b: '4', c: '5' });
    const out = solve('distance-point-line', {
      ...assembleSolveInput({ scene, slots: { point: ['A'], line: ['B1', 'D1'] } }),
      method: 'synthetic',
    });
    if (!out.ok || out.diagnostics?.kind !== 'semantic-proof') throw Error('Expected a checked argument');
    expect(out.diagnostics.proof.applications.some((app) => app.rule === 'metric.foot-line-lengths')).toBe(true);
    const projection = out.solution.steps.find((step) => step.note?.includes(expected[locale][0]));
    for (const clause of expected[locale]) expect(projection?.note).toContain(clause);
    expect(projection?.lines.some((line) => line.startsWith('\\left(B_{1}H\\right)^2='))).toBe(true);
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
    if (fan)
      expect(notes).toContain(locale === 'ru' ? 'как площадь самого треугольника сечения' : 'as the area of the section triangle itself');
  }
});

it('announces the point at two thirds of a median of a proved triangle with its ratio of the parts', () => {
  const task = LIBRARY.find((entry) => entry.id === 'school-pyramid3-base-dihedral')!;
  for (const locale of ['ru', 'en'] as const) {
    setAppLocale(locale);
    const out = solve(task.kind, { ...libraryInput(task).input, method: task.methods?.[0] ?? 'synthetic' });
    if (!out.ok || out.diagnostics?.kind !== 'semantic-proof') throw Error('Expected a checked argument');
    const applications = out.diagnostics.proof.applications;
    const centre = applications.find(({ binding }) => binding.kind === 'regular.centre' && binding.medianMidpoint);
    if (centre?.binding.kind !== 'regular.centre') throw Error('Expected a checked centre on the median');
    const { medianMidpoint, centre: point } = centre.binding;
    expect(
      applications.some(({ outputs }) =>
        outputs.some(
          (claim) =>
            claim.kind === 'division' &&
            claim.point === medianMidpoint &&
            [claim.a, claim.b].includes('A') &&
            [claim.a, claim.b].includes('B') &&
            radEq(claim.t, radFromRat(rat(1, 2))),
        ),
      ),
    ).toBe(true);
    expect(
      applications.some(
        ({ binding }) =>
          binding.kind === 'construction.division' &&
          binding.point === point &&
          binding.a === 'C' &&
          binding.b === medianMidpoint &&
          radEq(binding.t, radFromRat(rat(2, 3))),
      ),
    ).toBe(true);
    const notes = out.solution.steps.map((step) => step.note ?? '').join(' ');
    expect(notes).toContain(
      locale === 'ru'
        ? 'Отметим точку O на медиане CH треугольника CAB так, что CO : OH = 2 : 1.'
        : 'Mark the point O on the median CH of the triangle CAB so that CO : OH = 2 : 1.',
    );
  }
});
