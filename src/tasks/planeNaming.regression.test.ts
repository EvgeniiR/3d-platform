import { describe, expect, it } from 'vitest';
import { displayName } from '../math/format';
import { vEq } from '../math/vec3';
import { createInitialState, reducer } from '../app/store';
import { computeFigure } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
import { statementParts } from './statement';
import { namedPlane } from '../solve/planeNames';
import type { Cue, SolutionStep } from '../solve/types';
import { LIBRARY } from './library';
import { librarySolutions, sampledBook } from './libraryCorpus.testSupport';
import { inTaskPlaneOrder } from '../solve/planeNameOrder';

/**
 * The corpus sweep of K: no solution writes a face or plane a task names under another cyclic
 * order of the same letters. Letters of one name are read as a run of adjacent capitals with
 * their indices, in the plain spelling and in the TeX one alike.
 */
const SUBSCRIPT = '₀₁₂₃₄₅₆₇₈₉';
const TOKEN = /(?<![a-z\\])[A-Z][₀-₉]*(?![a-z])/gy;

function spelling(steps: readonly SolutionStep[]): string[] {
  const labels = (cues: readonly Cue[] | undefined): string[] =>
    (cues ?? []).flatMap((cue) => ('label' in cue && typeof cue.label === 'string' ? [cue.label] : []));
  return (
    steps
      .flatMap((step) => [step.title, ...step.lines, step.note ?? '', ...labels(step.cues)])
      .map((piece) => piece.replace(/_\{(\d)\}/g, (_m, digit: string) => SUBSCRIPT[Number(digit)]))
      // An angle is named from its vertex, not from the plane its rays span: `∠A₁AD` is not a second name of the plane `ADA₁`.
      .map((piece) => piece.replace(/(?:\\angle\s*|∠)(?:[A-Z][₀-₉]*){3}/gu, ''))
  );
}

/** Every maximal run of adjacent point names in a piece of text. */
function runs(piece: string): string[][] {
  const found: string[][] = [];
  let run: string[] = [];
  for (let at = 0; at < piece.length;) {
    TOKEN.lastIndex = at;
    const token = TOKEN.exec(piece);
    if (token) {
      run.push(token[0]);
      at += token[0].length;
      continue;
    }
    if (run.length > 0) found.push(run);
    run = [];
    at += 1;
  }
  if (run.length > 0) found.push(run);
  return found;
}

const cyclicVariants = (names: readonly string[]): string[] => {
  const n = names.length;
  const all: string[] = [];
  for (let start = 0; start < n; start += 1) {
    all.push(Array.from({ length: n }, (_, i) => names[(start + i) % n]).join(''));
    all.push(Array.from({ length: n }, (_, i) => names[(start - i + n) % n]).join(''));
  }
  return all;
};

describe('the names a task gives its faces and planes', () => {
  const cases: ReturnType<typeof librarySolutions> = [];
  // The default tier prepares the sampled book (`sampledBook`); `DEEP=1` prepares every task.
  it.each(sampledBook().map((task) => task.id))('%s prepares its advertised plane spellings', (id) => {
    const prepared = librarySolutions(new Set([id]));
    expect(prepared.length, id).toBeGreaterThan(0);
    cases.push(...prepared);
  });

  // The sweep below ties every solution to the stored order of a token, so the statement must
  // print that same order: the face a teacher reads in the condition is the face the solution names.
  it('are printed by the statement in the order a solution writes them', () => {
    let tokens = 0;
    for (const task of LIBRARY) {
      const state = reducer(createInitialState(), { type: 'load-library-task', task });
      const faces = computeFigure(state.scene, resolveScene(state.scene)).faces.map((face) => [...face.ids]);
      if (state.statement.mode !== 'scene') continue;
      const byId = new Map(state.scene.points.map((point) => [point.id, point.name]));
      for (const part of statementParts(state, faces)) {
        if (part.kind !== 'reference' || part.reference.kind !== 'face') continue;
        tokens += 1;
        expect(part.text, task.id).toBe(part.reference.refs.map((id) => displayName(byId.get(id) ?? '?')).join(''));
      }
    }
    expect(tokens).toBeGreaterThan(0);
  });

  it('are the only cyclic order of those letters in any solution', () => {
    const bad: string[] = [];
    let checked = 0;
    for (const { task, method, input, solution } of cases) {
      const sources = input.planeNames ?? [];
      if (sources.length === 0) continue;
      const pieces = spelling(solution.steps);
      const seen = new Set<string>();
      for (const source of sources) {
        const names = source.map((point) => point.name.replace(/(\d)$/, (_m, d: string) => SUBSCRIPT[Number(d)]));
        const set = [...names].sort().join(',');
        if (seen.has(set)) continue; // a weaker source of a face the statement already names
        seen.add(set);
        // A source that does not go round the face it spells names no face: the caller keeps today's name.
        const face = (input.faces ?? []).find(
          (corners) => corners.length === source.length && source.every((point) => corners.some((corner) => vEq(corner, point.position))),
        );
        if (face && !namedPlane(face, [source])) continue;
        checked += 1;
        const own = names.join('');
        const allowed = new Set(cyclicVariants(names));
        allowed.delete(own);
        for (const piece of pieces) {
          for (const run of runs(piece)) {
            // A run longer than the name is a longer polygon («CAA₁C₁» holds the letters of «ACA₁»).
            if (run.length === names.length) {
              const window = run;
              if ([...window].sort().join(',') === set && allowed.has(window.join('')))
                bad.push(`${task.id}/${method}: ${window.join('')} for ${own}`);
            }
          }
        }
      }
    }
    expect(bad).toEqual([]);
    expect(checked).toBeGreaterThan(0);
  });

  // The order of the letters is display: a printed solution is a fixed point of the rewrite, and the rewrite
  // touches no field but the text and the cue labels, so the checked proof and the figure cues stay as proved.
  it('leave a printed solution unchanged when it is written again in the task order', () => {
    for (const { task, method, input, solution } of cases) {
      const again = inTaskPlaneOrder(solution, input);
      expect(again, `${task.id}/${method}`).toEqual(solution);
      expect(again.steps.map((step) => step.cues.map((cue) => ('at' in cue ? cue.at : 'points' in cue ? cue.points : null)))).toEqual(
        solution.steps.map((step) => step.cues.map((cue) => ('at' in cue ? cue.at : 'points' in cue ? cue.points : null))),
      );
    }
  });
});
