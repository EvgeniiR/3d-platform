import katex from 'katex';
import { describe, expect, it } from 'vitest';
import { radToTex } from '../math/format';
import { parseExact } from '../math/parse';
import { loadLibraryTask } from '../tasks/library';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { coordinateRoundTetrahedron } from './coordinateRoundTetrahedron';
import { solve } from './solvers';

const taskKind = 'solid-volume';

function cylinderTetrahedron(phase: number, turn: number, tilt = false, upperSeparation = 180) {
  const names = tilt ? ['M', 'N', 'P1', 'Q1'] : ['A', 'C', 'B1', 'D1'];
  const angles = [phase, phase + 180, phase + turn, phase + turn + upperSeparation];
  const loaded = loadLibraryTask({
    id: 'round-cap-tetrahedron',
    title: 'Tetrahedron on the caps of a cylinder',
    statement: 'Find the volume of the tetrahedron.',
    template: { id: 'cylinder', params: { r: '5', h: '6' } },
    extras: names.map((name, index) => ({
      name,
      def: { kind: 'rim-angle', bodyId: 'body-1', cap: index < 2 ? 'base' : 'top', angle: String(angles[index]) },
    })),
    polyhedra: [[names[3], names[0], names[2], names[1]]],
    kind: taskKind,
    slots: { body: ['polyhedron-1'] },
  });
  if (!loaded.ok) throw new Error(loaded.error);

  const { scene, slots } = loaded.loaded;
  const cylinder = scene.bodies[0];
  if (cylinder.kind !== 'cylinder') throw new Error('Expected a cylinder');
  const points = scene.points.map((point) => {
    if (point.id === cylinder.base) return { ...point, def: { kind: 'coords' as const, x: '2', y: '-1', z: '3' } };
    if (point.id === cylinder.top) return { ...point, def: { kind: 'coords' as const, x: '28/5', y: '-1', z: '39/5' } };
    return point;
  });
  return assembleSolveInput({ scene: tilt ? { ...scene, points } : scene, taskKind, slots });
}

describe('coordinate tetrahedron volume from diameters of a cylinder', () => {
  it.each([
    [0, 90, false, '100'],
    [15, 45, false, '50√2'],
    [30, -30, false, '50'],
    [45, 90, true, '100'],
  ] as const)('uses the cap diameters at phase %s, turn %s, tilted %s', (phase, turn, tilt, expected) => {
    const input = cylinderTetrahedron(phase, turn, tilt);
    const result = solve(taskKind, { ...input, method: 'coordinate' });
    if (!result.ok) throw new Error(result.error);
    const { answerTex, steps } = result.solution;
    expect(answerTex).toContain('V = ' + radToTex(parseExact(expected)));
    const diameters = steps.find((step) => step.id === 'polyhedron-cap-diameters');
    expect(diameters?.cues.filter((cue) => cue.kind === 'circle')).toHaveLength(2);
    const volume = steps.find((step) => step.id === 'polyhedron-cap-tetrahedron-volume');
    expect(volume?.lines.join('')).toContain(String.raw`4r^2h\sin\theta`);
    expect(volume?.cues.filter((cue) => cue.kind === 'vector')).toHaveLength(4);
    expect(steps.some((step) => step.id.startsWith('derive-') || step.id.startsWith('round-offset-'))).toBe(false);
    if (tilt) expect(steps.map((step) => step.id)).toContain('solid-h-coordinate-distance-body-1');
    for (const line of [...diameters!.lines, ...volume!.lines]) {
      expect(() => katex.renderToString(line, { throwOnError: true })).not.toThrow();
    }
  });

  it('keeps the general coordinate proof when one cap edge is a chord', () => {
    const result = solve(taskKind, { ...cylinderTetrahedron(0, 90, false, 165), method: 'coordinate' });
    if (!result.ok) throw new Error(result.error);
    expect(result.solution.steps.some((step) => step.id === 'polyhedron-cap-diameters')).toBe(false);
    expect(result.solution.steps.some((step) => step.id.startsWith('derive-'))).toBe(true);
  });

  it('requires agreement with the independently measured volume', () => {
    const input = cylinderTetrahedron(0, 90);
    const points = input.polyhedra![0].refs.map((id) => input.allPoints!.find((point) => point.id === id)!);
    expect(coordinateRoundTetrahedron(input, points, parseExact('100'), [])).not.toBeNull();
    expect(coordinateRoundTetrahedron(input, points, parseExact('101'), [])).toBeNull();
  });
});
