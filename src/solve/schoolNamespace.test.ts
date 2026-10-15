/** Scoped metric provenance must not shrink the namespace of the visible drawing. */
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { expect, it } from 'vitest';
import { displayName, plainName } from '../math/format';
import { normalizedAnswer } from './constructedLetters.testSupport';
import { parseExact } from '../math/parse';
import { vEq } from '../math/vec3';
import { resolveScene } from '../model/resolveScene';
import { sceneFromTemplate } from '../model/sceneTemplate';
import type { Scene } from '../model/types';
import { loadLibraryTask } from '../tasks/library';
import { BOOK } from '../tasks/libraryTier.testSupport';
import { SchoolProof } from './schoolProof';
import { solve } from './solvers';
import { type SlotValue, type TaskKind, type SolveInput } from './types';
/** A section's answer names its sides from the corner the traversal starts at, and that corner follows the point storage order; the kind itself is what must not move. */
const answerOf = (kind: string, s: { answerTex: string; answerText?: string }, own: ReadonlySet<string>): string =>
  kind === 'section-kind' ? (s.answerText ?? '').split('— ').pop()! : normalizedAnswer(kind, s, own);
function input(scene: Scene, slots: Record<string, SlotValue>, taskKind: TaskKind): SolveInput {
  expect(resolveScene(scene).errors).toEqual([]);
  return assembleSolveInput({ scene, slots, taskKind });
}
function occupy(scene: Scene, reversed = false): Scene {
  const occupied = new Set(scene.points.map((p) => plainName(p.name)));
  const additions = ['H', 'H1', 'H₂', 'O', 'O1', 'M', 'M1', 'P', 'K', 'N']
    .filter((name) => !occupied.has(plainName(name)))
    .map((name, i) => ({
      id: `school-point-${i + 1}`,
      name,
      role: 'aux' as const,
      def: { kind: 'coords' as const, x: '1/3', y: '2/3', z: '1/2' },
    }));
  const points = [...scene.points, ...additions];
  return { ...scene, points: reversed ? points.reverse() : points };
}
it('allocates auxiliary point names and ids globally while keeping unrelated points outside metric premises', () => {
  const built = sceneFromTemplate('cube', { a: '4' });
  if (!built.ok) throw Error(built.error);
  const scene = occupy(built.scene),
    proof = new SchoolProof(scene, input(scene, {}, 'segment-length').allPoints, new Set(['A']));
  expect(proof.points.some((point) => point.name === 'H')).toBe(false);
  const ids = new Set(scene.points.map((p) => p.id)),
    names = new Set(scene.points.map((p) => plainName(p.name)));
  for (const preferred of ['H', 'O', 'M', 'K'])
    for (let i = 0; i < 5; i++) {
      const point = proof.addPoint({ x: parseExact('2'), y: parseExact('2'), z: parseExact('0') }, preferred);
      expect(names.has(plainName(point.name))).toBe(false);
      expect(ids.has(point.id)).toBe(false);
      names.add(plainName(point.name));
      ids.add(point.id);
    }
});
it('keeps all advertised school proofs available and gives each visible point label one exact position', () => {
  for (const task of BOOK)
    for (const method of task.methods ?? []) {
      if (method === 'coordinate') continue;
      const loaded = loadLibraryTask(task);
      if (!loaded.ok) throw Error(loaded.error);
      const original = solve(task.kind, { ...input(loaded.loaded.scene, loaded.loaded.slots, task.kind), method });
      expect(original.ok).toBe(true);
      if (!original.ok) throw Error(original.error);
      const own = new Set(loaded.loaded.scene.points.map((p) => plainName(p.name)));
      for (const reversed of [false, true]) {
        const scene = occupy(loaded.loaded.scene, reversed),
          data = input(scene, loaded.loaded.slots, task.kind),
          result = solve(task.kind, { ...data, method });
        // The length of a geometric section depends on the order the points are stored in (supplement1-cube-klm: 25 steps, 28 reversed, against 17 of the coordinates),
        // so a variant may cross the 1.5 limit (`sectionLimit.test.ts`); that refusal says nothing about the letters this test looks at.
        if (!result.ok && result.error.includes('намного длиннее координатно-векторного')) continue;
        expect(result.ok, `${task.id}/${method}: ${result.ok ? '' : result.error}`).toBe(true);
        if (!result.ok) throw Error(result.error);
        // The letter of a meeting point is the first free one, so occupying the letters legitimately renames it in the answer
        // (the point where a plane cuts a segment, the common point of three segments).
        if (task.kind !== 'segment-plane-ratio' && task.kind !== 'segment-plane-length' && task.kind !== 'prove-segments-concurrent')
          expect(answerOf(task.kind, result.solution, own)).toBe(answerOf(task.kind, original.solution, own));
        const positions = new Map(data.allPoints!.map((p) => [displayName(p.name), p.position]));
        for (const cue of [...result.solution.cues, ...result.solution.steps.flatMap((s) => s.cues)]) {
          if (cue.kind !== 'point' || !cue.label) continue;
          const previous = positions.get(cue.label);
          if (previous) expect(vEq(previous, cue.at), `${task.id}: ${cue.label} identifies two positions`).toBe(true);
          else positions.set(cue.label, cue.at);
        }
      }
    }
  // Every task by every method, three times: the trace method derives each section vertex by similarity now, a second a task in the dearest ones.
});
