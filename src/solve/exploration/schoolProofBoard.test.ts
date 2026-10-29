import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import {
  expectOk,
  libraryRequest,
  openSearchedSession,
  openSession,
  walkToCompletion,
  type SchoolSession,
  type SchoolView,
} from './schoolProofExploration.testSupport';
import { schoolProofProviderOf } from './schoolProofProvider';

/** Tasks whose proofs build auxiliary points: midpoints, divisions, centres, feet, and a section polygon's corners. */
const BUILDING = [
  'cube-line-plane',
  'cube-section-hexagon',
  'pyramid-lateral-edge-angle',
  'prism6-distance-plane',
  'school-pyramid4-diagonals-perpendicular',
  'supplement1-cube-hexagon',
] as const;
const SAMPLE = [
  ...BUILDING,
  'cube-distance-point-plane',
  'cube-tetra-volume',
  'triangle-area-section',
  'supplement1-cube-kind-a1bc1',
] as const;

/** Whether the title writes the name as a point, not as a part of a longer name or a word. */
const names = (title: string, name: string) => new RegExp(`(?<![A-Za-z0-9])${name}(?![A-Za-z]|[₀-₉])`).test(title);

/** Walks the first offered choice to the answer and reports every view with the points the path has built so far. */
function walk(session: SchoolSession, view: SchoolView, report: (view: SchoolView, built: ReadonlySet<string>) => void) {
  const provider = schoolProofProviderOf(session)!;
  walkToCompletion(
    session,
    view,
    () => 0,
    (seen) => {
      const built = new Set<string>();
      for (const event of seen.history) if (event.kind === 'perform') for (const point of provider.builds(event.action)) built.add(point);
      report(seen, built);
    },
  );
  return provider;
}

/** Everything one view shows that names a point the path has not built, or draws one. */
function leaksIn(provider: NonNullable<ReturnType<typeof schoolProofProviderOf>>, seen: SchoolView, built: ReadonlySet<string>): string[] {
  const leaks: string[] = [];
  const check = (title: string | undefined, where: string, own: readonly string[] = []) => {
    // «Построить точку P …» is the step that builds P: it names P and nothing else that is still to be built.
    const building = title ? /^Построить (?:точку|основание) (\S+)/.exec(title)?.[1] : undefined;
    for (const [point, name] of provider.constructed)
      if (title && !built.has(point) && !own.includes(point) && name !== building && names(title, name)) leaks.push(`${where}: ${title}`);
  };
  for (const goal of seen.openGoals) {
    check(goal.presentation?.title, 'goal');
    if (goal.committed) check(goal.committedPresentation?.title, 'committed', provider.builds(goal.committed));
  }
  for (const choice of seen.choices) {
    const own = provider.builds(choice.action);
    check(choice.presentation?.title, 'choice', own);
    for (const item of choice.requiresPresentation ?? []) check(item.title, 'requirement');
    for (const item of choice.producesPresentation ?? []) check(item.title, 'consequence', own);
    const hints: unknown[] = [choice.presentation?.points, choice.presentation?.segments, choice.presentation?.planes];
    const drawn: unknown[] = [...hints.flat(3), ...(choice.presentation?.polygons ?? []).flatMap((item) => item.cycle)];
    for (const [point] of provider.constructed)
      if (!built.has(point) && !own.includes(point) && drawn.includes(point)) leaks.push(`draws ${point}`);
  }
  for (const event of seen.history) check(event.targetPresentation?.title, 'history');
  return leaks;
}

afterEach(() => setAppLocale('ru'));

describe('the board of an exploration path', () => {
  it('names a final point-line reading by its consumed geometric argument and preserves its construction', () => {
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const { view } = openSession(libraryRequest('cube-distance-point-line'));
      expect(view.choices[0].presentation?.title).toBe(
        locale === 'ru' ? 'по свойству высоты равнобедренного треугольника' : 'by the property of the altitude of an isosceles triangle',
      );
      expect(view.choices[0].requiresPresentation).toEqual([
        expect.objectContaining({
          title: locale === 'ru' ? 'Построить точку H — середину отрезка BD' : 'Construct the point H, the midpoint of the segment BD',
          operation: 'construct',
          titleForm: 'action',
        }),
      ]);
    }
  });

  for (const taskId of SAMPLE) {
    it(`${taskId} names only points the path has built, in every goal, choice, requirement and consequence`, () => {
      const { session, view } = openSession(libraryRequest(taskId));
      const provider = schoolProofProviderOf(session)!;
      const leaks: string[] = [];
      walk(session, view, (seen, built) => leaks.push(...leaksIn(provider, seen, built)));
      expect(leaks).toEqual([]);
    });
  }

  it('announces the point a proof builds as a step of its own, before the goals that mention it', () => {
    const { session, view } = openSession(libraryRequest('cube-line-plane'));
    const titles = (current: SchoolView) => [
      ...current.openGoals.map((goal) => goal.presentation?.title),
      ...current.choices.map((c) => c.presentation?.title),
    ];
    expect(titles(view).join('|')).not.toMatch(/C₁O|CC₁O/);
    expect(view.choices[0].requiresPresentation?.map((item) => item.title)).toContain('Построить точку O — середину отрезка AC');
    let current = expectOk(session.choose(view.state, view.choices[0].ref));
    const build = current.openGoals.find((goal) => goal.presentation?.title === 'Построить точку O — середину отрезка AC');
    expect(build).toBeDefined();
    expect(current.openGoals.map((goal) => goal.presentation?.title).join('|')).not.toMatch(/C₁O|CC₁O/);
    current = expectOk(session.view(current.state, build!.ref));
    expect(current.choices[0].presentation).toMatchObject({ title: 'Построить точку O — середину отрезка AC', operation: 'construct' });
    current = expectOk(session.choose(current.state, current.choices[0].ref));
    current = expectOk(session.choose(current.state, current.choices[0].ref));
    expect(current.proven.length).toBeGreaterThan(0);
    expect(current.openGoals.map((goal) => goal.presentation?.title)).toEqual(
      expect.arrayContaining(['положение точки O на отрезке BD', 'угол CC₁O']),
    );
  });

  it('titles the section of a polygon whose corners are still to be built by its plane, and states no shape', () => {
    const { view } = openSession(libraryRequest('cube-section-hexagon'));
    expect(view.openGoals[0].presentation?.title).toBe('площадь сечения плоскостью (MNK)');
    const shown = [
      ...view.choices.flatMap((choice) => [
        choice.presentation,
        ...(choice.requiresPresentation ?? []),
        ...(choice.producesPresentation ?? []),
      ]),
    ].map((item) => item?.title ?? '');
    expect(shown.length).toBeGreaterThan(1);
    for (const title of shown) expect(title, title).not.toMatch(/правильный|центр|KNMP/);
    for (const title of shown.filter((entry) => !entry.startsWith('Построить'))) expect(title, title).not.toMatch(/P[₁₂₃]/);
    expect(shown).toContain('Построить точку P — середину отрезка AA₁');
  });

  it('names the choice that computes the area of a regular section by the theorem under the definition', () => {
    const { session, view } = openSession(libraryRequest('cube-section-hexagon'));
    expect(view.choices[0].presentation?.title).toBe('через разбиение многоугольника на треугольники');
    const titles = new Set<string>();
    walk(session, view, (seen) => seen.choices.forEach((choice) => titles.add(choice.presentation?.title ?? '')));
    expect(titles).not.toContain('по определению площади сечения');
  });
});

describe('the titles of the choices at one goal', () => {
  for (const taskId of [
    'cube-distance-point-plane',
    'cube-line-plane',
    'pyramid-lateral-edge-angle',
    'school-tetrahedron-skew-distance',
  ] as const) {
    it(`${taskId} never offers two choices with one title, however many ways a search has found`, () => {
      for (const open of [openSession, openSearchedSession]) {
        const { session, view } = open(libraryRequest(taskId));
        const provider = schoolProofProviderOf(session)!;
        let ways = 0;
        const leaks: string[] = [];
        walk(session, view, (seen, built) => {
          ways = Math.max(ways, seen.choices.length);
          const titles = seen.choices.map((choice) => choice.presentation?.title);
          expect(new Set(titles).size, titles.join(' | ')).toBe(titles.length);
          leaks.push(...leaksIn(provider, seen, built));
        });
        expect(ways).toBeGreaterThanOrEqual(1);
        expect(leaks).toEqual([]);
      }
    }, 90_000);
  }
});
