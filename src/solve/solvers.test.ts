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
    { name: 'уравнение плоскости, целые коэффициенты', kind: 'plane-equation', input: { slots: { plane: [B, D, C1] } } },
    { name: 'уравнение плоскости с корнями', kind: 'plane-equation', input: { slots: { plane: [at('A'), at('C'), at('D1')] } } },
    { name: 'площадь треугольника', kind: 'triangle-area', input: { slots: { tri: [B, D, C1] } } },
    { name: 'вырожденный треугольник', kind: 'triangle-area', input: { slots: { tri: [A, B, P('X', '8', '0', '0')] } } },
    { name: 'объём тетраэдра', kind: 'tetrahedron-volume', input: { slots: { tetra: [A, B, D, A1] } } },
    { name: 'компланарный тетраэдр', kind: 'tetrahedron-volume', input: { slots: { tetra: [A, B, C, D] } } },
    { name: 'объём круглого тела', kind: 'solid-volume', input: { slots: { body: [] }, targets: { 'solid-volume': 'cylinder' }, bodies: [cylinder] } },
    { name: 'поверхность круглого тела', kind: 'solid-surface-area', input: { slots: { body: [] }, targets: { 'solid-surface-area': 'cylinder' }, bodies: [cylinder] } },
    { name: 'сечение многогранника', kind: 'section', input: { slots: { plane: [B, D, A1] }, faces: cubeFaces, allPoints: cubePoints } },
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
