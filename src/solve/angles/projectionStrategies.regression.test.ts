/**
 * Line–plane angles of vertical sections, lateral faces and parallel lines: every proof the public path accepts is compared with an
 * independent floating-point angle taken from the resolved scene, never from the proof itself.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { radToNumber } from '../../math/rad';
import { resolveScene } from '../../model/resolveScene';
import type { Scene } from '../../model/types';
import { DEEP, localesFor } from '../../test/deep.testSupport';
import { templateScene } from '../../test/scenes';
import { yieldSweep } from '../../test/sweep';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { cross, dot, norm, type Vec } from '../bench/atlasOracle';
import { solve } from '../solvers';
import { NOTE_BUDGET } from '../types';

/** The default tier renders the first use in both languages and each later one in one, alternating (`localesFor`); `DEEP=1` renders both everywhere. */
let localeTurn = 0;

type Frame = { readonly name: string; readonly template: string; readonly params: Record<string, string> };
const PRISM3: Frame = { name: 'prism-3', template: 'prism', params: { n: '3', a: '3', h: '5' } };
const PRISM4: Frame = { name: 'prism-4', template: 'prism', params: { n: '4', a: '2', h: '3' } };
const PYRAMID4: Frame = { name: 'pyramid-4', template: 'pyramid', params: { n: '4', a: '3', h: '5' } };
const BOX: Frame = { name: 'box', template: 'box', params: { a: '3', b: '4', c: '5' } };
const CUBE: Frame = { name: 'cube', template: 'cube', params: { a: '3' } };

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

/** The vertical sections and faces of each figure, with the atlas rows that used to be refused. */
const ROWS: readonly { frame: Frame; line: readonly string[]; plane: readonly string[] }[] = [
  { frame: PRISM3, line: ['A', 'C'], plane: ['A', 'B', 'B1'] },
  { frame: PRISM3, line: ['A', 'C1'], plane: ['A', 'B', 'B1'] },
  { frame: PRISM3, line: ['A', 'B'], plane: ['A', 'C', 'C1'] },
  { frame: PRISM3, line: ['A', 'B1'], plane: ['A', 'C', 'C1'] },
  { frame: PRISM3, line: ['A1', 'B1'], plane: ['A', 'B', 'C'] },
  { frame: PRISM4, line: ['B', 'D'], plane: ['A', 'C', 'C1'] },
  { frame: PYRAMID4, line: ['A', 'B'], plane: ['A', 'C', 'S'] },
  { frame: PYRAMID4, line: ['B', 'S'], plane: ['A', 'C', 'S'] },
  { frame: PYRAMID4, line: ['B', 'D'], plane: ['A', 'C', 'S'] },
  { frame: PYRAMID4, line: ['A', 'C'], plane: ['A', 'B', 'S'] },
  { frame: PYRAMID4, line: ['A', 'D'], plane: ['A', 'B', 'S'] },
  { frame: PYRAMID4, line: ['C', 'S'], plane: ['A', 'B', 'S'] },
  { frame: BOX, line: ['B', 'D'], plane: ['A', 'C', 'C1'] },
  { frame: BOX, line: ['B', 'D1'], plane: ['A', 'C', 'C1'] },
  { frame: CUBE, line: ['B', 'D'], plane: ['A', 'C', 'C1'] },
  { frame: CUBE, line: ['B', 'D1'], plane: ['A', 'C', 'C1'] },
];
const row = (name: string, line: string, plane: string) =>
  ROWS.find((entry) => entry.frame.name === name && entry.line.join('') === line && entry.plane.join('') === plane)!;
/** A prism, a pyramid (section translation) and a box, each in both locales. */
const PICKED = [row('prism-3', 'AC1', 'ABB1'), row('pyramid-4', 'BS', 'ACS'), row('pyramid-4', 'AD', 'ABS'), row('box', 'BD1', 'ACC1')];
const SCALES: readonly ((params: Record<string, string>) => Record<string, string>)[] = [
  (params) => params,
  (params) => Object.fromEntries(Object.entries(params).map(([key, value]) => [key, key === 'n' ? value : `${value}/7`])),
  (params) => Object.fromEntries(Object.entries(params).map(([key, value]) => [key, key === 'n' ? value : `sqrt(2)*${value}`])),
];

describe('line–plane angle read from a constructed projection', () => {
  it('proves the vertex lines of vertical sections and lateral faces, in every order of the carriers', async () => {
    for (const [at, { frame, line, plane }] of ROWS.entries())
      for (const [scaleAt, scale] of SCALES.entries()) {
        // The default tier samples one combination in four of the dimension sets and rows; DEEP=1 runs every combination.
        if (!DEEP && (at + scaleAt) % 4 !== 0) continue;
        const scene = templateScene(frame.template, scale(frame.params));
        const points = positions(scene);
        const expected = oracle(points, line, plane);
        for (const [reversedLine, reversedPlane] of [
          [false, false],
          [true, true],
        ]) {
          const result = solved(scene, reversedLine ? [...line].reverse() : line, reversedPlane ? [...plane].reverse() : plane);
          const degrees = proved(result);
          expect(degrees, `${frame.name} ${line.join('')} / ${plane.join('')} scale ${scaleAt}`).not.toBeNull();
          expect(Math.abs(degrees! - expected)).toBeLessThan(1e-5);
          await yieldSweep();
        }
      }
  }, 600000);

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

  it('never proves an angle that differs from the coordinates, for any line and any section of the sampled figures', async () => {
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
          const degrees = proved(solved(scene, line, plane));
          if (degrees === null) continue;
          proofs++;
          expect(Math.abs(degrees - oracle(points, line, plane)), `${frame.name} ${line.join('')} / ${plane.join('')}`).toBeLessThan(1e-5);
          await yieldSweep();
        }
    }
    expect(proofs).toBeGreaterThan(0);
  }, 900000);

  it('states the projection and its angle in both locales within the note budget', () => {
    for (const locale of localesFor(localeTurn++))
      for (const { frame, line, plane } of PICKED) {
        setAppLocale(locale);
        const result = solved(templateScene(frame.template, frame.params), line, plane);
        expect(proved(result)).not.toBeNull();
        if (!result.ok) continue;
        const steps = result.solution.steps;
        expect(steps.length).toBeGreaterThan(0);
        for (const step of steps) {
          expect((step.note ?? '').length).toBeLessThanOrEqual(NOTE_BUDGET);
          if (locale === 'en') expect(`${step.title}${step.note ?? ''}`).not.toMatch(/[А-Яа-я]/);
        }
        expect(result.solution.cues.some((cue) => cue.kind === 'angle')).toBe(true);
      }
  });
});
