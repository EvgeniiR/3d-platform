import { describe, expect, it, vi } from 'vitest';
import { resolveBodies } from '../model/bodies';
import { computeFigure, slotsToPoints, toSolvePoints } from '../model/figure';
import { resolvePolyhedra } from '../model/polyhedra';
import { polyhedronSolveInputs } from '../model/polyhedronInputs';
import { resolveScene } from '../model/scene';
import { getTemplate } from '../model/templates';
import { solve } from '../solve/solvers';
import { answerKey, getTaskSpec, type SolutionMethod, type TaskKind } from '../solve/types';
import { LIBRARY, libraryStatementText, loadLibraryTask, type LibraryTask } from './library';
import { variantsOf } from './taskVariants';
import { givenPlanes } from './libraryCorpus.testSupport';
import { slotIds } from '../solve/types';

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
  const { slots, planes, missing } = slotsToPoints(loaded.loaded.slots, points);
  const bodyIds = new Set([...loaded.loaded.scene.bodies, ...loaded.loaded.scene.polyhedra].map((object) => object.id));
  const badMissing = missing.filter((id) => !bodyIds.has(id));
  if (badMissing.length > 0) return { ok: false, error: `missing ${badMissing.join(', ')}` };

  const spec = getTaskSpec(task.kind);
  const targets: Record<string, string> = {};
  for (const slot of spec.slots) {
    if (!slot.target) continue;
    const value = slotIds(loaded.loaded.slots[slot.key])[0];
    if (value) targets[task.kind] = value;
  }

  const result = solve(task.kind, {
    slots,
    planes: givenPlanes(planes),
    scene: loaded.loaded.scene,
    method,
    faces: geometry.faces.map((face) => face.positions),
    allPoints: points,
    targets,
    bodies: resolveBodies(loaded.loaded.scene, resolved).flatMap((body) => body.geometry
      ? [{ id: body.id, label: body.kind, geometry: body.geometry }]
      : []),
    polyhedra: polyhedronSolveInputs(loaded.loaded.scene, resolvePolyhedra(loaded.loaded.scene, resolved)),
  });
  return result.ok ? { ok: true, answerTex: answerKey(result.solution) } : { ok: false, error: result.error };
}

/**
 * Tasks whose answer cannot honestly change under the generator's own numeric
 * parameters, so `variantsOf` returning nothing for them is correct geometry, not a
 * gap in the generator. This is the complete list for the current library: the corpus
 * loop below fails if any other task turns up empty, or one of these turns up non-empty.
 */
const NO_VARIANT_REASON: Record<string, string> = {
  // The three ratios of parallel or concurrent segments below are invariant under every affine map, and a length
  // parameter of the tetrahedron acts on the figure and on the points built from it as one.
  'supplement1-tetrahedron-pq-parallel-cm': 'the ratio of parallel segments is affine-invariant, and the only parameter of a regular tetrahedron is a uniform scale',
  'supplement1-tetrahedron-pq-parallel-ck': 'the ratio of parallel segments is affine-invariant, and the only parameter of a regular tetrahedron is a uniform scale',
  'supplement1-tetrahedron-heights-meet': 'the ratio in which two altitudes divide each other is affine-invariant, and the only parameter of a regular tetrahedron is a uniform scale',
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
  // A ratio of two lengths is invariant to a uniform scale, and these figures have only one length parameter.
  'supplement1-tetrahedron-midline': "regular tetrahedron's only length parameter is its edge; a uniform rescale cannot change a ratio of lengths",
  'supplement1-tetrahedron-centroids': "regular tetrahedron's only length parameter is its edge; a uniform rescale cannot change a ratio of lengths",
  'supplement1-cube-diagonals-ratio': "cube's only length parameter is its edge; a uniform rescale cannot change a ratio of lengths",
  // The name of a section is a property of shape, and a cube has one length parameter that only rescales it.
  'supplement1-cube-kind-a1bc1': "cube's only length parameter is its edge; a uniform rescale cannot change the kind of a section",
  'supplement1-cube-kind-abc1': "cube's only length parameter is its edge; a uniform rescale cannot change the kind of a section",
  'supplement1-cube-kind-klm': "cube's only length parameter is its edge; a uniform rescale cannot change the kind of a section",
  'supplement1-cube-kind-bdm': "cube's only length parameter is its edge; a uniform rescale cannot change the kind of a section",
  'supplement1-cube-kind-klc1': "cube's only length parameter is its edge; a uniform rescale cannot change the kind of a section",
  'supplement1-cube-kind-kl-parallel-bd1': "cube's only length parameter is its edge; a uniform rescale cannot change the kind of a section",
  'supplement1-cube-kind-parallel-d1cek': "cube's only length parameter is its edge; a uniform rescale cannot change the kind of a section",
  // Solids with more parameters: the kind is decided by symmetry or parallelism for every dimension, and a special one
  // (a square instead of a rectangle) needs a single ratio of dimensions that no variant offers.
  'supplement1-pyramid-kind-abk': 'the section is symmetric about the plane through the apex and the midpoints of AB and CD for every side and height, so it stays an isosceles trapezoid',
  'supplement1-pyramid-kind-kl-parallel-sc': 'the parallel sides come from the parallelism conditions and the legs differ for every side and height the variants offer, so the kind stays a trapezoid',
  'supplement1-pyramid-kind-parallel-sab': 'the section is similar to the face SAB, which is isosceles for every side and height',
  'supplement1-box-kind-a1d1k': 'the section stays a rectangle for every edge lengths; only one special ratio of the edges makes it a square, and no variant offers it',
  'supplement1-prism-kind-parallel-bcc1': 'the section stays a rectangle for every side and height; only one special ratio of them makes it a square, and no variant offers it',
  // A polyhedron on chosen points, named by the kind of the body: the kind is read from shape, and every task below
  // has a fixed shape for every dimension the variants offer (a regular kind needs equal edges, which no variant offers).
  'supplement1-cube-polyhedron-kind-face-centres': "cube's only length parameter is its edge; a uniform rescale cannot change the kind of a polyhedron",
  'supplement1-tetrahedron-polyhedron-kind-edge-midpoints': "regular tetrahedron's only length parameter is its edge; a uniform rescale cannot change the kind of a polyhedron",
  'supplement1-cube-polyhedron-kind-diagonal-tetrahedron': "cube's only length parameter is its edge; a uniform rescale cannot change the kind of a polyhedron",
  'supplement1-box-polyhedron-kind-face-centres': 'the octahedron on the face centres of a box stays an octahedron for every edges; only equal edges make it regular, and no variant offers them',
  'supplement1-box-polyhedron-kind-pyramid-c1': 'the pyramid on a face of a box and the vertex above its corner stays a quadrilateral pyramid for every edges',
  'supplement1-box-polyhedron-kind-triangular-prism': 'the prism cut off a box by a diagonal plane stays a right triangular prism for every edges',
  'supplement1-prism-polyhedron-kind-midpoints': 'the prism on the midpoints of the sides of both bases stays a regular triangular prism for every side and height',
  // Both chosen lines are diagonals of the hexagonal base itself (the prism's height never
  // enters), and a regular hexagon's own angles do not change when its side does either.
  'prism6-diagonals': 'both lines lie in the hexagonal base; the angle depends on neither the side nor the height',
  // AF lies in the base and is already perpendicular to AC, the horizontal projection of
  // AC1; by the three-perpendiculars theorem AF ⊥ AC1 for every side and every height.
  'school-prism6-three-perpendiculars': 'the three-perpendiculars theorem fixes this angle at 90° for every side and height',
  // The figure is given by vertex coordinates: there is no template length to vary.
  'supplement1-pentagonal-pyramid-sac': 'the figure is given by vertex coordinates; the entry has no template length to vary',
};

/**
 * Kinds whose answer is unchanged by every affine map of the figure, which is all that a
 * template's length parameters do to the figure and to extras defined by midpoints, ratios and
 * intersections: parallelism, intersection and the ratio in which a point divides a segment
 * are affine notions. Every task of such a kind has no variant, correctly. A task whose extras
 * break the affinity (a perpendicular foot, say) is not covered here and must be listed by its
 * id in `NO_VARIANT_REASON` with its own reason.
 */
const NO_VARIANT_KINDS: Partial<Record<TaskKind, string>> = {
  'segment-plane-ratio': 'the ratio in which a plane divides a segment is invariant under every affine map, and a length parameter acts on the figure as one',
  'lines-position': 'the mutual position of two lines and their common point are affine notions; no length parameter changes them',
  'prove-lines-parallel': 'parallelism is an affine notion; no length parameter turns a true claim into another one',
  'prove-line-plane-parallel': 'parallelism of a line and a plane is an affine notion; no length parameter changes it',
  'prove-planes-parallel': 'parallelism of planes is an affine notion; no length parameter changes it',
  'prove-lines-skew': 'skewness of two lines is an affine notion; no length parameter changes it',
  'prove-segments-concurrent': 'concurrency and the ratios in which segments divide are affine notions; no length parameter changes them',
  // The section of a figure by a plane through its named points is one polygon, and the number of its sides is affine-invariant.
  'construct-parallel-sections': 'the pair of sections is named by their corners, and a length parameter is an affine map of the figure: which sections exist does not change',
  'construct-parallel-line': 'the answer names the segment cut from the figure and where its ends stand; a length parameter is an affine map, which keeps parallelism, edges and faces',
  'construct-projection': 'the answer names the image and the face it stands in; a length parameter is an affine map, which keeps parallelism and incidence',
  'construct-section': 'the answer names the polygon built, and a length parameter is an affine map of the figure: the number of its corners does not change',
};

describe('variantsOf: dimension variants of a library task', () => {
  // No randomness anywhere in the pipeline: a brand-new module instance (its own, empty
  // variant cache) must recompute exactly the same list for every task. One test per task
  // keeps every test short; the fresh instance is loaded once and shared.
  let freshModules: Promise<{ variantsOf: typeof variantsOf; library: readonly LibraryTask[] }> | undefined;
  const loadFresh = () => {
    freshModules ??= (async () => {
      vi.resetModules();
      const fresh = await import('./taskVariants');
      const freshLibrary = (await import('./library')).LIBRARY;
      return { variantsOf: fresh.variantsOf, library: freshLibrary };
    })();
    return freshModules;
  };
  describe('a freshly loaded generator reproduces the same variants', () => {
    it.each(LIBRARY.map((task) => [task.id] as const))('%s', async (id) => {
      const task = LIBRARY.find((candidate) => candidate.id === id)!;
      const before = variantsOf(task).map((variant) => variant.template.params);
      const fresh = await loadFresh();
      const freshTask = fresh.library.find((candidate) => candidate.id === id)!;
      expect(fresh.variantsOf(freshTask).map((variant) => variant.template.params)).toEqual(before);
    }, 60000);
  });

  it('returns nothing for a template with no length parameter', () => {
    const task = LIBRARY[0];
    const emptyTemplateTask: LibraryTask = { ...task, template: { id: 'empty', params: {} } };
    expect(getTemplate('empty')?.params.length).toBe(0);
    expect(variantsOf(emptyTemplateTask)).toEqual([]);
  });

  it.each(LIBRARY.map((task) => [task.id, task] as const))('%s', (id, task) => {
    const variants = variantsOf(task);
    const reason = NO_VARIANT_REASON[id] ?? NO_VARIANT_KINDS[task.kind];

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

describe('a kind whose answer no length parameter can change', () => {
  it('offers no variant of the mutual position of two lines, though the template has three lengths', () => {
    const task: LibraryTask = {
      id: 'test-lines-position-box',
      title: 'Параллелепипед: взаимное расположение AC₁ и BD₁',
      statement: 'В параллелепипеде {figure} рёбра {line:A,B} = {param:a}, {line:A,D} = {param:b}, {line:A,A1} = {param:c}. Определите взаимное расположение прямых {field:l1} и {field:l2}.',
      template: { id: 'box', params: { a: '3', b: '4', c: '12' } },
      kind: 'lines-position',
      slots: { l1: ['A', 'C1'], l2: ['B', 'D1'] },
      method: 'coordinate',
      methods: ['coordinate'],
    };
    expect(NO_VARIANT_KINDS['lines-position']).toBeDefined();
    expect(solveAnswer(task, 'coordinate').ok).toBe(true);
    expect(variantsOf(task)).toEqual([]);
  });
});


describe('a polyhedron on chosen points', () => {
  const octahedron = (kind: TaskKind): LibraryTask => ({
    id: `test-octahedron-${kind}`,
    title: 'Куб: многогранник на центрах граней',
    statement: 'В кубе {figure} с ребром {param:a} найдите {field:body}.',
    template: { id: 'cube', params: { a: '6' } },
    extras: [
      ['A', 'B', 'C', 'D'], ['A1', 'B1', 'C1', 'D1'], ['A', 'B', 'B1', 'A1'], ['B', 'C', 'C1', 'B1'], ['C', 'D', 'D1', 'C1'], ['D', 'A', 'A1', 'D1'],
    ].map((refs, index) => ({ name: `O${index + 1}`, def: { kind: 'face-center' as const, refs } })),
    polyhedra: [['O1', 'O2', 'O3', 'O4', 'O5', 'O6']],
    kind,
    slots: { body: ['polyhedron-1'] },
    method: 'coordinate',
    methods: ['coordinate'],
  });

  it('changes its volume with the edge, and every variant solves', () => {
    const task = octahedron('solid-volume');
    const original = solveAnswer(task, 'coordinate');
    expect(original.ok && original.answerTex).toBe('V = 36');
    const variants = variantsOf(task);
    expect(variants.length).toBeGreaterThan(0);
    for (const variant of variants) {
      const outcome = solveAnswer(variant, 'coordinate');
      expect(outcome.ok, outcome.ok ? '' : outcome.error).toBe(true);
      expect(outcome.ok && outcome.answerTex).not.toBe('V = 36');
    }
  });

  it('keeps its name under a change of the edge, so its kind has no variant', () => {
    expect(variantsOf(octahedron('polyhedron-kind'))).toEqual([]);
  });
});
