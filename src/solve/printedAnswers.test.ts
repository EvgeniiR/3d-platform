/**
 * Two properties of the answers the platform prints, over configurations the task book
 * never asks: the methods agree with each other, and what each of them prints is the
 * number the figure actually has.
 *
 * The corpus tests ask the task book's own hundred-odd configurations, and a school method
 * is certified per configuration — its support is a domain, not a list, so a defect lives
 * in *which* figure and *which* pair of objects. Both properties below have caught real
 * wrong answers that every other test in this directory answered correctly: the
 * three-perpendiculars branch of `lineAngle` concluding `φ = 90°` for a cube's `AA₁` and
 * `AB₁` (45°), and a distance between two parallel side faces of a hexagonal prism measured
 * along the long diagonal `AD = 4` instead of the `2√3` between them.
 *
 * The two checks share one sweep, because they share every `solve` call it makes: the
 * agreement reads the answers against each other, and the arithmetic reads each of them
 * against plain float vector algebra written here, from the coordinates alone, without the
 * solvers. Neither can be replaced by the other. Two methods can agree and both be wrong —
 * that is what the arithmetic is for — and a method that refuses where another answers is
 * invisible to the arithmetic of the one that did answer.
 */
import { describe, expect, it } from 'vitest';
import { addPoint, resolveScene, sceneFromTemplate } from '../model/scene';
import { computeFigure, toSolvePoints } from '../model/figure';
import { resolveBodies } from '../model/bodies';
import { radToNumber } from '../math/rad';
import type { Scene } from '../model/types';
import { solve, type SolveInput } from './solvers';
import type { Pt, SolutionMethod, TaskKind } from './types';

const METHODS: SolutionMethod[] = ['coordinate', 'synthetic', 'volume'];

type Vec = [number, number, number];
const at = (point: Pt): Vec => [radToNumber(point.position.x), radToNumber(point.position.y), radToNumber(point.position.z)];
const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: Vec, b: Vec): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a: Vec): number => Math.sqrt(dot(a, a));
const degrees = (radians: number): number => (radians * 180) / Math.PI;

interface World { label: string; points: Pt[]; input: SolveInput }
interface Extra { name: string; a: string; b: string; m?: string; n?: string }

/**
 * A figure with auxiliary points of the kinds the solvers treat specially: a midpoint,
 * which the median-length formula is written for, and a point dividing a segment 1 : 2,
 * whose lengths come out as thirds — so a substitution somewhere in the chain is a
 * fraction, in whichever role that chain's own division happens to need one.
 */
function world(template: string, params: Record<string, string>, extras: Extra[]): World {
  const built = sceneFromTemplate(template, params);
  if (!built.ok) throw new Error(`${template}: ${built.error}`);
  let scene: Scene = built.scene;
  const idOf = (name: string): string => scene.points.find((point) => point.name === name)!.id;
  for (const extra of extras) {
    const def = extra.m !== undefined && extra.n !== undefined
      ? { kind: 'ratio' as const, a: idOf(extra.a), b: idOf(extra.b), m: extra.m, n: extra.n }
      : { kind: 'midpoint' as const, a: idOf(extra.a), b: idOf(extra.b) };
    scene = addPoint(scene, { name: extra.name, role: 'aux', def }).scene;
  }
  const resolved = resolveScene(scene);
  const figure = computeFigure(scene, resolved);
  const points = toSolvePoints(figure);
  return {
    label: `${template} ${JSON.stringify(params)}`,
    points,
    input: {
      scene,
      allPoints: points,
      faces: figure.faces.map((face) => face.positions),
      bodies: resolveBodies(scene, resolved).flatMap((body) => (body.geometry ? [{ id: body.id, label: body.kind, geometry: body.geometry }] : [])),
      slots: {},
    },
  };
}

/** Every template the school arguments support, at proportions that are not all alike. */
const WORLDS = (): World[] => [
  world('cube', { a: '4' }, [{ name: 'M', a: 'A', b: 'B' }, { name: 'N', a: 'C', b: 'C1' }, { name: 'T', a: 'A', b: 'C1', m: '1', n: '2' }]),
  world('box', { a: '3', b: '4', c: '12' }, [{ name: 'M', a: 'B', b: 'B1' }, { name: 'N', a: 'A', b: 'D' }]),
  world('prism', { n: '3', a: '6', h: '8', origin: 'vertex' }, [{ name: 'M', a: 'A', b: 'C' }, { name: 'T', a: 'C', b: 'C1', m: '1', n: '3' }]),
  world('prism', { n: '6', a: '2', h: '3', origin: 'vertex' }, [{ name: 'M', a: 'A', b: 'B' }]),
  world('pyramid', { n: '4', a: '6', h: '4', origin: 'center' }, [{ name: 'M', a: 'S', b: 'C' }, { name: 'O', a: 'A', b: 'C' }]),
  world('pyramid', { n: '3', a: '6', h: '6', origin: 'center' }, [{ name: 'M', a: 'A', b: 'B' }]),
  world('pyramid', { n: '6', a: '4', h: '3', origin: 'center' }, [{ name: 'O', a: 'A', b: 'D' }]),
  world('tetrahedron', { a: '6' }, [{ name: 'M', a: 'A', b: 'B' }, { name: 'N', a: 'C', b: 'D' }]),
  world('octahedron', { a: '4' }, [{ name: 'M', a: 'A', b: 'B' }]),
];

function combos<T>(list: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  const walk = (from: number, current: T[]): void => {
    if (current.length === size) { out.push([...current]); return; }
    for (let i = from; i < list.length; i += 1) walk(i + 1, [...current, list[i]]);
  };
  walk(0, []);
  return out;
}

/** Every configuration of every kind this world can be asked about, in full. */
function spaces(world: World): [TaskKind, Record<string, string[]>[]][] {
  const names = world.points.map((point) => point.name);
  const pairs = combos(names, 2);
  const triples = combos(names, 3);
  const lines = combos(pairs, 2);
  return [
    ['angle-lines', lines.map(([l1, l2]) => ({ l1, l2 }))],
    ['distance-skew-lines', lines.map(([l1, l2]) => ({ l1, l2 }))],
    ['angle-line-plane', pairs.flatMap((line) => triples.map((plane) => ({ line, plane })))],
    ['angle-planes', combos(triples, 2).map(([plane1, plane2]) => ({ plane1, plane2 }))],
    ['dihedral-edge', pairs.flatMap((edge) => names.flatMap((x) => names.filter((y) => y !== x).map((y) => ({ edge, p1: [x], p2: [y] }))))],
    ['distance-point-plane', names.flatMap((point) => triples.map((plane) => ({ point: [point], plane })))],
    ['distance-point-line', names.flatMap((point) => pairs.map((line) => ({ point: [point], line })))],
    ['triangle-area', triples.map((tri) => ({ tri }))],
    ['tetrahedron-volume', combos(names, 4).map((tetra) => ({ tetra }))],
    ['section', triples.map((plane) => ({ plane }))],
  ];
}

/**
 * How many configurations of one kind on one figure the sweep may run.
 *
 * It is a time budget, not a claim about the domain: the whole space of a hexagonal prism's
 * plane pairs is forty thousand configurations and this file has about a minute. What the
 * cap must not do is decide *which* region goes unasked. Truncating the list — `slice(0, n)`
 * over tuples in lexicographic order — keeps every configuration that starts at `A` and
 * drops everything past the middle of the alphabet, so a defect living in the far vertices
 * of a figure is structurally invisible. The sample below is spread over the whole space
 * instead, by a fixed seed, so raising the cap only ever adds configurations and a failure
 * always reproduces.
 *
 * The cap is where the sweep runs out of time, not where it runs out of findings: the same
 * grid was swept once by hand at a cap of 2000 — 106 154 solutions, 57 236 of the 163 436
 * configurations these nine figures hold — and reported the same three zeros. Raising it is
 * how to audit deeper after a change to the machinery; a minute of `npm test` buys the
 * number below.
 */
const CAP = 120;
const SEED = 20260917;

function spread<T>(list: readonly T[], cap: number): T[] {
  if (list.length <= cap) return [...list];
  const index = list.map((_, i) => i);
  let state = SEED >>> 0;
  const next = (): number => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
  for (let i = index.length - 1; i > 0; i -= 1) {
    const j = Math.floor(next() * (i + 1));
    [index[i], index[j]] = [index[j], index[i]];
  }
  return index.slice(0, cap).sort((a, b) => a - b).map((i) => list[i]);
}

/**
 * The value the answer should approximate, computed from the coordinates alone.
 *
 * Deliberately plain and deliberately float: this is the second opinion, so it shares no
 * code with the solvers — not their exact arithmetic, not their step machinery, not their
 * notion of which method applies. `section` has no single number to compare and is left to
 * the agreement check.
 */
function truth(kind: TaskKind, p: Record<string, Vec[]>): { value: number; unit: 'deg' | 'num' } | null {
  switch (kind) {
    case 'angle-lines': {
      const u = sub(p.l1[1], p.l1[0]), v = sub(p.l2[1], p.l2[0]);
      return { value: degrees(Math.acos(Math.min(1, Math.abs(dot(u, v)) / (len(u) * len(v))))), unit: 'deg' };
    }
    case 'angle-line-plane': {
      const u = sub(p.line[1], p.line[0]);
      const n = cross(sub(p.plane[1], p.plane[0]), sub(p.plane[2], p.plane[0]));
      return { value: degrees(Math.asin(Math.min(1, Math.abs(dot(u, n)) / (len(u) * len(n))))), unit: 'deg' };
    }
    case 'angle-planes': {
      const n1 = cross(sub(p.plane1[1], p.plane1[0]), sub(p.plane1[2], p.plane1[0]));
      const n2 = cross(sub(p.plane2[1], p.plane2[0]), sub(p.plane2[2], p.plane2[0]));
      return { value: degrees(Math.acos(Math.min(1, Math.abs(dot(n1, n2)) / (len(n1) * len(n2))))), unit: 'deg' };
    }
    case 'dihedral-edge': {
      const edge = sub(p.edge[1], p.edge[0]);
      const unit = edge.map((x) => x / len(edge)) as Vec;
      const arm = (x: Vec): Vec => {
        const w = sub(x, p.edge[0]);
        const along = dot(w, unit);
        return sub(w, unit.map((c) => c * along) as Vec);
      };
      const a = arm(p.p1[0]), b = arm(p.p2[0]);
      return { value: degrees(Math.acos(Math.max(-1, Math.min(1, dot(a, b) / (len(a) * len(b)))))), unit: 'deg' };
    }
    case 'distance-point-plane': {
      const n = cross(sub(p.plane[1], p.plane[0]), sub(p.plane[2], p.plane[0]));
      return { value: Math.abs(dot(sub(p.point[0], p.plane[0]), n)) / len(n), unit: 'num' };
    }
    case 'distance-point-line': {
      const u = sub(p.line[1], p.line[0]);
      return { value: len(cross(sub(p.point[0], p.line[0]), u)) / len(u), unit: 'num' };
    }
    case 'distance-skew-lines': {
      const u = sub(p.l1[1], p.l1[0]), v = sub(p.l2[1], p.l2[0]), w = sub(p.l2[0], p.l1[0]);
      const n = cross(u, v);
      return { value: len(n) < 1e-12 ? len(cross(w, u)) / len(u) : Math.abs(dot(w, n)) / len(n), unit: 'num' };
    }
    case 'triangle-area':
      return { value: len(cross(sub(p.tri[1], p.tri[0]), sub(p.tri[2], p.tri[0]))) / 2, unit: 'num' };
    case 'tetrahedron-volume': {
      const [a, b, c, d] = p.tetra;
      return { value: Math.abs(dot(sub(b, a), cross(sub(c, a), sub(d, a)))) / 6, unit: 'num' };
    }
    default:
      return null;
  }
}

/**
 * The number a printed answer claims, read the way a pupil reads it.
 *
 * The answer is checked as it is printed, not as it is computed, because that is where the
 * defects were: `Solution` carries only `answerTex`, and a correct value formatted into a
 * wrong line is exactly as wrong to the class. Four shapes reach the screen — degrees and
 * minutes, a decimal after `\approx` with the Russian comma, an exact fraction, a whole
 * number — and an answer this cannot read fails the sweep rather than slipping out of it.
 */
function readAnswer(tex: string): { value: number; unit: 'deg' | 'num' } | null {
  const approx = tex.split('\\approx')[1];
  const source = approx ?? tex;
  const withMinutes = source.match(/(-?\d+)\^\\circ\s*(\d+)\^\{?\\prime/);
  if (withMinutes) return { value: Number(withMinutes[1]) + Number(withMinutes[2]) / 60, unit: 'deg' };
  const whole = source.match(/(-?\d+(?:[.,]\d+)?)\s*\^\\circ/);
  if (whole) return { value: Number(whole[1].replace(',', '.')), unit: 'deg' };
  const decimal = source.match(/(-?\d+(?:[.,]\d+)?)/);
  if (decimal && approx) return { value: Number(decimal[1].replace(',', '.')), unit: 'num' };
  const fraction = tex.match(/=\s*\\dfrac\{(-?\d+)\}\{(\d+)\}\s*$/);
  if (fraction) return { value: Number(fraction[1]) / Number(fraction[2]), unit: 'num' };
  const integer = tex.match(/=\s*(-?\d+)\s*$/);
  return integer ? { value: Number(integer[1]), unit: 'num' } : null;
}

describe('the answers the platform prints, swept outside the task book', () => {
  const disagreements: string[] = [];
  const wrong: string[] = [];
  const unread: string[] = [];
  let compared = 0;
  let checked = 0;
  let solved = 0;

  for (const w of WORLDS()) {
    const positions = Object.fromEntries(w.points.map((point) => [point.name, at(point)]));
    for (const [kind, space] of spaces(w)) {
      for (const slots of spread(space, CAP)) {
        const chosen: Record<string, Pt[]> = {};
        for (const [key, list] of Object.entries(slots)) {
          chosen[key] = list.map((name) => {
            const point = w.points.find((candidate) => candidate.name === name);
            // A slot the grid cannot fill would make `solve` answer a different question
            // than the one this configuration names, and the sweep would never say so.
            if (!point) throw new Error(`${w.label}: no point named ${name}`);
            return point;
          });
        }
        const where = `${w.label} ${kind} ${JSON.stringify(slots)}`;
        const answers: [SolutionMethod, string][] = [];
        for (const method of METHODS) {
          let outcome: ReturnType<typeof solve>;
          // A solver may refuse a configuration — that is a certified answer of its own and
          // not this file's subject — but it may not throw on one.
          try {
            outcome = solve(kind, { ...w.input, slots: chosen, method, scale: null });
          } catch (error) {
            wrong.push(`${where} [${method}] THROWN ${error instanceof Error ? error.message : String(error)}`);
            continue;
          }
          if (!outcome.ok) continue;
          solved += 1;
          answers.push([method, outcome.solution.answerTex]);
        }

        if (answers.length >= 2) {
          compared += 1;
          if (answers.some(([, tex]) => tex !== answers[0][1])) {
            disagreements.push(`${where} -> ${answers.map(([method, tex]) => `${method}: ${tex}`).join(' | ')}`);
          }
        }

        const expected = truth(kind, Object.fromEntries(Object.entries(slots).map(([key, list]) => [key, list.map((name) => positions[name])])));
        if (!expected || !Number.isFinite(expected.value)) continue;
        for (const [method, tex] of answers) {
          const printed = readAnswer(tex);
          if (!printed) { unread.push(`${where} [${method}] ${tex}`); continue; }
          checked += 1;
          // The kind of quantity is part of the answer: a distance printed in degrees is
          // wrong even where the number happens to coincide with the right one.
          if (printed.unit !== expected.unit) {
            wrong.push(`${where} [${method}] printed ${tex} as ${printed.unit}, expected a ${expected.unit}`);
            continue;
          }
          // Degrees are printed to the minute and a decimal to four places, so the
          // tolerance is the printing's own rounding and nothing more.
          const tolerance = printed.unit === 'deg' ? 0.03 : Math.max(1e-3, Math.abs(expected.value) * 2e-4);
          if (Math.abs(printed.value - expected.value) > tolerance) {
            wrong.push(`${where} [${method}] printed ${tex}, expected ${expected.value.toFixed(5)}`);
          }
        }
      }
    }
  }

  it('answers one configuration the same way by every method that answers it at all', () => {
    expect(disagreements.slice(0, 10)).toEqual([]);
  });

  it('prints the number the figure actually has', () => {
    expect(wrong.slice(0, 10)).toEqual([]);
  });

  it('reached enough configurations, and read every answer it printed', () => {
    // Guards against a sweep that silently stopped sweeping: a grid that throws its cases
    // away, or an answer shape `readAnswer` cannot read and would otherwise skip. The
    // floors sit about a third below what the grid reaches today (17305 / 7365 / 16235),
    // so ordinary drift — a method certified for fewer configurations, a figure that
    // refuses one more — moves them without breaking the build, and a collapse does not.
    expect(unread.slice(0, 10)).toEqual([]);
    expect(solved).toBeGreaterThan(12000);
    expect(compared).toBeGreaterThan(5000);
    expect(checked).toBeGreaterThan(11000);
  });
}, 180000);

describe('reading a printed answer', () => {
  // The sweep is only as good as its reading, and every shape below stands in the corpus.
  it.each([
    ['\\varphi = \\operatorname{arccos}\\left(\\dfrac{1}{3}\\right) \\approx 70^\\circ32^{\\prime}', 70 + 32 / 60],
    ['\\varphi = 90^\\circ', 90],
    ['\\varphi = 45^\\circ', 45],
    ['d = 2\\sqrt{6} \\approx 4,899', 4.899],
    ['d = \\dfrac{24}{5} \\approx 4,8', 4.8],
    ['S = \\dfrac{27}{2}', 13.5],
    ['V = 24', 24],
  ])('reads %s', (tex, value) => {
    expect(readAnswer(tex)?.value).toBeCloseTo(value, 4);
  });

  it('refuses an answer it cannot read, instead of reporting half of it', () => {
    // `20π` is not twenty, and a reader that returned twenty would quietly report a wrong
    // number as a right one. Refusing lands the answer in `unread`, which fails the sweep:
    // the day a round body joins the grid, this asks to be taught about π rather than
    // letting those answers slip through unchecked.
    expect(readAnswer('S = 20\\pi')).toBeNull();
    expect(readAnswer('нет ответа')).toBeNull();
  });
});
