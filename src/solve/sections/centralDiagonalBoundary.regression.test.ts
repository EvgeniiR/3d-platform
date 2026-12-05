import { afterEach, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { displayName } from '../../math/format';
import { radEq, radFromRat } from '../../math/rad';
import { rat } from '../../math/rational';
import { vEq } from '../../math/vec3';
import { addPoint } from '../../model/sceneObjects';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { templateScene } from '../../test/scenes';
import { replay } from '../claim/replay';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { sectionGoalPolicy } from './goalPolicy';
import { SECTION_RULES } from './registry';
import { solveSection } from './solve';

afterEach(() => setAppLocale('ru'));

it.each([
  { dimensions: { a: '4', b: '4', c: '4' }, squared: rat(384), locale: 'ru', reverse: false, rhombus: true },
  { dimensions: { a: '5', b: '4', c: '4' }, squared: rat(456), locale: 'en', reverse: true, rhombus: true },
  { dimensions: { a: '5', b: '4', c: '3' }, squared: rat(1201, 4), locale: 'en', reverse: true, rhombus: false },
] as const)(
  'replays a central midpoint section with edge lengths $dimensions in $locale',
  ({ dimensions, squared, locale, reverse, rhombus }) => {
    setAppLocale(locale);
    let scene = templateScene('box', dimensions);
    const [a, b] = reverse ? ['C1', 'D1'] : ['D1', 'C1'];
    scene = addPoint(scene, { name: 'M', role: 'aux', def: { kind: 'midpoint', a, b } }).scene;
    if (reverse) scene.points.forEach((point, index) => (point.name = `Teacher${index + 1}`));
    const plane = { form: 'parallel-line' as const, refs: reverse ? ['M', 'A1', 'C1', 'B'] : ['A1', 'M', 'B', 'C1'] };
    const input = { ...assembleSolveInput({ scene, slots: { plane }, taskKind: 'section' }), method: 'traces' as const };
    const result = solveSection(input, 'section');
    if (result.status !== 'proved') throw Error(result.status);
    expect(radEq(result.squaredArea, radFromRat(squared))).toBe(true);

    const rules = result.proof.applications.map(({ rule }) => rule);
    expect(rules).toContain('parallel.midpoint-transfer');
    expect(rules).toContain('section.parallelogram-bimedian');
    expect(rules).not.toContain('construction.line-intersection');
    expect(rules).not.toContain('construction.parallel-intersection');
    expect(rules.includes('section.area-perpendicular-diagonals')).toBe(rhombus);
    if (rhombus) {
      expect(rules).toContain('section.rhombus-diagonals');
      expect(rules).toContain('metric.congruent-right-triangles');
      expect(rules).not.toContain('metric.affine-length');
    }

    const checked = replay(
      result.snapshot,
      result.candidate,
      result.store,
      SECTION_RULES,
      { goalCorners: result.snapshot.section!.goalCorners.length },
      SECTION_AUTHORITY,
      { context: result.proof.context, goalPolicy: sectionGoalPolicy(result.snapshot, result.proof.context) },
    );
    expect(checked.ok, checked.ok ? undefined : checked.error).toBe(true);
    const boundary = result.solution.steps.find(({ note }) =>
      locale === 'ru' ? note?.includes('прямую A₁O и точку C на ней') : note?.includes('the line Teacher₅O and point Teacher₃ on it'),
    );
    expect(boundary).toBeDefined();
    expect(boundary?.note).toMatch(locale === 'ru' ? /Перенос .* их середины/ : /Translation .* midpoint/);
    expect(boundary?.note).toMatch(locale === 'ru' ? /середины противоположных сторон/ : /midpoints of opposite sides/);
    expect(boundary?.note).toMatch(
      locale === 'ru'
        ? /AC₁ — общая диагональ A₁ACC₁ и D₁C₁BA.*O — центр обоих.*M и P₁/
        : /Diagonals bisect each other, so the shared diagonal gives a common center/,
    );
    expect(boundary?.lines).toContainEqual(expect.stringMatching(/\\parallel .+\\parallel /));
    expect(boundary?.note).toContain(locale === 'ru' ? 'Полные следы замыкают границу сечения.' : 'Full face chords form the boundary.');
    expect(boundary?.lines.filter((row) => row.includes(locale === 'ru' ? '\\text{грань }' : '\\text{face }'))).toHaveLength(2);
    if (rhombus)
      expect(
        result.solution.steps.some(({ note }) =>
          note?.includes(
            locale === 'ru'
              ? 'Параллелограмм с равными соседними сторонами — ромб.'
              : 'A parallelogram with equal adjacent sides is a rhombus.',
          ),
        ),
      ).toBe(true);
    const midpoint = result.solution.steps.find(({ defines, definedPoints }) => defines === 'O' || definedPoints?.includes('O'));
    expect(midpoint).toBeDefined();
    for (const step of [midpoint, boundary]) {
      expect(step?.cues).toContainEqual(expect.objectContaining({ kind: 'point', label: 'O', keepMarkerClear: true }));
      for (const [first, second] of [
        ['A1', 'C'],
        ['A', 'C1'],
      ]) {
        const from = result.proof.points[first],
          to = result.proof.points[second];
        const name = (id: string) => displayName(result.rendered.names[id]);
        expect(
          step?.cues.some(
            (cue) =>
              cue.kind === 'segment' &&
              ((cue.label === name(first) + name(second) && vEq(cue.from, from) && vEq(cue.to, to)) ||
                (cue.label === name(second) + name(first) && vEq(cue.from, to) && vEq(cue.to, from))),
          ),
        ).toBe(true);
      }
    }
    if (!reverse) {
      expect(result.solution.steps).toHaveLength(6);
      expect(result.solution.steps.at(-1)?.cues).toContainEqual(
        expect.objectContaining({ kind: 'point', label: 'O', keepMarkerClear: true }),
      );
    }
    if (locale === 'en') expect(result.solution.steps.flatMap(({ title, note }) => [title, note]).join('\n')).not.toMatch(/[А-Яа-я]/);
  },
);
