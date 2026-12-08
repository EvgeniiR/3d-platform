/** A plane given by a parallel face or lines is traced face by face with the intercept and Thales theorems. */
import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { vEq } from '../../math/vec3';
import { LIBRARY, type LibraryTask } from '../../tasks/library';
import { libraryInput } from '../../tasks/libraryCorpus.testSupport';
import { translatedBaseTrace } from '../claim/translatedBaseTrace';
import { translatedRectangleArea } from '../claim/translatedBaseTraceReading';
import { resolvePoint } from '../claim/truth';
import { solve } from '../solvers';

const CASES = [
  // The plane is parallel to a lateral face of a prism given by its four corners: the parallelogram intercept crosses each face.
  ['supplement1-prism-parallel-bcc1', 'S = 24', 0],
  ['supplement1-cube-parallel-aa1c1c', 'S = 8\\sqrt{2}', 1],
] as const;

afterEach(() => setAppLocale('ru'));

describe('sections of a plane given by a parallel face or by parallel lines', () => {
  it.each(CASES)('%s is proved by synthetic and traces with the coordinate answer', (id, answer, rightTriangles) => {
    const task = LIBRARY.find((entry) => entry.id === id)!;
    for (const method of ['synthetic', 'traces'] as const) {
      const outcome = solve(task.kind, { ...libraryInput(task).input, method });
      expect(outcome.ok, `${method}: ${outcome.ok ? '' : outcome.error}`).toBe(true);
      if (!outcome.ok) continue;
      expect(outcome.solution.argument).toBe('school');
      expect(outcome.solution.answerTex.startsWith(answer), `${method}: ${outcome.solution.answerTex}`).toBe(true);
      if (outcome.diagnostics?.kind !== 'semantic-proof') throw Error('Missing replayed section proof');
      const { proof, blocks } = outcome.diagnostics;
      const rectangle = translatedRectangleArea(proof);
      if (!rectangle) throw Error('Missing the checked rectangle area frame');
      const { steps } = outcome.solution;
      expect(steps).toHaveLength(4);
      expect(blocks[steps[0].id]).toEqual(expect.arrayContaining(rectangle.lower.map(({ id }) => id)));
      expect(steps[1].title).toBe('Перенос и граница сечения');
      expect(blocks[steps[1].id]).toEqual(expect.arrayContaining(rectangle.contour.map(({ id }) => id)));
      expect(steps[1].lines.join(' ')).toContain('\\perp');
      expect(steps[1].lines.join(' ')).toContain('\\cap');
      expect(blocks[steps[2].id]).toEqual(expect.arrayContaining(rectangle.dimensions.map(({ id }) => id)));
      expect(proof.applications.filter(({ rule }) => rule.startsWith('metric.pythagoras'))).toHaveLength(rightTriangles);
      if (rightTriangles) {
        expect(steps[0].title).toBe('Построение нижнего следа');
        expect(steps[0].definedPoints?.slice().sort()).toEqual(['P₁', 'P₂']);
      } else {
        expect(steps[0].title).toBe('След в нижнем основании');
        expect(steps[1].note).toContain('в P₂ и P₃');
      }
      if (method === 'traces') {
        const { applications } = proof;
        const translations = new Set(
          applications
            .filter(({ rule }) => rule === 'parallel.midpoint-transfer' || rule === 'section.parallel-intercept')
            .map(({ id }) => id),
        );
        const metric = applications.find(
          ({ rule, premises }) =>
            ['metric.equal-segment', 'section.scale-length'].includes(rule) && premises.some(({ app }) => translations.has(app)),
        );
        if (!metric) throw Error('The section must take its lateral length from a translated native edge');
        const length = outcome.solution.steps.find(({ id }) => blocks[id]?.includes(metric.id));
        expect(length?.lines.join(' ')).not.toContain('=1\\cdot');
        expect(length?.note).toMatch(/Вектор переноса|противоположные стороны параллелограмма/);
        if (rightTriangles) {
          const lift = translatedBaseTrace(proof);
          if (!lift) throw Error('Missing checked translation of the complete trace');
          expect([lift.first.rule, lift.second.rule]).toEqual(['section.parallel-intercept', 'section.parallel-intercept']);
          expect(applications.filter(({ rule }) => rule === 'section.thales')).toHaveLength(2);
        }
        expect(applications.some(({ rule }) => rule === 'section.area-rectangle')).toBe(true);
      }
    }
  });

  it('keeps the same geometric stages after changing both dimensions of the prism', () => {
    const task = LIBRARY.find(({ id }) => id === 'supplement1-prism-parallel-bcc1')!;
    const edited: LibraryTask = {
      ...task,
      template: { ...task.template, params: { ...task.template.params, a: '10', h: '7' } },
    };
    setAppLocale('en');
    const result = solve(edited.kind, { ...libraryInput(edited).input, method: 'traces' });
    if (!result.ok) throw Error(result.error);
    expect(result.solution.steps).toHaveLength(4);
    expect(result.solution.steps[1].title).toBe('Translation and section boundary');
    expect(result.solution.answerTex).toBe('S = 35');
  });

  it.each(['traces', 'synthetic'] as const)(
    '%s classifies a prism section by translating its lower trace',
    (method) => {
      const task = LIBRARY.find(({ id }) => id === 'supplement1-prism-kind-parallel-bcc1')!;
      const edited: LibraryTask = {
        ...task,
        id: 'prism-lift-scene',
        template: { ...task.template, params: { ...task.template.params, a: '10', h: '7' } },
        statement: task.statement.replace('{line:A,B}', '{line:A,C}'),
        extras: [{ name: 'K', def: { kind: 'midpoint', a: 'A', b: 'C' } }],
        drawn: [['B', 'C1']],
      };
      for (const [fixture, locale] of [
        [task, 'ru'],
        [edited, 'en'],
      ] as const) {
        setAppLocale(locale);
        const outcome = solve(fixture.kind, { ...libraryInput(fixture).input, method });
        if (!outcome.ok) throw Error(outcome.error);
        expect(outcome.solution.argument).toBe('school');
        const {
          diagnostics,
          solution: { steps, answerTex, answerText },
        } = outcome;
        if (diagnostics?.kind !== 'semantic-proof' || !diagnostics.snapshot) throw Error('Missing replayed section proof');
        const { proof, blocks, snapshot } = diagnostics;
        expect(proof.applications.find(({ id }) => id === proof.root.app)?.binding).toMatchObject({
          kind: 'section.kind-goal',
          value: 'rectangle',
        });
        expect(answerText).toContain(locale === 'ru' ? 'прямоугольник' : 'rectangle');
        if (fixture === task) expect(answerTex).toBe(task.expected);

        const lift = translatedBaseTrace(proof);
        if (!lift) throw Error('Missing checked translation between the two traces');
        const index = steps.findIndex(({ id }) => blocks[id]?.includes(lift.first.id) && blocks[id]?.includes(lift.second.id));
        expect(index).toBeGreaterThan(0);
        expect(steps.slice(0, index).some(({ id }) => blocks[id]?.includes(lift.trace.app.id))).toBe(true);
        const boundary = steps[index + 1];
        expect(blocks[boundary.id]).toContain(lift.boundary.id);
        expect(boundary.note).toContain(locale === 'ru' ? 'полуплоскостей' : 'half-planes');
        expect(boundary.lines.join('').match(/\\subset/g)).toHaveLength(4);
        expect(steps).toHaveLength(4);

        const step = steps[index];
        expect(step.title).toBe(locale === 'ru' ? 'Перенос следа на верхнее основание' : 'Translate the trace to the upper base');
        expect(step.note).toContain(locale === 'ru' ? 'их середины' : 'their midpoints');
        expect(step.lines).toHaveLength(1);
        const { lower, upper, shift } = lift;
        for (const [a, b] of [[lower[0], upper[0]], [lower[1], upper[1]], shift]) {
          const from = resolvePoint(snapshot, a);
          const to = resolvePoint(snapshot, b);
          if (!from || !to) throw Error('Missing a translation point in the source');
          expect(
            step.cues.some(
              (cue) => cue.kind === 'segment' && ((vEq(cue.from, from) && vEq(cue.to, to)) || (vEq(cue.from, to) && vEq(cue.to, from))),
            ),
          ).toBe(true);
        }
      }
    },
    30_000,
  );
});
