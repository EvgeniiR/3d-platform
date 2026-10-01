import { describe, expect, it } from 'vitest';
import { parseExact } from '../math/parse';
import { radToPlain } from '../math/format';
import { SYMBOL_SCALE, type MeasureScale } from '../math/dimension';
import { addPoint, resolveScene, sceneFromTemplate } from '../model/scene';
import { computeFigure, faceBoundaryEdges, toSolvePoints } from '../model/figure';
import { solve } from './solvers';
import { TASK_SPECS, type Pt, type SolveOutcome, type TaskKind } from './types';

function P(name: string, x: string, y: string, z: string): Pt {
  return { id: name, name, position: { x: parseExact(x), y: parseExact(y), z: parseExact(z) } };
}

/** Куб с ребром 4, вершина A в начале координат. */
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

describe('углы', () => {
  it('диагонали куба AC₁ и BD перпендикулярны', () => {
    expect(answer('angle-lines', { l1: [A, C1], l2: [B, D] })).toBe('\\varphi = 90^\\circ');
  });

  it('угол между AB и AC₁ в кубе', () => {
    // cos φ = 4·4/(4·4√3) = 1/√3 = √3/3
    const tex = answer('angle-lines', { l1: [A, B], l2: [A, C1] });
    expect(tex).toContain('\\operatorname{arccos}\\left(\\dfrac{\\sqrt{3}}{3}\\right)');
  });

  it('угол между рёбрами куба равен 60° для AB₁ и BC₁', () => {
    // AB₁ = (4;0;4), BC₁ = (0;4;4) → cos φ = 16/(4√2·4√2) = 1/2
    expect(answer('angle-lines', { l1: [A, B1], l2: [B, C1] })).toBe('\\varphi = 60^\\circ');
  });

  it('угол между прямой AA₁ и плоскостью BDC₁', () => {
    // n = (1;1;−1), sin φ = 4/(4√3) = √3/3
    const tex = answer('angle-line-plane', { line: [A, A1], plane: [B, D, C1] });
    expect(tex).toContain('\\operatorname{arcsin}\\left(\\dfrac{\\sqrt{3}}{3}\\right)');
  });

  it('угол между основанием и плоскостью BDC₁', () => {
    const tex = answer('angle-planes', { plane1: [A, B, C], plane2: [B, D, C1] });
    expect(tex).toContain('\\operatorname{arccos}\\left(\\dfrac{\\sqrt{3}}{3}\\right)');
  });

  it('двугранный угол при ребре AB между основанием и боковой гранью равен 90°', () => {
    expect(answer('dihedral-edge', { edge: [A, B], p1: [D], p2: [A1] })).toBe('\\varphi = 90^\\circ');
  });

  it('двугранный угол может быть тупым', () => {
    const M = P('M', '0', '0', '0');
    const N = P('N', '1', '0', '0');
    const first = P('P', '0', '1', '0');
    const second = P('Q', '0', '-1', '1');
    // u = (0;1;0), v = (0;−1;1) → cos φ = −√2/2 → 135°
    expect(answer('dihedral-edge', { edge: [M, N], p1: [first], p2: [second] })).toBe('\\varphi = 135^\\circ');
  });

  it('двугранный угол в правильной четырёхугольной пирамиде', () => {
    // Основание со стороной 2, высота 1: угол при ребре основания равен 45°
    const base1 = P('A', '-1', '-1', '0');
    const base2 = P('B', '1', '-1', '0');
    const opposite = P('D', '-1', '1', '0');
    const apex = P('S', '0', '0', '1');
    expect(answer('dihedral-edge', { edge: [base1, base2], p1: [opposite], p2: [apex] })).toBe('\\varphi = 45^\\circ');
  });
});

describe('расстояния', () => {
  it('от вершины A до плоскости BDC₁ в кубе с ребром 4', () => {
    // x + y − z − 4 = 0, d = 4/√3 = 4√3/3
    expect(answer('distance-point-plane', { point: [A], plane: [B, D, C1] })).toBe(
      'd = \\dfrac{4\\sqrt{3}}{3} \\approx 2,3094',
    );
  });

  it('от вершины A до плоскости A₁BD', () => {
    // n = (1;1;1), плоскость x + y + z − 4 = 0, d = 4/√3
    expect(answer('distance-point-plane', { point: [A], plane: [A1, B, D] })).toBe(
      'd = \\dfrac{4\\sqrt{3}}{3} \\approx 2,3094',
    );
  });

  it('от точки до прямой', () => {
    // Расстояние от A до прямой BD в основании: половина диагонали = 2√2
    expect(answer('distance-point-line', { point: [A], line: [B, D] })).toBe('d = 2\\sqrt{2} \\approx 2,8284');
  });

  it('между скрещивающимися прямыми AA₁ и BD', () => {
    expect(answer('distance-skew-lines', { l1: [A, A1], l2: [B, D] })).toBe('d = 2\\sqrt{2} \\approx 2,8284');
  });

  it('между скрещивающимися диагоналями A₁B и D₁C₁', () => {
    // Обе лежат в разных гранях; проверяем, что решение получается точным
    const result = solve('distance-skew-lines', { slots: { l1: [A1, B], l2: [D1, C1] } });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.solution.answerTex).toContain('d = ');
  });

  it('сообщает, что для параллельных прямых нужна другая задача', () => {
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

  it('agrees between the coordinate and the geometric argument on the cube', () => {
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
      if (!coordinate.ok || !geometric.ok) throw new Error(`${kind}: ${!coordinate.ok ? coordinate.error : !geometric.ok ? geometric.error : ''}`);
      expect(geometric.solution.answerTex, kind).toBe(coordinate.solution.answerTex);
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
    expect(solution.answerTex).toBe('AC_{1}\\cap BD_{1}=K,\\quad \\overrightarrow{AK}=\\dfrac{1}{2}\\,\\overrightarrow{AC_{1}}');
    expect(solution.steps.at(-1)?.defines).toBe('K');
    expect(solution.steps.at(-1)?.title).toBe('Точка пересечения');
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
    expect(result.solution.answerTex).toBe('AC_{1}\\cap BD_{1}=O');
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
    expect(beyondEnd.solution.answerTex).toBe('AM\\cap HI=K,\\quad \\overrightarrow{AK}=3\\,\\overrightarrow{AM}');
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
  const ask = (kind: 'segment-plane-ratio' | 'segment-plane-length', plane: Pt[], from: Pt, to: Pt, extra: Partial<Parameters<typeof solve>[1]> = {}) => {
    const result = solve(kind, { slots: { plane, from: [from], to: [to] }, ...extra });
    if (!result.ok) throw new Error(result.error);
    return result.solution;
  };

  it('divides BD₁ by the plane A₁DC₁ two to one, in the steps of the method', () => {
    const solution = ask('segment-plane-ratio', [A1, D, C1], B, D1);
    expect(solution.answerTex).toBe('BK:KD_{1} = 2:1');
    expect(solution.steps.map((step) => step.id)).toEqual(['coords', 'plane-equation', 'line-parameter', 'meeting-parameter', 'division-ratio']);
    expect(solution.steps[1].title).toBe('Плоскость A₁DC₁');
    // K is drawn from the step that finds it, and named as the step that defines it.
    expect(solution.steps.map((step) => step.defines)).toEqual([undefined, undefined, undefined, 'K', undefined]);
    expect(solution.steps.slice(0, 3).flatMap((step) => step.cues).some((cue) => cue.kind === 'point' && cue.label === 'K')).toBe(false);
    expect(solution.question).toBe('Отношение, в котором плоскость A₁DC₁ делит отрезок BD₁, считая от B');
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
    if (!outside.ok) expect(outside.error).toContain('Расстояние до этой точки находит задача «Длина отрезка до точки пересечения с плоскостью».');
    const same = solve('segment-plane-length', { slots: { plane: [A, B, C], from: [A1], to: [A1] } });
    expect(same.ok).toBe(false);
  });

  it('refuses the geometric method on a bare set of points, with the way out', () => {
    const result = solve('segment-plane-ratio', { method: 'synthetic', slots: { plane: [A1, D, C1], from: [B], to: [D1] } });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/выберите координатно-векторный метод, а сечение можно построить и методом следов\.$/);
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

describe('плоскости, площади, объёмы', () => {
  it('уравнение плоскости BDC₁', () => {
    expect(answer('plane-equation', { plane: [B, D, C1] })).toBe('x+y-z-4 = 0');
  });

  it('уравнение плоскости основания', () => {
    expect(answer('plane-equation', { plane: [A, B, C] })).toBe('z = 0');
  });

  it('площадь треугольника BDC₁', () => {
    expect(answer('triangle-area', { tri: [B, D, C1] })).toBe('S = 8\\sqrt{3} \\approx 13,8564');
  });

  it('площадь треугольника со стороной 4 и прямым углом', () => {
    expect(answer('triangle-area', { tri: [A, B, D] })).toBe('S = 8');
  });

  it('объём тетраэдра ABDA₁', () => {
    expect(answer('tetrahedron-volume', { tetra: [A, B, D, A1] })).toBe('V = \\dfrac{32}{3} \\approx 10,6667');
  });

  it('распознаёт компланарные точки', () => {
    const result = solve('tetrahedron-volume', { slots: { tetra: [A, B, C, D] } });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.solution.answerTex).toBe('V = 0');
      expect(result.solution.warnings).toEqual([]);
      expect(result.solution.steps.find(step => step.id === 'triple-product')?.note).toContain('одной плоскости');
    }
  });
});

describe('один положительный масштаб a', () => {
  it('оставляет углы безразмерными и объясняет нормировку', () => {
    const result = solve('angle-lines', { slots: { l1: [A, B], l2: [A, D] }, scale: SYMBOL_SCALE });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.solution.answerTex).toBe('\\varphi = 90^\\circ');
    expect(result.solution.steps[0].title).toBe('Нормировка масштаба');
  });

  it('возвращает a, a² и a³ только в размерные ответы', () => {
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

  it('пишет уравнение плоскости в нормированных координатах', () => {
    const result = solve('plane-equation', { slots: { plane: [B, D, C1] }, scale: SYMBOL_SCALE });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.solution.answerTex).toContain('X+Y-Z-4 = 0');
    expect(result.solution.answerTex).toContain('X=\\dfrac{x}{a}');
  });
});

describe('подписи вершин сечения', () => {
  it('нумеруются подряд, даже когда часть вершин совпала с точками сцены', () => {
    // Прежде номер вершины брался из места в обходе, и там, где вершина совпадала с
    // точкой M, номер выпадал: «P₁, M, P₃, P₄» читается как потерянная вершина.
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

describe('шаблоны фигур', () => {
  function figureOf(templateId: string, params: Record<string, string>) {
    const built = sceneFromTemplate(templateId, params);
    if (!built.ok) throw new Error(built.error);
    const resolved = resolveScene(built.scene);
    expect(resolved.errors).toEqual([]);
    return { scene: built.scene, resolved };
  }

  it('куб получает восемь вершин и двенадцать рёбер', () => {
    const { scene } = figureOf('cube', { a: '4' });
    expect(scene.points.map((p) => p.name)).toEqual(['A', 'B', 'C', 'D', 'A1', 'B1', 'C1', 'D1']);
    expect(scene.segments).toHaveLength(0);
    const geometry = computeFigure(scene, resolveScene(scene));
    expect(geometry.faces).toHaveLength(6);
    expect(faceBoundaryEdges(geometry.faces)).toHaveLength(12);
  });

  it('правильная шестиугольная призма получает точные координаты с √3', () => {
    const { scene, resolved } = figureOf('prism', { n: '6', a: '2', h: '5', origin: 'vertex' });
    expect(scene.points).toHaveLength(12);
    const byName = new Map(resolved.valid.map((p) => [p.name, p.position]));
    expect(radToPlain(byName.get('C')!.x)).toBe('3');
    expect(radToPlain(byName.get('C')!.y)).toBe('√3');
    expect(radToPlain(byName.get('D')!.y)).toBe('2√3');
    // Сторона основания действительно равна 2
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

  it('правильный тетраэдр имеет все рёбра одной длины', () => {
    const { resolved } = figureOf('tetrahedron', { a: '4' });
    const byName = new Map(resolved.valid.map((p) => [p.name, p.position]));
    const pointOf = (name: string): Pt => ({ id: name, name, position: byName.get(name)! });
    // Все шесть рёбер: длина 4 ⇒ площадь каждой грани 4√3
    expect(answer('triangle-area', { tri: [pointOf('A'), pointOf('B'), pointOf('C')] })).toBe(
      'S = 4\\sqrt{3} \\approx 6,9282',
    );
    expect(answer('triangle-area', { tri: [pointOf('A'), pointOf('B'), pointOf('D')] })).toBe(
      'S = 4\\sqrt{3} \\approx 6,9282',
    );
    expect(answer('triangle-area', { tri: [pointOf('B'), pointOf('C'), pointOf('D')] })).toBe(
      'S = 4\\sqrt{3} \\approx 6,9282',
    );
  });

  it('правильный октаэдр имеет рёбра заданной длины', () => {
    const { resolved } = figureOf('octahedron', { a: '2' });
    const byName = new Map(resolved.valid.map((p) => [p.name, p.position]));
    const pointOf = (name: string): Pt => ({ id: name, name, position: byName.get(name)! });
    // Грань правильного октаэдра — равносторонний треугольник со стороной 2: S = √3
    expect(answer('triangle-area', { tri: [pointOf('A'), pointOf('B'), pointOf('S')] })).toBe(
      'S = \\sqrt{3} \\approx 1,7321',
    );
  });

  it('отклоняет неположительные параметры', () => {
    const built = sceneFromTemplate('cube', { a: '0' });
    expect(built.ok).toBe(false);
    // Сообщение называет поле и требование, не согласуя род с подставленным именем.
    if (!built.ok) expect(built.error).toBe('Длина ребра: нужно положительное число');
  });
});

describe('сечения', () => {
  function cubeFaces(edge: string) {
    const built = sceneFromTemplate('cube', { a: edge });
    if (!built.ok) throw new Error(built.error);
    const resolved = resolveScene(built.scene);
    const faces = computeFigure(built.scene, resolved).faces.map((face) => face.positions);
    const named = resolved.valid.map((p) => ({ id: p.id, name: p.name, position: p.position }));
    return { faces, points: named, byName: new Map(named.map((p) => [p.name, p])) };
  }

  it('сечение куба плоскостью BDA₁ — треугольник', () => {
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
    expect(result.solution.steps.find(step => step.id === 'section-polygon')?.note).toContain('треугольник');
  });

  it('сечение куба через середины рёбер — правильный шестиугольник', () => {
    const { faces, points, byName } = cubeFaces('4');
    // Середины AB, BC, CC₁ задают правильный шестиугольник со стороной 2√2,
    // его площадь равна 12√3.
    const m = P('M', '2', '0', '0');
    const n = P('N', '4', '2', '0');
    const k = P('K', '4', '4', '2');
    void byName;
    const result = solve('section', { slots: { plane: [m, n, k] }, faces, allPoints: points });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.solution.warnings).toEqual([]);
    expect(result.solution.steps.find(step => step.id === 'section-polygon')?.note).toContain('шестиугольник');
    expect(result.solution.answerTex).toBe('S = 12\\sqrt{3} \\approx 20,7846');
  });

  it('сечение плоскостью, параллельной основанию', () => {
    const { faces, points } = cubeFaces('4');
    const m = P('M', '0', '0', '2');
    const n = P('N', '4', '0', '2');
    const k = P('K', '4', '4', '2');
    const result = solve('section', { slots: { plane: [m, n, k] }, faces, allPoints: points });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.solution.answerTex).toBe('S = 16');
    expect(result.solution.warnings).toEqual([]);
    expect(result.solution.steps.find(step => step.id === 'section-polygon')?.note).toContain('четырёхугольник');
  });

  it('сообщает, если плоскость не пересекает фигуру', () => {
    const { faces, points } = cubeFaces('4');
    const m = P('M', '0', '0', '10');
    const n = P('N', '4', '0', '10');
    const k = P('K', '4', '4', '10');
    const result = solve('section', { slots: { plane: [m, n, k] }, faces, allPoints: points });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('не пересекает');
  });
});

describe('проверка заполнения условия', () => {
  it('требует нужное число точек', () => {
    const result = solve('angle-lines', { slots: { l1: [A], l2: [B, D] } });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('нужно точек: 2');
  });

  it('не допускает повторяющихся точек в одном объекте', () => {
    const result = solve('angle-lines', { slots: { l1: [A, A], l2: [B, D] } });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('не должны повторяться');
  });
});

describe('устойчивые имена шагов', () => {
  /** По одному валидному примеру на каждый вид задачи. */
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

  it('в одном решении имена шагов не повторяются', () => {
    for (const [kind, slots] of samples) {
      const result = solve(kind, { slots });
      expect(result.ok, kind).toBe(true);
      if (!result.ok) continue;
      const ids = result.solution.steps.map((step) => step.id);
      expect(new Set(ids).size, kind).toBe(ids.length);
    }
  });

  it('единица длины добавляет шаги масштаба и не переименовывает остальные', () => {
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
      expect(added.every((id) => id === 'scale-normalization' || id === 'scale-restore'), kind).toBe(true);
    }
  });
});


describe('сечение круглого тела', () => {
  const O = P('O', '0', '0', '0');
  const O1 = P('O1', '0', '0', '5');
  const M = P('M', '3', '0', '2');
  const N = P('N', '0', '3', '2');
  const K = P('K', '-3', '0', '2');

  /** Цилиндр радиуса 2 высотой 5 вдоль оси z — как у заготовки. */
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

  it('перпендикулярно оси даёт круг, и площадь остаётся с π', () => {
    const result = solve('section', {
      slots: { plane: [M, N, K] },
      targets: { section: cylinder.id },
      bodies: [cylinder],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // π не заменяется десятичной дробью, но приближение стоит рядом.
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

    expect(result.solution.steps.find((step) => step.id === 'body-section-circle')?.lines.join('\n'))
      .toContain('R = r = \\sqrt{2}');
    expect(result.solution.steps.find((step) => step.id === 'body-section-area')?.lines.join('\n'))
      .toContain('S = \\pi R^2 = \\pi\\cdot\\left(\\sqrt{2}\\right)^2 = 2\\pi');
  });

  it('осевое сечение цилиндра — прямоугольник без π', () => {
    const result = solve('section', {
      slots: { plane: [O, O1, M] },
      targets: { section: cylinder.id },
      bodies: [cylinder],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // Прямоугольник 2r × h = 4 × 5.
    expect(result.solution.answerTex).toBe('S = 20');
  });

  it('чертёж показывает и сечение соседнего тела, но приглушённым', () => {
    const built = sceneFromTemplate('cube', { a: '4' });
    if (!built.ok) throw new Error(built.error);
    const resolved = resolveScene(built.scene);
    const faces = computeFigure(built.scene, resolved).faces.map((face) => face.positions);

    // Режем многогранник, а цилиндр стоит рядом и той же плоскостью тоже рассечён.
    const result = solve('section', {
      slots: { plane: [M, N, K] },
      faces,
      bodies: [cylinder],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const circle = result.solution.cues.find((cue) => cue.kind === 'circle');
    expect(circle).toBeDefined();
    // Контекст, а не результат: у него свой приглушённый цвет.
    expect(circle?.color).toBe('aux');
    expect(result.solution.cues.some((cue) => cue.kind === 'polygon' && cue.color === 'result')).toBe(true);
  });

  it('наклонная плоскость отказывает и называет причину', () => {
    const tilted = P('T', '3', '0', '4');
    const result = solve('section', {
      slots: { plane: [M, N, tilted] },
      targets: { section: cylinder.id },
      bodies: [cylinder],
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('эллипс');
  });

  it('без выбора тела сечётся многогранник, как и прежде', () => {
    const built = sceneFromTemplate('cube', { a: '4' });
    if (!built.ok) throw new Error(built.error);
    const resolved = resolveScene(built.scene);
    const faces = computeFigure(built.scene, resolved).faces.map((face) => face.positions);
    const result = solve('section', {
      slots: { plane: [B, D, A1] },
      faces,
      // Тело в сцене есть, но предмет не выбран — значит режем многогранник.
      bodies: [cylinder],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.solution.question).toContain('Сечение плоскостью');
  });

  /**
   * The heading used to splice in the body's whole description («Сечение: цилиндр
   * OO₁ радиуса 2, высота равна 5»), repeating sizes the statement already states three
   * lines above. It now names the body (genitive, like the volume/surface headings) and
   * the cutting plane — checked on both branches `solveBodySection` can take, since a
   * transverse cut returns a circle and an axial or tilted cut returns a polygon.
   */
  it('heading names the body and the cutting plane, alike for a circular and a polygonal cut', () => {
    const built = sceneFromTemplate('cylinder', { r: '2', h: '5' });
    if (!built.ok) throw new Error(built.error);
    const scene = built.scene;
    const bodyId = scene.bodies[0].id;
    const bodies = [{ id: bodyId, label: cylinder.label, geometry: cylinder.geometry }];

    const circular = solve('section', { scene, slots: { plane: [M, N, K] }, targets: { section: bodyId }, bodies });
    expect(circular.ok).toBe(true);
    if (circular.ok) expect(circular.solution.question).toBe('Сечение цилиндра OO₁ плоскостью MNK');

    const axial = solve('section', { scene, slots: { plane: [O, O1, M] }, targets: { section: bodyId }, bodies });
    expect(axial.ok).toBe(true);
    if (axial.ok) expect(axial.solution.question).toBe('Сечение цилиндра OO₁ плоскостью OO₁M');
  });

  it('heading falls back to the body\'s own label without a scene, alike for both branches', () => {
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
    expect(cone.ok && cone.solution.answerTex).toBe('S = \\left(4+2\\sqrt{29}\\right)\\pi \\approx 46,4024');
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
 * Ни один шаг решения не гасит чертёж.
 *
 * Шаг с пустым набором подсказок стирал в сцене всё, что построил предыдущий: учитель
 * шёл по решению кнопкой «Следующий шаг», доходил до арифметики — «скалярное
 * произведение», «длины векторов» — и оставался перед классом с пустой фигурой, хотя
 * говорил ровно про те же векторы. Чертёж шага задаёт решатель, поэтому и правило
 * проверяется здесь: у каждого шага есть свой предмет разговора, и он назван явно.
 *
 * Проверка идёт по корпусу, который обязан покрывать все виды задач и обе ветки тех
 * решателей, что расходятся: целые и иррациональные коэффициенты, вырожденный
 * треугольник, круг и многоугольник в сечении, нормировка масштаба `a`.
 */
describe('чертёж шага', () => {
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
    { name: 'угол между прямыми', kind: 'angle-lines', input: { slots: { l1: [A, C1], l2: [B, D] } } },
    { name: 'угол прямой с плоскостью', kind: 'angle-line-plane', input: { slots: { line: [A, A1], plane: [B, D, C1] } } },
    { name: 'угол между плоскостями', kind: 'angle-planes', input: { slots: { plane1: [A, B, C], plane2: [B, D, C1] } } },
    { name: 'двугранный угол', kind: 'dihedral-edge', input: { slots: { edge: [A, B], p1: [D], p2: [A1] } } },
    { name: 'расстояние до плоскости, целые коэффициенты', kind: 'distance-point-plane', input: { slots: { point: [A], plane: [B, D, C1] } } },
    { name: 'расстояние до плоскости, иррациональная нормаль', kind: 'distance-point-plane', input: { slots: { point: [at('A1')], plane: [at('A'), at('C'), at('D1')] } } },
    { name: 'расстояние до прямой', kind: 'distance-point-line', input: { slots: { point: [A], line: [B, D] } } },
    { name: 'расстояние между скрещивающимися', kind: 'distance-skew-lines', input: { slots: { l1: [A, A1], l2: [B, D] } } },
    { name: 'length of a segment', kind: 'segment-length', input: { slots: { segment: [A, C1] } } },
    { name: 'ratio of two lengths', kind: 'segment-ratio', input: { slots: { s1: [A, C1], s2: [A, B] } } },
    { name: 'proof: parallel lines', kind: 'prove-lines-parallel', input: { slots: { l1: [A, B], l2: [D, C] } } },
    { name: 'proof: a line parallel to a plane', kind: 'prove-line-plane-parallel', input: { slots: { line: [A, A1], plane: [D, D1, C1] } } },
    { name: 'proof: parallel planes', kind: 'prove-planes-parallel', input: { slots: { plane1: [A, B, C], plane2: [A1, B1, C1] } } },
    { name: 'proof: skew lines', kind: 'prove-lines-skew', input: { slots: { l1: [A, B], l2: [C, C1] } } },
    { name: 'proof: three segments meet', kind: 'prove-segments-concurrent', input: { slots: { s1: [A, C1], s2: [B, D1], s3: [C, A1] } } },
    { name: 'plane divides a segment', kind: 'segment-plane-ratio', input: { slots: { plane: [A1, D, C1], from: [B], to: [D1] } } },
    { name: 'length to the meeting on an extension', kind: 'segment-plane-length', input: { slots: { plane: [A1, D, C1], from: [B], to: [B1] } } },
    { name: 'length to a plane through the start', kind: 'segment-plane-length', input: { slots: { plane: [A, B, C1], from: [A], to: [A1] } } },
    { name: 'skew lines', kind: 'lines-position', input: { slots: { l1: [A, B], l2: [C, C1] } } },
    { name: 'intersecting lines', kind: 'lines-position', input: { slots: { l1: [A, C1], l2: [B, D1] } } },
    { name: 'parallel lines', kind: 'lines-position', input: { slots: { l1: [A, B], l2: [D, C] } } },
    { name: 'coincident lines', kind: 'lines-position', input: { slots: { l1: [A, B], l2: [A, P('M', '2', '0', '0')] } } },
    { name: 'ratio of parallel segments', kind: 'segment-ratio', input: { slots: { s1: [A, B], s2: [P('M', '2', '0', '0'), B] } } },
    { name: 'уравнение плоскости, целые коэффициенты', kind: 'plane-equation', input: { slots: { plane: [B, D, C1] } } },
    { name: 'уравнение плоскости с корнями', kind: 'plane-equation', input: { slots: { plane: [at('A'), at('C'), at('D1')] } } },
    { name: 'площадь треугольника', kind: 'triangle-area', input: { slots: { tri: [B, D, C1] } } },
    { name: 'вырожденный треугольник', kind: 'triangle-area', input: { slots: { tri: [A, B, P('X', '8', '0', '0')] } } },
    { name: 'объём тетраэдра', kind: 'tetrahedron-volume', input: { slots: { tetra: [A, B, D, A1] } } },
    { name: 'компланарный тетраэдр', kind: 'tetrahedron-volume', input: { slots: { tetra: [A, B, C, D] } } },
    { name: 'объём круглого тела', kind: 'solid-volume', input: { slots: { body: [] }, targets: { 'solid-volume': 'cylinder' }, bodies: [cylinder] } },
    { name: 'поверхность круглого тела', kind: 'solid-surface-area', input: { slots: { body: [] }, targets: { 'solid-surface-area': 'cylinder' }, bodies: [cylinder] } },
    { name: 'сечение многогранника', kind: 'section', input: { slots: { plane: [B, D, A1] }, faces: cubeFaces, allPoints: cubePoints } },
    { name: 'вид многогранника — куб', kind: 'polyhedron-kind', input: { slots: { body: [] }, faces: cubeFaces, allPoints: cubePoints } },
    { name: 'вид сечения — треугольник', kind: 'section-kind', input: { slots: { plane: [B, D, A1] }, faces: cubeFaces, allPoints: cubePoints } },
    { name: 'вид сечения — прямоугольник', kind: 'section-kind', input: { slots: { plane: [A, C, C1] }, faces: cubeFaces, allPoints: cubePoints } },
    { name: 'построить сечение — треугольник', kind: 'construct-section', input: { slots: { plane: [B, D, A1] }, faces: cubeFaces, allPoints: cubePoints } },
    { name: 'построить сечение — прямоугольник', kind: 'construct-section', input: { slots: { plane: [A, C, C1] }, faces: cubeFaces, allPoints: cubePoints } },
    { name: 'параллельные сечения через скрещивающиеся прямые', kind: 'construct-parallel-sections', input: { slots: { l1: [A, C], l2: [B, C1] }, faces: cubeFaces, allPoints: cubePoints } },
    { name: 'прямая через точку параллельно прямой', kind: 'construct-parallel-line', input: { slots: { point: [centre], line: [A, B] }, ...centreBase } },
    { name: 'проекция точки на грань вдоль ребра', kind: 'construct-projection', input: { slots: { point: [centre], direction: [A, B], plane: [B, C, C1] }, ...centreBase } },
    { name: 'точка уже в плоскости проекции', kind: 'construct-projection', input: { slots: { point: [A], direction: [A, A1], plane: [A, B, C] }, ...centreBase } },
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

  it('покрывает все виды задач', () => {
    expect(new Set(corpus.map((entry) => entry.kind))).toEqual(new Set(TASK_SPECS.map((spec) => spec.kind)));
  });

  it('покрывает все шаги решателей, включая обе ветки расходящихся', () => {
    const ids = new Set<string>();
    for (const entry of corpus) {
      for (const scale of [undefined, SYMBOL_SCALE]) {
        const outcome = solved(entry, scale);
        if (outcome.ok) for (const step of outcome.solution.steps) ids.add(step.id);
      }
    }
    // Шаги, которые прежде оставляли чертёж пустым: корпус обязан доходить до каждого,
    // иначе проверка ниже зелена по недосмотру.
    for (const id of [
      'dot-product',
      'lengths',
      'dot-and-lengths',
      'substitute-distance',
      'distance-via-projection',
      'cross-product',
      'distance',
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

  it('у каждого шага есть свой предмет разговора', () => {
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

describe('имя в решении', () => {
  /**
   * Один и тот же A₁ читается в двух местах и потому пишется двумя записями: вопрос и
   * подпись на чертеже — обычный текст, выкладка — формула KaTeX, где подстрочный знак
   * был бы отдельной буквой в полный рост.
   */
  it('в вопросе и подсветке стоит подстрочный индекс, в выкладке — TeX-индекс', () => {
    const result = solve('angle-lines', { slots: { l1: [A, C1], l2: [B, D] } });
    if (!result.ok) throw new Error(result.error);
    expect(result.solution.question).toBe('Угол между прямыми AC₁ и BD');
    expect(result.solution.cues.some((cue) => 'label' in cue && cue.label === 'AC₁')).toBe(true);
    const lines = result.solution.steps.flatMap((step) => step.lines).join(' ');
    expect(lines).toContain('C_{1}');
    expect(lines).not.toContain('C₁');
  });

  it('вершины сечения подписаны на чертеже так же, как названы в выкладке', () => {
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
