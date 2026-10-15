/**
 * The planar ratio engine: the textbook's worked examples by name, and a sweep over triangle
 * and parallelogram frames where every answered ratio, and every fact printed on the way to
 * it, is checked against the exact geometry.
 */
import { describe, expect, it } from 'vitest';
import { crossLines } from '../geometry/cross';
import { rat } from '../math/rational';
import { type Rad, radDiv, radEq, radFromRat, radMul, radSign } from '../math/rad';
import { type V3, v3int, vAdd, vDot, vLenSq, vParallel, vScale, vSub } from '../math/vec3';
import { readFigure } from './figureParallels';
import {
  planarRatio,
  type CarrierRef,
  type KnownPoint,
  type PlanarClaim,
  type PlanarDerivation,
  type PlanarRatioInput,
  type PlanarRatioResult,
} from './planarRatio';
import { NOTE_BUDGET, type Pt } from './types';
import { LIBRARY } from '../tasks/library';
import { libraryInput } from '../tasks/libraryCorpus.testSupport';
import { solve } from './solvers';
import { world } from './worlds.testSupport';
import { FAST_TIER } from '../test/tier';

const q = (n: number, d = 1): Rad => radFromRat(rat(BigInt(n), BigInt(d)));
const point = (name: string, position: V3): Pt => ({ id: name, name, position });
const along = (a: Pt, b: Pt, share: Rad): V3 => vAdd(a.position, vScale(vSub(b.position, a.position), share));
function meet(p: Pt, pd: V3, r: Pt, rd: V3): V3 {
  const found = crossLines(p.position, pd, r.position, rd);
  if (!found.ok) throw new Error('lines do not meet');
  return found.at;
}
const vertex = (p: Pt): KnownPoint => ({ point: p, how: { kind: 'vertex' } });

function holds(claim: PlanarClaim): boolean {
  const lenSq = ([a, b]: [Pt, Pt]) => vLenSq(vSub(b.position, a.position));
  if (claim.kind === 'ratio')
    return radSign(claim.value) > 0 && radEq(lenSq(claim.first), radMul(radMul(claim.value, claim.value), lenSq(claim.second)));
  if (claim.kind === 'parallel')
    return vParallel(vSub(claim.first[1].position, claim.first[0].position), vSub(claim.second[1].position, claim.second[0].position));
  const [x, z] = claim.whole;
  const m = claim.middle.position;
  return vParallel(vSub(m, x.position), vSub(z.position, x.position)) && radSign(vDot(vSub(m, x.position), vSub(z.position, m))) > 0;
}

/** Every printed fact holds, the answer is the true ratio, and every step reads as a step. */
function expectSound(result: PlanarRatioResult, truth: Rad): PlanarDerivation[] {
  if (!result.ok) throw new Error(result.error);
  for (const derivation of result.derivations) {
    expect(radEq(derivation.value, truth)).toBe(true);
    for (const claim of derivation.claims) expect(holds(claim), JSON.stringify(claim.kind)).toBe(true);
    // One kind per step, plus an `outside-point` for each point of the auxiliary line outside the carrier.
    expect(derivation.shape.length - derivation.steps.length).toBeGreaterThanOrEqual(0);
    expect(derivation.shape.length - derivation.steps.length).toBeLessThanOrEqual(derivation.aux.length);
    // One auxiliary line at most, and every auxiliary point is defined by a step before it is used.
    expect(derivation.shape.filter((kind) => kind === 'aux-line').length).toBeLessThanOrEqual(1);
    const defined = new Set(derivation.steps.flatMap((step) => (step.defines ? [step.defines] : [])));
    for (const point of derivation.aux)
      expect(defined.has(point.name) || derivation.steps.some((step) => step.lines[0].includes(point.name)), point.name).toBe(true);
    for (const step of derivation.steps) {
      expect(step.note && step.note.length > 0 && step.note.length <= NOTE_BUDGET, step.note).toBe(true);
      expect(step.view?.trueShape).toBe(true);
    }
    const lemmas = derivation.steps.filter((step) => /^planar-(similar|parallelogram|bisect)-/.test(step.id)).length;
    expect(derivation.shape.filter((kind) => kind === 'lemma')).toHaveLength(lemmas);
    expect(lemmas).toBeLessThanOrEqual(4);
  }
  return result.derivations;
}

const lengthRatio = (u: V3, k: V3, v: V3): Rad => {
  const squared = radDiv(vLenSq(vSub(k, u)), vLenSq(vSub(v, k)))!;
  // The sweep's frames give rational ratios: the squared ratio is a rational square.
  const value = squared.terms[0].c;
  const root = (n: bigint): bigint => {
    let r = 0n;
    while ((r + 1n) * (r + 1n) <= n) r += 1n;
    return r;
  };
  return radFromRat(rat(root(value.n), root(value.d)));
};

const titles = (derivation: PlanarDerivation): string[] => derivation.steps.map((step) => step.title);

describe('the textbook examples', () => {
  it('§7, example 5: parallelogram BPC₁D₁, then the hourglass in ABCD gives BK : KC = 2 : 1', () => {
    const w = world('cube', { a: '4' }, [{ name: 'M', a: 'C', b: 'D' }]);
    const by = (name: string) => w.points.find((p) => p.name === name)!;
    const [A, B, C, D, C1, D1, M] = ['A', 'B', 'C', 'D', 'C1', 'D1', 'M'].map(by);
    const P = point('P', meet(C1, vSub(D1.position, B.position), A, vSub(B.position, A.position)));
    const K = point('K', meet(P, vSub(M.position, P.position), B, vSub(C.position, B.position)));
    const section: CarrierRef = { kind: 'section', points: [A, B, C1, D1] };
    const face: CarrierRef = { kind: 'face', points: [A, B, C, D] };
    const result = planarRatio({
      carrier: face,
      figure: readFigure(w.input.scene, w.input.faces!),
      points: [
        ...['A', 'B', 'C', 'D', 'A1', 'B1', 'C1', 'D1'].map((name) => vertex(by(name))),
        { point: M, how: { kind: 'given', on: [C, D], share: q(1, 2) } },
        { point: P, how: { kind: 'parallel', through: C1, along: [B, D1], on: [A, B], carrier: section } },
        { point: K, how: { kind: 'join', through: [P, M], on: [B, C], carrier: face } },
      ],
      target: { kind: 'division', from: B, point: K, to: C },
    });
    const [derivation] = expectSound(result, q(2));
    expect(titles(derivation)).toEqual(['Параллелограмм BPC₁D₁', 'Подобные треугольники BKP и CKM']);
    expect(derivation.shape).toEqual(['lemma', 'lemma']);
    expect(derivation.steps[1].lines).toContain('BP=D_{1}C_{1}=CD=2\\,CM');
  });

  it('an hourglass of two equal triangles says «equal», not «similar with ratio 1»', () => {
    // In the section of the hexagonal prism through A₁B₁ and D the triangles CP₁B₁ and C₁P₁X have the ratio 1.
    const task = LIBRARY.find((candidate) => candidate.id === 'supplement1-hexprism-a1b1d')!;
    const solved = solve(task.kind, { ...libraryInput(task).input, method: 'synthetic', scale: null });
    if (!solved.ok) throw new Error(solved.error);
    const hourglass = solved.solution.steps.find((step) => /^Равные треугольники /.test(step.title));
    expect(hourglass, 'the step is titled by what the triangles are').toBeDefined();
    // The ratio in which the triangles stand is not written; the ratio on the edge that follows from them is the last line.
    expect(hourglass!.lines.slice(0, -1).join(' ')).not.toMatch(/\\sim|=1$|\\dfrac\{[^}]*\}\{[^}]*\}=\\dfrac/);
    expect(hourglass!.note).toContain('равны по стороне и двум прилежащим углам');
    expect(
      solved.solution.steps.some((step) => /^Подобные треугольники /.test(step.title) && step.lines.some((line) => /=1$/.test(line))),
    ).toBe(false);
  });

  describe('§8, example 4: BK : KD₁ = 2 : 1 in a 4 × 3 × 5 box', () => {
    const w = world('box', { a: '4', b: '3', c: '5' }, []);
    const by = (name: string) => w.points.find((p) => p.name === name)!;
    const [A, B, C, D, A1, B1, C1, D1] = ['A', 'B', 'C', 'D', 'A1', 'B1', 'C1', 'D1'].map(by);
    const vertices = [A, B, C, D, A1, B1, C1, D1].map(vertex);
    const figure = readFigure(w.input.scene, w.input.faces!);

    it('in the diagonal section BDD₁B₁: the diagonals of A₁B₁C₁D₁ bisect, then the hourglass', () => {
      const O1 = point('O1', meet(A1, vSub(C1.position, A1.position), B1, vSub(D1.position, B1.position)));
      const K = point('K', meet(D, vSub(O1.position, D.position), B, vSub(D1.position, B.position)));
      const section: CarrierRef = { kind: 'section', points: [B, D, D1, B1], parallelogram: 'BB₁ ∥ DD₁ и BB₁ = DD₁' };
      const top: CarrierRef = { kind: 'face', points: [A1, B1, C1, D1] };
      const [derivation] = expectSound(
        planarRatio({
          carrier: section,
          figure,
          points: [
            ...vertices,
            { point: O1, how: { kind: 'join', through: [A1, C1], on: [B1, D1], carrier: top } },
            { point: K, how: { kind: 'join', through: [D, O1], on: [B, D1], carrier: section } },
          ],
          target: { kind: 'division', from: B, point: K, to: D1 },
        }),
        q(2),
      );
      expect(titles(derivation)).toEqual(['Диагонали параллелограмма A₁B₁C₁D₁', 'Подобные треугольники BKD и D₁KO₁']);
      expect(derivation.steps[0].view?.along).toBe('на плоскость грани A₁B₁C₁D₁');
      expect(derivation.steps[1].view?.along).toBe('на плоскость BDD₁B₁');
    });

    it('in the face ADD₁A₁ after the projection B → E: parallelogram ACBE, then the hourglass', () => {
      const E = point('E', vAdd(B.position, vSub(A.position, C.position)));
      const K = point('K', meet(E, vSub(D1.position, E.position), A1, vSub(D.position, A1.position)));
      const base: CarrierRef = { kind: 'face', points: [A, B, C, D] };
      const face: CarrierRef = { kind: 'face', points: [A, D, D1, A1] };
      const [derivation] = expectSound(
        planarRatio({
          carrier: face,
          figure,
          points: [
            ...vertices,
            { point: E, how: { kind: 'parallel', through: B, along: [A, C], on: [A, D], carrier: base } },
            { point: K, how: { kind: 'join', through: [A1, D], on: [E, D1], carrier: face } },
          ],
          target: { kind: 'division', from: E, point: K, to: D1 },
        }),
        q(2),
      );
      expect(titles(derivation)[0]).toMatch(/^Параллелограмм /);
      expect(titles(derivation)[1]).toMatch(/^Подобные треугольники/);
      // L5 inside the step that uses it: ED is a sum of two segments of one line.
      expect(derivation.steps[1].lines.some((line) => /^ED=\w+\+\w+=2\\,/.test(line))).toBe(true);
    });
  });

  it('7.1: Thales in the diagonal section SAC gives SK : KA = 2 : 1', () => {
    const w = world('pyramid', { n: '4', a: '6', h: '6', origin: 'center' }, [{ name: 'N', a: 'S', b: 'C', m: '2', n: '1' }]);
    const by = (name: string) => w.points.find((p) => p.name === name)!;
    const [A, C, S, N] = ['A', 'C', 'S', 'N'].map(by);
    const K = point('K', along(S, A, q(2, 3)));
    const section: CarrierRef = { kind: 'section', points: [S, A, C] };
    const [derivation] = expectSound(
      planarRatio({
        carrier: section,
        figure: readFigure(w.input.scene, w.input.faces!),
        points: [
          ...['A', 'B', 'C', 'D', 'S'].map((name) => vertex(by(name))),
          { point: N, how: { kind: 'given', on: [S, C], share: q(2, 3) } },
          { point: K, how: { kind: 'parallel', through: N, along: [A, C], on: [S, A], carrier: section } },
        ],
        target: { kind: 'division', from: S, point: K, to: A },
      }),
      q(2),
    );
    expect(titles(derivation)).toEqual(['Подобие треугольников SKN и SAC']);
    expect(derivation.closing).toEqual(['KA=SA-SK=\\dfrac{1}{3}\\,SA', 'SK=\\dfrac{2}{3}\\,SA=2\\,KA', '\\dfrac{SK}{KA}=2']);
  });

  it('7.2: a midline in ACD, Thales in ABD and in ABC give BM : MC = 1 : 2', () => {
    const w = world('tetrahedron', { a: '6' }, [
      { name: 'K', a: 'D', b: 'A', m: '1', n: '3' },
      { name: 'L', a: 'D', b: 'C' },
    ]);
    const by = (name: string) => w.points.find((p) => p.name === name)!;
    const [A, B, C, D, K, L] = ['A', 'B', 'C', 'D', 'K', 'L'].map(by);
    const P = point('P', along(D, A, q(1, 2)));
    const R = point('R', meet(P, vSub(K.position, B.position), A, vSub(B.position, A.position)));
    const M = point('M', meet(R, vSub(C.position, A.position), B, vSub(C.position, B.position)));
    const acd: CarrierRef = { kind: 'face', points: [A, C, D] };
    const abd: CarrierRef = { kind: 'face', points: [A, B, D] };
    const abc: CarrierRef = { kind: 'face', points: [A, B, C] };
    const [derivation] = expectSound(
      planarRatio({
        carrier: abc,
        figure: readFigure(w.input.scene, w.input.faces!),
        points: [
          ...[A, B, C, D].map(vertex),
          { point: K, how: { kind: 'given', on: [D, A], share: q(1, 4) } },
          { point: L, how: { kind: 'given', on: [D, C], share: q(1, 2) } },
          { point: P, how: { kind: 'parallel', through: L, along: [A, C], on: [D, A], carrier: acd } },
          { point: R, how: { kind: 'parallel', through: P, along: [B, K], on: [A, B], carrier: abd } },
          { point: M, how: { kind: 'parallel', through: R, along: [A, C], on: [B, C], carrier: abc } },
        ],
        target: { kind: 'division', from: B, point: M, to: C },
      }),
      q(1, 2),
    );
    expect(titles(derivation)[0]).toMatch(/^Средняя линия PL треугольника D/);
    expect(derivation.shape).toEqual(['lemma', 'lemma', 'lemma']);
  });

  it('§10, example 1: two midlines and the hourglass give AK : KC = 1 : 2', () => {
    const w = world('tetrahedron', { a: '6' }, [
      { name: 'N', a: 'B', b: 'D' },
      { name: 'M', a: 'B', b: 'C' },
    ]);
    const by = (name: string) => w.points.find((p) => p.name === name)!;
    const [A, B, C, D, N, M] = ['A', 'B', 'C', 'D', 'N', 'M'].map(by);
    const P = point('P', meet(D, vSub(N.position, A.position), A, vSub(B.position, A.position)));
    const K = point('K', meet(P, vSub(M.position, P.position), A, vSub(C.position, A.position)));
    const abd: CarrierRef = { kind: 'face', points: [A, B, D] };
    const abc: CarrierRef = { kind: 'face', points: [A, B, C] };
    const input: PlanarRatioInput = {
      carrier: abc,
      figure: readFigure(w.input.scene, w.input.faces!),
      points: [
        ...[A, B, C, D].map(vertex),
        { point: N, how: { kind: 'given', on: [B, D], share: q(1, 2) } },
        { point: M, how: { kind: 'given', on: [B, C], share: q(1, 2) } },
        { point: P, how: { kind: 'parallel', through: D, along: [A, N], on: [A, B], carrier: abd } },
        { point: K, how: { kind: 'join', through: [P, M], on: [A, C], carrier: abc } },
      ],
      names: w.points,
      target: { kind: 'division', from: A, point: K, to: C },
    };
    const [derivation] = expectSound(planarRatio(input), q(1, 2));
    // AN is a midline of BPD, so A is the midpoint of BP; then MA is a midline of BCP by two sides and the angle.
    expect(titles(derivation)).toEqual([
      'Средняя линия AN треугольника BPD',
      'Средняя линия MA треугольника BCP',
      'Подобные треугольники AKM и CKP',
    ]);
    expect(derivation.steps[1].note).toMatch(/по двум сторонам и углу между ними/);
    // A tighter bound refuses, names the missing fact and says the bound was the cause.
    const bounded = planarRatio({ ...input, maxLemmas: 2 });
    expect(bounded.ok).toBe(false);
    if (!bounded.ok) {
      expect(bounded.limited).toBe(true);
      expect(bounded.error).toMatch(/^Отношение AK : KC геометрическое решение площадки пока не выводит подобием в плоскости ABC: /);
    }
  });

  it('§8, example 5 after the projection: CM extended to AK′, “pyramid”, midline and the equation 3x = y + x/2', () => {
    // The face ABC with the images of the projection along BL: D′ with CB = BD′, K′ the midpoint of BD′, and P′
    // on AK′ with BP′ ∥ CM.
    const [A, B, C] = [point('A', v3int(0, 0, 0)), point('B', v3int(6, 0, 0)), point('C', v3int(0, 6, 0))];
    const M = point('M', along(A, B, q(1, 2))),
      D1 = point('E', along(C, B, q(2))),
      K1 = point('F', along(B, D1, q(1, 2)));
    const P1 = point('G', meet(B, vSub(M.position, C.position), A, vSub(K1.position, A.position)));
    const face: CarrierRef = { kind: 'face', points: [A, B, C] };
    const input: PlanarRatioInput = {
      carrier: face,
      figure: null,
      points: [
        vertex(A),
        vertex(B),
        vertex(C),
        { point: M, how: { kind: 'given', on: [A, B], share: q(1, 2) } },
        { point: D1, how: { kind: 'given', on: [C, B], share: q(2) } },
        { point: K1, how: { kind: 'given', on: [B, D1], share: q(1, 2) } },
        { point: P1, how: { kind: 'parallel', through: B, along: [C, M], on: [A, K1], carrier: face } },
      ],
      target: { kind: 'parallel-segments', first: [P1, B], second: [C, M] },
    };
    const [plain] = expectSound(planarRatio(input), q(2, 5));
    expect(titles(plain)).toEqual(['Точка T на продолжении CM', 'Подобие треугольников FBG и FCT', 'Средняя линия MT треугольника ABG']);
    expect(plain.shape).toEqual(['outside-point', 'lemma', 'lemma']);
    // Without the equation the sum is a subtraction; with it, the textbook's equation in x and y.
    expect(plain.equation).toBeUndefined();
    expect(plain.closing.join(' ')).not.toMatch(/x/);
    const [solved] = expectSound(planarRatio({ ...input, equation: true }), q(2, 5));
    expect(solved.equation).toBe(true);
    expect(solved.closing).toEqual([
      'GB=x,\\ CM=y',
      'CT=3x,\\ MT=\\dfrac{1}{2}x',
      'CT=CM+MT',
      '3x=y+\\dfrac{1}{2}x',
      'y=\\dfrac{5}{2}x',
      '\\dfrac{GB}{CM}=\\dfrac{2}{5}',
    ]);
    expect(solved.claims).toContainEqual({ kind: 'between', whole: [C, solved.aux[0]], middle: M });
  });

  it('Menelaus in a triangle: one auxiliary line through B parallel to CA', () => {
    const [A, B, C] = [point('A', v3int(0, 0, 0)), point('B', v3int(6, 0, 0)), point('C', v3int(0, 6, 0))];
    const X = point('X', along(B, C, q(1, 2))),
      Y = point('Y', along(C, A, q(1, 3)));
    const K = point('K', meet(X, vSub(Y.position, X.position), A, vSub(B.position, A.position)));
    const face: CarrierRef = { kind: 'face', points: [A, B, C] };
    const derivations = expectSound(
      planarRatio({
        carrier: face,
        figure: null,
        points: [
          vertex(A),
          vertex(B),
          vertex(C),
          { point: X, how: { kind: 'given', on: [B, C], share: q(1, 2) } },
          { point: Y, how: { kind: 'given', on: [C, A], share: q(1, 3) } },
          { point: K, how: { kind: 'join', through: [X, Y], on: [A, B], carrier: face } },
        ],
        target: { kind: 'division', from: A, point: K, to: B },
      }),
      q(2),
    );
    expect(derivations.length).toBeGreaterThanOrEqual(2);
    expect(derivations.length).toBeLessThanOrEqual(3);
    for (const derivation of derivations) {
      expect(derivation.shape[0]).toBe('aux-line');
      expect(derivation.steps[0].title).toMatch(/^Вспомогательная прямая /);
      for (const point of derivation.aux) expect(['A', 'B', 'C', 'X', 'Y', 'K']).not.toContain(point.name);
    }
  });

  it('refuses a construction the exact geometry denies', () => {
    const [A, B, C] = [point('A', v3int(0, 0, 0)), point('B', v3int(6, 0, 0)), point('C', v3int(0, 6, 0))];
    const X = point('X', v3int(2, 0, 0));
    const result = planarRatio({
      carrier: { kind: 'face', points: [A, B, C] },
      figure: null,
      points: [vertex(A), vertex(B), vertex(C), { point: X, how: { kind: 'given', on: [A, B], share: q(1, 2) } }],
      target: { kind: 'division', from: A, point: X, to: B },
    });
    expect(result).toEqual({ ok: false, error: 'Построение для отношения не совпало с точной геометрией.', limited: false });
  });
});

// ─────────────────────────────── the sweep ───────────────────────────────

const GRID: Rad[] = [q(1, 4), q(1, 3), q(1, 2), q(2, 3), q(3, 4), q(2), q(3)];

interface Frame {
  label: string;
  corners: Pt[];
  parallelogram: boolean;
}
const corners = (positions: V3[]): Pt[] => positions.map((position, i) => point('ABCD'[i], position));
const FRAMES: Frame[] = [
  { label: 'triangle', corners: corners([v3int(0, 0, 0), v3int(6, 0, 0), v3int(1, 4, 0)]), parallelogram: false },
  { label: 'tilted triangle', corners: corners([v3int(0, 0, 0), v3int(4, 1, 2), v3int(1, 3, -1)]), parallelogram: false },
  { label: 'parallelogram', corners: corners([v3int(0, 0, 0), v3int(5, 0, 0), v3int(7, 3, 0), v3int(2, 3, 0)]), parallelogram: true },
  {
    label: 'tilted parallelogram',
    corners: corners([v3int(0, 0, 0), v3int(4, 1, 2), v3int(5, 4, 1), v3int(1, 3, -1)]),
    parallelogram: true,
  },
];

interface SweepCase {
  input: PlanarRatioInput;
  truth: Rad;
  /**
   * A point of the frame lies on UV or XY although nothing says so. The argument would have
   * to prove that collinearity before using it, and no lemma of the list proves one.
   */
  collinear: boolean;
}

/**
 * U, V, X, Y on the frame's edge lines at the grid shares, inside the edges and on their
 * continuations; K is where XY cuts UV. Every assignment of the four points to edge lines is
 * taken, each with three of seven share patterns, rotated with the assignment, so that every
 * grid value stands in every place for every pair of edges of U and V.
 * `part` takes the assignments with one pair of edges for U and V, so that one test stays short.
 */
function sweepCases(frame: Frame, part: number): SweepCase[] {
  const n = frame.corners.length;
  const edges = frame.corners.map((p, i) => [p, frame.corners[(i + 1) % n]] as [Pt, Pt]);
  const carrier: CarrierRef = { kind: 'face', points: frame.corners, ...(frame.parallelogram ? { parallelogram: 'по условию' } : {}) };
  const cases: SweepCase[] = [];
  for (let code = part; code < n ** 4; code += n * n) {
    const lines = [0, 1, 2, 3].map((k) => edges[Math.floor(code / n ** k) % n]);
    for (const pattern of [0, 1, 2].map((j) => (Math.floor(code / (n * n)) + 3 * j) % GRID.length)) {
      const shares = [0, 1, 2, 3].map((k) => GRID[(pattern * (2 * k + 1) + k) % GRID.length]);
      const named = ['U', 'V', 'X', 'Y'].map((name, k) => point(name, along(lines[k][0], lines[k][1], shares[k])));
      const [U, V, X, Y] = named;
      const found = crossLines(X.position, vSub(Y.position, X.position), U.position, vSub(V.position, U.position));
      if (!found.ok) continue;
      const K = point('K', found.at);
      const all = [...frame.corners, ...named, K];
      if (all.some((p, i) => all.some((r, j) => j < i && radEq(vLenSq(vSub(p.position, r.position)), q(0))))) continue;
      const onLine = (p: Pt, a: Pt, b: Pt) => vParallel(vSub(p.position, a.position), vSub(b.position, a.position));
      const collinear = [...frame.corners, ...named].some(
        (p) => (p !== U && p !== V && onLine(p, U, V)) || (p !== X && p !== Y && onLine(p, X, Y)),
      );
      cases.push({
        truth: lengthRatio(U.position, K.position, V.position),
        collinear,
        input: {
          carrier,
          figure: null,
          points: [
            ...frame.corners.map(vertex),
            ...named.map((p, k): KnownPoint => ({ point: p, how: { kind: 'given', on: lines[k], share: shares[k] } })),
            { point: K, how: { kind: 'join', through: [X, Y], on: [U, V], carrier } },
          ],
          target: { kind: 'division', from: U, point: K, to: V },
        },
      });
    }
  }
  return cases;
}

describe('the sweep over triangle and parallelogram frames', () => {
  for (const frame of FRAMES) {
    for (let part = 0; part < frame.corners.length ** 2; part += 1) {
      // The fast tier takes every fourth pair of edges: U on the same side, V on each side.
      if (FAST_TIER && part % 4 !== 0) continue;
      const sides = `U on side ${(part % frame.corners.length) + 1}, V on side ${Math.floor(part / frame.corners.length) + 1}`;
      it(`${frame.label}, ${sides}: answers exact, printed facts hold, refusals only at the bound`, () => {
        let answered = 0,
          bounded = 0,
          collinear = 0;
        for (const sweepCase of sweepCases(frame, part)) {
          const result = planarRatio(sweepCase.input);
          if (result.ok) {
            expectSound(result, sweepCase.truth);
            answered += 1;
          } else if (result.limited) {
            bounded += 1;
          } else {
            expect(sweepCase.collinear, result.error).toBe(true);
            collinear += 1;
          }
        }
        expect(answered).toBeGreaterThan(0);
        console.info(
          `${frame.label}, ${sides}: answered ${answered}, refused at the bound ${bounded}, refused on an unproved collinearity ${collinear}`,
        );
      });
    }
  }
});
