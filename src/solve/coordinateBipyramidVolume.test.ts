import { describe, expect, it } from 'vitest';
import { SYMBOL_SCALE } from '../math/dimension';
import { sceneFromTemplate } from '../model/sceneTemplate';
import { loadLibraryTask } from '../tasks/library';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { replayCoordinateOperations } from './coordinateOperations';
import { solve } from './solvers';
import { reviewedTraceInput } from './traceOptimization.testSupport';

const vertices = [
  ['A', 0, 0, 0],
  ['B', 6, 0, 0],
  ['C', 0, 4, 0],
  ['S', 1, 1, 5],
  ['T', 2, 1, -3],
] as const;

function bipyramidInput(rotate: number, outside: boolean) {
  const kind = 'solid-volume';
  const fixture = loadLibraryTask({
    id: 'bipyramid-coordinate-volume',
    title: 'Bipyramid volume from coordinates',
    statement: 'Find the volume of the convex hull.',
    template: { id: 'empty', params: {} },
    kind,
    slots: {},
    vertices: vertices.map(([name, x, y, z]) => {
      const coords = [name === 'T' && outside ? 10 : x, y, z];
      const [a, b, c] = coords.map((_, i) => coords[(i + rotate) % 3] + 2 * i);
      return { name, x: String(a), y: String(b), z: String(c) };
    }),
  });
  if (!fixture.ok) throw Error(fixture.error);
  return assembleSolveInput({ scene: fixture.loaded.scene, taskKind: kind, slots: {} });
}

describe('coordinate volume on a common triangular base', () => {
  it.each([0, 1, 2])('uses one base area for the two apices under coordinate permutation %s', (rotate) => {
    const input = bipyramidInput(rotate, false);
    const result = solve('solid-volume', { ...input, method: 'coordinate' });
    if (!result.ok) throw Error(result.error);
    const { solution } = result;
    const ids = solution.steps.map((step) => step.id);
    expect(solution.answerTex).toBe('V = 32');
    expect(ids).toContain('polyhedron-bipyramid-partition');
    expect(ids).toContain('polyhedron-bipyramid-area');
    expect(ids).toHaveLength(4);
    const evidence = solution.coordinateOperations!;
    expect(evidence.operations).toHaveLength(1);
    expect(replayCoordinateOperations(evidence, ids, input)).toBe(true);
  });

  it('uses an independently verified base if the original apex segment crosses outside ABC', () => {
    const result = solve('solid-volume', { ...bipyramidInput(0, true), method: 'coordinate' });
    if (!result.ok) throw Error(result.error);
    const partition = result.solution.steps.find((step) => step.id === 'polyhedron-bipyramid-partition');
    const bases = partition?.cues.flatMap((cue) => (cue.kind === 'polygon' && cue.label ? [cue.label] : []));
    // ST crosses outside ABC. BC crosses AST at (318/65, 48/65, 0), strictly inside it.
    expect(bases).toEqual(['AST']);
    // A separate face fan gives the two tetrahedra on ABC and a third one, BCTS, of volume 68/6.
    expect(result.solution.answerTex).toMatch(/^V = \\dfrac\{130\}\{3\}/);
  });
});

const squareVertices = [
  ['W', 4, 2, 3],
  ['X', 1, 5, 3],
  ['Y', -2, 2, 3],
  ['Z', 1, -1, 3],
  ['U', 1, 2, 8],
  ['L', 1, 2, 1],
] as const;

function squareBipyramidInput(rotate: number, offCentre = false) {
  const kind = 'solid-volume';
  const fixture = loadLibraryTask({
    id: 'off-book-square-bipyramid',
    title: 'Volume over a square base',
    statement: 'Find the volume of the convex hull.',
    template: { id: 'empty', params: {} },
    kind,
    slots: {},
    vertices: squareVertices.map(([name, x, y, z]) => {
      const coords = [offCentre && name === 'L' ? x + 1 : x, y, z];
      const [a, b, c] = coords.map((_, i) => coords[(i + rotate) % 3]);
      return { name, x: String(a), y: String(b), z: String(c) };
    }),
  });
  if (!fixture.ok) throw Error(fixture.error);
  return assembleSolveInput({ scene: fixture.loaded.scene, taskKind: kind, slots: {} });
}

describe('coordinate volume on a common square base', () => {
  it.each([0, 1, 2])('derives the two unequal heights after coordinate permutation %s', (rotate) => {
    const result = solve('solid-volume', { ...squareBipyramidInput(rotate), method: 'coordinate' });
    if (!result.ok) throw Error(result.detail ?? result.error);
    const { solution } = result;
    expect(solution.answerTex).toBe('V = 42');
    expect(solution.steps.map((step) => step.id)).toEqual(['polyhedron-bipyramid-partition', 'polyhedron-volume']);
    expect(solution.steps[1].lines).toContain('S_{WXYZ}=|\\vec u|^2=18');
    expect(solution.steps[1].lines).toContain('V=\\dfrac{18\\cdot(5+2)}{3}=42');
    const heights = solution.steps[1].symbolFigures!;
    expect(heights.map(({ symbol }) => symbol)).toEqual(['h1', 'h2']);
    const [a, b] = heights.map((item) => item.cues[0]);
    if (a.kind !== 'segment' || b.kind !== 'segment') throw Error('Missing polar heights');
    expect(a.from).toEqual(b.from);
    expect(a.to).not.toEqual(b.to);
  });

  it.each([0, 1, 2])('retains a checked general partition for an oblique apex after coordinate permutation %s', (rotate) => {
    const result = solve('solid-volume', { ...squareBipyramidInput(rotate, true), method: 'coordinate' });
    if (!result.ok) throw Error(result.error);
    expect(result.solution.answerTex).toBe('V = 42');
    expect(result.solution.steps.map((step) => step.id)).toContain('polyhedron-bipyramid-area');
    const parts = result.solution.steps.at(-1)!.symbolFigures!;
    expect(parts.map(({ symbol }) => symbol)).toEqual(['V1', 'V2']);
    const [first, second] = parts.map((part) => part.cues.filter((c) => c.kind === 'polygon'));
    expect(first).toHaveLength(5);
    expect(second).toHaveLength(5);
    expect(first[0].points).toEqual(second[0].points);
    expect(first[1].points[2]).not.toEqual(second[1].points[2]);
  });

  it('derives the native octahedron from its labelled coordinate frame and horizontal square', () => {
    const built = sceneFromTemplate('octahedron', { a: '5/2' });
    if (!built.ok) throw Error(built.error);
    const input = assembleSolveInput({ scene: built.scene, taskKind: 'solid-volume', slots: {} });
    const result = solve('solid-volume', { ...input, method: 'coordinate' });
    if (!result.ok) throw Error(result.detail ?? result.error);
    expect(result.solution.answerTex.split(' \\approx ')[0]).toBe('V = \\dfrac{125\\sqrt{2}}{24}');
    expect(result.solution.steps.map((step) => step.id)).toEqual([
      'coordinate-frame',
      'coords',
      'polyhedron-bipyramid-partition',
      'polyhedron-volume',
    ]);
    expect(result.solution.steps.at(-1)?.lines).toContain('S_{ABCD}=|\\vec u|^2=\\dfrac{25}{4}');
  });
});

describe('coordinate volume of the hull of the box face centres', () => {
  it.each([
    ['4', '6', '8', '32'],
    ['3/2', '4', '5', '5'],
  ])('uses one coordinate frame and the two pyramids in a %s × %s × %s box', (a, b, c, volume) => {
    const { input } = reviewedTraceInput('supplement1-box-polyhedron-volume-face-centres', (task) => {
      task.template = { id: 'box', params: { a, b, c } };
      task.polyhedra![0].reverse();
    });
    const result = solve('solid-volume', { ...input, method: 'coordinate' });
    if (!result.ok) throw Error(result.error);
    expect(result.solution.answerTex).toBe(`V = ${volume}`);
    expect(result.solution.steps.map(({ id }) => id)).toEqual([
      'face-centre-coordinates',
      'polyhedron-bipyramid-partition',
      'polyhedron-volume',
    ]);
    expect(result.solution.steps.at(-1)?.lines.at(-1)).toContain('(h_1+h_2)');
  });

  it('requires the original face-centre construction even for identical coordinates', () => {
    const { input } = reviewedTraceInput('supplement1-box-polyhedron-volume-face-centres', (task) => {
      const point = task.extras!.find(({ name }) => name === 'O1')!;
      point.def = { kind: 'coords', x: '2', y: '3', z: '0' };
    });
    const result = solve('solid-volume', { ...input, method: 'coordinate' });
    if (!result.ok) throw Error(result.error);
    expect(result.solution.answerTex).toBe('V = 32');
    expect(result.solution.steps.map(({ id }) => id)).not.toContain('face-centre-coordinates');
  });

  it('keeps normalized coordinate names and restores the volume scale', () => {
    const { input } = reviewedTraceInput('supplement1-box-polyhedron-volume-face-centres');
    const result = solve('solid-volume', { ...input, method: 'coordinate', scale: SYMBOL_SCALE });
    if (!result.ok) throw Error(result.error);
    expect(result.solution.answerTex).toBe('V = 32\\,a^{3}');
    expect(result.solution.steps[0].id).toBe('scale-normalization');
    expect(result.solution.steps[1].lines[1]).toContain('OZ');
    expect(result.solution.steps[2].lines[0]).toMatch(/^Z=0/);
  });
});
