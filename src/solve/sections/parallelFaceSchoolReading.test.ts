import { afterEach, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { findLibraryTask, type LibraryTask } from '../../tasks/library';
import { libraryInput } from '../../tasks/libraryCorpus.testSupport';
import { solve } from '../solvers';
import { legacyTraces } from '../traces.testSupport';

afterEach(() => setAppLocale('ru'));

function throughAnotherUpperEdge(task: LibraryTask, params: LibraryTask['template']['params']): LibraryTask {
  return {
    ...task,
    statement: 'Point {point:K} lies two thirds of the way from {point:D} to {point:D1}. Find the section by {field:plane}.',
    template: { ...task.template, params },
    extras: [{ name: 'K', def: { kind: 'ratio', a: 'D', b: 'D1', m: '2', n: '1' } }],
    slots: { plane: ['B1', 'A1', 'K'] },
  };
}

it('reads the projection and rise of the section height for another upper edge and division ratio', () => {
  setAppLocale('en');
  const task = throughAnotherUpperEdge(findLibraryTask('supplement1-parallelepiped-a1d1-midpoint')!, {
    a: '6',
    b: '4',
    angle: '60',
    h: '9',
    foot: 'A',
  });
  const input = { ...libraryInput(task).input, method: 'traces' as const };
  const school = solve(task.kind, input);
  if (!school.ok) throw Error(school.error);
  expect(school.diagnostics?.kind).toBe('semantic-proof');
  expect(school.solution.answerTex.split(' \\approx ')[0]).toBe('S = 6\\sqrt{21}');
  const result = legacyTraces(task.kind, input);
  if (!result.ok) throw Error(result.error);
  const { solution } = result;
  expect(solution.argument).toBe('traces-coordinate');
  expect(solution.answerTex.split(' \\approx ')[0]).toBe('S = 6\\sqrt{21}');
  const height = solution.steps.find(({ id }) => id === 'traces-strip-height-construction');
  expect(height?.note).toContain('theorem of three perpendiculars');
  expect(height?.lines).toContainEqual(expect.stringMatching(/\\sin (60|120)\^\{\\circ\}.*=2\\sqrt\{3\}$/));
  expect(height?.lines).toContainEqual(expect.stringMatching(/\\left\(1-\\dfrac\{2\}\{3\}\\right\).*9=3$/));
  expect(solution.steps.at(-1)?.lines).toContainEqual(expect.stringMatching(/\\sqrt\{.*2\\sqrt\{3\}.*\^2\+3\^2\}=\\sqrt\{21\}$/));
  expect(solution.steps.flatMap(({ lines }) => lines).join(' ')).not.toContain('\\times');
});

it('closes the trace before classifying a resized box cut with a non-midpoint', () => {
  setAppLocale('en');
  const task = throughAnotherUpperEdge(findLibraryTask('supplement1-box-kind-a1d1k')!, { a: '7', b: '5', c: '8' });
  const result = solve(task.kind, { ...libraryInput(task).input, method: 'traces' });
  if (!result.ok) throw Error(result.error);
  expect(result.diagnostics?.kind).toBe('semantic-proof');
  const { steps } = result.solution;
  const landing = steps.findIndex(({ note }) => note?.includes('the same proportion'));
  const contour = steps.findIndex(({ lines }) => lines.some((line) => line.includes('\\cap')));
  const shape = steps.findIndex(({ note }) => note?.includes('opposite sides are parallel as traces'));
  expect(landing).toBeGreaterThanOrEqual(0);
  expect(steps[landing].lines).toContainEqual(expect.stringMatching(/\\dfrac\{2\}\{3\}/));
  expect(contour).toBeGreaterThan(landing);
  expect(shape).toBeGreaterThan(contour);
  const boundary = steps[contour].lines
    .find((line) => line.includes('\\cap'))
    ?.split('=')
    .at(-1);
  expect(steps[shape].lines).toContainEqual(expect.stringMatching(/\\perp.*\\perp/));
  expect(steps[shape].lines).toContain(`${boundary}\\text{ — rectangle}`);
});
