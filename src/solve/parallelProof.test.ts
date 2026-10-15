/**
 * The school proofs of the parallelism and skewness claims (`parallelProof.ts`), swept.
 *
 * A school argument that looks complete and is not is the failure this file exists for (D-091):
 * every fact the engine asserts is read back and checked in the exact model here, independently
 * of the engine's own check; every proof is a sequence of steps the class can read — cues, a
 * bounded note, formulas without Cyrillic — ending in the criterion it applies; and where the
 * engine finds nothing, its refusal names the coordinate method. The coverage part pins the
 * configurations the textbook's criteria are taught on, so a narrowing of the rules shows up as
 * a failure rather than as a quieter refusal.
 */
import { describe, expect, it } from 'vitest';
import { radIsZero, radSign } from '../math/rad';
import { vCross, vDot, vEq, vIsZero, vSub, type V3 } from '../math/vec3';
import { computeFigure } from '../model/figure';
import { addPoint } from '../model/sceneObjects';
import { resolveScene } from '../model/resolveScene';
import type { Scene, ScenePoint } from '../model/types';
import { type ClaimKind } from './claims';
import { claimCases } from './claims.testSupport';
import { claimProof, type ParallelClaimKind, type ProofFact } from './parallelProof';
import { SchoolProof } from './schoolProof';
import { SchoolProofError } from './schoolProofError';
import { solve } from './solvers';
import { givenPlane } from './givenPlane';
import { NOTE_BUDGET, type Pt, type SolveInput } from './types';
import { FAST_TIER } from '../test/tier';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { templateScene } from '../test/scenes';

const KINDS: readonly ParallelClaimKind[] = [
  'prove-lines-parallel',
  'prove-line-plane-parallel',
  'prove-planes-parallel',
  'prove-lines-skew',
];
const CAP_PER_FIGURE = 150;
const TAIL = 'Выберите координатно-векторный метод.';
const CONCLUSION: Record<ParallelClaimKind, string> = {
  'prove-lines-parallel': 'lines-parallel-conclusion',
  'prove-line-plane-parallel': 'criterion-7',
  'prove-planes-parallel': 'criterion-9',
  'prove-lines-skew': 'skew-criterion',
};

// ─── the exact reading of a fact, written apart from the engine ───

const d = (p: Pt, q: Pt): V3 => vSub(q.position, p.position);
const offLine = (x: Pt, a: Pt, b: Pt): boolean => !vIsZero(vCross(d(a, x), d(a, b)));
const offPlane = (x: Pt, plane: readonly Pt[]): boolean => {
  const [p, q, r] = plane;
  const normal = vCross(d(p, q), d(p, r));
  if (vIsZero(normal)) throw new Error(`a plane of collinear points: ${plane.map((point) => point.name).join('')}`);
  return !radIsZero(vDot(d(p, x), normal));
};

function exactlyTrue(fact: ProofFact): boolean {
  switch (fact.kind) {
    case 'parallel':
      return vIsZero(vCross(d(fact.a, fact.b), d(fact.c, fact.d))) && offLine(fact.c, fact.a, fact.b);
    case 'translation':
      return vEq(d(fact.a, fact.b), d(fact.c, fact.d));
    case 'in-plane':
      return !offPlane(fact.point, fact.plane);
    case 'not-in-plane':
      return offPlane(fact.point, fact.plane);
    case 'on-line':
      return !offLine(fact.point, fact.a, fact.b);
    case 'not-on-line':
      return offLine(fact.point, fact.a, fact.b);
    case 'planes-parallel': {
      const [p, q, r] = fact.first;
      const normal = vCross(d(p, q), d(p, r));
      const [s, t, u] = fact.second;
      return vIsZero(vCross(normal, vCross(d(s, t), d(s, u)))) && offPlane(s, fact.first);
    }
    case 'chords-meet': {
      // Coplanar, not parallel, and each segment's ends on opposite sides (or on) the other's line.
      const normal = vCross(d(fact.a, fact.b), d(fact.c, fact.d));
      if (vIsZero(normal) || !radIsZero(vDot(d(fact.a, fact.c), normal))) return false;
      const side = (from: Pt, to: Pt, x: Pt): number => radSign(vDot(vCross(d(from, to), d(from, x)), normal));
      return (
        side(fact.a, fact.b, fact.c) * side(fact.a, fact.b, fact.d) <= 0 && side(fact.c, fact.d, fact.a) * side(fact.c, fact.d, fact.b) <= 0
      );
    }
  }
}

const describeFact = (fact: ProofFact): string =>
  JSON.stringify(fact, (key, value) => (key === 'position' ? undefined : typeof value === 'bigint' ? String(value) : value));

/** The school proof as `solveSchool` reaches it: the task's own points first, then every point of the scene. */
function schoolClaim(kind: ParallelClaimKind, input: SolveInput): ReturnType<typeof claimProof> | string {
  const required = new Set(
    Object.values(input.slots)
      .flat()
      .map((point) => point.id),
  );
  let message = '';
  for (const restricted of [true, false]) {
    try {
      return claimProof(kind, new SchoolProof(input.scene, input.allPoints, restricted ? required : undefined), input);
    } catch (error) {
      if (!(error instanceof SchoolProofError)) throw error;
      message = error.message;
    }
  }
  return message;
}

/** The true claims of a kind, at most `CAP_PER_FIGURE` of each figure, grouped by figure. */
function trueClaims(kind: ClaimKind): Map<string, ReturnType<typeof claimCases>> {
  const byFigure = new Map<string, ReturnType<typeof claimCases>>();
  const seen = new Map<string, number>();
  for (const c of claimCases(kind)) {
    if (!c.holds) continue;
    const figure = c.where.split(' {')[0];
    const list = byFigure.get(figure) ?? [];
    // The fast tier takes every fourth of the same first claims, so the mix of the sweep is kept.
    const index = seen.get(figure) ?? 0;
    seen.set(figure, index + 1);
    if (FAST_TIER && index % 4 !== 0) continue;
    if (index < CAP_PER_FIGURE) list.push(c);
    byFigure.set(figure, list);
  }
  return byFigure;
}

/*
 * The measured share of the swept true claims each kind proves, over the whole sweep — planes
 * given by parallelism included, which the school method refuses by design — with a floor a
 * third below it, so a narrowing of the rules fails here instead of refusing more quietly.
 */
const FLOOR: Record<ParallelClaimKind, number> = {
  // Measured 87.5 %, 74.9 %, 27.6 % and 77.0 %. Most true plane pairs of the sweep have a plane
  // given by parallelism; among the planes given by three points the share is far higher.
  'prove-lines-parallel': 0.58,
  'prove-line-plane-parallel': 0.49,
  'prove-planes-parallel': 0.18,
  'prove-lines-skew': 0.51,
};

describe('the school proofs of the claims, swept over five figures', () => {
  const proved = new Map<ParallelClaimKind, [number, number]>();
  // The same count over the claims whose planes are given by three points.
  const byPoints = new Map<ParallelClaimKind, [number, number]>();
  for (const kind of KINDS) {
    for (const [figure, cases] of trueClaims(kind)) {
      it(`${kind} on the ${figure}: every asserted fact holds exactly, every step reads, every refusal names the coordinate method`, () => {
        const unsound: string[] = [];
        let solved = 0;
        let solvedByPoints = 0;
        for (const { where, input } of cases) {
          const outcome = solve(kind, { ...input, method: 'synthetic' });
          if (!outcome.ok) {
            expect(outcome.error.endsWith(TAIL), `${where}: ${outcome.error}`).toBe(true);
            continue;
          }
          solved += 1;
          if (!where.includes('∥')) solvedByPoints += 1;
          const direct = schoolClaim(kind, input);
          if (typeof direct === 'string') throw new Error(`${where}: solved by solve() but refused directly: ${direct}`);
          const { solution } = outcome;
          expect(direct.solution.answerTex, where).toBe(solution.answerTex);
          for (const fact of direct.facts) if (!exactlyTrue(fact)) unsound.push(`${where}: ${describeFact(fact)}`);
          const coordinate = solve(kind, { ...input, method: 'coordinate' });
          expect(coordinate.ok, where).toBe(true);
          if (coordinate.ok) {
            expect(solution.answerText, where).toBe(coordinate.solution.answerText);
            expect(solution.question, where).toBe(coordinate.solution.question);
          }
          expect(solution.warnings, where).toEqual([]);
          expect(solution.answerTex, where).not.toMatch(/[\u0400-\u04FF]/);
          expect(solution.answerTex, where).not.toMatch(/\\vec|\\overrightarrow/);
          // A line of a base parallel to the other base ends in the criterion of the line in a parallel plane.
          expect([CONCLUSION[kind], ...(kind === 'prove-line-plane-parallel' ? ['criterion-9-line'] : [])], where).toContain(
            solution.steps.at(-1)?.id,
          );
          const ids = solution.steps.map((step) => step.id);
          expect(new Set(ids).size, where).toBe(ids.length);
          for (const step of solution.steps) {
            expect(step.cues.length, `${where}: ${step.title}`).toBeGreaterThan(0);
            expect((step.note ?? '').length, `${where}: ${step.title}`).toBeGreaterThan(0);
            expect((step.note ?? '').length, `${where}: ${step.title}`).toBeLessThanOrEqual(NOTE_BUDGET);
            expect(step.lines.length, `${where}: ${step.title}`).toBeGreaterThan(0);
            for (const line of step.lines) {
              expect(line, `${where}: ${step.title}`).not.toMatch(/[\u0400-\u04FF]/);
              expect(line, `${where}: ${step.title}`).not.toMatch(/\\vec|\\overrightarrow|\\begin\{vmatrix\}/);
            }
          }
        }
        expect(unsound).toEqual([]);
        const [before, total] = proved.get(kind) ?? [0, 0];
        proved.set(kind, [before + solved, total + cases.length]);
        const [pointedBefore, pointedTotal] = byPoints.get(kind) ?? [0, 0];
        byPoints.set(kind, [pointedBefore + solvedByPoints, pointedTotal + cases.filter((c) => !c.where.includes('∥')).length]);
      }, 120000);
    }
    it(`${kind}: proves at least its share of the swept true claims`, () => {
      const [solved, total] = proved.get(kind) ?? [0, 0];
      const [pointedSolved, pointedTotal] = byPoints.get(kind) ?? [0, 0];
      console.info(
        `${kind}: ${solved} of ${total} swept true claims proved (${((solved / total) * 100).toFixed(1)} %)${pointedTotal < total ? `; with planes given by three points ${pointedSolved} of ${pointedTotal}` : ''}`,
      );
      expect(solved / total).toBeGreaterThanOrEqual(FLOOR[kind]);
    });
  }
});

// ─── the configurations the criteria are taught on ───

type Def = ScenePoint['def'];
type Extra = { name: string; def: (id: (name: string) => string) => Def };
const mid =
  (a: string, b: string): Extra['def'] =>
  (id) => ({ kind: 'midpoint', a: id(a), b: id(b) });
const ratio =
  (a: string, b: string, m: string, n: string): Extra['def'] =>
  (id) => ({ kind: 'ratio', a: id(a), b: id(b), m, n });
const centre =
  (...refs: string[]): Extra['def'] =>
  (id) =>
    ({ kind: 'face-center', refs: refs.map(id) }) as Def;

function scene(template: string, params: Record<string, string>, extras: Extra[] = []): Scene {
  let current = templateScene(template, params);
  for (const extra of extras) {
    const id = (name: string): string => current.points.find((point) => point.name === name)!.id;
    current = addPoint(current, { name: extra.name, role: 'aux', def: extra.def(id) }).scene;
  }
  return current;
}

function input(current: Scene, fields: Record<string, string[]>): SolveInput {
  const id = (name: string): string => current.points.find((point) => point.name === name)!.id;
  const ids = Object.fromEntries(Object.entries(fields).map(([key, names]) => [key, names.map(id)]));
  return assembleSolveInput({ scene: current, slots: ids });
}

/** Solved by the school method, every fact exact; the solution and its facts. */
function proved(kind: ParallelClaimKind, fields: SolveInput) {
  const outcome = solve(kind, { ...fields, method: 'synthetic' });
  if (!outcome.ok) throw new Error(outcome.error);
  const direct = schoolClaim(kind, fields);
  if (typeof direct === 'string') throw new Error(direct);
  for (const fact of direct.facts) expect(exactlyTrue(fact), describeFact(fact)).toBe(true);
  return { solution: outcome.solution, facts: direct.facts };
}

const BOX = scene('box', { a: '4', b: '3', c: '5' });
const CUBE = scene('cube', { a: '4' });
const PRISM_KL = scene('prism', { n: '3', a: '6', h: '6' }, [
  { name: 'K', def: ratio('B', 'C', '1', '2') },
  { name: 'L', def: ratio('B1', 'C1', '1', '2') },
]);
const TETRA_KMN = scene('tetrahedron', { a: '6' }, [
  { name: 'K', def: ratio('C', 'D', '1', '2') },
  { name: 'M', def: mid('A', 'B') },
  { name: 'N', def: mid('B', 'K') },
]);
const TETRA_NM = scene('tetrahedron', { a: '6' }, [
  { name: 'N', def: mid('B', 'D') },
  { name: 'M', def: mid('B', 'C') },
]);
const PYRAMID_MN = scene('pyramid', { n: '4', a: '6', h: '6' }, [
  { name: 'M', def: mid('S', 'A') },
  { name: 'N', def: mid('S', 'B') },
]);
const PRISM_CENTRES = scene('prism', { n: '3', a: '6', h: '6' }, [
  { name: 'O1', def: centre('A', 'A1', 'B1', 'B') },
  { name: 'O2', def: centre('B', 'B1', 'C1', 'C') },
  { name: 'O3', def: centre('C', 'C1', 'A1', 'A') },
]);

describe('the task-book configurations of the criteria', () => {
  const titles = (solution: { steps: { title: string; lines: string[] }[] }): string =>
    solution.steps.map((step) => `${step.title}: ${step.lines.join(' ')}`).join('\n');

  it('§7: an edge of a box parallel to a face — through the parallel edge of that face', () => {
    const { solution } = proved('prove-line-plane-parallel', input(BOX, { line: ['A', 'A1'], plane: ['D', 'D1', 'C1'] }));
    expect(solution.answerText).toBe('Прямая AA₁ параллельна плоскости DD₁C₁');
    expect(solution.answerTex).toBe('AA_{1}\\parallel DD_{1},\\ DD_{1}\\subset(DD_{1}C_{1}),\\ A\\notin(DD_{1}C_{1})');
    expect(solution.steps.map((step) => step.title)).toContain('AA₁ ∥ DD₁');
    expect(solution.steps.at(-1)?.title).toBe('Признак параллельности прямой и плоскости');
  });

  it('§7: a segment of the upper base of a prism parallel to the lower one — through a parallelogram', () => {
    const { solution } = proved('prove-line-plane-parallel', input(PRISM_KL, { line: ['A1', 'L'], plane: ['A', 'B', 'C'] }));
    expect(solution.answerTex).toBe('A_{1}L\\parallel AK,\\ AK\\subset(ABC),\\ A_{1}\\notin(ABC)');
    expect(titles(solution)).toMatch(/A₁AKL — параллелограмм/);
  });

  it('§7: a midline of a triangle parallel to a face of a tetrahedron', () => {
    const { solution } = proved('prove-line-plane-parallel', input(TETRA_KMN, { line: ['M', 'N'], plane: ['A', 'C', 'D'] }));
    expect(solution.answerTex).toBe('MN\\parallel AK,\\ AK\\subset(ACD),\\ M\\notin(ACD)');
    expect(titles(solution)).toMatch(/Средняя линия MN треугольника BAK/);
  });

  it('§9: two opposite faces of a cube — two intersecting edges parallel to two edges of the other face', () => {
    const { solution } = proved('prove-planes-parallel', input(CUBE, { plane1: ['A', 'D', 'D1'], plane2: ['B', 'C', 'C1'] }));
    expect(solution.answerTex).toBe('DA\\parallel BC,\\ DD_{1}\\parallel CC_{1},\\ A\\notin(BCC_{1})');
    expect(solution.steps.at(-1)?.title).toBe('Признак параллельности плоскостей');
  });

  it('§9: the planes AB₁D₁ and C₁BD of a cube — face diagonals through parallelograms', () => {
    const { solution } = proved('prove-planes-parallel', input(CUBE, { plane1: ['A', 'B1', 'D1'], plane2: ['C1', 'B', 'D'] }));
    expect(solution.answerText).toBe('Плоскости AB₁D₁ и C₁BD параллельны');
    expect(titles(solution)).toMatch(/— параллелограмм/);
  });

  it('§2: the centres of the lateral faces of a prism span a plane parallel to the base', () => {
    const { solution } = proved('prove-planes-parallel', input(PRISM_CENTRES, { plane1: ['O1', 'O2', 'O3'], plane2: ['A', 'B', 'C'] }));
    expect(solution.answerText).toBe('Плоскости O₁O₂O₃ и ABC параллельны');
    expect(titles(solution)).toMatch(/Средняя линия O₁O₂ треугольника B₁AC/);
  });

  it('§10: a median of one face and a median of another are skew — the criterion of skew lines', () => {
    const { solution } = proved('prove-lines-skew', input(TETRA_NM, { l1: ['A', 'N'], l2: ['D', 'M'] }));
    expect(solution.answerTex).toBe('DM\\subset(BCD),\\ AN\\cap(BCD)=N,\\ N\\notin DM');
    expect(solution.steps.at(-1)?.title).toBe('Признак скрещивающихся прямых');
  });

  it('a midline of a lateral face of a pyramid is parallel to a side of the base — through three parallel lines', () => {
    const { solution } = proved('prove-lines-parallel', input(PYRAMID_MN, { l1: ['M', 'N'], l2: ['C', 'D'] }));
    expect(solution.answerTex).toBe('MN\\parallel AB,\\ AB\\parallel CD');
    expect(titles(solution)).toMatch(/Средняя линия MN треугольника SAB/);
  });
});

/*
 * «A midline in a face» and «points dividing two edges from one vertex 1 : 2»: for every vertex O
 * of five figures and every two edges OA, OB of one face, the segment PQ is parallel to AB and to
 * the other face through AB. Every such claim is proved.
 */
describe('a midline or a proportional segment in a face, at every corner of five figures', () => {
  const FIGURES: [string, Record<string, string>][] = [
    ['cube', { a: '6' }],
    ['box', { a: '4', b: '3', c: '5' }],
    ['pyramid', { n: '4', a: '6', h: '6' }],
    ['prism', { n: '3', a: '6', h: '6' }],
    ['tetrahedron', { a: '6' }],
  ];
  for (const [template, params] of FIGURES) {
    it(`${template}: every corner, both divisions, the line and the plane claims`, () => {
      const base = scene(template, params);
      const figure = computeFigure(base, resolveScene(base));
      const faces = figure.faces.map((face) => face.ids.map((id) => base.points.find((point) => point.id === id)!.name));
      let count = 0;
      for (const face of faces) {
        face.forEach((o, i) => {
          const a = face[(i + face.length - 1) % face.length];
          const b = face[(i + 1) % face.length];
          // The other face through AB, or — where AB is a diagonal of the face — a plane through AB and a vertex off the face.
          const other = faces.find((f) => f !== face && f.includes(a) && f.includes(b)) ?? [
            a,
            b,
            base.points.find((point) => point.role === 'vertex' && !face.includes(point.name))!.name,
          ];
          for (const [m, n] of [
            ['1', '1'],
            ['1', '2'],
          ]) {
            const current = scene(template, params, [
              { name: 'P', def: ratio(o, a, m, n) },
              { name: 'Q', def: ratio(o, b, m, n) },
            ]);
            proved('prove-lines-parallel', input(current, { l1: ['P', 'Q'], l2: [a, b] }));
            const third = other.find((v) => v !== a && v !== b)!;
            proved('prove-line-plane-parallel', input(current, { line: ['P', 'Q'], plane: [a, b, third] }));
            count += 2;
          }
        });
      }
      expect(count).toBeGreaterThan(0);
    });
  }
});

describe('what the school method refuses, and what it never assumes', () => {
  it('refuses a plane given by parallelism and names the coordinate method', () => {
    const current = CUBE;
    const fields = input(current, { line: ['B', 'B1'], plane: ['D', 'D1', 'C1'] });
    const byId = new Map((fields.allPoints ?? []).map((point) => [point.id, point]));
    const id = (name: string): string => current.points.find((point) => point.name === name)!.id;
    // The plane through D and D₁ parallel to AB: the face CDD₁C₁, given by parallelism.
    const plane = givenPlane({ refs: [id('D'), id('D1'), id('A'), id('B')], form: 'parallel-line' }, byId);
    if (typeof plane === 'string') throw new Error(plane);
    const outcome = solve('prove-line-plane-parallel', {
      ...fields,
      slots: { ...fields.slots, plane: plane.through },
      planes: { plane },
      method: 'synthetic',
    });
    expect(outcome.ok).toBe(false);
    if (!outcome.ok)
      expect(outcome.error).toBe(
        `Геометрический метод не разбирает плоскость, заданную параллельностью: его признаки параллельности опираются на точки плоскости. ${TAIL}`,
      );
  });

  it('proves the bases of a prism parallel without taking their parallelism as a premise', () => {
    const current = scene('prism', { n: '3', a: '6', h: '6' });
    const { solution, facts } = proved('prove-planes-parallel', input(current, { plane1: ['A', 'B', 'C'], plane2: ['A1', 'B1', 'C1'] }));
    expect(facts.filter((fact) => fact.kind === 'planes-parallel')).toEqual([]);
    expect(solution.steps.map((step) => step.note).join(' ')).not.toMatch(/Основания призмы лежат в параллельных плоскостях/);
  });

  it('takes the bases of a prism as parallel by definition where that is not the claim', () => {
    const current = scene('prism', { n: '3', a: '6', h: '6' }, [
      { name: 'M', def: mid('A1', 'B1') },
      { name: 'N', def: mid('B1', 'C1') },
    ]);
    const { facts } = proved('prove-line-plane-parallel', input(current, { line: ['M', 'N'], plane: ['A', 'B', 'C'] }));
    for (const fact of facts.filter((f) => f.kind === 'planes-parallel')) expect(exactlyTrue(fact)).toBe(true);
  });
});

describe('a line in a plane parallel to the given one (criterion-9-line)', () => {
  const ENDS = ['A1', 'L'];

  it('closes the task-book prism A₁L ∥ (ABC), where no parallel line of the base is known', () => {
    const current = scene('prism', { n: '3', a: '6', h: '6' }, [{ name: 'L', def: ratio('B1', 'C1', '1', '2') }]);
    const { solution, facts } = proved('prove-line-plane-parallel', input(current, { line: ENDS, plane: ['A', 'B', 'C'] }));
    const last = solution.steps.at(-1)!;
    expect(last.id).toBe('criterion-9-line');
    expect(last.title).toBe('Прямая в параллельной плоскости');
    expect(last.lines).toEqual([
      'L\\in B_{1}C_{1}',
      'A_{1}L\\subset(A_{1}B_{1}C_{1})',
      '(A_{1}B_{1}C_{1})\\parallel(ABC)',
      'A_{1}L\\cap(ABC)=\\varnothing\\ \\Rightarrow\\ A_{1}L\\parallel(ABC)',
    ]);
    // The point the statement puts on B₁C₁ is restated where the argument leans on it.
    expect(last.note).toMatch(/^L лежит на B₁C₁ по условию\./);
    expect(facts.some((fact) => fact.kind === 'planes-parallel')).toBe(true);
  });

  it('holds at a point of the top base of every regular prism that has exact coordinates, n = 3, 4 and 6 (n = 5 has none), through the bases as a premise', () => {
    for (const n of [3, 4, 6]) {
      const current = scene('prism', { n: String(n), a: '6', h: '6' }, [{ name: 'L', def: ratio('B1', 'C1', '1', '2') }]);
      const { solution, facts } = proved('prove-line-plane-parallel', input(current, { line: ENDS, plane: ['A', 'B', 'C'] }));
      expect(solution.steps.at(-1)?.id, `n=${n}`).toBe('criterion-9-line');
      expect(facts.length, `n=${n}`).toBeGreaterThan(0);
      for (const fact of facts) expect(exactlyTrue(fact), `n=${n} ${describeFact(fact)}`).toBe(true);
      for (const step of solution.steps) expect((step.note ?? '').length, `n=${n} ${step.title}`).toBeLessThanOrEqual(NOTE_BUDGET);
    }
  });

  it('proves the opposite faces of a box first, since they are not a premise there', () => {
    const current = scene('box', { a: '4', b: '3', c: '5' }, [{ name: 'L', def: ratio('B1', 'C1', '1', '2') }]);
    const { solution, facts } = proved('prove-line-plane-parallel', input(current, { line: ENDS, plane: ['A', 'B', 'C'] }));
    const ids = solution.steps.map((step) => step.id);
    expect(ids.at(-1)).toBe('criterion-9-line');
    expect(ids).toContain('criterion-9');
    expect(ids.indexOf('criterion-9')).toBeLessThan(ids.indexOf('criterion-9-line'));
    for (const fact of facts) expect(exactlyTrue(fact), describeFact(fact)).toBe(true);
  });

  it('refuses a line that leaves the parallel plane', () => {
    const current = scene('prism', { n: '3', a: '6', h: '6' }, [{ name: 'L', def: ratio('B1', 'C1', '1', '2') }]);
    expect(() => proved('prove-line-plane-parallel', input(current, { line: ['A', 'L'], plane: ['A', 'B', 'C'] }))).toThrow();
  });
});

describe('skew lines in two opposite faces (the lines are in parallel planes and are not parallel)', () => {
  const skewIds = (current: Scene, l1: string[], l2: string[]) => {
    const { solution, facts } = proved('prove-lines-skew', input(current, { l1, l2 }));
    for (const step of solution.steps) expect((step.note ?? '').length, `${l1}/${l2} ${step.title}`).toBeLessThanOrEqual(NOTE_BUDGET);
    return { solution, facts };
  };

  it('proves the diagonals of the two bases of a cube and a box, the planes first', () => {
    for (const current of [CUBE, BOX]) {
      const { solution, facts } = skewIds(current, ['A', 'C'], ['B1', 'D1']);
      const last = solution.steps.at(-1)!;
      expect(last.id).toBe('skew-criterion');
      expect(last.title).toBe('Скрещивающиеся прямые в параллельных плоскостях');
      expect(solution.steps.map((step) => step.id)).toContain('criterion-9');
      expect(facts.some((fact) => fact.kind === 'chords-meet')).toBe(true);
    }
  });

  it('takes the bases of a prism as parallel by definition', () => {
    const { facts } = skewIds(scene('prism', { n: '4', a: '6', h: '4' }), ['A', 'C'], ['B1', 'D1']);
    expect(facts.some((fact) => fact.kind === 'planes-parallel')).toBe(true);
  });

  it('proves a base diagonal of a regular hexagonal prism against the other base, and the diagonals of two opposite side faces', () => {
    const current = scene('prism', { n: '6', a: '2', h: '5' });
    skewIds(current, ['A', 'C'], ['B1', 'E1']);
    skewIds(current, ['A', 'B1'], ['D', 'E1']);
  });

  const figures: [string, Record<string, string>][] = [
    ['cube', { a: '4' }],
    ['box', { a: '2', b: '3', c: '4' }],
    ['prism', { n: '3', a: '6', h: '4' }],
    ['prism', { n: '4', a: '6', h: '4' }],
  ];
  for (const [template, params] of figures) {
    it(`answers every skew pair of vertex lines of the ${template} ${JSON.stringify(params)} that lies in two opposite faces, all facts exact`, () => {
      const current = scene(template, params);
      const vertices = current.points.filter((point) => point.role === 'vertex');
      const lines = vertices.flatMap((p, i) => vertices.slice(i + 1).map((q) => [p, q] as const));
      let skew = 0;
      let refused = 0;
      for (let i = 0; i < lines.length; i += 1) {
        for (let j = i + 1; j < lines.length; j += 1) {
          const [[a, b], [c, e]] = [lines[i], lines[j]];
          const fields = input(current, { l1: [a.name, b.name], l2: [c.name, e.name] });
          const [p, q, r, t] = [a, b, c, e].map((v) => fields.allPoints!.find((point) => point.id === v.id)!.position);
          const triple = vDot(vSub(r, p), vCross(vSub(q, p), vSub(t, r)));
          if (radIsZero(triple)) continue;
          skew += 1;
          const outcome = solve('prove-lines-skew', { ...fields, method: 'synthetic' });
          if (!outcome.ok) {
            refused += 1;
            continue;
          }
          const direct = schoolClaim('prove-lines-skew', fields);
          if (typeof direct === 'string') throw new Error(direct);
          for (const fact of direct.facts)
            expect(exactlyTrue(fact), `${template} ${a.name}${b.name}/${c.name}${e.name}: ${describeFact(fact)}`).toBe(true);
        }
      }
      expect(skew, template).toBeGreaterThan(0);
      // A space diagonal against an edge and the like are not in parallel planes; only the face pairs are promised here.
      if (template === 'cube' || template === 'box') expect(refused, template).toBe(0);
    });
  }
});
