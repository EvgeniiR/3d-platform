/** Metamorphic properties and independently computed angle/area certificates. */
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { describe, expect, it } from 'vitest';
import { addPoint } from '../model/sceneObjects';
import { resolveScene } from '../model/resolveScene';
import type { PointDef, Scene } from '../model/types';
import { radSign, radToNumber, type Rad } from '../math/rad';
import { vCentroid, vCross, vDot, vEq, vLenSq, vSub } from '../math/vec3';
import { LIBRARY, loadLibraryTask } from '../tasks/library';
import { solve } from './solvers';
import type { Solution, SolutionMethod, TaskKind, SolveInput } from './types';
import { SchoolProof } from './schoolProof';
import { parseExact } from '../math/parse';
import katex from 'katex';
import { plainName } from '../math/format';
import { normalizedAnswer } from './constructedLetters.testSupport';
import { type SlotValue } from './types';
import { sampledPerGroup } from '../test/tier';
import { templateScene } from '../test/scenes';

/** A section's answer names its sides from the corner the traversal starts at, and that corner follows the point storage order; the kind itself is what must not move. */
const answerOf = (kind: string, s: { answerTex: string; answerText?: string }, own: ReadonlySet<string>): string =>
  kind === 'section-kind' ? (s.answerText ?? '').split('— ').pop()! : normalizedAnswer(kind, s, own);
function make(id: string, params: Record<string, string>): Scene {
  return templateScene(id, params);
}
const data = (scene: Scene, slots: Record<string, SlotValue>, taskKind: TaskKind): SolveInput =>
  assembleSolveInput({ scene, slots, taskKind });
function get(kind: TaskKind, input: SolveInput, method: Exclude<SolutionMethod, 'coordinate'> = 'synthetic'): Solution {
  const r = solve(kind, { ...input, method });
  expect(r.ok, r.ok ? '' : r.error).toBe(true);
  if (!r.ok) throw Error(r.error);
  return r.solution;
}
/**
 * A section whose geometric solution is much longer than the coordinate-vector one is refused by length (`sectionLimit.test.ts`),
 * and an unused point that changes either solution's length can move a task across that limit; such an outcome is not an answer to compare.
 */
function getUnlessTooLong(kind: TaskKind, input: SolveInput, method: Exclude<SolutionMethod, 'coordinate'>): Solution | null {
  const r = solve(kind, { ...input, method });
  return !r.ok && r.error.includes('намного длиннее координатно-векторного') ? null : get(kind, input, method);
}
function expr(r: Rad): string {
  return r.terms.length ? r.terms.map((t) => `(${t.c.n}/${t.c.d})*√${t.r}`).join('+') : '0';
}
const rendered = (s: Solution) => s.steps.flatMap((s) => [...s.lines, s.note ?? '']).join('\n');

function additions(scene: Scene): PointDef[] {
  const native = scene.points.filter((p) => p.role === 'vertex'),
    n = scene.template?.id === 'prism' ? native.length / 2 : scene.template?.id === 'pyramid' ? native.length - 1 : 3;
  const base = native.slice(0, n).map((p) => p.id),
    resolved = resolveScene(scene),
    positions = base.map((id) => resolved.byId.get(id)!.position!);
  const center = vCentroid(positions);
  return [
    { kind: 'coords', x: expr(center.x), y: expr(center.y), z: expr(center.z) },
    { kind: 'coords', x: '0', y: '0', z: '0' },
    { kind: 'midpoint', a: base[0], b: base[1] },
    { kind: 'on-line', a: base[0], b: base[1], t: '0' },
    { kind: 'on-line', a: base[0], b: base[1], t: '-1/2' },
    { kind: 'foot-plane', point: native.at(-1)!.id, refs: base },
    { kind: 'foot-line', point: native.at(-1)!.id, a: base[0], b: base[1] },
    { kind: 'face-circumcenter', refs: base },
    { kind: 'face-incenter', refs: base },
  ];
}

describe('unused-object monotonicity', () => {
  const pairs = LIBRARY.flatMap((task) =>
    (task.methods ?? [])
      .filter((method): method is Exclude<SolutionMethod, 'coordinate'> => method !== 'coordinate')
      .map((method) => ({ task, method })),
  );
  // The fast tier keeps one library task of every kind and method.
  it.each(sampledPerGroup(pairs, ({ task, method }) => `${task.kind}/${method}`, 1).map(({ task, method }) => [task.id, method] as const))(
    'preserves every declared school answer after unrelated valid definitions and storage permutations: %s / %s',
    (id, methodName) => {
      const { task, method } = pairs.find((pair) => pair.task.id === id && pair.method === methodName)!;
      {
        const loaded = loadLibraryTask(task);
        if (!loaded.ok) throw Error(loaded.error);
        const scene = loaded.loaded.scene,
          own = new Set(scene.points.map((p) => plainName(p.name))),
          baseline = getUnlessTooLong(task.kind, data(scene, loaded.loaded.slots, task.kind), method);
        for (const def of additions(scene)) {
          const added = addPoint(scene, { name: 'UnusedQ', role: 'aux', def }).scene;
          if (resolveScene(added).errors.length) continue;
          for (const points of [added.points, [...added.points].reverse()]) {
            const actual = getUnlessTooLong(task.kind, data({ ...added, points }, loaded.loaded.slots, task.kind), method);
            if (!actual || !baseline) continue;
            expect(answerOf(task.kind, actual, own), `${task.id}/${def.kind}`).toBe(answerOf(task.kind, baseline, own));
            expect(actual.question).toBe(baseline.question);
          }
        }
      }
    },
  );
  it.each(['3', '4', '6', '8', '12'])('keeps height proofs and justified base-centre aliases for n=%s', (n) => {
    for (const origin of ['center', 'vertex'])
      for (const h of ['1/3', '4', '√2']) {
        const scene = make('pyramid', { n, a: '6', h, origin }),
          base = scene.points
            .filter((p) => p.role === 'vertex')
            .slice(0, Number(n))
            .map((p) => p.id);
        const baseline = get('distance-point-plane', data(scene, { point: ['S'], plane: base.slice(0, 3) }, 'distance-point-plane'));
        for (const def of [
          { kind: 'foot-plane', point: 'S', refs: base },
          { kind: 'face-incenter', refs: base },
          { kind: 'face-circumcenter', refs: base },
          { kind: 'face-center', refs: base, definition: Number(n) === 3 ? 'triangle-medians' : 'regular-polygon-symmetry' },
        ] as PointDef[]) {
          const added = addPoint(scene, { name: 'Q', role: 'aux', def });
          expect(resolveScene(added.scene).errors).toEqual([]);
          expect(
            get('distance-point-plane', data(added.scene, { point: ['S'], plane: base.slice(0, 3) }, 'distance-point-plane')).answerTex,
          ).toBe(baseline.answerTex);
          const selected = data(added.scene, { point: [added.id], plane: ['S', base[0], base[1]] }, 'distance-point-plane');
          const actual = get('distance-point-plane', selected),
            coordinate = solve('distance-point-plane', selected);
          expect(coordinate.ok).toBe(true);
          if (coordinate.ok) expect(actual.answerTex).toBe(coordinate.solution.answerTex);
        }
      }
  });
});

describe('geometric angles and explicit positional premises', () => {
  it('draws the actual acute plane angle for all box sizes, plane orders and orientations', () => {
    for (const a of ['1', '3', '7'])
      for (const b of ['2', '4'])
        for (const c of ['1', '5', '12'])
          for (const swap of [false, true])
            for (const reverse of [false, true]) {
              const scene = make('box', { a, b, c }),
                p = ['A', 'B', 'C'],
                q = reverse ? ['C1', 'D', 'B'] : ['B', 'D', 'C1'];
              const result = get('angle-planes', data(scene, { plane1: swap ? q : p, plane2: swap ? p : q }, 'angle-planes'));
              for (const cue of result.cues.filter((c) => c.kind === 'angle')) {
                const u = vSub(cue.toward1, cue.at),
                  v = vSub(cue.toward2, cue.at);
                expect(radSign(vDot(u, v))).toBeGreaterThanOrEqual(0);
                const cosine = radToNumber(vDot(u, v)) / Math.sqrt(radToNumber(vLenSq(u)) * radToNumber(vLenSq(v)));
                const expected =
                  (Number(a) * Number(b)) /
                  Math.sqrt((Number(a) * Number(b)) ** 2 + (Number(a) * Number(c)) ** 2 + (Number(b) * Number(c)) ** 2);
                expect(cosine).toBeCloseTo(expected, 10);
              }
              expect(result.cues.some((c) => c.kind === 'angle')).toBe(true);
            }
  });
  it('retains the genuinely obtuse oriented octahedral dihedral', () => {
    const task = LIBRARY.find((t) => t.id === 'school-octahedron-obtuse-dihedral')!;
    const loaded = loadLibraryTask(task);
    if (!loaded.ok) throw Error(loaded.error);
    const result = get(task.kind, data(loaded.loaded.scene, loaded.loaded.slots, task.kind));
    const cue = result.cues.find((c) => c.kind === 'angle');
    expect(cue?.kind).toBe('angle');
    if (cue?.kind !== 'angle') return;
    expect(radSign(vDot(vSub(cue.toward1, cue.at), vSub(cue.toward2, cue.at)))).toBe(-1);
    expect(rendered(result)).not.toContain('180^\\circ-\\theta');
  });
  it('carries the independent 8/17 altitude-position identity when two feet are reused', () => {
    let scene = make('pyramid', { n: '4', a: '6', h: '4', origin: 'center' });
    scene = addPoint(scene, { name: 'O', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'C' } }).scene;
    const input = data(scene, {}, 'segment-length'),
      proof = new SchoolProof(scene, input.allPoints),
      first = proof.footLine(proof.point('B'), proof.point('S'), proof.point('A')),
      second = proof.footLine(proof.point('O'), proof.point('S'), proof.point('A'));
    expect(vEq(first.foot.position, second.foot.position)).toBe(true);
    expect(second.positionSteps?.flatMap((s) => s.lines).join(' ')).toContain('\\dfrac{OS^2}{SA^2}');
    expect(second.positionSteps?.flatMap((s) => s.lines).join(' ')).toContain('\\dfrac{8}{17}');
  });
});

describe('elementary strategies and valid theorem domains', () => {
  it.each([
    ['school-prism6-three-perpendiculars', 'Теорема о трёх перпендикулярах'],
    ['school-pyramid4-diagonal-triangle', 'Площадь через высоту пирамиды'],
    ['school-pyramid6-parallel-section', 'Шесть равносторонних треугольников'],
  ])('teaches the actual advertised objective for %s', (id, title) => {
    const task = LIBRARY.find((t) => t.id === id)!,
      loaded = loadLibraryTask(task);
    if (!loaded.ok) throw Error(loaded.error);
    const result = get(task.kind, data(loaded.loaded.scene, loaded.loaded.slots, task.kind));
    expect(result.steps.map((s) => s.title)).toContain(title);
    if (id.includes('pyramid')) expect(result.steps.some((s) => s.title.includes('по формуле Герона'))).toBe(false);
  });
  it('proves the vertex-to-base-line perpendicular of school-box-vertex-base-line by a named theorem in two steps', () => {
    const task = LIBRARY.find((t) => t.id === 'school-box-vertex-base-line')!,
      loaded = loadLibraryTask(task);
    if (!loaded.ok) throw Error(loaded.error);
    const result = get(task.kind, data(loaded.loaded.scene, loaded.loaded.slots, task.kind));
    // A step prints the perpendicular, and a note names the theorem that proves it: the criterion of a line perpendicular
    // to a plane (BC is perpendicular to the plane of the face and the line in it) or the three perpendiculars.
    expect(result.steps.some((step) => step.lines.some((line) => /^(?:A_\{1\}B|BA_\{1\})\\perp BC$/.test(line)))).toBe(true);
    const criterion = /BC ⟂ \([^)]+\), (?:A₁B|BA₁) ⊂ \([^)]+\) ⇒ BC ⟂ (?:A₁B|BA₁)\./;
    const threePerpendiculars = /по теореме о трёх перпендикулярах/;
    expect(result.steps.some((step) => criterion.test(step.note ?? '') || threePerpendiculars.test(step.note ?? ''))).toBe(true);
    expect(result.steps.length).toBeLessThanOrEqual(2);
  });
  it('computes the distance of school-prism3-point-face-diagonal through the foot of the perpendicular in at most four steps', () => {
    const task = LIBRARY.find((t) => t.id === 'school-prism3-point-face-diagonal')!,
      loaded = loadLibraryTask(task);
    if (!loaded.ok) throw Error(loaded.error);
    const result = get(task.kind, data(loaded.loaded.scene, loaded.loaded.slots, task.kind));
    expect(result.steps.length).toBeLessThanOrEqual(4);
    const at = result.steps.findIndex((step) => step.lines.some((line) => /^AH=/.test(line)));
    expect(at, result.steps.map((step) => step.title).join(' | ')).toBeGreaterThan(0);
    // The foot H is drawn before the step that measures AH from it, and the projection of the side is a line of that step.
    expect(result.steps.slice(0, at).some((step) => step.defines === 'H')).toBe(true);
    expect(result.steps[at].lines.some((line) => /BH=/.test(line))).toBe(true);
    expect(result.steps.flatMap((step) => step.lines).join(' ')).not.toMatch(/(?<![A-Za-z\\])t(?![A-Za-z])/);
  });
  it.each(['4', '6', '8', '12'])('uses the axis and central symmetry in midpoint sections of n=%s pyramids', (n) => {
    for (const a of ['2', '6'])
      for (const h of ['1/3', '4'])
        for (const orientation of [false, true]) {
          let scene = make('pyramid', { n, a, h, origin: orientation ? 'vertex' : 'center' });
          const base = scene.points
            .filter((p) => p.role === 'vertex')
            .slice(0, Number(n))
            .map((p) => p.id);
          const center = addPoint(scene, {
            name: 'O',
            role: 'aux',
            def: { kind: 'face-center', refs: base, definition: 'regular-polygon-symmetry' },
          });
          const edge = addPoint(center.scene, { name: 'P', role: 'aux', def: { kind: 'midpoint', a: base[0], b: base[1] } });
          scene = edge.scene;
          const plane = ['S', center.id, edge.id];
          const result = get('section', data(scene, { plane: orientation ? [...plane].reverse() : plane }, 'section'));
          const expected = (Number(a) * radToNumber(parseExact(h))) / (2 * Math.tan(Math.PI / Number(n)));
          const coordinate = solve('section', data(scene, { plane }, 'section'));
          expect(coordinate.ok).toBe(true);
          if (coordinate.ok) expect(result.answerTex).toBe(coordinate.solution.answerTex);
          const polygon = result.cues.find((c) => c.kind === 'polygon');
          expect(polygon?.kind).toBe('polygon');
          if (polygon?.kind === 'polygon') {
            const [p, q, r] = polygon.points;
            const area = Math.sqrt(radToNumber(vLenSq(vCross(vSub(q, p), vSub(r, p))))) / 2;
            expect(area).toBeCloseTo(expected, 9);
          }
          expect(result.steps.map((s) => s.title)).toContain('Осевое сечение пирамиды');
          expect(result.steps.map((s) => s.title)).toContain('Площадь через высоту пирамиды');
          expect(result.steps.some((s) => s.title.includes('по формуле Герона'))).toBe(false);
          expect(result.steps.length).toBeLessThanOrEqual(14);
          expect(rendered(result)).not.toMatch(/MP\\parallel MN|MN\\parallel MP|cos 180/);
        }
  });
  it('renders every emitted school formula and labels its constructed angle vertex', () => {
    for (const task of LIBRARY)
      for (const method of task.methods ?? []) {
        if (method === 'coordinate') continue;
        const loaded = loadLibraryTask(task);
        if (!loaded.ok) throw Error(loaded.error);
        const result = get(task.kind, data(loaded.loaded.scene, loaded.loaded.slots, task.kind), method);
        for (const line of [...result.steps.flatMap((s) => s.lines), result.answerTex])
          expect(() => katex.renderToString(line, { throwOnError: true, strict: 'ignore' }), `${task.id}: ${line}`).not.toThrow();
        for (const angle of result.cues.filter((c) => c.kind === 'angle')) {
          const atStored = data(loaded.loaded.scene, loaded.loaded.slots, task.kind).allPoints!.some((p) => vEq(p.position, angle.at));
          if (!atStored) expect(result.cues.some((c) => c.kind === 'point' && vEq(c.at, angle.at) && Boolean(c.label))).toBe(true);
        }
      }
  });
  it('does not infer coplanarity from equal opposite sides of a spatial quadrilateral', () => {
    for (const id of ['school-prism6-long-diagonal-section', 'school-prism6-short-diagonal-section', 'school-box-diagonal-section']) {
      const task = LIBRARY.find((t) => t.id === id)!,
        loaded = loadLibraryTask(task);
      if (!loaded.ok) throw Error(loaded.error);
      const result = get(task.kind, data(loaded.loaded.scene, loaded.loaded.slots, task.kind));
      expect(result.steps.some((s) => /^\S+ ∥ \S+$/.test(s.title))).toBe(true);
      expect(rendered(result)).not.toContain('cos 180');
      for (const step of result.steps.filter((s) => s.title.includes('Параллелограмм в плоскости')))
        expect(step.note).toContain('плоскости одного основания');
    }
  });
});
