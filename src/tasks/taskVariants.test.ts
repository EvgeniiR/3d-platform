import { describe, expect, it, vi } from 'vitest';
import { resolveBodies } from '../model/bodies';
import { computeFigure, slotsToPoints, toSolvePoints } from '../model/figure';
import { resolveScene } from '../model/scene';
import { getTemplate } from '../model/templates';
import { solve } from '../solve/solvers';
import { getTaskSpec, type SolutionMethod } from '../solve/types';
import { LIBRARY, libraryStatementText, loadLibraryTask, type LibraryTask } from './library';
import { variantsOf } from './taskVariants';

/**
 * Re-solves one task with one method through the same pipeline the app and the library
 * corpus test (`src/tasks/library.test.ts`) use, independently of `taskVariants.ts` itself —
 * this test must catch a generator that only *thinks* a candidate solves.
 */
function solveAnswer(task: LibraryTask, method: SolutionMethod): { ok: true; answerTex: string } | { ok: false; error: string } {
  const loaded = loadLibraryTask(task);
  if (!loaded.ok) return { ok: false, error: loaded.error };

  const resolved = resolveScene(loaded.loaded.scene);
  if (resolved.errors.length > 0) return { ok: false, error: resolved.errors[0].message };

  const geometry = computeFigure(loaded.loaded.scene, resolved);
  const points = toSolvePoints(geometry);
  const { slots, missing } = slotsToPoints(loaded.loaded.slots, points);
  const bodyIds = new Set(loaded.loaded.scene.bodies.map((body) => body.id));
  const badMissing = missing.filter((id) => !bodyIds.has(id));
  if (badMissing.length > 0) return { ok: false, error: `missing ${badMissing.join(', ')}` };

  const spec = getTaskSpec(task.kind);
  const targets: Record<string, string> = {};
  for (const slot of spec.slots) {
    if (!slot.target) continue;
    const value = loaded.loaded.slots[slot.key]?.[0];
    if (value) targets[task.kind] = value;
  }

  const result = solve(task.kind, {
    slots,
    scene: loaded.loaded.scene,
    method,
    faces: geometry.faces.map((face) => face.positions),
    allPoints: points,
    targets,
    bodies: resolveBodies(loaded.loaded.scene, resolved).flatMap((body) => body.geometry
      ? [{ id: body.id, label: body.kind, geometry: body.geometry }]
      : []),
  });
  return result.ok ? { ok: true, answerTex: result.solution.answerTex } : { ok: false, error: result.error };
}

/**
 * Tasks whose answer cannot honestly change under the generator's own numeric
 * parameters, so `variantsOf` returning nothing for them is correct geometry, not a
 * gap in the generator. This is the complete list for the current library: the corpus
 * loop below fails if any other task turns up empty, or one of these turns up non-empty.
 */
const NO_VARIANT_REASON: Record<string, string> = {
  // A cube, a regular tetrahedron and a regular octahedron each have exactly one length
  // parameter — their own edge. Changing it only rescales the figure, and an angle or a
  // dihedral angle is invariant to a uniform scale, so no candidate can change the answer.
  'cube-diagonals-perpendicular': "cube's only length parameter is its edge; a uniform rescale cannot change an angle",
  'cube-face-diagonals': "cube's only length parameter is its edge; a uniform rescale cannot change an angle",
  'cube-midpoint-angle': "cube's only length parameter is its edge; a uniform rescale cannot change an angle",
  'cube-line-plane': "cube's only length parameter is its edge; a uniform rescale cannot change an angle",
  'cube-planes-angle': "cube's only length parameter is its edge; a uniform rescale cannot change an angle",
  'cube-dihedral-abc1': "cube's only length parameter is its edge; a uniform rescale cannot change a dihedral angle",
  'tetrahedron-dihedral': "regular tetrahedron's only length parameter is its edge; a uniform rescale cannot change a dihedral angle",
  'school-tetrahedron-opposite-edge-angle': "regular tetrahedron's only length parameter is its edge; a uniform rescale cannot change an angle",
  'school-tetrahedron-face-median': "regular tetrahedron's only length parameter is its edge; a uniform rescale cannot change an angle",
  'school-octahedron-obtuse-dihedral': "regular octahedron's only length parameter is its edge; a uniform rescale cannot change a dihedral angle",
  // Both chosen lines are diagonals of the hexagonal base itself (the prism's height never
  // enters), and a regular hexagon's own angles do not change when its side does either.
  'prism6-diagonals': 'both lines lie in the hexagonal base; the angle depends on neither the side nor the height',
  // AF lies in the base and is already perpendicular to AC, the horizontal projection of
  // AC1; by the three-perpendiculars theorem AF ⊥ AC1 for every side and every height.
  'school-prism6-three-perpendiculars': 'the three-perpendiculars theorem fixes this angle at 90° for every side and height',
};

describe('variantsOf: dimension variants of a library task', () => {
  it('is deterministic: a freshly loaded generator reproduces the same variants', async () => {
    // No randomness anywhere in the pipeline: a brand-new module instance (its own,
    // empty variant cache) must recompute exactly the same list for every task.
    const before = new Map(LIBRARY.map((task) => [task.id, variantsOf(task).map((variant) => variant.template.params)]));
    vi.resetModules();
    const fresh = await import('./taskVariants');
    const freshLibrary = (await import('./library')).LIBRARY;
    for (const task of freshLibrary) {
      expect(fresh.variantsOf(task).map((variant) => variant.template.params)).toEqual(before.get(task.id));
    }
  }, 60000);

  it('returns nothing for a template with no length parameter', () => {
    const task = LIBRARY[0];
    const emptyTemplateTask: LibraryTask = { ...task, template: { id: 'empty', params: {} } };
    expect(getTemplate('empty')?.params.length).toBe(0);
    expect(variantsOf(emptyTemplateTask)).toEqual([]);
  });

  it.each(LIBRARY.map((task) => [task.id, task] as const))('%s', (id, task) => {
    const variants = variantsOf(task);
    const reason = NO_VARIANT_REASON[id];

    if (reason !== undefined) {
      expect(variants, `expected no variants (${reason})`).toEqual([]);
      return;
    }
    expect(variants.length, 'a task with a numeric parameter must offer at least one honest variant').toBeGreaterThan(0);

    const primaryMethod = task.method ?? 'coordinate';
    const advertised = task.methods && task.methods.length > 0 ? task.methods : [primaryMethod];
    const original = solveAnswer(task, primaryMethod);
    expect(original.ok, original.ok ? '' : original.error).toBe(true);
    if (!original.ok) return;

    const template = getTemplate(task.template.id)!;
    const choiceKeys = template.params.filter((param) => param.kind === 'choice').map((param) => param.key);
    const seenSignatures = new Set<string>();

    for (const variant of variants) {
      // The variant is still the same catalogue entry — favourites, votes, discussion and
      // opening counts must keep referring to it (D-090's task-book metadata is untouched).
      expect(variant.id).toBe(task.id);
      expect(variant.kind).toBe(task.kind);
      expect(variant.method).toBe(task.method);
      expect(variant.methods).toEqual(task.methods);
      // A 'choice' parameter (n-gon side count, coordinate origin) is not a dimension and
      // is never varied — only 'expr' length parameters are (D-004: no second parameter).
      for (const key of choiceKeys) expect(variant.template.params[key]).toBe(task.template.params[key]);

      const signature = JSON.stringify(variant.template.params);
      expect(seenSignatures.has(signature), 'variants must be distinct from each other').toBe(false);
      seenSignatures.add(signature);

      for (const method of new Set<SolutionMethod>([primaryMethod, ...advertised])) {
        const outcome = solveAnswer(variant, method);
        expect(outcome.ok, outcome.ok ? '' : `${id} variant ${signature} / ${method}: ${outcome.error}`).toBe(true);
      }

      const variantAnswer = solveAnswer(variant, primaryMethod);
      expect(variantAnswer.ok).toBe(true);
      if (variantAnswer.ok) expect(variantAnswer.answerTex, 'a variant that only rescales `a` is not interesting').not.toBe(original.answerTex);

      // The task-book preview renders the variant's numbers through the same statement
      // template as the original — this is what the teacher reads as "other numbers".
      expect(libraryStatementText(variant)).not.toBe(libraryStatementText(task));
    }
  });
});
