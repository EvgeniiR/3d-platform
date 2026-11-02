/**
 * Line–plane angles of vertical sections, lateral faces and parallel lines: every proof the public path accepts is compared with an
 * independent floating-point angle taken from the resolved scene, never from the proof itself.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { radToNumber } from '../../math/rad';
import { resolveScene } from '../../model/resolveScene';
import type { Scene } from '../../model/types';
import { DEEP } from '../../test/deep.testSupport';
import { templateScene } from '../../test/scenes';
import { yieldSweep } from '../../test/sweep';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { cross, dot, norm, type Vec } from '../bench/atlasOracle';
import { solve } from '../solvers';

/** The default tier renders the first use in both languages and each later one in one, alternating (`localesFor`); `DEEP=1` renders both everywhere. */

type Frame = { readonly name: string; readonly template: string; readonly params: Record<string, string> };
const PRISM3: Frame = { name: 'prism-3', template: 'prism', params: { n: '3', a: '3', h: '5' } };
const PYRAMID4: Frame = { name: 'pyramid-4', template: 'pyramid', params: { n: '4', a: '3', h: '5' } };
const BOX: Frame = { name: 'box', template: 'box', params: { a: '3', b: '4', c: '5' } };
const CUBE: Frame = { name: 'cube', template: 'cube', params: { a: '3' } };

// The full grid needs shared-worker headroom over its measured isolated duration.
const ANGLE_SWEEP_TIMEOUT = DEEP ? 1_800_000 : 900_000;

function positions(scene: Scene): Map<string, Vec> {
  const resolved = resolveScene(scene);
  if (resolved.errors.length) throw new Error('unresolved scene');
  return new Map(
    resolved.valid.map((p) => [p.name, [radToNumber(p.position.x), radToNumber(p.position.y), radToNumber(p.position.z)] as Vec]),
  );
}
const minus = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
/** Degrees between the line and the plane, from coordinates only. */
function oracle(points: Map<string, Vec>, line: readonly string[], plane: readonly string[]): number {
  const [p, q] = line.map((id) => points.get(id)!),
    [a, b, c] = plane.map((id) => points.get(id)!);
  const normal = cross(minus(b, a), minus(c, a)),
    d = minus(q, p);
  return (Math.asin(Math.min(1, Math.abs(dot(d, normal)) / (norm(d) * norm(normal)))) * 180) / Math.PI;
}
function solved(scene: Scene, line: readonly string[], plane: readonly string[]) {
  const input = assembleSolveInput({ scene, taskKind: 'angle-line-plane', slots: { line: [...line], plane: [...plane] } });
  return solve('angle-line-plane', { ...input, method: 'synthetic' });
}
/** The degrees of the angle the checked proof ends in. */
function proved(result: ReturnType<typeof solved>): number | null {
  if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') return null;
  const proof = result.diagnostics.proof,
    root = proof.applications.find((app) => app.id === proof.root.app)!.outputs[proof.root.output];
  if (root.kind !== 'angle') return null;
  return (Math.acos(Math.sqrt(Math.min(1, radToNumber(root.value.cosSquared)))) * 180) / Math.PI;
}
afterEach(() => setAppLocale('ru'));

/** A prism, a pyramid (section translation) and a box, each in both locales. */

describe('line–plane angle read from a constructed projection', () => {
  it('answers a line parallel to the plane or contained in it with zero, in the synthetic and the coordinate method alike', () => {
    const zero = '\\varphi = 0^\\circ';
    for (const frame of [PRISM3, BOX, CUBE]) {
      const scene = templateScene(frame.template, frame.params),
        points = positions(scene);
      for (const [line, plane] of [
        [
          ['A1', 'B1'],
          ['A', 'B', 'C'],
        ],
        [
          ['A', 'B'],
          ['A1', 'B1', 'C1'],
        ],
        [
          ['A', 'B'],
          ['A', 'C', 'B'],
        ],
        [
          ['B1', 'A1'],
          ['C', 'B', 'A'],
        ],
      ] as const) {
        expect(oracle(points, line, plane)).toBeLessThan(1e-9);
        const input = assembleSolveInput({ scene, taskKind: 'angle-line-plane', slots: { line: [...line], plane: [...plane] } });
        const synthetic = solve('angle-line-plane', { ...input, method: 'synthetic' }),
          coordinate = solve('angle-line-plane', { ...input, method: 'coordinate' });
        expect(synthetic.ok && synthetic.solution.answerTex, `${frame.name} ${line.join('')}`).toBe(zero);
        expect(coordinate.ok && coordinate.solution.answerTex).toBe(zero);
      }
    }
  });

  it('proves the parallel line of a prism through the line of the plane it is parallel to, and only then', () => {
    const scene = templateScene(PRISM3.template, PRISM3.params),
      points = positions(scene);
    const result = solved(scene, ['A1', 'B1'], ['A', 'B', 'C']);
    expect(proved(result)).toBeCloseTo(0, 9);
    expect(
      result.ok && result.diagnostics?.kind === 'semantic-proof' && result.diagnostics.proof.applications.map((app) => app.rule),
    ).toContain('angle.line-plane-parallel');
    // A changed premise: the line leaves the parallel direction, and the zero must not survive.
    for (const line of [
      ['A1', 'C'],
      ['B1', 'A'],
      ['A1', 'B'],
    ] as const) {
      const expected = oracle(points, line, ['A', 'B', 'C']);
      expect(expected).toBeGreaterThan(1);
      const degrees = proved(solved(scene, line, ['A', 'B', 'C']));
      if (degrees !== null) expect(Math.abs(degrees - expected)).toBeLessThan(1e-5);
    }
  });

  it(
    'never proves an angle that differs from the coordinates, for any line and any section of the sampled figures',
    async () => {
      let proofs = 0;
      for (const frame of [PRISM3, PYRAMID4, BOX]) {
        const scene = templateScene(frame.template, frame.params),
          points = positions(scene),
          names = scene.points.filter((p) => p.role === 'vertex').map((p) => p.id);
        const planes: string[][] = [];
        for (let i = 0; i < names.length; i++)
          for (let j = i + 1; j < names.length; j++)
            for (let k = j + 1; k < names.length; k++) {
              const [a, b, c] = [names[i], names[j], names[k]].map((id) => points.get(id)!);
              if (norm(cross(minus(b, a), minus(c, a))) > 1e-9) planes.push([names[i], names[j], names[k]]);
            }
        const lines: string[][] = [];
        for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) lines.push([names[i], names[j]]);
        // Oblique planes are included: the constructions must refuse them or prove the true value.
        let counter = 0;
        for (const plane of planes)
          for (const line of lines) {
            counter++;
            if (!DEEP && counter % 29 !== 0) continue;
            await yieldSweep();
            const degrees = proved(solved(scene, line, plane));
            if (degrees === null) continue;
            proofs++;
            expect(Math.abs(degrees - oracle(points, line, plane)), `${frame.name} ${line.join('')} / ${plane.join('')}`).toBeLessThan(
              1e-5,
            );
          }
      }
      expect(proofs).toBeGreaterThan(0);
    },
    ANGLE_SWEEP_TIMEOUT,
  );
});
