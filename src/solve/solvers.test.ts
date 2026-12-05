import { describe, expect, it } from 'vitest';
import { parseExact } from '../math/parse';
import { radToPlain, radToTex, simplifyDirection, vecToTex } from '../math/format';
import { radAbs, radIsZero } from '../math/rad';
import { v3int, vCross, vDot, vLenSq, vSub } from '../math/vec3';
import { SYMBOL_SCALE, type MeasureScale } from '../math/dimension';
import { resolveScene } from '../model/resolveScene';
import { addPoint } from '../model/sceneObjects';
import { sceneFromTemplate } from '../model/sceneTemplate';
import { computeFigure, faceBoundaryEdges, toSolvePoints } from '../model/figure';
import { solve } from './solvers';
import { NOTE_BUDGET, TASK_SPECS, answerKey, type Pt, type SolveOutcome, type TaskKind } from './types';
import { KIND_METHODS } from './methodSupport';
import { givenPlane } from './givenPlane';
import { templateScene } from '../test/scenes';

function P(name: string, x: string, y: string, z: string): Pt {
  return { id: name, name, position: { x: parseExact(x), y: parseExact(y), z: parseExact(z) } };
}

/** A cube with edge 4, vertex A at the origin. */
const A = P('A', '0', '0', '0');
const B = P('B', '4', '0', '0');
const C = P('C', '4', '4', '0');
const D = P('D', '0', '4', '0');
const A1 = P('A1', '0', '0', '4');
const B1 = P('B1', '4', '0', '4');
const C1 = P('C1', '4', '4', '4');
const D1 = P('D1', '0', '4', '4');

function answer(kind: Parameters<typeof solve>[0], slots: Record<string, Pt[]>): string {
  const result = solve(kind, { slots });
  if (!result.ok) throw new Error(result.error);
  return result.solution.answerTex;
}

describe('angles', () => {
  it('the diagonals AC₁ and BD of a cube are perpendicular', () => {
    expect(answer('angle-lines', { l1: [A, C1], l2: [B, D] })).toBe('\\varphi = 90^\\circ');
  });

  it('the angle between AB and AC₁ in a cube', () => {
    // cos φ = 4·4/(4·4√3) = 1/√3 = √3/3, tg φ = √2: the answer is written with the shortest function, arctg √2
    const tex = answer('angle-lines', { l1: [A, B], l2: [A, C1] });
    expect(tex).toContain('\\operatorname{arctg}\\left(\\sqrt{2}\\right) \\approx 54^\\circ44^{\\prime}');
  });

  it('parallel lines end the cosine step with the conclusion φ = 0°, not with cos φ = 1', () => {
    const result = solve('angle-lines', { slots: { l1: [A1, B1], l2: [A, B] }, method: 'coordinate' });
    if (!result.ok) throw new Error(result.error);
    const step = result.solution.steps.find((s) => s.id === 'cos-angle')!;
    expect(step.lines.at(-1)).toBe('\\varphi = \\arccos 1 = 0^\\circ');
    expect(step.note).toContain('параллельны или совпадают');
    expect(result.solution.answerTex).toBe('\\varphi = 0^\\circ');
  });

  describe('degenerate angles state their conclusion in the last step', () => {
    const lastStep = (kind: Parameters<typeof solve>[0], slots: Record<string, Pt[]>) => {
      const result = solve(kind, { slots, method: 'coordinate' });
      if (!result.ok) throw new Error(result.error);
      return { step: result.solution.steps.at(-1)!, answerTex: result.solution.answerTex };
    };

    it('parallel planes: cos φ = 1 gives φ = 0°', () => {
      const { step, answerTex } = lastStep('angle-planes', { plane1: [A, B, C], plane2: [A1, B1, C1] });
      expect(step.lines.at(-1)).toBe('\\varphi = \\arccos 1 = 0^\\circ');
      expect(step.note).toContain('параллельны или совпадают');
      expect(answerTex).toBe('\\varphi = 0^\\circ');
    });

    it('a line parallel to the plane: sin φ = 0 gives φ = 0°', () => {
      const { step, answerTex } = lastStep('angle-line-plane', { line: [A, B], plane: [A1, B1, C1] });
      expect(step.lines.at(-1)).toBe('\\varphi = \\arcsin 0 = 0^\\circ');
      expect(step.note).toMatch(/угол равен 0°/i);
      expect(answerTex).toBe('\\varphi = 0^\\circ');
      // One substitution of a point of the line decides, before the sine, that the line is parallel to the plane and not in it.
      const decided = solve('angle-line-plane', { slots: { line: [A, B], plane: [A1, B1, C1] }, method: 'coordinate' });
      expect(decided.ok && decided.solution.steps.map((step) => step.title)).toContain('Прямая параллельна плоскости');
    });

    it('a line perpendicular to the plane: sin φ = 1 gives φ = 90°', () => {
      const { step, answerTex } = lastStep('angle-line-plane', { line: [A, A1], plane: [A, B, C] });
      expect(step.lines.at(-1)).toBe('\\varphi = \\arcsin 1 = 90^\\circ');
      expect(answerTex).toBe('\\varphi = 90^\\circ');
    });

    it('faces in one half-plane: cos φ = 1 gives φ = 0°', () => {
      const { step, answerTex } = lastStep('dihedral-edge', { edge: [A, B], p1: [C], p2: [D] });
      expect(step.lines.at(-1)).toBe('\\varphi = \\arccos 1 = 0^\\circ');
      expect(answerTex).toBe('\\varphi = 0^\\circ');
    });

    it('faces in one plane on both sides of the edge: cos φ = −1 gives φ = 180°', () => {
      const { step, answerTex } = lastStep('dihedral-edge', { edge: [A, B], p1: [C], p2: [P('X', '2', '-3', '0')] });
      expect(step.lines.at(-1)).toBe('\\varphi = \\arccos(-1) = 180^\\circ');
      expect(answerTex).toBe('\\varphi = 180^\\circ');
    });
  });

  it('the angle between the cube edges AB₁ and BC₁ is 60°', () => {
    // AB₁ = (4;0;4), BC₁ = (0;4;4) → cos φ = 16/(4√2·4√2) = 1/2
    expect(answer('angle-lines', { l1: [A, B1], l2: [B, C1] })).toBe('\\varphi = 60^\\circ');
  });

  it('the angle between the line AA₁ and the plane BDC₁', () => {
    // n = (1;1;−1), sin φ = 4/(4√3) = √3/3, tg φ = √2/2: the answer is written with arctg
    const tex = answer('angle-line-plane', { line: [A, A1], plane: [B, D, C1] });
    expect(tex).toContain('\\operatorname{arctg}\\left(\\dfrac{\\sqrt{2}}{2}\\right) \\approx 35^\\circ16^{\\prime}');
  });

  it('the angle between the base and the plane BDC₁', () => {
    const tex = answer('angle-planes', { plane1: [A, B, C], plane2: [B, D, C1] });
    expect(tex).toContain('\\operatorname{arctg}\\left(\\sqrt{2}\\right) \\approx 54^\\circ44^{\\prime}');
  });

  it('the dihedral angle at the edge AB between the base and a lateral face is 90°', () => {
    expect(answer('dihedral-edge', { edge: [A, B], p1: [D], p2: [A1] })).toBe('\\varphi = 90^\\circ');
  });

  it('a dihedral angle may be obtuse', () => {
    const M = P('M', '0', '0', '0');
    const N = P('N', '1', '0', '0');
    const first = P('P', '0', '1', '0');
    const second = P('Q', '0', '-1', '1');
    // u = (0;1;0), v = (0;−1;1) → cos φ = −√2/2 → 135°
    expect(answer('dihedral-edge', { edge: [M, N], p1: [first], p2: [second] })).toBe('\\varphi = 135^\\circ');
  });

  it('the dihedral angle in a regular quadrilateral pyramid', () => {
    // A base of side 2, height 1: the angle at a base edge is 45°
    const base1 = P('A', '-1', '-1', '0');
    const base2 = P('B', '1', '-1', '0');
    const opposite = P('D', '-1', '1', '0');
    const apex = P('S', '0', '0', '1');
    expect(answer('dihedral-edge', { edge: [base1, base2], p1: [opposite], p2: [apex] })).toBe('\\varphi = 45^\\circ');
  });
});

describe('distances', () => {
  it('introduces both vector aliases (u and v, never the edge letters a and b) before using the cross and scalar triple products', () => {
    for (const names of [
      ['A', 'B', 'C', 'D'],
      ['P1', 'Q2', 'R3', 'S4'],
    ]) {
      const points = [P(names[0], '0', '0', '0'), P(names[1], '0', '0', '4'), P(names[2], '4', '0', '0'), P(names[3], '0', '4', '0')];
      for (const reverseFirst of [false, true])
        for (const reverseSecond of [false, true]) {
          const l1 = points.slice(0, 2),
            l2 = points.slice(2);
          if (reverseFirst) l1.reverse();
          if (reverseSecond) l2.reverse();
          const result = solve('distance-skew-lines', { slots: { l1, l2 } });
          if (!result.ok) throw Error(result.error);
          const steps = result.solution.steps;
          const definitions = steps.findIndex((step) => step.id === 'direction-vectors');
          expect(steps[definitions].lines[0]).toMatch(/^\\vec\{u\} = \\overrightarrow\{/);
          expect(steps[definitions].lines[1]).toMatch(/^\\vec\{v\} = \\overrightarrow\{/);
          expect(definitions).toBeLessThan(steps.findIndex((step) => step.id === 'common-perpendicular'));
          expect(definitions).toBeLessThan(steps.findIndex((step) => step.id === 'distance'));
          expect(result.solution.answerTex).toBe('d = 2\\sqrt{2} \\approx 2,8284');
        }
    }
  });

  it('from the vertex A to the plane BDC₁ in a cube with edge 4', () => {
    // x + y − z − 4 = 0, d = 4/√3 = 4√3/3
    expect(answer('distance-point-plane', { point: [A], plane: [B, D, C1] })).toBe('d = \\dfrac{4\\sqrt{3}}{3} \\approx 2,3094');
  });

  it('from the vertex A to the plane A₁BD', () => {
    // n = (1;1;1), plane x + y + z − 4 = 0, d = 4/√3
    expect(answer('distance-point-plane', { point: [A], plane: [A1, B, D] })).toBe('d = \\dfrac{4\\sqrt{3}}{3} \\approx 2,3094');
  });

  it('from a point to a line', () => {
    // The distance from A to the line BD in the base: half the diagonal = 2√2
    expect(answer('distance-point-line', { point: [A], line: [B, D] })).toBe('d = 2\\sqrt{2} \\approx 2,8284');
  });

  it('between the skew lines AA₁ and BD', () => {
    expect(answer('distance-skew-lines', { l1: [A, A1], l2: [B, D] })).toBe('d = 2\\sqrt{2} \\approx 2,8284');
  });

  it('names the drawn ends of a skew common perpendicular without taking an existing point name', () => {
    const occupied = P('K', '1', '1', '1');
    const result = solve('distance-skew-lines', {
      slots: { l1: [A, A1], l2: [B, D] },
      allPoints: [A, A1, B, D, occupied],
    });
    if (!result.ok) throw new Error(result.error);
    const step = result.solution.steps.at(-1)!;
    expect(step.definedPoints).toEqual(['L']);
    expect(step.lines.some((line) => line.startsWith('d = AL = '))).toBe(true);
    expect(step.note).toContain('прямые скрещиваются');
    expect(step.note).toContain('нижнюю границу');
    expect(step.note).toContain('единственный общий перпендикуляр');
    expect(step.note).toContain('Его вектор параллелен n');
    expect(result.solution.steps.find(({ id }) => id === 'common-perpendicular')?.note).toContain('прямые не параллельны');
    const segment = step.cues.find((cue) => cue.kind === 'segment')!;
    expect(segment.from).toEqual(A.position);
    expect(segment.to).toEqual(v3int(2, 2, 0));
    const offset = vSub(segment.to, segment.from);
    expect(vLenSq(offset)).toEqual(parseExact('8'));
    expect(radIsZero(vDot(offset, vSub(A1.position, A.position)))).toBe(true);
    expect(radIsZero(vDot(offset, vSub(D.position, B.position)))).toBe(true);
    expect(step.cues).toContainEqual({ kind: 'point', at: segment.to, color: 'result', label: 'L' });
  });

  it('between the skew diagonals A₁B and D₁C₁', () => {
    // They lie in different faces; check that the solution comes out exact
    const result = solve('distance-skew-lines', { slots: { l1: [A1, B], l2: [D1, C1] } });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.solution.answerTex).toContain('d = ');
  });

  it('reports that parallel lines call for a different task', () => {
    const result = solve('distance-skew-lines', { slots: { l1: [A, B], l2: [D, C] } });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('параллельны');
  });
});

describe('lengths and ratios of segments', () => {
  const M = P('M', '2', '0', '0');
  const N = P('N', '4', '2', '0');

  it('measures a cube edge, a face diagonal and a space diagonal', () => {
    expect(answer('segment-length', { segment: [A, B] })).toBe('AB = 4');
    expect(answer('segment-length', { segment: [A, C] })).toBe('AC = 4\\sqrt{2} \\approx 5,6569');
    expect(answer('segment-length', { segment: [A, C1] })).toBe('AC_{1} = 4\\sqrt{3} \\approx 6,9282');
  });

  it('does not depend on which end is named first', () => {
    expect(answer('segment-length', { segment: [C1, A] })).toBe('C_{1}A = 4\\sqrt{3} \\approx 6,9282');
  });

  it('gives the ratio of parallel segments as the factor between their vectors', () => {
    const result = solve('segment-ratio', { slots: { s1: [A, B], s2: [M, B] } });
    if (!result.ok) throw new Error(result.error);
    expect(result.solution.answerTex).toBe('AB:MB = 2:1');
    expect(result.solution.steps.map((step) => step.id)).toEqual(['coords', 'collinear-vectors']);
    // Opposite directions: the ratio is the modulus of the factor.
    expect(answer('segment-ratio', { s1: [B, A], s2: [A, M] })).toBe('BA:AM = 2:1');
  });

  it('divides two lengths in the general case', () => {
    const result = solve('segment-ratio', { slots: { s1: [A, C1], s2: [A, B] } });
    if (!result.ok) throw new Error(result.error);
    expect(result.solution.steps.map((step) => step.id)).toEqual(['coords', 'first-length', 'second-length', 'lengths-ratio']);
    expect(result.solution.answerTex).toBe('\\dfrac{AC_{1}}{AB} = \\sqrt{3} \\approx 1,7321');
    expect(answer('segment-ratio', { s1: [A, C], s2: [M, N] })).toBe('AC:MN = 2:1');
  });

  it('answers exact cube lengths and ratios by the geometric argument with the coordinate answer', () => {
    const cube = sceneFromTemplate('cube', { a: '4' });
    if (!cube.ok) throw new Error(cube.error);
    const geometry = computeFigure(cube.scene, resolveScene(cube.scene));
    const points = toSolvePoints(geometry);
    const input = { scene: cube.scene, allPoints: points, faces: geometry.faces.map((face) => face.positions) };
    const pair = (a: string, b: string) => [a, b].map((name) => points.find((point) => point.name === name)!);
    for (const [kind, slots] of [
      ['segment-length', { segment: pair('A', 'C1') }],
      ['segment-length', { segment: pair('B1', 'D') }],
      ['segment-ratio', { s1: pair('A', 'C1'), s2: pair('A', 'C') }],
      ['segment-ratio', { s1: pair('B', 'D'), s2: pair('A', 'C') }],
    ] as [TaskKind, Record<string, Pt[]>][]) {
      const coordinate = solve(kind, { ...input, slots, method: 'coordinate' });
      const geometric = solve(kind, { ...input, slots, method: 'synthetic' });
      expect(coordinate.ok).toBe(true);
      if (!coordinate.ok) throw new Error(coordinate.error);
      expect(coordinate.solution.answerTex, kind).toBe(answer(kind, slots));
      expect(geometric.ok, `${kind}: ${geometric.ok ? '' : geometric.error}`).toBe(true);
      if (!geometric.ok) throw new Error(geometric.error);
      expect(answerKey(geometric.solution), kind).toBe(answerKey(coordinate.solution));
      expect(geometric.diagnostics?.kind, kind).toBe('semantic-proof');
      if (geometric.diagnostics?.kind === 'semantic-proof') {
        const proof = geometric.diagnostics.proof;
        const root = proof.applications.find((application) => application.id === proof.root.app)!;
        expect(root.outputs[proof.root.output].kind).toBe(kind === 'segment-length' ? 'length-sq' : 'length-ratio-sq');
        expect(new Set(Object.values(geometric.diagnostics.blocks).flat())).toEqual(
          new Set(proof.applications.map((application) => application.id)),
        );
      }
    }
  });

  it('names the scaled answer of a segment by its own name', () => {
    const result = solve('segment-length', { slots: { segment: [A, C1] }, scale: SYMBOL_SCALE });
    if (!result.ok) throw new Error(result.error);
    expect(result.solution.answerTex).toBe('AC_{1} = 4\\sqrt{3}\\,a \\approx 6,9282\\,a');
    const restore = result.solution.steps.find((step) => step.id === 'scale-restore');
    expect(restore?.lines[0]).toContain('{AC_{1}}_0');
  });

  it('leaves the ratio dimensionless under a scale', () => {
    const result = solve('segment-ratio', { slots: { s1: [A, C], s2: [A, B] }, scale: SYMBOL_SCALE });
    if (!result.ok) throw new Error(result.error);
    expect(result.solution.steps.map((step) => step.id)).not.toContain('scale-restore');
    expect(result.solution.answerTex).toBe('\\dfrac{AC}{AB} = \\sqrt{2} \\approx 1,4142');
  });
});

describe('the mutual position of two lines', () => {
  const M = P('M', '2', '0', '0');
  const D1 = P('D1', '0', '4', '4');
  const words = (l1: Pt[], l2: Pt[]) => {
    const result = solve('lines-position', { slots: { l1, l2 } });
    if (!result.ok) throw new Error(result.error);
    return result.solution;
  };

  it('says parallel, with the reason in the steps and not in a warning', () => {
    const solution = words([A, B], [D, C]);
    expect(solution.answerText).toBe('Прямые AB и DC параллельны');
    expect(solution.answerTex).toBe('AB\\parallel DC');
    expect(solution.steps.map((step) => step.id)).toEqual(['coords', 'direction-vectors', 'directions-cross', 'parallel-or-same']);
    expect(solution.steps.at(-1)?.note).toContain('параллельны и различны');
    expect(solution.warnings).toEqual([]);
  });

  it('says coincident when the second line passes through the first', () => {
    const solution = words([A, B], [A, M]);
    expect(solution.answerText).toBe('Прямые AB и AM совпадают');
    expect(solution.answerTex).toBe('A,M\\in AB');
    expect(solution.steps.at(-1)?.note).toContain('совпадают');
  });

  it('says skew and prints the mixed product as the certificate', () => {
    const solution = words([A, B], [C, C1]);
    expect(solution.answerText).toBe('Прямые AB и CC₁ скрещиваются');
    expect(solution.answerTex).toBe('\\left(\\overrightarrow{AC},\\overrightarrow{AB},\\overrightarrow{CC_{1}}\\right)\\ne 0');
    expect(solution.steps.at(-1)?.note).toContain('скрещиваются');
  });

  it('finds the common point, names it with a free letter and says where it lies', () => {
    const solution = words([A, C1], [B, D1]);
    expect(solution.answerText).toBe('Прямые AC₁ и BD₁ пересекаются в точке K — на отрезке AC₁');
    expect(solution.answerTex).toContain('AC_{1}\\cap BD_{1}=K,\\quad \\overrightarrow{AK}=\\dfrac{1}{2}\\,\\overrightarrow{AC_{1}}');
    expect(solution.steps.at(-1)?.defines).toBe('K');
    expect(solution.steps.at(-1)?.title).toBe('Точка пересечения');
  });

  it('uses equal parameters to find the intersection beyond both segments', () => {
    const [k, l, m, n] = [P('K', '2', '2', '0'), P('L', '5/3', '8/3', '6'), P('M', '4', '4', '0'), P('N', '2', '3', '6')];
    const solution = words([k, l], [m, n]);
    const meeting = solution.steps.at(-1)!;
    expect(solution.question).toBe('Взаимное расположение прямых KL и MN и их точка пересечения, если она единственная');
    expect(solution.steps.map(({ id }) => id)).not.toContain('directions-cross');
    expect(solution.steps.map(({ id }) => id)).not.toContain('mixed-product');
    expect(meeting.note).toContain('Параметр t относится к прямой KL, а s — к прямой MN.');
    expect(meeting.lines.slice(1, 5)).toEqual(['t=s', 't-6s=-6', '5s=6', 't=s=\\dfrac{6}{5}>1']);
    const coordinates = '\\left(\\dfrac{8}{5};\\ \\dfrac{14}{5};\\ \\dfrac{36}{5}\\right)';
    expect(meeting.lines.slice(-2).every((line) => line.includes(coordinates))).toBe(true);
    expect(solution.answerTex).toContain('P' + coordinates);
    expect(solution.answerText).toContain('за точкой L');

    const scaled = solve('lines-position', { slots: { l1: [k, l], l2: [m, n] }, scale: SYMBOL_SCALE });
    if (!scaled.ok) throw Error(scaled.error);
    expect(scaled.solution.answerTex).toContain('\\left(x_{P};\\ y_{P};\\ z_{P}\\right)=a\\,' + coordinates);

    // The same x and z equations determine the candidate, but a different y rules it out.
    expect(words([k, l], [m, P('N', '2', '4', '6')]).answerText).toContain('скрещиваются');
  });

  it('takes the next free letter when K is a point of the scene', () => {
    const taken = P('K', '9', '9', '9');
    const result = solve('lines-position', { slots: { l1: [A, C1], l2: [B, D1] }, allPoints: [A, B, C1, D1, taken] });
    if (!result.ok) throw new Error(result.error);
    expect(result.solution.answerText).toContain('в точке L');
  });

  it('names a common point that is a point of the scene by its own name', () => {
    const center = P('O', '2', '2', '2');
    const result = solve('lines-position', { slots: { l1: [A, C1], l2: [B, D1] }, allPoints: [A, B, C1, D1, center] });
    if (!result.ok) throw new Error(result.error);
    expect(result.solution.answerText).toBe('Прямые AC₁ и BD₁ пересекаются в точке O');
    expect(result.solution.answerTex).toContain('AC_{1}\\cap BD_{1}=O');
    expect(result.solution.answerTex).toContain('O\\left(2;\\ 2;\\ 2\\right)');
    expect(result.solution.steps.at(-1)?.defines).toBeUndefined();
  });

  it('says whether the point lies beyond an end of the first segment', () => {
    // AM lies on the x axis, from 0 to 2; the second line stands perpendicular to it in the plane z = 0.
    const perpendicularAt = (x: string) => [P('H', x, '3', '0'), P('I', x, '1', '0')];
    const beyondEnd = solve('lines-position', { slots: { l1: [A, M], l2: perpendicularAt('6') } });
    const beyondStart = solve('lines-position', { slots: { l1: [A, M], l2: perpendicularAt('-3') } });
    const inside = solve('lines-position', { slots: { l1: [A, M], l2: perpendicularAt('1') } });
    if (!beyondEnd.ok || !beyondStart.ok || !inside.ok) throw new Error('refused');
    expect(beyondEnd.solution.answerText).toBe('Прямые AM и HI пересекаются в точке K — на продолжении отрезка AM за точкой M');
    expect(beyondStart.solution.answerText).toBe('Прямые AM и HI пересекаются в точке K — на продолжении отрезка AM за точкой A');
    expect(inside.solution.answerText).toBe('Прямые AM и HI пересекаются в точке K — на отрезке AM');
    expect(beyondEnd.solution.answerTex).toContain('AM\\cap HI=K,\\quad \\overrightarrow{AK}=3\\,\\overrightarrow{AM}');
    expect(beyondStart.solution.answerTex).toContain('=-\\dfrac{3}{2}\\,');
  });

  it('keeps the words and the certificate under a scale', () => {
    const result = solve('lines-position', { slots: { l1: [A, B], l2: [C, C1] }, scale: SYMBOL_SCALE });
    if (!result.ok) throw new Error(result.error);
    expect(result.solution.answerText).toBe('Прямые AB и CC₁ скрещиваются');
    expect(result.solution.steps[0].id).toBe('scale-normalization');
    expect(result.solution.steps.map((step) => step.id)).not.toContain('scale-restore');
  });
});

describe('a plane and a segment', () => {
  const ask = (
    kind: 'segment-plane-ratio' | 'segment-plane-length',
    plane: Pt[],
    from: Pt,
    to: Pt,
    extra: Partial<Parameters<typeof solve>[1]> = {},
  ) => {
    const result = solve(kind, { slots: { plane, from: [from], to: [to] }, ...extra });
    if (!result.ok) throw new Error(result.error);
    return result.solution;
  };

  it('divides BD₁ by the plane A₁DC₁ two to one, in the steps of the method', () => {
    const solution = ask('segment-plane-ratio', [A1, D, C1], B, D1);
    expect(solution.answerTex).toBe('BK:KD_{1} = 2:1');
    expect(solution.steps.map((step) => step.id)).toEqual([
      'coords',
      'plane-equation-normal',
      'plane-equation',
      'line-parameter',
      'meeting-parameter',
      'division-ratio',
    ]);
    expect(solution.steps[2].title).toBe('Плоскость A₁DC₁');
    // K is drawn from the step that finds it, and named as the step that defines it.
    expect(solution.steps.map((step) => step.defines)).toEqual([undefined, undefined, undefined, undefined, 'K', undefined]);
    expect(
      solution.steps
        .slice(0, 4)
        .flatMap((step) => step.cues)
        .some((cue) => cue.kind === 'point' && cue.label === 'K'),
    ).toBe(false);
    expect(solution.question).toBe('Отношение, в котором плоскость A₁DC₁ делит отрезок BD₁, считая от B');
  });

  it('uses the plane equation at both ends for an interior meeting, in either direction', () => {
    const p = P('P', '1', '1', '0');
    const q = P('Q', '1', '4', '4');
    const plane = givenPlane(
      { form: 'parallel-lines', refs: [p.id, A.id, B.id, C1.id, C.id] },
      new Map([p, A, B, C1, C].map((point) => [point.id, point])),
    );
    if (typeof plane === 'string') throw new Error(plane);
    for (const [from, to, numerator] of [
      [p, q, 0],
      [A, q, 1],
      [q, A, 3],
    ] as const) {
      const solution = ask('segment-plane-length', plane.through, from, to, { planes: { plane }, method: 'coordinate' });
      const steps = solution.steps.map((step) => step.id);
      const meeting = solution.steps.find((step) => step.id === 'meeting-parameter');
      expect(steps.includes('line-parameter')).toBe(numerator === 0);
      if (numerator > 0) {
        expect(meeting?.lines.join(' ')).toContain(`t=\\dfrac{${numerator}}{4}`);
        expect(meeting?.lines.join(' ')).toContain('0<t<1');
      }
    }
  });

  it('measures the length to a meeting on the extension, and says where it lies', () => {
    const solution = ask('segment-plane-length', [A1, D, C1], B, B1);
    expect(solution.answerTex).toBe('BK = 8');
    expect(solution.steps.at(-1)?.id).toBe('meeting-distance');
    expect(solution.steps.at(-1)?.note).toContain('на продолжении отрезка BB₁ за точкой B₁');
  });

  it('answers zero when the plane passes through the start, and says so in the step', () => {
    const solution = ask('segment-plane-length', [A, B, C1], A, A1);
    expect(solution.answerTex).toBe('AK = 0');
    expect(solution.steps.at(-1)?.note).toContain('длина равна нулю');
    expect(solution.steps.every((step) => step.cues.length > 0)).toBe(true);
  });

  it('refuses in words, whichever method is asked', () => {
    for (const method of ['coordinate', 'synthetic', 'traces'] as const) {
      const result = solve('segment-plane-ratio', { method, slots: { plane: [A, B, C], from: [A1], to: [B1] } });
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe('Прямая A₁B₁ параллельна плоскости ABC: общих точек у них нет.');
    }
    const outside = solve('segment-plane-ratio', { slots: { plane: [A1, D, C1], from: [B], to: [B1] } });
    expect(outside.ok).toBe(false);
    if (!outside.ok)
      expect(outside.error).toContain('Расстояние до этой точки находит задача «Длина отрезка до точки пересечения с плоскостью».');
    const same = solve('segment-plane-length', { slots: { plane: [A, B, C], from: [A1], to: [A1] } });
    expect(same.ok).toBe(false);
  });

  it('recommends only the coordinate method when a bare set of points has no trace construction', () => {
    const input = { slots: { plane: [A1, D, C1], from: [B], to: [D1] } };
    const result = solve('segment-plane-ratio', { ...input, method: 'synthetic' });
    expect(result.ok).toBe(false);
    expect(solve('segment-plane-ratio', { ...input, method: 'traces' }).ok).toBe(false);
    expect(solve('segment-plane-ratio', { ...input, method: 'coordinate' }).ok).toBe(true);
    if (!result.ok) expect(result.error).toMatch(/Выберите координатно-векторный метод\.$/);
  });

  it('takes the next free letter when K is a point of the scene', () => {
    const taken = P('K', '9', '9', '9');
    const solution = ask('segment-plane-ratio', [A1, D, C1], B, D1, { allPoints: [A, B, D1, taken] });
    expect(solution.answerTex).toBe('BL:LD_{1} = 2:1');
  });

  it('names the meeting point by the scene point that stands there', () => {
    // The plane A₁DC₁ meets BD₁ at (4/3; 8/3; 8/3)… on a scene point put there by hand.
    const there = P('O', '4/3', '8/3', '8/3');
    const solution = ask('segment-plane-ratio', [A1, D, C1], B, D1, { allPoints: [A, B, D1, there] });
    expect(solution.answerTex).toBe('BO:OD_{1} = 2:1');
    expect(solution.steps.every((step) => step.defines === undefined)).toBe(true);
  });

  it('keeps the answer under a scale, as a ratio and as a length', () => {
    const ratio = ask('segment-plane-ratio', [A1, D, C1], B, D1, { scale: SYMBOL_SCALE });
    expect(ratio.answerTex).toBe('BK:KD_{1} = 2:1');
    const length = ask('segment-plane-length', [A1, D, C1], B, B1, { scale: SYMBOL_SCALE });
    expect(length.answerTex).toContain('a');
  });
});

describe('planes, areas, volumes', () => {
  it('names the three-point equation route and identifies the normal drawn beside it', () => {
    const scene = templateScene('cube', { a: '4' });
    const allPoints = toSolvePoints(computeFigure(scene, resolveScene(scene)));
    const result = solve('plane-equation', { slots: { plane: [B, D, C1] }, scene, allPoints });
    if (!result.ok) throw new Error(result.error);
    expect(result.solution.answerTex).toBe('x+y-z-4 = 0');
    const [frame, equation] = result.solution.steps;
    expect(frame.id).toBe('coordinate-box');
    expect(frame.cues).toContainEqual({ kind: 'coordinate-frame', color: 'aux' });
    expect(frame.cues).toContainEqual({ kind: 'point', at: A.position, color: 'aux', label: 'A' });
    expect(equation.title).toBe('Уравнение плоскости по трём точкам');
    expect(equation.note).toContain('n = (1; 1; -1)');
    const normal = equation.cues.find((cue) => cue.kind === 'vector' && cue.label === 'n');
    if (normal?.kind !== 'vector') throw new Error('Missing normal cue');
    expect(vCross(vSub(normal.to, normal.from), v3int(1, 1, -1))).toEqual(v3int(0, 0, 0));
  });

  it('reuses the entire supporting line of an authored division and keeps the named plane', () => {
    const scene = templateScene('cube', { a: '4' });
    const definitions = [
      { kind: 'midpoint', a: B.id, b: D.id },
      { kind: 'ratio', a: B.id, b: D.id, m: '1', n: '2' },
      ...['-1', '1/3', '3/2'].map((t) => ({ kind: 'on-line' as const, a: D.id, b: B.id, t })),
      { kind: 'coords', x: '2', y: '2', z: '0' },
    ] as const;
    for (const def of definitions) {
      const added = addPoint(scene, { name: 'K', role: 'aux', def });
      const allPoints = toSolvePoints(computeFigure(added.scene, resolveScene(added.scene)));
      const point = allPoints.find(({ id }) => id === added.id)!;
      for (const anchor of [B, D]) {
        const result = solve('plane-equation', {
          slots: { plane: [anchor, point, C1] },
          scene: added.scene,
          allPoints,
        });
        if (!result.ok) throw new Error(result.error);
        expect(result.solution.answerTex).toBe('x+y-z-4 = 0');
        expect(result.solution.question).toContain(`${anchor.name}KC₁`);
        expect(result.solution.cues.find((cue) => cue.kind === 'plane')?.label).toBe(`${anchor.name}KC₁`);
        const bridge = result.solution.steps.find(({ id }) => id === 'same-carrier-plane');
        if (def.kind === 'coords') {
          expect(bridge).toBeUndefined();
        } else {
          expect(bridge?.lines[0]).toContain(`(${anchor.name}KC_{1})=`);
          expect(result.solution.steps.map(({ id }) => id)).toEqual(['same-carrier-plane', 'coordinate-box', 'equal-intercepts']);
        }
      }
    }
  });

  it('the equation of the base plane', () => {
    expect(answer('plane-equation', { plane: [A, B, C] })).toBe('z = 0');
  });

  it('the area of the triangle BDC₁', () => {
    expect(answer('triangle-area', { tri: [B, D, C1] })).toBe('S = 8\\sqrt{3} \\approx 13,8564');
  });

  it('the area of a triangle with a side 4 and a right angle', () => {
    expect(answer('triangle-area', { tri: [A, B, D] })).toBe('S = 8');
  });

  it('the volume of the tetrahedron ABDA₁', () => {
    expect(answer('tetrahedron-volume', { tetra: [A, B, D, A1] })).toBe('V = \\dfrac{32}{3} \\approx 10,6667');
  });

  it('recognises coplanar points', () => {
    const result = solve('tetrahedron-volume', { slots: { tetra: [A, B, C, D] } });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.solution.answerTex).toBe('V = 0');
      expect(result.solution.warnings).toEqual([]);
      expect(result.solution.steps.find((step) => step.id === 'triple-product')?.note).toContain('одной плоскости');
    }
  });
});

describe('one positive scale a', () => {
  it('keeps angles dimensionless and explains the normalisation', () => {
    const result = solve('angle-lines', { slots: { l1: [A, B], l2: [A, D] }, scale: SYMBOL_SCALE });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.solution.answerTex).toBe('\\varphi = 90^\\circ');
    expect(result.solution.steps[0].title).toBe('Нормировка масштаба');
  });

  it('brings back a, a² and a³ only into dimensional answers', () => {
    const distance = solve('distance-point-line', {
      slots: { point: [A], line: [B, D] },
      scale: SYMBOL_SCALE,
    });
    const area = solve('triangle-area', { slots: { tri: [A, B, D] }, scale: SYMBOL_SCALE });
    const volume = solve('tetrahedron-volume', {
      slots: { tetra: [A, B, D, A1] },
      scale: SYMBOL_SCALE,
    });
    expect(distance.ok && distance.solution.answerTex).toBe('d = 2\\sqrt{2}\\,a \\approx 2,8284\\,a');
    expect(area.ok && area.solution.answerTex).toBe('S = 8\\,a^{2}');
    expect(volume.ok && volume.solution.answerTex).toBe('V = \\dfrac{32}{3}\\,a^{3} \\approx 10,6667\\,a^{3}');
  });

  it('writes the plane equation in normalised coordinates', () => {
    const result = solve('plane-equation', { slots: { plane: [B, D, C1] }, scale: SYMBOL_SCALE });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.solution.answerTex).toContain('X+Y-Z-4 = 0');
    expect(result.solution.answerTex).toContain('X=\\dfrac{x}{a}');
  });
});

describe('section vertex labels', () => {
  it('are numbered consecutively even when some vertices coincide with scene points', () => {
    // The vertex number used to be taken from the place in the traversal, and where a vertex
    // coincided with the point M the number dropped out: «P₁, M, P₃, P₄» reads as a lost vertex.
    const cube = sceneFromTemplate('cube', { a: '4' });
    if (!cube.ok) throw new Error(cube.error);
    const named = addPoint(cube.scene, {
      name: 'M',
      role: 'aux',
      def: { kind: 'midpoint', a: 'A', b: 'B' },
    });
    const resolved = resolveScene(named.scene);
    const geometry = computeFigure(named.scene, resolved);
    const points = toSolvePoints(geometry);
    const plane = ['M', 'C', 'A1'].map((name) => {
      const point = points.find((candidate) => candidate.name === name);
      if (!point) throw new Error(`нет точки ${name}`);
      return point;
    });
    const outcome = solve('section', {
      slots: { plane },
      faces: geometry.faces.map((face) => face.positions),
      allPoints: points,
    });
    if (!outcome.ok) throw new Error(outcome.error);
    const labels = outcome.solution.steps.flatMap((step) => step.lines.join(' ').match(/P_\{(\d+)\}/g) ?? []);
    const numbers = [...new Set(labels)].map((label) => Number(/\d+/.exec(label)?.[0] ?? 0)).sort((a, b) => a - b);
    expect(numbers).toEqual(numbers.map((_, index) => index + 1));
  });
});

describe('figure templates', () => {
  function figureOf(templateId: string, params: Record<string, string>) {
    const built = sceneFromTemplate(templateId, params);
    if (!built.ok) throw new Error(built.error);
    const resolved = resolveScene(built.scene);
    expect(resolved.errors).toEqual([]);
    return { scene: built.scene, resolved };
  }

  it('a cube gets eight vertices and twelve edges', () => {
    const { scene } = figureOf('cube', { a: '4' });
    expect(scene.points.map((p) => p.name)).toEqual(['A', 'B', 'C', 'D', 'A1', 'B1', 'C1', 'D1']);
    expect(scene.segments).toHaveLength(0);
    const geometry = computeFigure(scene, resolveScene(scene));
    expect(geometry.faces).toHaveLength(6);
    expect(faceBoundaryEdges(geometry.faces)).toHaveLength(12);
  });

  it('a regular hexagonal prism gets exact coordinates with √3', () => {
    const { scene, resolved } = figureOf('prism', { n: '6', a: '2', h: '5', origin: 'vertex' });
    expect(scene.points).toHaveLength(12);
    const byName = new Map(resolved.valid.map((p) => [p.name, p.position]));
    expect(radToPlain(byName.get('C')!.x)).toBe('3');
    expect(radToPlain(byName.get('C')!.y)).toBe('√3');
    expect(radToPlain(byName.get('D')!.y)).toBe('2√3');
    // The base side is indeed 2
    const bc = solve('distance-point-line', {
      slots: {
        point: [{ id: 'C', name: 'C', position: byName.get('C')! }],
        line: [
          { id: 'A', name: 'A', position: byName.get('A')! },
          { id: 'B', name: 'B', position: byName.get('B')! },
        ],
      },
    });
    expect(bc.ok).toBe(true);
  });

  it('a regular tetrahedron has all edges of one length', () => {
    const { resolved } = figureOf('tetrahedron', { a: '4' });
    const byName = new Map(resolved.valid.map((p) => [p.name, p.position]));
    const pointOf = (name: string): Pt => ({ id: name, name, position: byName.get(name)! });
    // All six edges: length 4 ⇒ the area of each face is 4√3
    expect(answer('triangle-area', { tri: [pointOf('A'), pointOf('B'), pointOf('C')] })).toBe('S = 4\\sqrt{3} \\approx 6,9282');
    expect(answer('triangle-area', { tri: [pointOf('A'), pointOf('B'), pointOf('D')] })).toBe('S = 4\\sqrt{3} \\approx 6,9282');
    expect(answer('triangle-area', { tri: [pointOf('B'), pointOf('C'), pointOf('D')] })).toBe('S = 4\\sqrt{3} \\approx 6,9282');
  });

  it('a regular octahedron has edges of the given length', () => {
    const { resolved } = figureOf('octahedron', { a: '2' });
    const byName = new Map(resolved.valid.map((p) => [p.name, p.position]));
    const pointOf = (name: string): Pt => ({ id: name, name, position: byName.get(name)! });
    // A face of a regular octahedron is an equilateral triangle with side 2: S = √3
    expect(answer('triangle-area', { tri: [pointOf('A'), pointOf('B'), pointOf('S')] })).toBe('S = \\sqrt{3} \\approx 1,7321');
  });

  it('rejects non-positive parameters', () => {
    const built = sceneFromTemplate('cube', { a: '0' });
    expect(built.ok).toBe(false);
    // The message names the field and the requirement, without agreeing the gender with the substituted name.
    if (!built.ok) expect(built.error).toBe('Длина ребра: нужно положительное число');
  });
});

describe('sections', () => {
  function cubeFaces(edge: string) {
    const built = sceneFromTemplate('cube', { a: edge });
    if (!built.ok) throw new Error(built.error);
    const resolved = resolveScene(built.scene);
    const faces = computeFigure(built.scene, resolved).faces.map((face) => face.positions);
    const named = resolved.valid.map((p) => ({ id: p.id, name: p.name, position: p.position }));
    return { faces, points: named, byName: new Map(named.map((p) => [p.name, p])) };
  }

  it('the section of a cube by the plane BDA₁ is a triangle', () => {
    const { faces, points, byName } = cubeFaces('4');
    const result = solve('section', {
      slots: { plane: [byName.get('B')!, byName.get('D')!, byName.get('A1')!] },
      faces,
      allPoints: points,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.solution.answerTex).toBe('S = 8\\sqrt{3} \\approx 13,8564');
    expect(result.solution.warnings).toEqual([]);
    expect(result.solution.steps.find((step) => step.id === 'section-polygon')?.note).toContain('треугольник');
  });

  it('the section of a cube through edge midpoints is a regular hexagon', () => {
    const { faces, points, byName } = cubeFaces('4');
    // The midpoints of AB, BC, CC₁ define a regular hexagon with side 2√2,
    // whose area is 12√3.
    const m = P('M', '2', '0', '0');
    const n = P('N', '4', '2', '0');
    const k = P('K', '4', '4', '2');
    void byName;
    const result = solve('section', { slots: { plane: [m, n, k] }, faces, allPoints: points });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.solution.warnings).toEqual([]);
    expect(result.solution.steps.find((step) => step.id === 'section-polygon')?.note).toContain('шестиугольник');
    expect(result.solution.answerTex).toBe('S = 12\\sqrt{3} \\approx 20,7846');
  });

  it('a section by a plane parallel to the base', () => {
    const { faces, points } = cubeFaces('4');
    const m = P('M', '0', '0', '2');
    const n = P('N', '4', '0', '2');
    const k = P('K', '4', '4', '2');
    const result = solve('section', { slots: { plane: [m, n, k] }, faces, allPoints: points });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.solution.answerTex).toBe('S = 16');
    expect(result.solution.warnings).toEqual([]);
    expect(result.solution.steps.find((step) => step.id === 'section-polygon')?.note).toContain('четырёхугольник');
  });

  it('reports when the plane does not meet the figure', () => {
    const { faces, points } = cubeFaces('4');
    const m = P('M', '0', '0', '10');
    const n = P('N', '4', '0', '10');
    const k = P('K', '4', '4', '10');
    const result = solve('section', { slots: { plane: [m, n, k] }, faces, allPoints: points });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('не пересекает');
  });
});

describe('statement fill-in check', () => {
  it('requires the right number of points', () => {
    const result = solve('angle-lines', { slots: { l1: [A], l2: [B, D] } });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('нужно точек: 2');
  });

  it('does not allow repeated points in one object', () => {
    const result = solve('angle-lines', { slots: { l1: [A, A], l2: [B, D] } });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('не должны повторяться');
  });
});

describe('stable step names', () => {
  /** One valid example for each kind of task. */
  const samples: [Parameters<typeof solve>[0], Record<string, Pt[]>][] = [
    ['angle-lines', { l1: [A, B], l2: [A, D] }],
    ['angle-line-plane', { line: [A, C1], plane: [A, B, D] }],
    ['angle-planes', { plane1: [A, B, C], plane2: [A, B, D1] }],
    ['dihedral-edge', { edge: [A, B], p1: [D], p2: [A1] }],
    ['distance-point-plane', { point: [C1], plane: [A, B, D] }],
    ['distance-point-line', { point: [A], line: [B, D] }],
    ['distance-skew-lines', { l1: [A, B], l2: [D, D1] }],
    ['segment-length', { segment: [A, C1] }],
    ['segment-plane-ratio', { plane: [A1, D, C1], from: [B], to: [D1] }],
    ['segment-plane-length', { plane: [A1, D, C1], from: [B], to: [B1] }],
    ['lines-position', { l1: [A, B], l2: [D, D1] }],
    ['lines-position', { l1: [A, C1], l2: [B, D1] }],
    ['lines-position', { l1: [A, B], l2: [D, P('N', '4', '4', '0')] }],
    ['segment-ratio', { s1: [A, C], s2: [A, B] }],
    ['segment-ratio', { s1: [A, B], s2: [P('M', '2', '0', '0'), B] }],
    ['plane-equation', { plane: [A, B, D1] }],
    ['triangle-area', { tri: [A, B, D] }],
    ['tetrahedron-volume', { tetra: [A, B, D, A1] }],
  ];

  it('step names do not repeat within one solution', () => {
    for (const [kind, slots] of samples) {
      const result = solve(kind, { slots });
      expect(result.ok, kind).toBe(true);
      if (!result.ok) continue;
      const ids = result.solution.steps.map((step) => step.id);
      expect(new Set(ids).size, kind).toBe(ids.length);
    }
  });

  it('a length unit adds the scale steps and does not rename the others', () => {
    for (const [kind, slots] of samples) {
      const plain = solve(kind, { slots });
      const scaled = solve(kind, { slots, scale: SYMBOL_SCALE });
      expect(plain.ok && scaled.ok, kind).toBe(true);
      if (!plain.ok || !scaled.ok) continue;

      const before = plain.solution.steps.map((step) => step.id);
      const after = scaled.solution.steps.map((step) => step.id);
      const added = after.filter((id) => !before.includes(id));
      const lost = before.filter((id) => !after.includes(id));

      expect(lost, kind).toEqual([]);
      expect(
        added.every((id) => id === 'scale-normalization' || id === 'scale-restore'),
        kind,
      ).toBe(true);
    }
  });
});

describe('section of a round body', () => {
  const O = P('O', '0', '0', '0');
  const O1 = P('O1', '0', '0', '5');
  const M = P('M', '3', '0', '2');
  const N = P('N', '0', '3', '2');
  const K = P('K', '-3', '0', '2');

  /** A cylinder of radius 2 and height 5 along the z axis — as in the template. */
  const cylinder = {
    id: 'b:cylinder:O|O1:expr(2)',
    label: 'цилиндр OO₁',
    geometry: {
      kind: 'cylinder' as const,
      base: O.position,
      top: O1.position,
      radiusSq: parseExact('4'),
    },
  };

  it('perpendicular to the axis gives a disc, and the area keeps π', () => {
    const result = solve('section', {
      slots: { plane: [M, N, K] },
      targets: { section: cylinder.id },
      bodies: [cylinder],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // π is not replaced by a decimal fraction, but the approximation stands beside it.
    expect(result.solution.answerTex).toBe('S = 4\\pi \\approx 12,5664');
    expect(result.solution.cues.some((cue) => cue.kind === 'circle')).toBe(true);
  });

  it('shows the exact circle radius before using its square in the area', () => {
    const result = solve('section', {
      slots: { plane: [M, N, K] },
      targets: { section: cylinder.id },
      bodies: [{ ...cylinder, geometry: { ...cylinder.geometry, radiusSq: parseExact('2') } }],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.solution.steps.find((step) => step.id === 'body-section-circle')?.lines.join('\n')).toContain('R = r = \\sqrt{2}');
    expect(result.solution.steps.find((step) => step.id === 'body-section-area')?.lines.join('\n')).toContain(
      'S_{\\alpha} = \\pi R^2 = \\pi\\cdot\\left(\\sqrt{2}\\right)^2 = 2\\pi',
    );
  });

  it('the axial section of a cylinder is a rectangle without π', () => {
    const result = solve('section', {
      slots: { plane: [O, O1, M] },
      targets: { section: cylinder.id },
      bodies: [cylinder],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // The rectangle 2r × h = 4 × 5.
    expect(result.solution.answerTex).toBe('S = 20');
  });

  it(`the drawing also shows the neighbouring body's section, but muted`, () => {
    const built = sceneFromTemplate('cube', { a: '4' });
    if (!built.ok) throw new Error(built.error);
    const resolved = resolveScene(built.scene);
    const faces = computeFigure(built.scene, resolved).faces.map((face) => face.positions);

    // A polyhedron is cut while the cylinder stands beside it and is cut by the same plane too.
    const result = solve('section', {
      slots: { plane: [M, N, K] },
      faces,
      bodies: [cylinder],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const circle = result.solution.cues.find((cue) => cue.kind === 'circle');
    expect(circle).toBeDefined();
    // Context, not a result: it has its own muted colour.
    expect(circle?.color).toBe('aux');
    expect(result.solution.cues.some((cue) => cue.kind === 'polygon' && cue.color === 'result')).toBe(true);
  });

  it('a tilted plane is refused with the reason named', () => {
    const tilted = P('T', '0', '0', '4');
    const result = solve('section', {
      slots: { plane: [M, N, tilted] },
      targets: { section: cylinder.id },
      bodies: [cylinder],
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('эллипс');
  });

  it('a plane parallel to the axis is drawn exactly but its area is refused in words, not argued as an axial one', () => {
    // x = 1 cuts the cylinder of radius 2 in a rectangle off the axis.
    const result = solve('section', {
      slots: { plane: [P('A', '1', '0', '0'), P('B', '1', '1', '0'), P('C', '1', '0', '1')] },
      targets: { section: cylinder.id },
      bodies: [cylinder],
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('параллельной оси');
  });

  it('a plane through the apex of a cone is refused in words as well', () => {
    const cone = {
      ...cylinder,
      geometry: { kind: 'cone' as const, base: v3int(0, 0, 0), apex: v3int(0, 0, 5), radiusSq: cylinder.geometry.radiusSq },
    };
    const result = solve('section', {
      slots: { plane: [P('A', '0', '0', '5'), P('B', '1', '0', '0'), P('C', '1', '1', '0')] },
      targets: { section: cone.id },
      bodies: [cone],
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('через вершину');
  });

  it('the polyhedron is cut when no body is chosen, as before', () => {
    const built = sceneFromTemplate('cube', { a: '4' });
    if (!built.ok) throw new Error(built.error);
    const resolved = resolveScene(built.scene);
    const faces = computeFigure(built.scene, resolved).faces.map((face) => face.positions);
    const result = solve('section', {
      slots: { plane: [B, D, A1] },
      faces,
      // There is a body in the scene but no subject is chosen — so the polyhedron is cut.
      bodies: [cylinder],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.solution.question).toContain('Сечение плоскостью');
  });

  /**
   * The heading used to splice in the body's whole description (“Section: cylinder OO₁ of radius 2, height 5”), repeating sizes the statement already states three
   * lines above. It now names the body (genitive, like the volume/surface headings) and
   * the cutting plane — checked on both branches `solveBodySection` can take, since a
   * transverse cut returns a circle and an axial or tilted cut returns a polygon.
   */
  it('heading names the body and the cutting plane, alike for a circular and a polygonal cut', () => {
    const scene = templateScene('cylinder', { r: '2', h: '5' });
    const bodyId = scene.bodies[0].id;
    const bodies = [{ id: bodyId, label: cylinder.label, geometry: cylinder.geometry }];

    const circular = solve('section', { scene, slots: { plane: [M, N, K] }, targets: { section: bodyId }, bodies });
    expect(circular.ok).toBe(true);
    if (circular.ok) expect(circular.solution.question).toBe('Сечение цилиндра OO₁ плоскостью MNK');

    const axial = solve('section', { scene, slots: { plane: [O, O1, M] }, targets: { section: bodyId }, bodies });
    expect(axial.ok).toBe(true);
    if (axial.ok) expect(axial.solution.question).toBe('Сечение цилиндра OO₁ плоскостью OO₁M');
  });

  it("heading falls back to the body's own label without a scene, alike for both branches", () => {
    const circular = solve('section', { slots: { plane: [M, N, K] }, targets: { section: cylinder.id }, bodies: [cylinder] });
    expect(circular.ok).toBe(true);
    if (circular.ok) expect(circular.solution.question).toBe(`Сечение ${cylinder.label} плоскостью MNK`);

    const axial = solve('section', { slots: { plane: [O, O1, M] }, targets: { section: cylinder.id }, bodies: [cylinder] });
    expect(axial.ok).toBe(true);
    if (axial.ok) expect(axial.solution.question).toBe(`Сечение ${cylinder.label} плоскостью OO₁M`);
  });
});

describe('round-solid measurements', () => {
  const O = P('O', '0', '0', '0');
  const O1 = P('O1', '0', '0', '5');
  const bodies = [
    {
      id: 'cylinder',
      label: 'цилиндр OO₁',
      geometry: { kind: 'cylinder' as const, base: O.position, top: O1.position, radiusSq: parseExact('4') },
    },
    {
      id: 'cone',
      label: 'конус с вершиной O₁',
      geometry: { kind: 'cone' as const, base: O.position, apex: O1.position, radiusSq: parseExact('4') },
    },
    {
      id: 'sphere',
      label: 'шар с центром O',
      geometry: { kind: 'sphere' as const, center: O.position, radiusSq: parseExact('4') },
    },
  ];

  const measure = (kind: 'solid-volume' | 'solid-surface-area', id: string, scale?: MeasureScale) =>
    solve(kind, { slots: { body: [] }, targets: { [kind]: id }, bodies, scale });

  it('keeps pi exact in cylinder, cone, and sphere volumes', () => {
    const expected = new Map([
      ['cylinder', 'V = 20\\pi \\approx 62,8319'],
      ['cone', 'V = \\dfrac{20}{3}\\pi \\approx 20,944'],
      ['sphere', 'V = \\dfrac{32}{3}\\pi \\approx 33,5103'],
    ]);
    for (const [id, answerTex] of expected) {
      const result = measure('solid-volume', id);
      expect(result.ok, id).toBe(true);
      if (result.ok) expect(result.solution.answerTex).toBe(answerTex);
    }
  });

  it('includes every base in total surface area and derives the cone slant', () => {
    const cylinder = measure('solid-surface-area', 'cylinder');
    const cone = measure('solid-surface-area', 'cone');
    const sphere = measure('solid-surface-area', 'sphere');
    expect(cylinder.ok && cylinder.solution.answerTex).toBe('S = 28\\pi \\approx 87,9646');
    expect(cone.ok && cone.solution.answerTex).toBe('S_{\\mathrm{tot}} = \\left(4+2\\sqrt{29}\\right)\\pi \\approx 46,4024');
    expect(sphere.ok && sphere.solution.answerTex).toBe('S = 16\\pi \\approx 50,2655');
    if (cylinder.ok) expect(cylinder.solution.steps[0].lines).toContain('r^2=4,\\qquad r=2');
    // The slant substitutes the two squares it adds before it prints their sum.
    if (cone.ok) expect(cone.solution.steps[0].lines).toContain('l^2=r^2+h^2=4+25=29,\\qquad l=\\sqrt{29}');
  });

  it('applies cubic and square dimensions to the two answers', () => {
    const volume = measure('solid-volume', 'cylinder', SYMBOL_SCALE);
    const surface = measure('solid-surface-area', 'cylinder', SYMBOL_SCALE);
    expect(volume.ok && volume.solution.answerTex).toBe('V = 20\\pi\\,a^{3} \\approx 62,8319\\,a^{3}');
    expect(surface.ok && surface.solution.answerTex).toBe('S = 28\\pi\\,a^{2} \\approx 87,9646\\,a^{2}');
    const cone = measure('solid-surface-area', 'cone', SYMBOL_SCALE);
    expect(cone.ok && cone.solution.steps.at(-1)?.lines[0]).toBe('{S_{\\mathrm{tot}}}={S_{\\mathrm{tot}}}_0\\,a^{2}');
  });

  it('refuses a round solid the scene no longer has', () => {
    const missing = solve('solid-volume', { slots: { body: [] }, targets: { 'solid-volume': 'gone' }, bodies });
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.error).toContain('больше не существует');
  });

  it('measures the polyhedron when no body is chosen, and refuses when there is no surface', () => {
    // An empty body field means the figure, and an empty scene has no figure either:
    // the refusal has to name what is missing rather than answer with a zero (D-069).
    const nothing = solve('solid-volume', { slots: { body: [] }, bodies });
    expect(nothing.ok).toBe(false);
    if (!nothing.ok) expect(nothing.error).toContain('выпуклая фигура');
    const blocked = solve('solid-surface-area', { slots: { body: [] }, bodies, surfaceError: 'Операция недоступна: вершин мало' });
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.error).toBe('Операция недоступна: вершин мало');
  });
});

/*
 * No step of a solution blanks the drawing.
 *
 * A step with an empty set of cues erased from the scene everything the previous one had
 * built: the teacher walked through the solution with the «Следующий шаг» button, reached the
 * arithmetic — «скалярное произведение», «длины векторов» — and was left in front of the
 * class with an empty figure, although they were talking about exactly the same vectors. The
 * solver sets a step's drawing, so the rule is checked here: every step has its own subject
 * of discussion, and it is named explicitly.
 *
 * The check runs over a corpus that must cover every kind of task and both branches of the
 * solvers that diverge: integer and irrational coefficients, a degenerate triangle, a circle
 * and a polygon in a section, the normalisation of the scale `a`.
 */
describe('step drawing', () => {
  const prism = sceneFromTemplate('prism', { n: '6', a: '2', h: '5', origin: 'vertex' });
  if (!prism.ok) throw new Error(prism.error);
  const prismPoints = toSolvePoints(computeFigure(prism.scene, resolveScene(prism.scene)));
  const at = (name: string): Pt => {
    const point = prismPoints.find((candidate) => candidate.name === name);
    if (!point) throw new Error(`нет точки ${name}`);
    return point;
  };

  const cube = sceneFromTemplate('cube', { a: '4' });
  if (!cube.ok) throw new Error(cube.error);
  const cubeResolved = resolveScene(cube.scene);
  const cubePoints = toSolvePoints(computeFigure(cube.scene, cubeResolved));
  const cubeFaces = computeFigure(cube.scene, cubeResolved).faces.map((face) => face.positions);

  // The centre of the cube as a point of the scene: the construction tasks stand on a scene.
  const withCentre = addPoint(cube.scene, { name: 'K', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'C1' } });
  const centreFigure = computeFigure(withCentre.scene, resolveScene(withCentre.scene));
  const centrePoints = toSolvePoints(centreFigure);
  const centre = centrePoints.find((point) => point.id === withCentre.id) as Pt;
  const centreBase = { faces: centreFigure.faces.map((face) => face.positions), allPoints: centrePoints, scene: withCentre.scene };

  const O = P('O', '0', '0', '0');
  const O1 = P('O1', '0', '0', '5');
  const cylinder = {
    id: 'cylinder',
    label: 'цилиндр OO₁',
    geometry: { kind: 'cylinder' as const, base: O.position, top: O1.position, radiusSq: parseExact('4') },
  };

  const corpus: { name: string; kind: TaskKind; input: Parameters<typeof solve>[1] }[] = [
    { name: 'perpendicular lines', kind: 'angle-lines', input: { slots: { l1: [A, C1], l2: [B, D] } } },
    { name: 'nonperpendicular lines with independent lengths', kind: 'angle-lines', input: { slots: { l1: [A, B], l2: [A, C1] } } },
    { name: 'угол прямой с плоскостью', kind: 'angle-line-plane', input: { slots: { line: [A, A1], plane: [B, D, C1] } } },
    { name: 'угол между плоскостями', kind: 'angle-planes', input: { slots: { plane1: [A, B, C], plane2: [B, D, C1] } } },
    { name: 'двугранный угол', kind: 'dihedral-edge', input: { slots: { edge: [A, B], p1: [D], p2: [A1] } } },
    {
      name: 'расстояние до плоскости, целые коэффициенты',
      kind: 'distance-point-plane',
      input: { slots: { point: [A], plane: [B, D, C1] } },
    },
    {
      name: 'расстояние до плоскости, иррациональная нормаль',
      kind: 'distance-point-plane',
      input: { slots: { point: [at('A1')], plane: [at('A'), at('C'), at('D1')] } },
    },
    { name: 'расстояние до прямой', kind: 'distance-point-line', input: { slots: { point: [A], line: [B, D] } } },
    { name: 'расстояние между скрещивающимися', kind: 'distance-skew-lines', input: { slots: { l1: [A, A1], l2: [B, D] } } },
    { name: 'length of a segment', kind: 'segment-length', input: { slots: { segment: [A, C1] } } },
    { name: 'ratio of two lengths', kind: 'segment-ratio', input: { slots: { s1: [A, C1], s2: [A, B] } } },
    { name: 'proof: parallel lines', kind: 'prove-lines-parallel', input: { slots: { l1: [A, B], l2: [D, C] } } },
    {
      name: 'proof: a line parallel to a plane',
      kind: 'prove-line-plane-parallel',
      input: { slots: { line: [A, A1], plane: [D, D1, C1] } },
    },
    { name: 'proof: parallel planes', kind: 'prove-planes-parallel', input: { slots: { plane1: [A, B, C], plane2: [A1, B1, C1] } } },
    { name: 'proof: skew lines', kind: 'prove-lines-skew', input: { slots: { l1: [A, B], l2: [C, C1] } } },
    { name: 'proof: three segments meet', kind: 'prove-segments-concurrent', input: { slots: { s1: [A, C1], s2: [B, D1], s3: [C, A1] } } },
    { name: 'plane divides a segment', kind: 'segment-plane-ratio', input: { slots: { plane: [A1, D, C1], from: [B], to: [D1] } } },
    {
      name: 'length to the meeting on an extension',
      kind: 'segment-plane-length',
      input: { slots: { plane: [A1, D, C1], from: [B], to: [B1] } },
    },
    {
      name: 'length to a plane through the start',
      kind: 'segment-plane-length',
      input: { slots: { plane: [A, B, C1], from: [A], to: [A1] } },
    },
    { name: 'skew lines', kind: 'lines-position', input: { slots: { l1: [A, B], l2: [C, C1] } } },
    { name: 'intersecting lines', kind: 'lines-position', input: { slots: { l1: [A, C1], l2: [B, D1] } } },
    { name: 'parallel lines', kind: 'lines-position', input: { slots: { l1: [A, B], l2: [D, C] } } },
    { name: 'coincident lines', kind: 'lines-position', input: { slots: { l1: [A, B], l2: [A, P('M', '2', '0', '0')] } } },
    { name: 'ratio of parallel segments', kind: 'segment-ratio', input: { slots: { s1: [A, B], s2: [P('M', '2', '0', '0'), B] } } },
    { name: 'plane equation from equal intercepts', kind: 'plane-equation', input: { slots: { plane: [B, D, C1] } } },
    { name: 'plane equation from an integer normal', kind: 'plane-equation', input: { slots: { plane: [B, C, D1] } } },
    { name: 'уравнение плоскости с корнями', kind: 'plane-equation', input: { slots: { plane: [at('A'), at('C'), at('D1')] } } },
    { name: 'площадь треугольника', kind: 'triangle-area', input: { slots: { tri: [B, D, C1] } } },
    { name: 'вырожденный треугольник', kind: 'triangle-area', input: { slots: { tri: [A, B, P('X', '8', '0', '0')] } } },
    { name: 'объём тетраэдра', kind: 'tetrahedron-volume', input: { slots: { tetra: [A, B, D, A1] } } },
    { name: 'компланарный тетраэдр', kind: 'tetrahedron-volume', input: { slots: { tetra: [A, B, C, D] } } },
    {
      name: 'отношение объёмов тетраэдра и куба',
      kind: 'volume-ratio',
      input: {
        slots: {},
        targetSlots: { numerator: 'polyhedron-A+A1+B+D', denominator: 'figure' },
        polyhedra: [
          {
            id: 'polyhedron-A+A1+B+D',
            label: 'тетраэдр ABDA₁',
            name: 'ABDA₁',
            refs: ['A', 'B', 'D', 'A1'],
            faces: [
              [A, B, D],
              [A, B, A1],
              [A, D, A1],
              [B, D, A1],
            ].map((face) => face.map((point) => point.position)),
            error: null,
          },
        ],
        faces: cubeFaces,
        allPoints: cubePoints,
      },
    },
    {
      name: 'объём круглого тела',
      kind: 'solid-volume',
      input: { slots: { body: [] }, targets: { 'solid-volume': 'cylinder' }, bodies: [cylinder] },
    },
    {
      name: 'поверхность круглого тела',
      kind: 'solid-surface-area',
      input: { slots: { body: [] }, targets: { 'solid-surface-area': 'cylinder' }, bodies: [cylinder] },
    },
    { name: 'сечение многогранника', kind: 'section', input: { slots: { plane: [B, D, A1] }, faces: cubeFaces, allPoints: cubePoints } },
    { name: 'вид многогранника — куб', kind: 'polyhedron-kind', input: { slots: { body: [] }, faces: cubeFaces, allPoints: cubePoints } },
    {
      name: 'вид сечения — треугольник',
      kind: 'section-kind',
      input: { slots: { plane: [B, D, A1] }, faces: cubeFaces, allPoints: cubePoints },
    },
    {
      name: 'вид сечения — прямоугольник',
      kind: 'section-kind',
      input: { slots: { plane: [A, C, C1] }, faces: cubeFaces, allPoints: cubePoints },
    },
    {
      name: 'построить сечение — треугольник',
      kind: 'construct-section',
      input: { slots: { plane: [B, D, A1] }, faces: cubeFaces, allPoints: cubePoints },
    },
    {
      name: 'построить сечение — прямоугольник',
      kind: 'construct-section',
      input: { slots: { plane: [A, C, C1] }, faces: cubeFaces, allPoints: cubePoints },
    },
    {
      name: 'параллельные сечения через скрещивающиеся прямые',
      kind: 'construct-parallel-sections',
      input: { slots: { l1: [A, C], l2: [B, C1] }, faces: cubeFaces, allPoints: cubePoints },
    },
    {
      name: 'прямая через точку параллельно прямой',
      kind: 'construct-parallel-line',
      input: { slots: { point: [centre], line: [A, B] }, ...centreBase },
    },
    {
      name: 'проекция точки на грань вдоль ребра',
      kind: 'construct-projection',
      input: { slots: { point: [centre], direction: [A, B], plane: [B, C, C1] }, ...centreBase },
    },
    {
      name: 'точка уже в плоскости проекции',
      kind: 'construct-projection',
      input: { slots: { point: [A], direction: [A, A1], plane: [A, B, C] }, ...centreBase },
    },
    {
      name: 'сечение тела — круг',
      kind: 'section',
      input: {
        slots: { plane: [P('M', '3', '0', '2'), P('N', '0', '3', '2'), P('K', '-3', '0', '2')] },
        targets: { section: cylinder.id },
        bodies: [cylinder],
      },
    },
    {
      name: 'сечение тела — прямоугольник',
      kind: 'section',
      input: {
        slots: { plane: [P('M', '2', '0', '0'), P('N', '-2', '0', '0'), P('K', '2', '0', '5')] },
        targets: { section: cylinder.id },
        bodies: [cylinder],
      },
    },
  ];

  const solved = (entry: (typeof corpus)[number], scale?: MeasureScale): SolveOutcome =>
    solve(entry.kind, scale ? { ...entry.input, scale } : entry.input);

  it('covers every kind that has a coordinate argument', () => {
    expect(new Set(corpus.map((entry) => entry.kind))).toEqual(
      new Set(TASK_SPECS.filter((spec) => KIND_METHODS[spec.kind].includes('coordinate')).map((spec) => spec.kind)),
    );
  });

  it('covers every solver step, including both branches of those that diverge', () => {
    const ids = new Set<string>();
    for (const entry of corpus) {
      for (const scale of [undefined, SYMBOL_SCALE]) {
        const outcome = solved(entry, scale);
        if (outcome.ok) for (const step of outcome.solution.steps) ids.add(step.id);
      }
    }
    // Steps that used to leave the drawing empty: the corpus must reach each of them,
    // otherwise the check below is green by oversight.
    for (const id of [
      'dot-product',
      'lengths',
      'dot-and-lengths',
      'substitute-distance',
      'distance-via-projection',
      'cross-product',
      'distance',
      'equal-intercepts',
      'free-term',
      'check',
      'plane-equation',
      'degenerate-cross-product',
      'scale-normalization',
      'segment-vector',
      'segment-length',
      'collinear-vectors',
      'first-length',
      'second-length',
      'lengths-ratio',
      'directions-cross',
      'parallel-or-same',
      'mixed-product',
      'meeting-point',
      'line-parameter',
      'meeting-parameter',
      'division-ratio',
      'meeting-distance',
    ]) {
      expect(ids, id).toContain(id);
    }
  });

  it('every step has its own subject of discussion', () => {
    for (const entry of corpus) {
      for (const scale of [undefined, SYMBOL_SCALE]) {
        const outcome = solved(entry, scale);
        expect(outcome.ok, entry.name).toBe(true);
        if (!outcome.ok) continue;
        const label = scale ? `${entry.name} в масштабе a` : entry.name;
        for (const step of outcome.solution.steps) {
          expect(step.cues.length, `${label}: шаг «${step.title}»`).toBeGreaterThan(0);
        }
        expect(outcome.solution.cues.length, `${label}: итоговый чертёж`).toBeGreaterThan(0);
      }
    }
  });
});

describe('name in the solution', () => {
  /**
   * The same A₁ is read in two places and is therefore written as two entries: the question
   * and the label on the drawing are plain text, the derivation is a KaTeX formula, where a
   * subscript sign would be a separate full-height letter.
   */
  it('the question and the highlight carry a Unicode subscript, the derivation a TeX subscript', () => {
    const result = solve('angle-lines', { slots: { l1: [A, C1], l2: [B, D] } });
    if (!result.ok) throw new Error(result.error);
    expect(result.solution.question).toBe('Угол между прямыми AC₁ и BD');
    expect(result.solution.cues.some((cue) => 'label' in cue && cue.label === 'AC₁')).toBe(true);
    const lines = result.solution.steps.flatMap((step) => step.lines).join(' ');
    expect(lines).toContain('C_{1}');
    expect(lines).not.toContain('C₁');
  });

  it('section vertices are labelled in the drawing as they are named in the derivation', () => {
    const built = sceneFromTemplate('cube', { a: '4' });
    if (!built.ok) throw new Error(built.error);
    const resolved = resolveScene(built.scene);
    const geometry = computeFigure(built.scene, resolved);
    const points = toSolvePoints(geometry);
    const named = (name: string) => {
      const point = points.find((candidate) => candidate.name === name);
      if (!point) throw new Error(`нет точки ${name}`);
      return point;
    };
    const outcome = solve('section', {
      slots: { plane: [named('B'), named('D'), named('A1')] },
      faces: geometry.faces.map((face) => face.positions),
      allPoints: points,
    });
    if (!outcome.ok) throw new Error(outcome.error);
    const step = outcome.solution.steps.find((candidate) => candidate.id === 'section-polygon');
    expect(step?.lines.join(' ')).toContain('A_{1}');
    expect(step?.cues.some((cue) => cue.kind === 'point' && cue.label === 'A₁')).toBe(true);
  });
});

/*
 * A plane that is a coordinate plane has the coordinate for its distance, and the solution says so
 * instead of building a normal, an equation and a quotient by one. Every face plane of the box,
 * through each of its other vertices, over three sizes.
 */
describe('the distance to a coordinate plane', () => {
  const vertices = (a: string, b: string, c: string) => ({
    A: P('A', '0', '0', '0'),
    B: P('B', a, '0', '0'),
    C: P('C', a, b, '0'),
    D: P('D', '0', b, '0'),
    A1: P('A1', '0', '0', c),
    B1: P('B1', a, '0', c),
    C1: P('C1', a, b, c),
    D1: P('D1', '0', b, c),
  });
  it('reads the coordinate off for the three planes through the origin', () => {
    for (const [a, b, c] of [
      ['4', '4', '4'],
      ['3', '4', '12'],
      ['1', '√3', '5/2'],
    ]) {
      const v = vertices(a, b, c);
      const planes: [Pt[], 'x' | 'y' | 'z'][] = [
        [[v.A, v.B, v.C], 'z'],
        [[v.A, v.B, v.B1], 'y'],
        [[v.A, v.D, v.D1], 'x'],
      ];
      for (const [plane, axis] of planes)
        for (const point of Object.values(v)) {
          if (plane.includes(point)) continue;
          const result = solve('distance-point-plane', { slots: { point: [point], plane }, method: 'coordinate' });
          if (!result.ok) throw new Error(result.error);
          const ids = result.solution.steps.map((step) => step.id);
          expect(ids, `${a},${b},${c} ${point.name} ${axis}`).toContain('distance-coordinate-plane');
          expect(ids).not.toContain('plane-normal');
          expect(ids).not.toContain('substitute-distance');
          expect(
            result.solution.answerTex.startsWith(`d = ${radToTex(radAbs(point.position[axis]))}`),
            `${a},${b},${c} ${point.name} ${axis}`,
          ).toBe(true);
        }
    }
  });

  it('keeps the formula for a plane that is not a coordinate plane and writes the zero free term', () => {
    const result = solve('distance-point-plane', { slots: { point: [B1], plane: [A, D1, C] }, method: 'coordinate' });
    if (!result.ok) throw new Error(result.error);
    const line = result.solution.steps.find((step) => step.id === 'substitute-distance')!.lines[1];
    expect(line).toContain('+1\\cdot4+0\\right|');
  });
});

/*
 * No explanation of the three angle formulas outgrows its column, whichever branch of the
 * sentence is printed: parallel and perpendicular directions, a negative scalar product that
 * reverses a vector, a projection that is a point. The sweep is every line against every line,
 * every line against every plane and every plane against every plane of a box.
 */
describe('the angle notes stay inside the reading budget', () => {
  const box = (() => {
    const built = sceneFromTemplate('box', { a: '3', b: '4', c: '12' });
    if (!built.ok) throw new Error(built.error);
    return toSolvePoints(computeFigure(built.scene, resolveScene(built.scene)));
  })();
  const pairs = box.flatMap((p, i) => box.slice(i + 1).map((q) => [p, q]));
  const triples = box.flatMap((p, i) => box.slice(i + 1).flatMap((q, j) => box.slice(i + j + 2).map((r) => [p, q, r])));
  const longNotes = (kind: Parameters<typeof solve>[0], slots: Record<string, Pt[]>): string[] => {
    const result = solve(kind, { slots, method: 'coordinate' });
    if (!result.ok) return [];
    return result.solution.steps.filter((step) => (step.note ?? '').length > NOTE_BUDGET).map((step) => `${kind} ${step.title}`);
  };
  it('holds for lines, line and plane, and two planes', () => {
    const long = new Set<string>();
    for (const [i, l1] of pairs.entries()) {
      for (const l2 of pairs.slice(i + 1)) longNotes('angle-lines', { l1, l2 }).forEach((entry) => long.add(entry));
      for (const plane of triples) longNotes('angle-line-plane', { line: l1, plane }).forEach((entry) => long.add(entry));
    }
    for (const [i, plane1] of triples.entries())
      for (const plane2 of triples.slice(i + 1)) {
        longNotes('angle-planes', { plane1, plane2 }).forEach((entry) => long.add(entry));
      }
    expect([...long]).toEqual([]);
  });
});

describe('a plane equation with roots is divided by the common rational factor', () => {
  it('prints the reduced normal and no parenthesised negative free term, for every prism size', () => {
    for (const a of ['2', '6', '3/2', '10'])
      for (const h of ['1', '8', '7/3']) {
        const built = sceneFromTemplate('prism', { n: '3', a, h });
        if (!built.ok) throw new Error(built.error);
        const points = toSolvePoints(computeFigure(built.scene, resolveScene(built.scene)));
        const [pa1, pb, pc] = [points[3], points[1], points[2]];
        const result = solve('plane-equation', {
          slots: { plane: [pa1, pb, pc] },
          scene: built.scene,
          allPoints: points,
          method: 'coordinate',
        });
        if (!result.ok) throw new Error(result.error);
        const raw = vCross(vSub(pb.position, pa1.position), vSub(pc.position, pa1.position));
        const reduced = simplifyDirection(raw).vector;
        const normal = result.solution.steps.find((step) => step.id === 'plane-normal')!;
        expect(normal.lines.at(-1), `${a}/${h}`).toBe(`\\vec{n} = ${vecToTex(reduced)}`);
        expect(result.solution.answerTex).not.toMatch(/\\left\(-/);
      }
  });
});
