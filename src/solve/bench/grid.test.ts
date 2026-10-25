import { describe, expect, it } from 'vitest';
import { loadLibraryTask } from '../../tasks/library';
import { inputIdentity } from './comparisonExport';
import {
  GRID_FIGURES,
  GRID_KINDS,
  classifyQuestion,
  constructedOf,
  domainObjects,
  enumerateGrid,
  gridCaseId,
  gridExpectation,
  gridTask,
  questionKey,
  questionOfNames,
  variantsOf,
} from './grid';
import { buildFigure, mapRef } from './gridGeometry';
import { REVIEW_TASKS } from './gridReview';

const figure = (id: string) => GRID_FIGURES.find((def) => def.id === id)!;
const classOf = (id: string, variant: string, kind: (typeof GRID_KINDS)[number], slots: Record<string, string[]>) => {
  const fig = buildFigure(figure(id), variant);
  const { cls, estimate } = classifyQuestion(fig, questionOfNames(figure(id), variant, kind, slots));
  return `${cls}/${estimate}`;
};

describe('grid figures', () => {
  it('have the symmetry groups the spec names', () => {
    const order = (id: string, variant: string) => buildFigure(figure(id), variant).group.length;
    expect(order('cube', 'a6')).toBe(48);
    expect(order('box', 'a4-b3-c12')).toBe(8);
    expect(order('prism-4', 'a4-h6')).toBe(16);
    expect(order('prism-6', 'a2-h3')).toBe(24);
    expect(order('pyramid-6', 'a2-h3')).toBe(12);
    expect(order('tetrahedron', 'a6')).toBe(24);
    expect(order('octahedron', 'a6')).toBe(48);
    // A square prism of height a is a cube as a shape: the group sees it, the figure keeps its template.
    expect(order('prism-4', 'a3-h3')).toBe(48);
  });

  it('give the cube 28 lines in 3 orbits', () => {
    const def = figure('cube');
    const fig = buildFigure(def, 'a6');
    const { lines } = domainObjects(def, 'a6');
    expect(lines).toHaveLength(28);
    const orbit = (refs: string[]) =>
      fig.group
        .map((perm) =>
          refs
            .map((r) => mapRef(r, perm))
            .sort()
            .join(','),
        )
        .sort()[0];
    expect(new Set(lines.map(orbit)).size).toBe(3);
  });

  it('keep every dimension set of a pyramid the same solid in the three source modes', () => {
    for (const id of ['pyramid-3', 'pyramid-4', 'pyramid-6']) {
      const def = figure(id);
      const [first, ...others] = def.variants.map((v) => buildFigure(def, v.id));
      for (const other of others)
        first.pos.forEach((p, i) => p.forEach((c, axis) => expect(other.pos[i][axis], `${id} ${other.variant.id}`).toBeCloseTo(c, 9)));
    }
  });
});

describe('grid enumeration', () => {
  const core = GRID_FIGURES.flatMap((def) => variantsOf(def, 'core').map((variant) => ({ def, variant })));

  it('reduces the questions modulo symmetry without losing any: orbit sizes sum to the raw count', () => {
    for (const { def, variant } of core) {
      const { cases, raw } = enumerateGrid(def, variant, { constructed: false });
      expect(
        cases.reduce((sum, c) => sum + c.orbitSize, 0),
        `${def.id} ${variant}`,
      ).toBe(raw);
      expect(new Set(cases.map((c) => c.key)).size).toBe(cases.length);
    }
  });

  it('assigns one class to every question of an orbit', () => {
    for (const { def, variant } of core) {
      const fig = buildFigure(def, variant);
      for (const c of enumerateGrid(def, variant, { constructed: false }).cases) {
        if (!c.image) continue;
        expect(questionKey(c.image)).not.toBe(c.key);
        const image = classifyQuestion(fig, c.image);
        expect([image.cls, image.estimate], `${def.id} ${c.key}`).toEqual([c.cls, c.estimate]);
      }
    }
  });

  it('adds the questions that need one constructed point, each using it', () => {
    const def = figure('pyramid-4');
    const core4 = enumerateGrid(def, 'a6-h4', { constructed: false });
    const mid = enumerateGrid(def, 'a6-h4', { constructed: true });
    expect(mid.cases.length).toBeGreaterThan(core4.cases.length);
    const extra = mid.cases.filter((c) => constructedOf(c.question) !== null);
    expect(extra.length).toBe(mid.cases.length - core4.cases.length);
    for (const c of extra.slice(0, 20)) {
      const task = gridTask(def, 'a6-h4', c.question, 'probe');
      expect(task.extras).toHaveLength(1);
      expect(loadLibraryTask(task).ok, c.key).toBe(true);
    }
  });

  it('drops the degenerate questions and says how many', () => {
    const { drops } = enumerateGrid(figure('cube'), 'a6', { constructed: false });
    expect(drops['tetrahedron-volume:coplanar']).toBe(12);
    expect(drops['distance-skew-lines:not-skew']).toBeGreaterThan(0);
  });

  it('builds a loadable task with an independent answer for a sample of every kind', () => {
    for (const { def, variant } of core.filter(({ def: d }) => ['cube', 'prism-3', 'pyramid-4', 'tetrahedron'].includes(d.id))) {
      const { cases } = enumerateGrid(def, variant, { constructed: false });
      const ids = new Set<string>();
      for (const kind of GRID_KINDS) {
        const ofKind = cases.filter((c) => c.kind === kind);
        for (const c of ofKind) {
          const task = gridTask(def, variant, c.question, gridCaseId(def, variant, c.question));
          expect(ids.has(inputIdentity(task)), task.id).toBe(false);
          ids.add(inputIdentity(task));
        }
        for (const c of ofKind.filter((_, at) => at % 6 === 0)) {
          const task = gridTask(def, variant, c.question, 'probe');
          expect(loadLibraryTask(task).ok, `${def.id} ${c.key}`).toBe(true);
          expect(gridExpectation(task), `${def.id} ${c.key}`).not.toBeNull();
        }
      }
    }
  });
});

describe('grid classes', () => {
  it('classify the hand cases of the spec', () => {
    const pyramid = (kind: 'angle-planes', a: string[], b: string[]) => classOf('pyramid-4', 'a6-h4', kind, { plane1: a, plane2: b });
    expect(pyramid('angle-planes', ['S', 'A', 'B'], ['A', 'B', 'C'])).toMatch(/^foot\//);
    expect(pyramid('angle-planes', ['S', 'A', 'B'], ['S', 'C', 'D'])).toBe('parallel-intersection/5');
    expect(pyramid('angle-planes', ['S', 'A', 'B'], ['S', 'B', 'C'])).toBe('common-foot/6');
    expect(classOf('cube', 'a6', 'distance-point-plane', { point: ['C1'], plane: ['A1', 'B', 'D'] })).toBe('normal-centre/4');
    expect(classOf('box', 'a4-b3-c12', 'triangle-area', { tri: ['B', 'D', 'C1'] })).toBe('foot-height/4');
  });

  it('classify the easy structural families', () => {
    expect(classOf('cube', 'a6', 'lines-position', { l1: ['A', 'B1'], l2: ['C', 'D1'] })).toBe('skew/3');
    expect(classOf('cube', 'a6', 'angle-lines', { l1: ['A', 'B'], l2: ['C', 'D'] })).toBe('parallel/2');
    expect(classOf('cube', 'a6', 'angle-lines', { l1: ['A', 'B'], l2: ['A', 'D'] })).toBe('common-point/3');
    expect(classOf('cube', 'a6', 'distance-point-plane', { point: ['A'], plane: ['A', 'B', 'C'] })).toBe('zero/1');
    expect(classOf('cube', 'a6', 'distance-point-plane', { point: ['A1'], plane: ['A', 'B', 'C'] })).toBe('foot/2');
    expect(classOf('box', 'a4-b3-c12', 'distance-skew-lines', { l1: ['B', 'B1'], l2: ['A', 'C'] })).toBe('perp-plane/3');
    expect(classOf('cube', 'a6', 'angle-line-plane', { line: ['A', 'C1'], plane: ['A', 'B', 'C'] })).toBe('foot/3');
    expect(classOf('pyramid-6', 'a2-h3', 'tetrahedron-volume', { tetra: ['S', 'A', 'C', 'E'] })).toBe('face-height/3');
    expect(classOf('cube', 'a6', 'tetrahedron-volume', { tetra: ['A1', 'B', 'D', 'C1'] })).toBe('partition/4');
  });
});

describe('review group', () => {
  it('holds the 26 reviewed tasks, all loadable, with an independent answer where the oracle has one', () => {
    expect(REVIEW_TASKS).toHaveLength(26);
    for (const { task } of REVIEW_TASKS) expect(loadLibraryTask(task).ok, task.id).toBe(true);
    const answered = REVIEW_TASKS.filter(({ task }) => gridExpectation(task) !== null);
    expect(answered.length).toBeGreaterThanOrEqual(17);
  });
});
