/** School equalities require source premises even when exact positions coincide. */
import { expect, it } from 'vitest';
import { addPoint } from '../model/sceneObjects';
import { resolveScene } from '../model/resolveScene';
import type { PointDef, Scene } from '../model/types';
import { radEq, radFromInt, radMulRat } from '../math/rad';
import { rat } from '../math/rational';
import { vDot, vLenSq, vSub } from '../math/vec3';
import { SchoolProof } from './schoolProof';
import { solve } from './solvers';
import type { Solution, TaskKind, SolveInput } from './types';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { templateScene } from '../test/scenes';
function make(id: string, params: Record<string, string>): Scene {
  return templateScene(id, params);
}
function input(scene: Scene, slots: Record<string, string[]>): SolveInput {
  expect(resolveScene(scene).errors).toEqual([]);
  return assembleSolveInput({ scene, slots });
}
function result(kind: TaskKind, data: SolveInput): Solution {
  const r = solve(kind, { ...data, method: 'synthetic' });
  expect(r.ok, r.ok ? '' : r.error).toBe(true);
  if (!r.ok) throw Error(r.error);
  return r.solution;
}
function add(scene: Scene, name: string, def: PointDef): Scene {
  return addPoint(scene, { name, role: 'aux', def }).scene;
}
const permutations = <T>(xs: T[]): T[][] =>
  xs.length ? xs.flatMap((x, i) => permutations(xs.filter((_, j) => i !== j)).map((t) => [x, ...t])) : [[]];

it('never upgrades free coincident coordinates through midpoint, ratio or reflection wrappers', () => {
  for (const n of ['4', '6', '8', '12'])
    for (const reversed of [false, true])
      for (const kind of ['midpoint', 'ratio', 'reflect-point'] as const) {
        let scene = make('pyramid', { n, a: '6', h: '4', origin: 'center' });
        const base = scene.points.filter((p) => p.role === 'vertex' && p.id !== 'S').map((p) => p.id);
        scene = add(scene, 'O', { kind: 'face-center', refs: base, definition: 'regular-polygon-symmetry' });
        scene = add(scene, 'U', { ...scene.points.find((p) => p.id === 'A')!.def });
        const def: PointDef =
          kind === 'midpoint'
            ? { kind, a: 'A', b: 'U' }
            : kind === 'ratio'
              ? { kind, a: 'A', b: 'U', m: '1', n: '2' }
              : { kind, point: 'A', center: 'U' };
        scene = add(scene, 'W', def);
        scene = add(scene, 'X', { kind: 'midpoint', a: 'A', b: 'W' });
        if (reversed) scene = { ...scene, points: [...scene.points].reverse() };
        const data = input(scene, { plane: ['S', 'O', 'X'] });
        expect(solve('section', data).ok).toBe(true);
        expect(solve('section', { ...data, method: 'synthetic' }).ok).toBe(false);
      }
});

it('emits every semantic endpoint equality before a collapsed dependent construction in all storage orders', () => {
  for (const n of ['4', '8', '12'])
    for (const t of ['0', '1'])
      for (const reversed of [false, true]) {
        let scene = make('pyramid', { n, a: '6', h: '4', origin: 'center' });
        const base = scene.points.filter((p) => p.role === 'vertex' && p.id !== 'S').map((p) => p.id);
        scene = add(scene, 'O', { kind: 'face-center', refs: base, definition: 'regular-polygon-symmetry' });
        scene = add(scene, 'U', { kind: 'on-line', a: t === '0' ? 'A' : 'B', b: t === '0' ? 'B' : 'A', t });
        scene = add(scene, 'W', { kind: 'midpoint', a: 'A', b: 'U' });
        scene = add(scene, 'X', { kind: 'ratio', a: 'U', b: 'W', m: '2', n: '1' });
        scene = add(scene, 'Y', { kind: 'reflect-point', point: 'X', center: 'W' });
        if (reversed) scene = { ...scene, points: [...scene.points].reverse() };
        for (const plane of permutations(['S', 'O', 'Y'])) {
          const answer = result('section', input(scene, { plane }));
          const lines = answer.steps.flatMap((s) => s.lines);
          const indices = ['U=A', 'W=A', 'X=A', 'Y=A'].map((line) => lines.indexOf(line));
          expect(indices.every((i) => i >= 0)).toBe(true);
          expect(indices).toEqual([...indices].sort((a, b) => a - b));
        }
      }
});

it('does not install equality certificates from accidental positions in any template', () => {
  for (const [id, params] of [
    ['cube', { a: '4' }],
    ['box', { a: '2', b: '3', c: '4' }],
    ['prism', { n: '6', a: '3', h: '4' }],
    ['pyramid', { n: '8', a: '3', h: '4' }],
    ['tetrahedron', { a: '6' }],
    ['octahedron', { a: '4' }],
  ] as const) {
    let scene = make(id, params);
    const vertex = scene.points.find((p) => p.role === 'vertex')!;
    scene = add(scene, 'U', { ...vertex.def });
    scene = add(scene, 'W', { kind: 'midpoint', a: vertex.id, b: 'U' });
    const proof = new SchoolProof(scene, input(scene, {}).allPoints);
    expect(proof.aliasOf(proof.point('W'))).toBeUndefined();
    expect(proof.provedPoint(proof.point('W'))).toBe(false);
    expect(() => proof.length(proof.point('W'), proof.point(vertex.id))).toThrow();
  }
});

it('teaches the equilateral median as an altitude and bisector independently of line order and names', () => {
  for (const a of ['1/3', '6', '√2'])
    for (const reversed of [false, true])
      for (const swap of [false, true]) {
        let scene = make('tetrahedron', { a });
        scene = add(scene, 'M', { kind: 'midpoint', a: 'B', b: 'C' });
        if (reversed) scene = { ...scene, points: [...scene.points].reverse().map((p) => ({ ...p, name: `${p.name}2` })) };
        const line = reversed ? ['M', 'A'] : ['A', 'M'],
          line2 = reversed ? ['B', 'A'] : ['A', 'B'];
        const answer = result('angle-lines', input(scene, swap ? { l1: line2, l2: line } : { l1: line, l2: line2 }));
        expect(answer.answerTex).toBe('\\varphi = 30^\\circ');
        // The equal sides are proved, and the median to the base is taken as the altitude; no cosine theorem is needed.
        const step = answer.steps.find((s) => s.note?.includes('Медиана к основанию равнобедренного треугольника является высотой'))!;
        expect(step.note).toContain('Равенство боковых сторон доказано');
        expect(step.lines.join(' ')).toContain('\\perp');
        expect(answer.steps.some((s) => s.title.startsWith('Теорема косинусов'))).toBe(false);
      }
});

it('constructs the tetrahedron base centre and proves its perpendicular height for every face and scale', () => {
  for (const a of ['1/3', '6', '√2'])
    for (const apex of ['A', 'B', 'C', 'D'])
      for (const base of permutations(['A', 'B', 'C', 'D'].filter((p) => p !== apex))) {
        const scene = make('tetrahedron', { a }),
          data = input(scene, { point: [apex], plane: base }),
          answer = result('distance-point-plane', data);
        const coordinate = solve('distance-point-plane', data);
        expect(coordinate.ok).toBe(true);
        if (coordinate.ok) expect(answer.answerTex).toBe(coordinate.solution.answerTex);
        // The centre of the base is built first and carries the perpendicular height; the last step takes the radius
        // along the median, then the height by the Pythagorean theorem.
        const centre = answer.steps.findIndex((s) =>
            s.lines.some((line) => /^\\dfrac\{\\overline\{[A-D]O\}\}\{\\overline\{[A-D]H\}\}=\\dfrac\{2\}\{3\}$/.test(line)),
          ),
          perpendicular = answer.steps.findIndex((s) => s.lines.some((line) => /^[A-D]O\\perp \([A-D]{3}\)$/.test(line))),
          height = answer.steps.length - 1,
          lines = answer.steps[height].lines,
          radius = lines.findIndex((line) => /^O[A-D]\^\{2\}=\\dfrac49/.test(line)),
          pythagoras = lines.findIndex((line) => /^O[A-D]\^\{2\}=[A-D]{2}\^\{2\}-O[A-D]\^\{2\}$/.test(line));
        expect(centre).toBeGreaterThanOrEqual(0);
        expect(perpendicular).toBeGreaterThanOrEqual(centre);
        expect(height).toBeGreaterThan(perpendicular);
        expect(radius).toBeGreaterThanOrEqual(0);
        expect(pythagoras).toBeGreaterThan(radius);
        const cue = answer.steps[height].cues.find((c) => c.kind === 'segment' && c.color === 'result');
        expect(cue?.kind).toBe('segment');
        if (cue?.kind !== 'segment') throw Error('Missing altitude');
        const direction = vSub(cue.to, cue.from),
          vertices = data.slots.plane;
        expect(radEq(vDot(direction, vSub(vertices[1].position, vertices[0].position)), radFromInt(0))).toBe(true);
        expect(radEq(vDot(direction, vSub(vertices[2].position, vertices[0].position)), radFromInt(0))).toBe(true);
        const edgeSq = vLenSq(vSub(vertices[1].position, vertices[0].position));
        expect(radEq(vLenSq(direction), radMulRat(edgeSq, rat(2n, 3n)))).toBe(true);
      }
});

// M is a point the statement defines, so no step restates «M — середина BC» (the statement has it); the aliases that use its name still come in order.
it('states the aliases of a given endpoint in order, without restating its definition', () => {
  let scene = make('tetrahedron', { a: '6' });
  scene = add(scene, 'M', { kind: 'midpoint', a: 'B', b: 'C' });
  scene = add(scene, 'U', { kind: 'on-line', a: 'M', b: 'A', t: '0' });
  scene = add(scene, 'W', { kind: 'midpoint', a: 'U', b: 'M' });
  const answer = result('angle-lines', input(scene, { l1: ['A', 'W'], l2: ['A', 'B'] })),
    steps = answer.steps;
  const construction = steps.findIndex((s) => s.note?.includes('M — середина BC')),
    first = steps.findIndex((s) => s.lines.includes('U=M')),
    second = steps.findIndex((s) => s.lines.includes('W=M'));
  expect(construction).toBe(-1);
  expect(first).toBeGreaterThanOrEqual(0);
  expect(second).toBeGreaterThan(first);
});
