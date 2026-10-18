/**
 * The accent a statement token wears must be the accent its object wears in the drawing.
 *
 * `taskFieldAccent` (`src/tasks/statement.ts`) names one colour per task field, and a
 * hand-written table is exactly the kind of thing that quietly stops being true: a solver
 * swaps blue for violet, the drawing follows it, and the statement goes on promising the
 * old colour. So the table is not trusted here — every kind of task is actually solved,
 * the cues that show each field's own object are found in the solution by their geometry,
 * and the colour they carry has to be the colour the table names.
 *
 * The search is over the whole solution rather than one step: a step draws what it talks
 * about, so an object appears in several steps and the accent is the constant among them.
 * A field whose object is drawn in more than one colour, or in none, may not be named in
 * the table at all — there is no single accent to promise for it.
 */

import { describe, expect, it } from 'vitest';
import { parseExact } from '../math/parse';
import { radIsZero } from '../math/rad';
import { vCross, vDot, vEq, vIsZero, vSub, type V3 } from '../math/vec3';
import { computeFigure, toSolvePoints } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
import { addPoint } from '../model/sceneObjects';
import { sceneFromTemplate } from '../model/sceneTemplate';
import { cssColor, themePalette } from '../scene/palette';
import { color } from '../ui/themeTokens.testSupport';
import { solve } from '../solve/solvers';
import { TASK_SPECS, type Cue, type Pt, type SlotSpec, type TaskKind } from '../solve/types';
import { KIND_METHODS } from '../solve/methodSupport';
import { createInitialState, reducer, type Action, type AppState } from '../app/store';
import { getTaskSpec } from '../solve/types';
import { resolveStatementReference, taskFieldAccent, type FieldAccent } from './statement';

function P(name: string, x: string, y: string, z: string): Pt {
  return { id: name, name, position: { x: parseExact(x), y: parseExact(y), z: parseExact(z) } };
}

/** A cube with edge 4 and vertex A at the origin — the figure `solvers.test.ts` works on. */
const A = P('A', '0', '0', '0');
const B = P('B', '4', '0', '0');
const C = P('C', '4', '4', '0');
const D = P('D', '0', '4', '0');
const A1 = P('A1', '0', '0', '4');
const C1 = P('C1', '4', '4', '4');
const D1 = P('D1', '0', '4', '4');
const B1 = P('B1', '4', '0', '4');

const cube = sceneFromTemplate('cube', { a: '4' });
if (!cube.ok) throw new Error(cube.error);
const cubeFigure = computeFigure(cube.scene, resolveScene(cube.scene));
const cubePoints = toSolvePoints(cubeFigure);
const cubeFaces = cubeFigure.faces.map((face) => face.positions);
// The centre of the cube as a point of the scene: a construction task stands on a scene.
const withCentre = addPoint(cube.scene, { name: 'K', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'C1' } });
const centreFigure = computeFigure(withCentre.scene, resolveScene(withCentre.scene));
const centrePoints = toSolvePoints(centreFigure);
const centre = centrePoints.find((point) => point.id === withCentre.id) as Pt;
const centreBase = { faces: centreFigure.faces.map((face) => face.positions), allPoints: centrePoints, scene: withCentre.scene };

const cylinder = {
  id: 'cylinder',
  label: 'цилиндр OO₁',
  geometry: {
    kind: 'cylinder' as const,
    base: P('O', '0', '0', '0').position,
    top: P('O1', '0', '0', '5').position,
    radiusSq: parseExact('4'),
  },
};

/** One filled question per kind of task: every field holds the object it stands for. */
const CORPUS: { kind: TaskKind; input: Parameters<typeof solve>[1] }[] = [
  { kind: 'angle-lines', input: { slots: { l1: [A, C1], l2: [B, D] } } },
  { kind: 'angle-line-plane', input: { slots: { line: [A, A1], plane: [B, D, C1] } } },
  { kind: 'angle-planes', input: { slots: { plane1: [A, B, C], plane2: [B, D, C1] } } },
  { kind: 'dihedral-edge', input: { slots: { edge: [A, B], p1: [D], p2: [A1] } } },
  { kind: 'distance-point-plane', input: { slots: { point: [A], plane: [B, D, C1] } } },
  { kind: 'distance-point-line', input: { slots: { point: [A], line: [B, D] } } },
  { kind: 'distance-skew-lines', input: { slots: { l1: [A, A1], l2: [B, D] } } },
  { kind: 'segment-length', input: { slots: { segment: [A, C1] } } },
  { kind: 'lines-position', input: { slots: { l1: [A, C1], l2: [B, D] } } },
  { kind: 'prove-lines-parallel', input: { slots: { l1: [A, B], l2: [D, C] } } },
  { kind: 'prove-line-plane-parallel', input: { slots: { line: [A, A1], plane: [D, D1, C1] } } },
  { kind: 'prove-planes-parallel', input: { slots: { plane1: [A, B, C], plane2: [A1, B1, C1] } } },
  { kind: 'prove-lines-skew', input: { slots: { l1: [A, B], l2: [C, C1] } } },
  { kind: 'prove-segments-concurrent', input: { slots: { s1: [A, C1], s2: [B, D1], s3: [C, A1] } } },
  { kind: 'segment-plane-ratio', input: { slots: { plane: [A1, D, C1], from: [B], to: [D1] } } },
  { kind: 'segment-plane-length', input: { slots: { plane: [A1, D, C1], from: [B], to: [B1] } } },
  { kind: 'segment-ratio', input: { slots: { s1: [A, C1], s2: [A, B] } } },
  { kind: 'plane-equation', input: { slots: { plane: [B, D, C1] } } },
  { kind: 'triangle-area', input: { slots: { tri: [B, D, C1] } } },
  { kind: 'tetrahedron-volume', input: { slots: { tetra: [A, B, D, A1] } } },
  {
    kind: 'volume-ratio',
    input: {
      slots: {},
      targetSlots: { numerator: 'polyhedron-A+A1+B+D', denominator: 'figure' },
      polyhedra: [
        {
          id: 'polyhedron-A+A1+B+D',
          label: 'тетраэдр ABDA₁',
          name: 'ABDA₁',
          refs: ['A', 'B', 'D', 'A1'],
          faces: [
            [A, B, D],
            [A, B, A1],
            [A, D, A1],
            [B, D, A1],
          ].map((face) => face.map((point) => point.position)),
          error: null,
        },
      ],
      faces: cubeFaces,
      allPoints: cubePoints,
    },
  },
  {
    kind: 'solid-volume',
    input: { slots: { body: [] }, targets: { 'solid-volume': cylinder.id }, bodies: [cylinder] },
  },
  {
    kind: 'solid-surface-area',
    input: { slots: { body: [] }, targets: { 'solid-surface-area': cylinder.id }, bodies: [cylinder] },
  },
  {
    kind: 'section',
    input: { slots: { plane: [B, D, A1] }, faces: cubeFaces, allPoints: cubePoints },
  },
  {
    // The same task with a section that is not the chosen triangle: a shape of its own,
    // so a colour found here belongs to the plane and not to what the plane happens to cut.
    kind: 'section',
    input: {
      slots: { plane: [P('M', '2', '0', '0'), P('N', '4', '4', '2'), P('K', '0', '4', '2')] },
      faces: cubeFaces,
      allPoints: cubePoints,
    },
  },
  {
    // The figure's own kind: its field carries no accent of its own, and the solution still has to solve.
    kind: 'polyhedron-kind',
    input: { slots: { body: [] }, faces: cubeFaces, allPoints: cubePoints },
  },
  {
    kind: 'section-kind',
    input: { slots: { plane: [B, D, A1] }, faces: cubeFaces, allPoints: cubePoints },
  },
  {
    kind: 'construct-section',
    input: { slots: { plane: [B, D, A1] }, faces: cubeFaces, allPoints: cubePoints },
  },
  { kind: 'construct-parallel-line', input: { slots: { point: [centre], line: [A, B] }, ...centreBase } },
  { kind: 'construct-projection', input: { slots: { point: [centre], direction: [A, B], plane: [B, C, C1] }, ...centreBase } },
  {
    kind: 'construct-parallel-sections',
    input: { slots: { l1: [A, C], l2: [B, C1] }, faces: cubeFaces, allPoints: cubePoints },
  },
];

const samePoint = (one: V3, two: V3): boolean => vEq(one, two);
const sameSet = (one: readonly V3[], two: readonly V3[]): boolean =>
  one.length === two.length &&
  one.every((point) => two.some((other) => samePoint(point, other))) &&
  two.every((point) => one.some((other) => samePoint(point, other)));
const onLine = (point: V3, through: V3, direction: V3): boolean => vIsZero(vCross(vSub(point, through), direction));
const onPlane = (point: V3, plane: { point: V3; normal: V3 }): boolean => radIsZero(vDot(plane.normal, vSub(point, plane.point)));

/**
 * Does this cue show that very object?
 *
 * Shape by shape, and never «the cue that happens to be first»: a line is shown by a
 * vector or a segment between its two ends, or by a line drawn through them; a plane by a
 * plane containing all three of its points or by a polygon over exactly them; a point by
 * a point at it, or by the coloured half-plane it is the corner of (a dihedral angle
 * paints the faces, not the two points that pick them).
 */
function showsField(cue: Cue, field: SlotSpec, chosen: readonly V3[], bodyId: string | null): boolean {
  if (field.target) return cue.kind === 'body' && bodyId !== null && cue.id === bodyId;
  if (field.count === 1) {
    const [only] = chosen;
    if (cue.kind === 'point') return samePoint(cue.at, only);
    if (cue.kind === 'polygon') return cue.points.some((corner) => samePoint(corner, only));
    return false;
  }
  if (field.count === 2 && !field.plane) {
    if (cue.kind === 'segment' || cue.kind === 'vector') return sameSet([cue.from, cue.to], chosen);
    if (cue.kind === 'line') return chosen.every((point) => onLine(point, cue.through, cue.direction));
    return false;
  }
  // A field that fixes a plane is shown by a plane, and a field of vertices by the polygon
  // over exactly them. The two are not interchangeable: the section of a cube by the plane
  // BDA₁ is the triangle BDA₁ itself, and counting that polygon as the plane would let the
  // colour of the answer stand in for the colour of the plane the teacher chose.
  if (field.plane) return cue.kind === 'plane' && chosen.every((point) => onPlane(point, cue.plane));
  return cue.kind === 'polygon' && sameSet(cue.points, chosen);
}

/** Every colour the solution gives this field's object, over all of its steps. */
function accentsShown(kind: TaskKind, field: SlotSpec, input: Parameters<typeof solve>[1]): Set<FieldAccent> {
  const outcome = solve(kind, input);
  if (!outcome.ok) throw new Error(`${kind}: ${outcome.error}`);
  const chosen = (input.slots[field.key] ?? []).map((point) => point.position);
  // A question with two bodies names each by its role; the single legacy map is for one body field.
  const bodyId = field.target ? (input.targetSlots?.[field.key] ?? input.targets?.[kind] ?? null) : null;
  const colors = new Set<FieldAccent>();
  for (const cue of [...outcome.solution.steps.flatMap((step) => step.cues), ...outcome.solution.cues]) {
    // `aux` and `focus` are not accents and never distinguish one object of the question
    // from another: `aux` is the muted background of a step — the very first step lists the
    // coordinates and paints every point of the question with it — and `focus` belongs to
    // the pointer, not to the solution (see `CueColor`, `src/solve/types.ts`).
    if (cue.color === 'aux' || cue.color === 'focus') continue;
    if (showsField(cue, field, chosen, bodyId)) colors.add(cue.color);
  }
  return colors;
}

describe('accent of a task field', () => {
  it('the coordinate corpus fills every kind that has a coordinate argument', () => {
    expect(new Set(CORPUS.map((entry) => entry.kind))).toEqual(
      new Set(TASK_SPECS.filter((spec) => KIND_METHODS[spec.kind].includes('coordinate')).map((spec) => spec.kind)),
    );
  });

  it('is the colour its own object carries in the solution', () => {
    // Every field of every task in one verdict: a table read field by field would stop at
    // the first disagreement and hide the rest of the drift behind it.
    const declared: string[] = [];
    const drawn: string[] = [];
    for (const entry of CORPUS) {
      for (const field of TASK_SPECS.find((spec) => spec.kind === entry.kind)!.slots) {
        const shown = [...accentsShown(entry.kind, field, entry.input)];
        const where = `${entry.kind}.${field.key}`;
        declared.push(`${where}: ${taskFieldAccent(entry.kind, field.key) ?? 'no accent'}`);
        // One colour is an accent to promise; none and two are not, and the table must
        // then say nothing about the field rather than pick a side.
        drawn.push(`${where}: ${shown.length === 1 ? shown[0] : 'no accent'}`);
      }
    }
    expect(declared).toEqual(drawn);
  });
});

describe('the accent of a statement token', () => {
  const cubeState = (): AppState => {
    const start = createInitialState();
    const [a, b] = start.scene.points.filter((point) => point.role === 'vertex').map((point) => point.id);
    const [c, d] = start.scene.points
      .filter((point) => point.role === 'vertex')
      .map((point) => point.id)
      .slice(4);
    const actions: Action[] = [
      { type: 'set-task-kind', kind: 'angle-lines' },
      { type: 'set-active-slot', key: 'l1' },
      { type: 'pick-segment', ids: [a, b] },
      { type: 'set-active-slot', key: 'l2' },
      { type: 'pick-segment', ids: [c, d] },
    ];
    return actions.reduce(reducer, start);
  };
  const accentOfField = (state: AppState, key: string) => resolveStatementReference(state, { kind: 'taskField', key }).accent;

  it('waits for the drawing: a filled question alone colours nothing', () => {
    const filled = cubeState();
    expect(accentOfField(filled, 'l1')).toBeUndefined();
    // «Решить» opens the answer with every step still folded, and a folded solution puts
    // no colours on the figure.
    const solved = reducer(filled, { type: 'solve' });
    expect(solved.revealed).toBe(0);
    expect(accentOfField(solved, 'l1')).toBeUndefined();
  });

  it('is its own object once a step is open in the walkthrough, and none outside it', () => {
    const shown = reducer(reducer(reducer(cubeState(), { type: 'solve' }), { type: 'enter-walkthrough', solve: true }), {
      type: 'reveal-next',
      stepIds: ['coords'],
    });
    expect(shown.walkthrough).not.toBeNull();
    expect(accentOfField(shown, 'l1')).toBe('a');
    expect(accentOfField(shown, 'l2')).toBe('b');
    // The solution is visible only in the walkthrough (D-099): leaving it takes the accents away.
    const left = reducer(shown, { type: 'exit-walkthrough' });
    expect(left.revealed).toBe(shown.revealed);
    expect(accentOfField(left, 'l1')).toBeUndefined();
    expect(accentOfField(left, 'l2')).toBeUndefined();
  });

  it('leaves together with the solution it belonged to', () => {
    const shown = reducer(reducer(reducer(cubeState(), { type: 'solve' }), { type: 'enter-walkthrough', solve: true }), {
      type: 'reveal-next',
      stepIds: ['coords'],
    });
    const points = shown.scene.points.filter((point) => point.role === 'vertex').map((point) => point.id);
    // Every way back out of a shown solution: choosing another object for a field,
    // changing the kind of the question, and taking the last step back.
    const changed = [
      [
        { type: 'set-active-slot', key: 'l1' },
        { type: 'pick-segment', ids: [points[0], points[5]] },
      ],
      [{ type: 'set-task-kind', kind: 'distance-point-line' }],
      [{ type: 'collapse-steps' }],
    ] as Action[][];
    for (const actions of changed) {
      const after = actions.reduce(reducer, shown);
      for (const field of getTaskSpec(after.taskKind).slots) {
        expect(accentOfField(after, field.key), `${actions[0].type}: ${field.key}`).toBeUndefined();
      }
    }
  });
});

describe('accent colours', () => {
  it('are the drawing colours themselves, not a second palette, on either theme', () => {
    for (const theme of ['light', 'dark'] as const) {
      for (const key of ['a', 'b', 'result', 'aux', 'focus'] as const) {
        expect(color(`--cue-${key}`, theme), `${theme} ${key}`).toBe(cssColor(themePalette(theme).cue[key]));
      }
    }
  });
});
