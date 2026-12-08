import { describe, expect, it } from 'vitest';
import { sceneFromTemplate } from '../model/sceneTemplate';
import { loadLibraryTask } from '../tasks/library';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { replayCoordinateOperations } from './coordinateOperations';
import { solve } from './solvers';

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
  });

  it('retains a checked general partition for an oblique apex', () => {
    const result = solve('solid-volume', { ...squareBipyramidInput(0, true), method: 'coordinate' });
    if (!result.ok) throw Error(result.error);
    expect(result.solution.answerTex).toBe('V = 42');
    expect(result.solution.steps.map((step) => step.id)).toContain('polyhedron-bipyramid-area');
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
