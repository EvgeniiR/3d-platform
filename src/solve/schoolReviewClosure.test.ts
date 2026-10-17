/** Independent domain, equivalence, teaching-strategy and drawing regressions. */
import { describe, expect, it } from 'vitest';
import katex from 'katex';
import { addPoint } from '../model/sceneObjects';
import { resolveScene } from '../model/resolveScene';
import type { PointDef, Scene } from '../model/types';
import { parseExact } from '../math/parse';
import { rat } from '../math/rational';
import { radAbs, radDiv, radEq, radFromInt, radIsZero, radMul, radMulRat, radSign, radSub, radToNumber } from '../math/rad';
import { lengthAnswer, radToTex, rootValue } from '../math/format';
import { vAdd, vDot, vEq, vLenSq, vScale, vSub } from '../math/vec3';
import { LIBRARY, loadLibraryTask } from '../tasks/library';
import { SchoolProof } from './schoolProof';
import { solve } from './solvers';
import type { Solution, TaskKind, SolveInput } from './types';
import { type SlotValue } from './types';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { templateScene } from '../test/scenes';

function make(id: string, params: Record<string, string>): Scene {
  return templateScene(id, params);
}
function input(scene: Scene, slots: Record<string, SlotValue>): SolveInput {
  expect(resolveScene(scene).errors).toEqual([]);
  return assembleSolveInput({ scene, slots });
}
function result(kind: TaskKind, data: SolveInput): Solution {
  const answer = solve(kind, { ...data, method: 'synthetic' });
  expect(answer.ok, answer.ok ? '' : answer.error).toBe(true);
  if (!answer.ok) throw Error(answer.error);
  return answer.solution;
}
function permutations<T>(items: T[]): T[][] {
  return items.length
    ? items.flatMap((item, index) => permutations(items.filter((_, i) => i !== index)).map((rest) => [item, ...rest]))
    : [[]];
}
const lines = (solution: Solution) => solution.steps.flatMap((step) => step.lines).join('\n');

describe('signed positions of feet on regular-base edges', () => {
  const locations = new Set<string>();
  it.each(['3', '4', '6', '8', '12'])(
    'keeps signed positions separate from nonnegative lengths for feet on every regular-base edge: n=%s',
    (n) => {
      for (const a of ['1/3', '3', '6'])
        for (const h of ['1', '4']) {
          const scene = make('prism', { n, a, h, origin: 'vertex' }),
            proof = new SchoolProof(scene, input(scene, {}).allPoints),
            base = proof.vertices.slice(0, Number(n));
          for (let i = 0; i < base.length; i++)
            for (const point of base)
              for (const reversed of [false, true]) {
                const endpoints = [base[i], base[(i + 1) % base.length]],
                  [first, second] = reversed ? endpoints.reverse() : endpoints;
                const foot = proof.footLine(point, first, second),
                  direction = vSub(second.position, first.position);
                const t = radDiv(vDot(vSub(foot.foot.position, first.position), direction), vLenSq(direction))!;
                const distanceRatio = Math.sqrt(
                  radToNumber(vLenSq(vSub(foot.foot.position, first.position))) / radToNumber(vLenSq(direction)),
                );
                expect(radToNumber(radAbs(t))).toBeCloseTo(distanceRatio, 10);
                if (radIsZero(foot.height.sq) || radIsZero(t) || radEq(t, radFromInt(1))) continue;
                const position = (foot.positionSteps ?? foot.steps).find((step) => step.title.startsWith('Основание перпендикуляра из'));
                if (!position) continue;
                const last = position.lines.at(-1)!;
                // A foot with a right angle is placed by the ratio of the right triangle, any other by the length of the projection; no step names the share `t`.
                const length = rootValue(vLenSq(vSub(foot.foot.position, first.position))).tex;
                expect(last.endsWith(`=${position.lines[0].startsWith('\\dfrac') ? radToTex(radAbs(t)) : length}`), last).toBe(true);
                expect(position.lines.join(' ')).not.toMatch(/\|t\||(^|[^A-Za-z\\])t=/);
                expect(last).not.toMatch(/=-(?:\\dfrac|\d)/);
                if (radSign(t) < 0) {
                  locations.add('before');
                  expect(position.note).toContain(`за ${first.name}`);
                } else if (radSign(radSub(t, radFromInt(1))) > 0) {
                  locations.add('after');
                  expect(position.note).toContain(`за ${second.name}`);
                } else {
                  locations.add('between');
                  expect(position.note).toContain('между');
                }
                for (const line of position.lines) expect(() => katex.renderToString(line, { throwOnError: true })).not.toThrow();
              }
        }
    },
  );
  it('shows a foot before, between and after the edge', () => {
    const interiorScene = make('prism', { n: '3', a: '6', h: '8', origin: 'vertex' }),
      interiorProof = new SchoolProof(interiorScene, input(interiorScene, {}).allPoints);
    const interior = interiorProof.footLine(interiorProof.point('A'), interiorProof.point('B'), interiorProof.point('C1'));
    const interiorPosition = interior.positionSteps!.find((step) => step.title.startsWith('Основание перпендикуляра из'))!;
    expect(interiorPosition.note).toContain('между');
    expect(interiorPosition.lines.join(' ')).not.toContain('|t|');
    locations.add('between');
    expect([...locations].sort()).toEqual(['after', 'before', 'between']);
  });
});

it('preserves selected axial planes through endpoint aliases, all argument orders and reordered storage', () => {
  for (const n of ['4', '6', '8', '12'])
    for (const origin of ['center', 'vertex']) {
      let scene = make('pyramid', { n, a: '6', h: '4', origin });
      const base = scene.points
        .filter((p) => p.role === 'vertex')
        .slice(0, Number(n))
        .map((p) => p.id);
      const center = addPoint(scene, {
        name: 'O',
        role: 'aux',
        def: { kind: 'face-center', refs: base, definition: 'regular-polygon-symmetry' },
      });
      scene = center.scene;
      const selected = ['S', center.id, 'A'],
        baseline = result('section', input(scene, { plane: selected }));
      for (const index of [0, 1, 2])
        for (const reversed of [false, true]) {
          const original = selected[index],
            other = original === 'B' ? 'C' : 'B';
          const def: PointDef = {
            kind: 'on-line',
            a: reversed ? other : original,
            b: reversed ? original : other,
            t: reversed ? '1' : '0',
          };
          const added = addPoint(scene, { name: 'U', role: 'aux', def });
          const aliased = selected.map((id, i) => (i === index ? added.id : id));
          for (const plane of permutations(aliased)) {
            const actual = result('section', input({ ...added.scene, points: [...added.scene.points].reverse() }, { plane }));
            expect(actual.answerTex).toBe(baseline.answerTex);
            expect(actual.steps.some((step) => step.title === 'Совпадающие точки')).toBe(true);
            expect(actual.steps.some((step) => step.title === 'Осевое сечение пирамиды')).toBe(true);
          }
        }
    }
});

it('uses incidence and parallel bases for every external hexagonal-base foot without computing its position', () => {
  for (const a of ['1/3', '1', '3', '6'])
    for (const h of ['1', '4', '√2'])
      for (const origin of ['center', 'vertex'])
        for (const reverse of [false, true]) {
          const scene = make('prism', { n: '6', a, h, origin }),
            added = addPoint(scene, {
              name: 'X',
              role: 'aux',
              def: { kind: 'foot-line', point: 'F', a: reverse ? 'B' : 'A', b: reverse ? 'A' : 'B' },
            });
          const data = input(added.scene, { point: [added.id], plane: reverse ? ['C1', 'B1', 'A1'] : ['A1', 'B1', 'C1'] }),
            actual = result('distance-point-plane', data);
          expect(actual.answerTex).toBe(`d = ${lengthAnswer(rootValue(radMul(parseExact(h), parseExact(h))))}`);
          // The title names its own objects now — «X в плоскости A₁B₁C₁ по построению».
          expect(actual.steps.some((step) => step.title.endsWith('по построению'))).toBe(true);
          expect(actual.steps.some((step) => step.title === 'Расстояние между параллельными плоскостями')).toBe(true);
          expect(
            actual.steps.some((step) => step.title.startsWith('Основание перпендикуляра из') || step.title.includes('по формуле Герона')),
          ).toBe(false);
          expect(actual.steps.length).toBeLessThanOrEqual(6);
        }
});

it('compares triangular-prism and tetrahedron volumes using the common base for every vertex and order', () => {
  for (const a of ['1/3', '6'])
    for (const h of ['1', '8'])
      for (const topBase of [false, true]) {
        const scene = make('prism', { n: '3', a, h, origin: 'vertex' }),
          base = topBase ? ['A1', 'B1', 'C1'] : ['A', 'B', 'C'];
        for (const apex of topBase ? ['A', 'B', 'C'] : ['A1', 'B1', 'C1'])
          for (const tetra of permutations([...base, apex])) {
            const actual = result('tetrahedron-volume', input(scene, { tetra }));
            const sideSq = radMul(parseExact(a), parseExact(a)),
              heightSq = radMul(parseExact(h), parseExact(h)),
              expected = radMulRat(radMul(radMul(sideSq, sideSq), heightSq), rat(1n, 48n));
            const coordinate = solve('tetrahedron-volume', input(scene, { tetra }));
            expect(coordinate.ok).toBe(true);
            if (coordinate.ok) expect(actual.answerTex).toBe(coordinate.solution.answerTex);
            expect(actual.answerTex).toBe(`V = ${lengthAnswer(rootValue(expected))}`);
            expect(actual.steps.some((step) => step.title === 'Призма и пирамида с общим основанием')).toBe(true);
            expect(actual.steps.some((step) => step.title.includes('по формуле Герона'))).toBe(false);
            expect(lines(actual)).toContain('V=\\dfrac13V_0');
            expect(lines(actual)).not.toMatch(/([A-Z](?:_\{\d+\})?[A-Z](?:_\{\d+\})?)\\parallel\s*\1(?:,|$)/);
          }
      }
});

it('makes the remaining published elementary teaching arguments explicit', () => {
  for (const [id, title] of [
    ['school-octahedron-axial-triangle', 'Площадь прямоугольного треугольника SAS₁'],
    ['school-octahedron-quarter-volume', 'Разбиение октаэдра'],
    ['school-prism3-tetrahedron-third', 'Призма и пирамида с общим основанием'],
  ]) {
    const task = LIBRARY.find((task) => task.id === id)!,
      loaded = loadLibraryTask(task);
    if (!loaded.ok) throw Error(loaded.error);
    const actual = result(task.kind, input(loaded.loaded.scene, loaded.loaded.slots));
    expect(actual.steps.some((step) => step.title === title)).toBe(true);
    expect(actual.steps.some((step) => step.title.includes('по формуле Герона'))).toBe(false);
    if (id === 'school-octahedron-quarter-volume') {
      const conclusion = actual.steps.find((step) => step.title === 'Объём через основание фигуры')!;
      expect(conclusion.note).toContain('центрального квадратного сечения');
      expect(conclusion.note).not.toContain('плоскости грани');
    }
  }
});

it('takes the right angles of a regular octahedron from its squares, not from the converse Pythagorean theorem', () => {
  for (const id of ['school-octahedron-quarter-volume', 'school-octahedron-axial-triangle', 'school-octahedron-equatorial-section']) {
    const task = LIBRARY.find((task) => task.id === id)!,
      loaded = loadLibraryTask(task);
    if (!loaded.ok) throw Error(loaded.error);
    const actual = result(task.kind, input(loaded.loaded.scene, loaded.loaded.slots));
    expect(
      actual.steps.map((step) => step.title),
      id,
    ).not.toContain('Обратная теорема Пифагора');
    expect(
      actual.steps.some((step) => / — квадрат: вершины правильного октаэдра/.test(step.note ?? '')),
      id,
    ).toBe(true);
  }
});
it('draws the foot of the perpendicular and the segment AH in the step that computes AH', () => {
  const task = LIBRARY.find((task) => task.id === 'school-prism3-point-face-diagonal')!,
    loaded = loadLibraryTask(task);
  if (!loaded.ok) throw Error(loaded.error);
  const data = input(loaded.loaded.scene, loaded.loaded.slots),
    actual = result(task.kind, data),
    points = data.allPoints!;
  const at = (id: string) => points.find((p) => p.id === id)!.position;
  // The foot H of the perpendicular from A on the line BC₁, by the projection of A on it.
  const direction = vSub(at('C1'), at('B')),
    along = radDiv(vDot(vSub(at('A'), at('B')), direction), vLenSq(direction))!,
    foot = vAdd(at('B'), vScale(direction, along));
  const step = actual.steps.find((step) => step.lines.some((line) => /^AH=/.test(line)))!;
  expect(step, actual.steps.map((step) => step.title).join(' | ')).toBeDefined();
  expect(step.cues.some((cue) => cue.kind === 'point' && vEq(cue.at, foot) && cue.label === 'H')).toBe(true);
  expect(
    step.cues.some(
      (cue) => cue.kind === 'segment' && ((vEq(cue.from, at('A')) && vEq(cue.to, foot)) || (vEq(cue.to, at('A')) && vEq(cue.from, foot))),
    ),
  ).toBe(true);
});

describe('octahedral decomposition is independent of its chosen polar axis', () => {
  it('uses a simple square base in every nonzero native tetrahedron', () => {
    const scene = make('octahedron', { a: '4' }),
      ids = scene.points.filter((p) => p.role === 'vertex').map((p) => p.id);
    for (let a = 0; a < ids.length; a++)
      for (let b = a + 1; b < ids.length; b++)
        for (let c = b + 1; c < ids.length; c++)
          for (let d = c + 1; d < ids.length; d++) {
            const tetra = [ids[a], ids[b], ids[c], ids[d]],
              coordinate = solve('tetrahedron-volume', input(scene, { tetra }));
            if (!coordinate.ok || coordinate.solution.answerTex === 'V = 0') continue;
            for (const order of [tetra, [...tetra].reverse()]) {
              const actual = result('tetrahedron-volume', input(scene, { tetra: order }));
              expect(actual.answerTex).toBe(coordinate.solution.answerTex);
              expect(actual.steps.some((step) => step.title === 'Разбиение октаэдра')).toBe(true);
            }
          }
  });
});
