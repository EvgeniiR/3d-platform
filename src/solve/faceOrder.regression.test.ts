import { describe, expect, it } from 'vitest';
import type { V3 } from '../math/vec3';
import { libraryInput } from '../tasks/libraryCorpus.testSupport';
import { LIBRARY as BOOK } from '../tasks/library';
import { getMethodOptions, type SolutionMethodOption } from './methods';
import { canonicalFaces } from './solveInputFaces';
import { solve } from './solvers';
import type { SolveInput } from './types';

/**
 * A solution does not depend on the order in which the caller lists the faces of the figure, nor on
 * where each face's cycle of corners begins and which way it runs. The section is walked from the
 * first crossing of the first face, so once the order of the list decided the labels of the corners,
 * the fan of the area and the number of steps (a cube section came out in 25 or 28 steps, and was
 * refused by the length limit in one of them). `canonicalFaces` puts the faces into the order the
 * figure itself lists them.
 */

const SECTIONS = BOOK.filter((task) => task.kind === 'section' || task.kind === 'section-kind');

/** The same faces in other orders: reversed, rotated, shuffled by a fixed rule, and with every cycle turned. */
const permutations: [string, (faces: V3[][]) => V3[][]][] = [
  ['reversed list', (faces) => [...faces].reverse()],
  ['list rotated by two', (faces) => [...faces.slice(2), ...faces.slice(0, 2)]],
  ['list shuffled', (faces) => [...faces.filter((_, index) => index % 2 === 1).reverse(), ...faces.filter((_, index) => index % 2 === 0)]],
  ['every cycle rotated by one', (faces) => faces.map((face) => [...face.slice(1), face[0]])],
  ['every cycle reversed', (faces) => faces.map((face) => [...face].reverse())],
];

const printed = (input: SolveInput, kind: Parameters<typeof solve>[0]) => {
  const result = solve(kind, input);
  return result.ok
    ? { answer: result.solution.answerTex, steps: result.solution.steps.map((step) => [step.title, step.lines, step.note]) }
    : { refusal: result.error };
};

/** A search session's id numbers the sessions of the process, so each listing has its own; every counter of the search stays compared. */
const apartFromSession = (options: SolutionMethodOption[]) =>
  options.map((option) =>
    option.search?.lifecycle ? { ...option, search: { ...option.search, lifecycle: { ...option.search.lifecycle, id: '' } } } : option,
  );

describe('the order of the faces does not change a solution', () => {
  it("every input of the book is already in the figure's own order", () => {
    for (const task of BOOK) {
      const { input } = libraryInput(task);
      expect(canonicalFaces(input) === input, task.id).toBe(true);
    }
  });

  it('the shuffle of the test is a real permutation of the faces', () => {
    const faces = libraryInput(SECTIONS[0]).input.faces!;
    const shuffled = permutations[2][1](faces);
    expect(shuffled).toHaveLength(faces.length);
    expect(new Set(shuffled).size).toBe(faces.length);
  });

  it.each(SECTIONS.flatMap((task) => permutations.map(([label, permute]) => [task.id, label, task, permute] as const)))(
    '%s: %s',
    (_id, _label, task, permute) => {
      const { input } = libraryInput(task);
      const altered = { ...input, faces: permute(input.faces!) };
      // Equal complete inputs prove the invariant for every downstream argument, including
      // provenance and source context. The public dispatch is exercised separately below.
      expect(canonicalFaces(altered), task.id).toStrictEqual(input);
    },
    300_000,
  );

  it('normalizes faces at both public solution and method-list boundaries', () => {
    const task = SECTIONS.find((entry) => entry.id === 'cube-section-triangle')!;
    const { input } = libraryInput(task);
    const options = getMethodOptions(task.kind, input);
    expect(options.some((option) => option.available)).toBe(true);
    const originals = options.map(({ method }) => [method, printed({ ...input, method, scale: null }, task.kind)] as const);
    for (const [label, permute] of permutations) {
      const altered = { ...input, faces: permute(input.faces!) };
      expect(apartFromSession(getMethodOptions(task.kind, altered)), label).toEqual(apartFromSession(options));
      for (const [method, same] of originals)
        expect(printed({ ...altered, method, scale: null }, task.kind), `${label}/${method}`).toEqual(same);
    }
  });
});
