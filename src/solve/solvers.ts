/**
 * Решатели задач координатно-векторным методом.
 *
 * Каждый решатель возвращает не только ответ, но и полную цепочку выкладок —
 * от координат точек до упрощения корней — и список подсказок, которые
 * подсвечиваются в 3D-сцене на соответствующем шаге.
 *
 * У каждого шага есть устойчивый `id`. Заголовок — видимая подпись, id — то, чем шаг
 * остаётся при пересчёте решения. Правило: один и тот же математический шаг в задаче
 * одного вида всегда получает один id, а шаг, который в другой ветке заменяет этот,
 * получает другой — это другой шаг, а не тот же самый в новом виде. Одинаковые id
 * в разных видах задач не мешают: шаги сопоставляются только внутри одного решения.
 */

import { crossSection, footOnPlane, planeFromPoints, polygonArea, type Plane } from '../geometry/section';
import type { BodyGeometry } from '../model/bodies';
import { solidSection } from '../model/solidSection';
import { measuresOfSolid } from '../model/solidMeasures';
import { type Rad, radAbs, radDiv, radFromRat, radIsZero, radMul, radNeg, radSign, radSub } from '../math/rad';
import {
  planeEquationTex,
  radToTex,
  rootValue,
  simplifyDirection,
  toSmallestIntegers,
  vecToTex,
  displayName,
  escapeName,
  exactValue,
  lengthAnswer,
  piAnswer,
  piValue,
  piValueTex,
  rootSumValue,
} from '../math/format';
import { rat } from '../math/rational';
import { type V3, vAdd, vCross, vDot, vIsZero, vScale, vSub, vTriple, vCentroid, vEq } from '../math/vec3';
import {
  absTex,
  angleFromValue,
  coordsTex,
  crossDeterminantTex,
  divideByRoot,
  divideRoots,
  dotSubstitutionTex,
  factorTex,
  lengthDerivation,
  productOfLengths,
  scaleExact,
  tripleDeterminantTex,
  valueAnswerTex,
  vectorTex,
} from './helpers';
import { FIGURE_TARGET, getTaskSpec, type Cue, type Pt, type SolutionStep, type SolveOutcome, type TaskKind } from './types';
import type { MeasureScale } from '../math/dimension';
import { applyMeasureScale } from './dimensions';

export interface SolveInput {
  slots: Record<string, Pt[]>;
  /** Грани фигуры в порядке обхода — нужны для сечения. */
  faces?: V3[][];
  /** Почему геометрические операции над поверхностью фигуры заблокированы. */
  surfaceError?: string | null;
  /** Все точки сцены — по ним подписываются вершины сечения. */
  allPoints?: Pt[];
  /** Круглые тела сцены — их можно выбрать предметом сечения. */
  bodies?: { id: string; label: string; geometry: BodyGeometry }[];
  /** Что именно сечём: `figure` или идентификатор тела. */
  targets?: Record<string, string>;
  /** Величина, в которой записаны длины сцены; координаты — её безразмерные коэффициенты. */
  scale?: MeasureScale | null;
}

export function solve(kind: TaskKind, input: SolveInput): SolveOutcome {
  const spec = getTaskSpec(kind);
  for (const slot of spec.slots) {
    // Слот выбора тела хранит не точки, и проверять его точечными правилами нечем:
    // его значение разбирает сам решатель задачи.
    if (slot.target) continue;
    const chosen = input.slots[slot.key] ?? [];
    if (chosen.length !== slot.count) {
      return { ok: false, error: `Не заполнено: ${slot.label.toLowerCase()} — нужно точек: ${slot.count}` };
    }
    const ids = new Set(chosen.map((p) => p.id));
    if (ids.size !== chosen.length) {
      return { ok: false, error: `${slot.label}: точки не должны повторяться` };
    }
  }

  let outcome: SolveOutcome;
  switch (kind) {
    case 'angle-lines':
      outcome = solveAngleLines(input);
      break;
    case 'angle-line-plane':
      outcome = solveAngleLinePlane(input);
      break;
    case 'angle-planes':
      outcome = solveAnglePlanes(input);
      break;
    case 'dihedral-edge':
      outcome = solveDihedralEdge(input);
      break;
    case 'distance-point-plane':
      outcome = solveDistancePointPlane(input);
      break;
    case 'distance-point-line':
      outcome = solveDistancePointLine(input);
      break;
    case 'distance-skew-lines':
      outcome = solveDistanceSkewLines(input);
      break;
    case 'plane-equation':
      outcome = solvePlaneEquation(input);
      break;
    case 'triangle-area':
      outcome = solveTriangleArea(input);
      break;
    case 'tetrahedron-volume':
      outcome = solveTetrahedronVolume(input);
      break;
    case 'solid-volume':
      outcome = solveSolidMeasure(input, 'volume');
      break;
    case 'solid-surface-area':
      outcome = solveSolidMeasure(input, 'surface');
      break;
    case 'section':
      outcome = solveSection(input);
      break;
    default:
      return { ok: false, error: 'Этот тип задачи пока не поддерживается' };
  }
  if (!outcome.ok || !input.scale) return outcome;
  return { ok: true, solution: applyMeasureScale(outcome.solution, kind, input.scale) };
}

// ───────────────────────── round-solid measurements ─────────────────────────

function selectedBody(input: SolveInput, task: 'solid-volume' | 'solid-surface-area') {
  const target = input.targets?.[task];
  if (!target) return { ok: false as const, error: 'Выберите круглое тело' };
  const body = input.bodies?.find((candidate) => candidate.id === target);
  if (!body) return { ok: false as const, error: 'Выбранное тело больше не существует или не вычисляется' };
  return { ok: true as const, body };
}

function solveSolidMeasure(input: SolveInput, requested: 'volume' | 'surface'): SolveOutcome {
  const task = requested === 'volume' ? 'solid-volume' : 'solid-surface-area';
  const selected = selectedBody(input, task);
  if (!selected.ok) return selected;
  const { body } = selected;
  const measures = measuresOfSolid(body.geometry);
  const radius = rootValue(measures.radiusSq);
  const far = body.geometry.kind === 'sphere'
    ? null
    : body.geometry.kind === 'cylinder'
      ? body.geometry.top
      : body.geometry.apex;
  const base = body.geometry.kind === 'sphere' ? null : body.geometry.base;
  const dimensionLines = ['r^2=' + radToTex(measures.radiusSq) + ',\\qquad r=' + radius.tex];
  if (measures.heightSq) {
    dimensionLines.push('h^2=' + radToTex(measures.heightSq) + ',\\qquad h=' + rootValue(measures.heightSq).tex);
  }
  if (measures.slantSq) {
    dimensionLines.push('l^2=r^2+h^2=' + radToTex(measures.slantSq) + ',\\qquad l=' + rootValue(measures.slantSq).tex);
  }
  const dimensionCues: Cue[] = [
    { kind: 'body', id: body.id, color: 'result' },
    ...(base && far ? [{ kind: 'segment' as const, from: base, to: far, color: 'aux' as const, label: 'h' }] : []),
  ];
  const dimensions: SolutionStep = {
    id: 'solid-dimensions-' + body.geometry.kind,
    title: body.geometry.kind === 'sphere' ? 'Радиус шара' : 'Размеры тела',
    lines: dimensionLines,
    note: measures.slantSq
      ? 'Образующая конуса — гипотенуза прямоугольного треугольника с катетами r и h.'
      : 'Все размеры получены из точного определения тела в сцене.',
    cues: dimensionCues,
  };

  const factor = rootSumValue(requested === 'volume' ? measures.volumeFactor : measures.surfaceFactor);
  const value = piValue(factor);
  const kind = body.geometry.kind;
  const formula = requested === 'volume'
    ? kind === 'cylinder'
      ? 'V=\\pi r^2h=' + piValueTex(value)
      : kind === 'cone'
        ? 'V=\\dfrac{1}{3}\\pi r^2h=' + piValueTex(value)
        : 'V=\\dfrac{4}{3}\\pi r^3=' + piValueTex(value)
    : kind === 'cylinder'
      ? 'S=2\\pi r^2+2\\pi rh=2\\pi r(r+h)=' + piValueTex(value)
      : kind === 'cone'
        ? 'S=\\pi r^2+\\pi rl=\\pi r(r+l)=' + piValueTex(value)
        : 'S=4\\pi r^2=' + piValueTex(value);
  const calculation: SolutionStep = {
    id: 'solid-' + requested + '-' + kind,
    title: requested === 'volume' ? 'Объём' : 'Полная поверхность',
    lines: [formula],
    note: requested === 'surface'
      ? 'Полная поверхность включает боковую поверхность и все основания тела.'
      : 'Подставляем точные радиус и высоту; π остаётся в ответе.',
    cues: dimensionCues,
  };

  return {
    ok: true,
    solution: {
      question: (requested === 'volume' ? 'Объём' : 'Площадь полной поверхности') + ': ' + body.label,
      steps: [dimensions, calculation],
      answerTex: (requested === 'volume' ? 'V' : 'S') + ' = ' + piAnswer(value),
      cues: dimensionCues,
      warnings: [],
    },
  };
}

/**
 * Подписи вершин сечения: у совпавших с точками сцены — их имена, остальным номера подряд.
 *
 * Нумерация идёт по безымянным, а не по месту в обходе: иначе там, где вершина совпала с
 * точкой M, её номер выпадал, и сечение подписывалось «P₁, M, P₃, P₄» — пропуск читается
 * как потерянная вершина.
 *
 * The same vertex is written twice over, because it is read in two places: the line of the
 * step is typeset by KaTeX and needs `P_{1}`, while the label on the drawing is plain DOM
 * text and needs `P₁`. Both come from one traversal so the numbering cannot part ways.
 */
interface PolygonLabel {
  /** Inside a formula. */
  tex: string;
  /** On the drawing. */
  display: string;
}

function labelPolygon(polygon: readonly V3[], known: Pt[] | undefined): PolygonLabel[] {
  let unnamed = 0;
  return polygon.map((point) => {
    const named = known ? nameForPoint(point, known) : null;
    if (named) return named;
    unnamed += 1;
    return { tex: `P_{${unnamed}}`, display: displayName(`P${unnamed}`) };
  });
}

// ─────────────────────────── общие части решения ───────────────────────────

function coordsStep(points: Pt[]): SolutionStep {
  const unique: Pt[] = [];
  for (const p of points) if (!unique.some((q) => q.id === p.id)) unique.push(p);
  return {
    id: 'coords',
    title: 'Координаты точек',
    lines: unique.map(coordsTex),
    note: 'Выписываем координаты всех точек, которые участвуют в решении.',
    cues: unique.map((p) => ({ kind: 'point', at: p.position, label: displayName(p.name), color: 'aux' }) as Cue),
  };
}

function vectorLine(from: Pt, to: Pt, value: V3): string {
  return `${vectorTex(from, to)} = ${vecToTex(value)}`;
}

/** Нормаль к плоскости через векторное произведение с попыткой сократить координаты. */
function normalOfPlane(
  p: Pt,
  q: Pt,
  r: Pt,
  nameTex: string,
): { normal: V3; lines: string[]; note: string | null } | null {
  const u = vSub(q.position, p.position);
  const v = vSub(r.position, p.position);
  const raw = vCross(u, v);
  if (vIsZero(raw)) return null;
  const lines = [
    `${nameTex} = ${vectorTex(p, q)} \\times ${vectorTex(p, r)} = ${crossDeterminantTex(u, v)} = ${vecToTex(raw)}`,
  ];
  const { vector, changed } = simplifyDirection(raw);
  if (changed) {
    lines.push(`${nameTex} = ${vecToTex(vector)}`);
    return {
      normal: vector,
      lines,
      note: 'Нормаль можно сократить: пропорциональный вектор задаёт ту же плоскость, а числа становятся меньше.',
    };
  }
  return { normal: vector, lines, note: null };
}

/** Проекция точки на прямую, заданную точкой и направлением. */
function footOnLine(point: V3, origin: V3, direction: V3): V3 | null {
  const t = radDiv(vDot(vSub(point, origin), direction), vDot(direction, direction));
  if (t === null) return null;
  return vAdd(origin, vScale(direction, t));
}

function planeOutline(p: Pt, q: Pt, r: Pt): V3[] {
  return [p.position, q.position, r.position];
}

// ─────────────────────────────── углы ───────────────────────────────

function solveAngleLines(input: SolveInput): SolveOutcome {
  const [a1, a2] = input.slots.l1;
  const [b1, b2] = input.slots.l2;
  const a = vSub(a2.position, a1.position);
  const b = vSub(b2.position, b1.position);
  if (vIsZero(a) || vIsZero(b)) return { ok: false, error: 'Точки прямой совпадают' };

  const steps: SolutionStep[] = [coordsStep([a1, a2, b1, b2])];

  /*
   * Чертёж трёх средних шагов.
   *
   * Скалярное произведение и длины — арифметика над координатами этих самых векторов,
   * и предмет разговора у них тот же. Свой набор подсказок есть у каждого шага, поэтому
   * общий набор объявлен один раз: два шага об одном не должны расходиться картинкой.
   */
  const directionCues: Cue[] = [
    { kind: 'vector', from: a1.position, to: a2.position, color: 'a', label: `${displayName(a1.name)}${displayName(a2.name)}` },
    { kind: 'vector', from: b1.position, to: b2.position, color: 'b', label: `${displayName(b1.name)}${displayName(b2.name)}` },
  ];

  steps.push({
    id: 'direction-vectors',
    title: 'Направляющие векторы',
    lines: [vectorLine(a1, a2, a), vectorLine(b1, b2, b)],
    note: 'Направляющий вектор прямой — разность координат конца и начала.',
    cues: directionCues,
  });

  const dot = vDot(a, b);
  steps.push({
    id: 'dot-product',
    title: 'Скалярное произведение',
    lines: [
      `${vectorTex(a1, a2)} \\cdot ${vectorTex(b1, b2)} = ${dotSubstitutionTex(a, b)} = ${radToTex(dot)}`,
    ],
    note: radIsZero(dot) ? 'Скалярное произведение равно нулю — значит, прямые перпендикулярны.' : undefined,
    cues: directionCues,
  });

  const lengthA = lengthDerivation(vectorTex(a1, a2), a);
  const lengthB = lengthDerivation(vectorTex(b1, b2), b);
  steps.push({
    id: 'lengths',
    title: 'Длины векторов',
    lines: [lengthA.tex, lengthB.tex],
    cues: directionCues,
  });

  const denominator = productOfLengths(lengthA.lengthSquared, lengthB.lengthSquared);
  const cos = divideByRoot(radAbs(dot), denominator);
  const productTex =
    lengthA.value.exact && lengthB.value.exact
      ? `${lengthA.value.tex}\\cdot${lengthB.value.tex}`
      : denominator.tex;

  const translated = vAdd(a1.position, b);
  steps.push({
    id: 'cos-angle',
    title: 'Косинус угла',
    lines: [
      `\\cos\\varphi = \\dfrac{\\left|${vectorTex(a1, a2)} \\cdot ${vectorTex(b1, b2)}\\right|}{\\left|${vectorTex(
        a1,
        a2,
      )}\\right| \\cdot \\left|${vectorTex(b1, b2)}\\right|} = \\dfrac{${absTex(dot)}}{${productTex}} = ${cos.tex}`,
    ],
    note:
      'Модуль в числителе нужен потому, что угол между прямыми не превышает 90°. ' +
      'Второй вектор мысленно переносим к началу первого: на чертеже перенесённый подписан ' +
      '«перенос», а его исходное положение показано пунктиром.',
    cues: [
      { kind: 'vector', from: a1.position, to: a2.position, color: 'a' },
      { kind: 'vector', from: a1.position, to: translated, color: 'b', label: 'перенос' },
      { kind: 'segment', from: b1.position, to: b2.position, color: 'b', dashed: true },
      { kind: 'angle', at: a1.position, toward1: a2.position, toward2: translated, color: 'result', label: 'φ' },
    ],
  });

  const angle = angleFromValue('arccos', cos);
  return {
    ok: true,
    solution: {
      question: `Угол между прямыми ${displayName(a1.name)}${displayName(a2.name)} и ${displayName(b1.name)}${displayName(b2.name)}`,
      steps,
      answerTex: `\\varphi = ${angle.tex}`,
      cues: [
        { kind: 'segment', from: a1.position, to: a2.position, color: 'a', label: `${displayName(a1.name)}${displayName(a2.name)}` },
        { kind: 'segment', from: b1.position, to: b2.position, color: 'b', label: `${displayName(b1.name)}${displayName(b2.name)}` },
        { kind: 'vector', from: a1.position, to: translated, color: 'b' },
        { kind: 'angle', at: a1.position, toward1: a2.position, toward2: translated, color: 'result', label: 'φ' },
      ],
      warnings: [],
    },
  };
}

function solveAngleLinePlane(input: SolveInput): SolveOutcome {
  const [a1, a2] = input.slots.line;
  const [p, q, r] = input.slots.plane;
  const a = vSub(a2.position, a1.position);
  if (vIsZero(a)) return { ok: false, error: 'Точки прямой совпадают' };
  const normal = normalOfPlane(p, q, r, '\\vec{n}');
  if (!normal) return { ok: false, error: 'Три точки плоскости лежат на одной прямой' };

  const plane: Plane = { point: p.position, normal: normal.normal };
  const steps: SolutionStep[] = [coordsStep([a1, a2, p, q, r])];

  const lineCue: Cue = {
    kind: 'vector',
    from: a1.position,
    to: a2.position,
    color: 'a',
    label: `${displayName(a1.name)}${displayName(a2.name)}`,
  };
  const planeCues: Cue[] = [
    { kind: 'plane', plane, outline: planeOutline(p, q, r), color: 'b', label: `${displayName(p.name)}${displayName(q.name)}${displayName(r.name)}` },
    { kind: 'vector', from: p.position, to: vAdd(p.position, normal.normal), color: 'b', label: 'n' },
  ];

  steps.push({
    id: 'line-direction',
    title: 'Направляющий вектор прямой',
    lines: [vectorLine(a1, a2, a)],
    cues: [lineCue],
  });

  steps.push({
    id: 'plane-normal',
    title: 'Нормаль плоскости',
    lines: [
      vectorLine(p, q, vSub(q.position, p.position)),
      vectorLine(p, r, vSub(r.position, p.position)),
      ...normal.lines,
    ],
    note:
      normal.note ??
      'Нормаль плоскости — векторное произведение двух её векторов: оно перпендикулярно обоим.',
    cues: planeCues,
  });

  const dot = vDot(a, normal.normal);
  const lengthA = lengthDerivation(vectorTex(a1, a2), a);
  const lengthN = lengthDerivation('\\vec{n}', normal.normal);
  steps.push({
    id: 'dot-and-lengths',
    title: 'Скалярное произведение и длины',
    lines: [
      `${vectorTex(a1, a2)} \\cdot \\vec{n} = ${dotSubstitutionTex(a, normal.normal)} = ${radToTex(dot)}`,
      lengthA.tex,
      lengthN.tex,
    ],
    // Перемножаются направляющий вектор и нормаль — оба и стоят на чертеже: шаг
    // арифметический, но говорит он ровно про эти два вектора.
    cues: [lineCue, ...planeCues],
  });

  const denominator = productOfLengths(lengthA.lengthSquared, lengthN.lengthSquared);
  const sin = divideByRoot(radAbs(dot), denominator);
  const productTex =
    lengthA.value.exact && lengthN.value.exact ? `${lengthA.value.tex}\\cdot${lengthN.value.tex}` : denominator.tex;

  const footB = footOnPlane(a2.position, plane);
  const footA = footOnPlane(a1.position, plane);
  const projectionCues: Cue[] = [];
  if (footA && footB) {
    const projected = vAdd(a1.position, vSub(footB, footA));
    projectionCues.push(
      { kind: 'segment', from: a2.position, to: footB, color: 'aux', dashed: true },
      { kind: 'vector', from: a1.position, to: projected, color: 'aux', label: 'проекция' },
      { kind: 'angle', at: a1.position, toward1: a2.position, toward2: projected, color: 'result', label: 'φ' },
    );
  }

  steps.push({
    id: 'sin-angle',
    title: 'Синус угла',
    lines: [
      `\\sin\\varphi = \\dfrac{\\left|${vectorTex(a1, a2)} \\cdot \\vec{n}\\right|}{\\left|${vectorTex(
        a1,
        a2,
      )}\\right| \\cdot \\left|\\vec{n}\\right|} = \\dfrac{${absTex(dot)}}{${productTex}} = ${sin.tex}`,
    ],
    note:
      'Нормаль перпендикулярна плоскости, поэтому угол между прямой и нормалью дополняет искомый до 90° — ' +
      'в формуле появляется синус, а не косинус.',
    cues: [
      { kind: 'plane', plane, outline: planeOutline(p, q, r), color: 'b' },
      { kind: 'segment', from: a1.position, to: a2.position, color: 'a' },
      ...projectionCues,
    ],
  });

  const angle = angleFromValue('arcsin', sin);
  return {
    ok: true,
    solution: {
      question: `Угол между прямой ${displayName(a1.name)}${displayName(a2.name)} и плоскостью ${displayName(p.name)}${displayName(q.name)}${displayName(r.name)}`,
      steps,
      answerTex: `\\varphi = ${angle.tex}`,
      cues: [
        { kind: 'plane', plane, outline: planeOutline(p, q, r), color: 'b' },
        { kind: 'segment', from: a1.position, to: a2.position, color: 'a', label: `${displayName(a1.name)}${displayName(a2.name)}` },
        ...projectionCues,
      ],
      warnings: [],
    },
  };
}

function solveAnglePlanes(input: SolveInput): SolveOutcome {
  const [p1, q1, r1] = input.slots.plane1;
  const [p2, q2, r2] = input.slots.plane2;
  const first = normalOfPlane(p1, q1, r1, '\\vec{n_1}');
  const second = normalOfPlane(p2, q2, r2, '\\vec{n_2}');
  if (!first) return { ok: false, error: 'Точки первой плоскости лежат на одной прямой' };
  if (!second) return { ok: false, error: 'Точки второй плоскости лежат на одной прямой' };

  const planeA: Plane = { point: p1.position, normal: first.normal };
  const planeB: Plane = { point: p2.position, normal: second.normal };
  const steps: SolutionStep[] = [coordsStep([p1, q1, r1, p2, q2, r2])];

  const firstCues: Cue[] = [
    { kind: 'plane', plane: planeA, outline: planeOutline(p1, q1, r1), color: 'a' },
    { kind: 'vector', from: p1.position, to: vAdd(p1.position, first.normal), color: 'a', label: 'n₁' },
  ];
  const secondCues: Cue[] = [
    { kind: 'plane', plane: planeB, outline: planeOutline(p2, q2, r2), color: 'b' },
    { kind: 'vector', from: p2.position, to: vAdd(p2.position, second.normal), color: 'b', label: 'n₂' },
  ];

  steps.push({
    id: 'normal-1',
    title: 'Нормаль первой плоскости',
    lines: [
      vectorLine(p1, q1, vSub(q1.position, p1.position)),
      vectorLine(p1, r1, vSub(r1.position, p1.position)),
      ...first.lines,
    ],
    note: first.note ?? undefined,
    cues: firstCues,
  });

  steps.push({
    id: 'normal-2',
    title: 'Нормаль второй плоскости',
    lines: [
      vectorLine(p2, q2, vSub(q2.position, p2.position)),
      vectorLine(p2, r2, vSub(r2.position, p2.position)),
      ...second.lines,
    ],
    note: second.note ?? undefined,
    cues: secondCues,
  });

  const dot = vDot(first.normal, second.normal);
  const lengthA = lengthDerivation('\\vec{n_1}', first.normal);
  const lengthB = lengthDerivation('\\vec{n_2}', second.normal);
  steps.push({
    id: 'dot-and-lengths',
    title: 'Скалярное произведение и длины нормалей',
    lines: [
      `\\vec{n_1} \\cdot \\vec{n_2} = ${dotSubstitutionTex(first.normal, second.normal)} = ${radToTex(dot)}`,
      lengthA.tex,
      lengthB.tex,
    ],
    // Обе нормали разом: именно их координаты перемножаются в этой строке.
    cues: [...firstCues, ...secondCues],
  });

  const denominator = productOfLengths(lengthA.lengthSquared, lengthB.lengthSquared);
  const cos = divideByRoot(radAbs(dot), denominator);
  const productTex =
    lengthA.value.exact && lengthB.value.exact ? `${lengthA.value.tex}\\cdot${lengthB.value.tex}` : denominator.tex;

  const anchor = vCentroid([p1.position, q1.position, r1.position]);
  const tip1 = vAdd(anchor, first.normal);
  const tip2 = vAdd(anchor, second.normal);
  steps.push({
    id: 'cos-planes',
    title: 'Косинус угла между плоскостями',
    lines: [
      `\\cos\\varphi = \\dfrac{\\left|\\vec{n_1} \\cdot \\vec{n_2}\\right|}{\\left|\\vec{n_1}\\right| \\cdot \\left|\\vec{n_2}\\right|} = \\dfrac{${absTex(
        dot,
      )}}{${productTex}} = ${cos.tex}`,
    ],
    note:
      'Модуль даёт острый угол между плоскостями. Если по условию нужен тупой двугранный угол, ' +
      'выбирайте задачу «Двугранный угол при ребре».',
    cues: [
      { kind: 'plane', plane: planeA, outline: planeOutline(p1, q1, r1), color: 'a' },
      { kind: 'plane', plane: planeB, outline: planeOutline(p2, q2, r2), color: 'b' },
      { kind: 'vector', from: anchor, to: tip1, color: 'a', label: 'n₁' },
      { kind: 'vector', from: anchor, to: tip2, color: 'b', label: 'n₂' },
      { kind: 'angle', at: anchor, toward1: tip1, toward2: tip2, color: 'result', label: 'φ' },
    ],
  });

  const angle = angleFromValue('arccos', cos);
  return {
    ok: true,
    solution: {
      question: `Угол между плоскостями ${displayName(p1.name)}${displayName(q1.name)}${displayName(r1.name)} и ${displayName(p2.name)}${displayName(q2.name)}${displayName(r2.name)}`,
      steps,
      answerTex: `\\varphi = ${angle.tex}`,
      cues: [
        { kind: 'plane', plane: planeA, outline: planeOutline(p1, q1, r1), color: 'a' },
        { kind: 'plane', plane: planeB, outline: planeOutline(p2, q2, r2), color: 'b' },
        { kind: 'vector', from: anchor, to: tip1, color: 'a', label: 'n₁' },
        { kind: 'vector', from: anchor, to: tip2, color: 'b', label: 'n₂' },
        { kind: 'angle', at: anchor, toward1: tip1, toward2: tip2, color: 'result', label: 'φ' },
      ],
      warnings: [],
    },
  };
}

function solveDihedralEdge(input: SolveInput): SolveOutcome {
  const [m, n] = input.slots.edge;
  const [first] = input.slots.p1;
  const [second] = input.slots.p2;
  const edge = vSub(n.position, m.position);
  if (vIsZero(edge)) return { ok: false, error: 'Точки ребра совпадают' };

  const edgeLengthSquared = vDot(edge, edge);
  const perpendicular = (point: Pt): { vector: V3; k: Rad | null; foot: V3 | null } => {
    const along = vDot(vSub(point.position, m.position), edge);
    const k = radDiv(along, edgeLengthSquared);
    if (k === null) {
      // Без деления: берём вектор, пропорциональный перпендикуляру — угол тот же.
      const scaled = vSub(vScale(vSub(point.position, m.position), edgeLengthSquared), vScale(edge, along));
      return { vector: scaled, k: null, foot: null };
    }
    const foot = vAdd(m.position, vScale(edge, k));
    return { vector: vSub(point.position, foot), k, foot };
  };

  const u = perpendicular(first);
  const v = perpendicular(second);
  if (vIsZero(u.vector) || vIsZero(v.vector)) {
    return { ok: false, error: 'Выбранная точка лежит на самом ребре — возьмите точку внутри грани' };
  }

  const steps: SolutionStep[] = [coordsStep([m, n, first, second])];

  steps.push({
    id: 'edge-and-face-points',
    title: 'Ребро и точки в гранях',
    lines: [
      vectorLine(m, n, edge),
      vectorLine(m, first, vSub(first.position, m.position)),
      vectorLine(m, second, vSub(second.position, m.position)),
    ],
    note: 'Двугранный угол измеряется между перпендикулярами к ребру, проведёнными в каждой грани.',
    cues: [
      { kind: 'segment', from: m.position, to: n.position, color: 'aux', label: `${displayName(m.name)}${displayName(n.name)}` },
      { kind: 'polygon', points: [m.position, n.position, first.position], color: 'a', filled: true },
      { kind: 'polygon', points: [m.position, n.position, second.position], color: 'b', filled: true },
    ],
  });

  const exactFeet = u.k !== null && v.k !== null && u.foot !== null && v.foot !== null;
  const perpendicularLines: string[] = [];
  if (exactFeet) {
    perpendicularLines.push(
      `\\vec{u} = ${vectorTex(m, first)} - \\dfrac{${vectorTex(m, first)} \\cdot ${vectorTex(m, n)}}{\\left|${vectorTex(
        m,
        n,
      )}\\right|^2}\\cdot${vectorTex(m, n)} = ${vecToTex(u.vector)}`,
      `\\vec{v} = ${vectorTex(m, second)} - \\dfrac{${vectorTex(m, second)} \\cdot ${vectorTex(
        m,
        n,
      )}}{\\left|${vectorTex(m, n)}\\right|^2}\\cdot${vectorTex(m, n)} = ${vecToTex(v.vector)}`,
    );
  } else {
    perpendicularLines.push(`\\vec{u} = ${vecToTex(u.vector)}`, `\\vec{v} = ${vecToTex(v.vector)}`);
  }

  const anchor = u.foot ?? m.position;
  const uTip = vAdd(anchor, u.vector);
  const vTip = vAdd(anchor, v.vector);

  steps.push({
    id: 'perpendiculars',
    title: 'Перпендикуляры к ребру',
    lines: perpendicularLines,
    note: exactFeet
      ? 'Из вектора убираем составляющую вдоль ребра — остаётся перпендикуляр к ребру, лежащий в грани.'
      : 'Взяты векторы, пропорциональные перпендикулярам: угол между ними тот же.',
    cues: [
      { kind: 'segment', from: m.position, to: n.position, color: 'aux' },
      { kind: 'vector', from: anchor, to: uTip, color: 'a', label: 'u' },
      { kind: 'vector', from: anchor, to: vTip, color: 'b', label: 'v' },
    ],
  });

  const dot = vDot(u.vector, v.vector);
  const lengthU = lengthDerivation('\\vec{u}', u.vector);
  const lengthV = lengthDerivation('\\vec{v}', v.vector);
  const denominator = productOfLengths(lengthU.lengthSquared, lengthV.lengthSquared);
  const cos = divideByRoot(dot, denominator);
  const productTex =
    lengthU.value.exact && lengthV.value.exact ? `${lengthU.value.tex}\\cdot${lengthV.value.tex}` : denominator.tex;

  steps.push({
    id: 'cos-dihedral',
    title: 'Косинус двугранного угла',
    lines: [
      `\\vec{u} \\cdot \\vec{v} = ${dotSubstitutionTex(u.vector, v.vector)} = ${radToTex(dot)}`,
      lengthU.tex,
      lengthV.tex,
      `\\cos\\varphi = \\dfrac{\\vec{u} \\cdot \\vec{v}}{\\left|\\vec{u}\\right| \\cdot \\left|\\vec{v}\\right|} = \\dfrac{${radToTex(
        dot,
      )}}{${productTex}} = ${cos.tex}`,
    ],
    note:
      'Здесь модуль не ставим: знак косинуса и должен показать, тупой угол или острый. ' +
      (radSign(dot) < 0 ? 'Косинус отрицательный — двугранный угол тупой.' : 'Косинус положительный — угол острый.'),
    cues: [
      { kind: 'vector', from: anchor, to: uTip, color: 'a', label: 'u' },
      { kind: 'vector', from: anchor, to: vTip, color: 'b', label: 'v' },
      { kind: 'angle', at: anchor, toward1: uTip, toward2: vTip, color: 'result', label: 'φ' },
    ],
  });

  const angle = angleFromValue('arccos', cos);
  return {
    ok: true,
    solution: {
      question: `Двугранный угол при ребре ${displayName(m.name)}${displayName(n.name)} между гранями с точками ${displayName(first.name)} и ${displayName(second.name)}`,
      steps,
      answerTex: `\\varphi = ${angle.tex}`,
      cues: [
        { kind: 'segment', from: m.position, to: n.position, color: 'aux', label: `${displayName(m.name)}${displayName(n.name)}` },
        { kind: 'polygon', points: [m.position, n.position, first.position], color: 'a', filled: true },
        { kind: 'polygon', points: [m.position, n.position, second.position], color: 'b', filled: true },
        { kind: 'vector', from: anchor, to: uTip, color: 'a', label: 'u' },
        { kind: 'vector', from: anchor, to: vTip, color: 'b', label: 'v' },
        { kind: 'angle', at: anchor, toward1: uTip, toward2: vTip, color: 'result', label: 'φ' },
      ],
      warnings: [],
    },
  };
}

// ───────────────────────────── расстояния ─────────────────────────────

function solveDistancePointPlane(input: SolveInput): SolveOutcome {
  const [m] = input.slots.point;
  const [p, q, r] = input.slots.plane;
  const normal = normalOfPlane(p, q, r, '\\vec{n}');
  if (!normal) return { ok: false, error: 'Три точки плоскости лежат на одной прямой' };

  const plane: Plane = { point: p.position, normal: normal.normal };
  const steps: SolutionStep[] = [coordsStep([m, p, q, r])];

  steps.push({
    id: 'plane-normal',
    title: 'Нормаль плоскости',
    lines: [
      vectorLine(p, q, vSub(q.position, p.position)),
      vectorLine(p, r, vSub(r.position, p.position)),
      ...normal.lines,
    ],
    note: normal.note ?? undefined,
    cues: [
      { kind: 'plane', plane, outline: planeOutline(p, q, r), color: 'a', label: `${displayName(p.name)}${displayName(q.name)}${displayName(r.name)}` },
      { kind: 'vector', from: p.position, to: vAdd(p.position, normal.normal), color: 'a', label: 'n' },
    ],
  });

  const dValue = radNeg(vDot(normal.normal, p.position));
  const integers = toSmallestIntegers([normal.normal.x, normal.normal.y, normal.normal.z, dValue]);

  const numerator = vDot(normal.normal, vSub(m.position, p.position));
  const lengthN = lengthDerivation('\\vec{n}', normal.normal);
  const distance = divideByRoot(radAbs(numerator), lengthN.value);

  /*
   * Искомый перпендикуляр. Он посчитан до шагов, а не после них, потому что шаг, на
   * котором d получено, показывает именно его: числовая подстановка — это и есть ответ,
   * и обрывать на ней чертёж значило бы заканчивать решение пустой доской.
   */
  const foot = footOnPlane(m.position, plane);
  const resultCues: Cue[] = [
    { kind: 'plane', plane, outline: planeOutline(p, q, r), color: 'a', label: `${displayName(p.name)}${displayName(q.name)}${displayName(r.name)}` },
    { kind: 'point', at: m.position, label: displayName(m.name), color: 'b' },
  ];
  if (foot) {
    resultCues.push({ kind: 'segment', from: m.position, to: foot, color: 'result', label: 'd', dashed: true });
    resultCues.push({ kind: 'point', at: foot, color: 'result' });
  }

  if (integers) {
    const [A, B, C, D] = integers;
    steps.push({
      id: 'plane-equation',
      title: 'Уравнение плоскости',
      lines: [
        `${planeEquationTex(A, B, C, D)}`,
      ],
      note: 'Коэффициенты A, B, C — это координаты нормали, а D находится подстановкой любой точки плоскости.',
      cues: [{ kind: 'plane', plane, outline: planeOutline(p, q, r), color: 'a' }],
    });
    steps.push({
      id: 'substitute-distance',
      title: 'Подстановка точки в формулу расстояния',
      lines: [
        `d = \\dfrac{\\left|A x_0 + B y_0 + C z_0 + D\\right|}{\\sqrt{A^2+B^2+C^2}}`,
        `d = \\dfrac{\\left|${substituteEquation(A, B, C, D, m.position)}\\right|}{\\sqrt{${squaresOfIntegersTex([
          A,
          B,
          C,
        ])}}} = ${distance.tex}`,
      ],
      cues: resultCues,
    });
  } else {
    steps.push({
      id: 'distance-via-projection',
      title: 'Расстояние через проекцию на нормаль',
      lines: [
        `d = \\dfrac{\\left|${vectorTex(p, m)} \\cdot \\vec{n}\\right|}{\\left|\\vec{n}\\right|}`,
        `${vectorTex(p, m)} \\cdot \\vec{n} = ${dotSubstitutionTex(vSub(m.position, p.position), normal.normal)} = ${radToTex(
          numerator,
        )}`,
        lengthN.tex,
        `d = \\dfrac{${absTex(numerator)}}{${lengthN.value.tex}} = ${distance.tex}`,
      ],
      note: 'Координаты нормали иррациональны, поэтому удобнее считать напрямую по определению.',
      cues: resultCues,
    });
  }

  return {
    ok: true,
    solution: {
      question: `Расстояние от точки ${displayName(m.name)} до плоскости ${displayName(p.name)}${displayName(q.name)}${displayName(r.name)}`,
      steps,
      answerTex: `d = ${valueAnswerTex(distance)}`,
      cues: resultCues,
      warnings: radIsZero(numerator) ? ['Точка лежит в этой плоскости, расстояние равно нулю.'] : [],
    },
  };
}

/** Подстановка координат точки в Ax + By + Cz + D: 2·0 − 1·4 + 2·6 − 4 */
function substituteEquation(a: bigint, b: bigint, c: bigint, d: bigint, point: V3): string {
  const parts: string[] = [];
  const push = (coefficient: bigint, value: Rad) => {
    if (coefficient === 0n) return;
    const sign = coefficient < 0n ? '-' : parts.length === 0 ? '' : '+';
    const abs = coefficient < 0n ? -coefficient : coefficient;
    const multiplier = abs === 1n ? '' : `${abs}\\cdot`;
    parts.push(`${sign}${multiplier}${factorTex(value)}`);
  };
  push(a, point.x);
  push(b, point.y);
  push(c, point.z);
  if (d !== 0n) {
    parts.push(`${d < 0n ? '-' : parts.length === 0 ? '' : '+'}${d < 0n ? -d : d}`);
  }
  return parts.length > 0 ? parts.join('') : '0';
}

/** A² + B² + C² с корректными скобками у отрицательных коэффициентов. */
function squaresOfIntegersTex(values: bigint[]): string {
  return values.map((v) => (v < 0n ? `\\left(${v}\\right)^2` : `${v}^2`)).join('+');
}

function solveDistancePointLine(input: SolveInput): SolveOutcome {
  const [m] = input.slots.point;
  const [a1, a2] = input.slots.line;
  const direction = vSub(a2.position, a1.position);
  if (vIsZero(direction)) return { ok: false, error: 'Точки прямой совпадают' };

  const am = vSub(m.position, a1.position);
  const cross = vCross(am, direction);
  const steps: SolutionStep[] = [coordsStep([m, a1, a2])];

  // Прямая и вектор к точке: то, что перемножается векторно на следующем шаге.
  const setupCues: Cue[] = [
    { kind: 'line', through: a1.position, direction, color: 'a', label: `${displayName(a1.name)}${displayName(a2.name)}` },
    { kind: 'vector', from: a1.position, to: m.position, color: 'b' },
    { kind: 'point', at: m.position, label: displayName(m.name), color: 'b' },
  ];

  // Искомый перпендикуляр считается до шагов: им заканчивается решение, и шаг «Расстояние»
  // показывает его, а не пустой чертёж.
  const foot = footOnLine(m.position, a1.position, direction);
  const resultCues: Cue[] = [
    { kind: 'line', through: a1.position, direction, color: 'a', label: `${displayName(a1.name)}${displayName(a2.name)}` },
    { kind: 'point', at: m.position, label: displayName(m.name), color: 'b' },
  ];
  if (foot) {
    resultCues.push({ kind: 'segment', from: m.position, to: foot, color: 'result', label: 'd', dashed: true });
    resultCues.push({ kind: 'point', at: foot, color: 'result' });
  }

  steps.push({
    id: 'direction-and-offset',
    title: 'Направляющий вектор и вектор к точке',
    lines: [vectorLine(a1, a2, direction), vectorLine(a1, m, am)],
    note: 'Берём любую точку прямой (здесь A) и вектор от неё к данной точке.',
    cues: setupCues,
  });

  const lengthCross = lengthDerivation(`\\left|${vectorTex(a1, m)} \\times ${vectorTex(a1, a2)}\\right|`, cross);
  const lengthDirection = lengthDerivation(vectorTex(a1, a2), direction);
  steps.push({
    id: 'cross-product',
    title: 'Векторное произведение',
    lines: [
      `${vectorTex(a1, m)} \\times ${vectorTex(a1, a2)} = ${crossDeterminantTex(am, direction)} = ${vecToTex(cross)}`,
      lengthCross.tex,
      lengthDirection.tex,
    ],
    note: 'Длина векторного произведения — площадь параллелограмма; разделив её на основание, получаем высоту.',
    cues: setupCues,
  });

  const exactDistance = divideRoots(lengthCross.value, lengthDirection.value);

  steps.push({
    id: 'distance',
    title: 'Расстояние',
    lines: [
      `d = \\dfrac{\\left|${vectorTex(a1, m)} \\times ${vectorTex(a1, a2)}\\right|}{\\left|${vectorTex(
        a1,
        a2,
      )}\\right|} = \\dfrac{${lengthCross.value.tex}}{${lengthDirection.value.tex}} = ${exactDistance.tex}`,
    ],
    cues: resultCues,
  });

  return {
    ok: true,
    solution: {
      question: `Расстояние от точки ${displayName(m.name)} до прямой ${displayName(a1.name)}${displayName(a2.name)}`,
      steps,
      answerTex: `d = ${valueAnswerTex(exactDistance)}`,
      cues: resultCues,
      warnings: [],
    },
  };
}

function solveDistanceSkewLines(input: SolveInput): SolveOutcome {
  const [a1, a2] = input.slots.l1;
  const [c1, c2] = input.slots.l2;
  const a = vSub(a2.position, a1.position);
  const b = vSub(c2.position, c1.position);
  if (vIsZero(a) || vIsZero(b)) return { ok: false, error: 'Точки прямой совпадают' };

  const normal = vCross(a, b);
  if (vIsZero(normal)) {
    return {
      ok: false,
      error: 'Прямые параллельны — для них подойдёт задача «Расстояние от точки до прямой»',
    };
  }

  const ac = vSub(c1.position, a1.position);
  const triple = vTriple(ac, a, b);
  const steps: SolutionStep[] = [coordsStep([a1, a2, c1, c2])];

  steps.push({
    id: 'direction-vectors',
    title: 'Направляющие векторы прямых',
    lines: [vectorLine(a1, a2, a), vectorLine(c1, c2, b), vectorLine(a1, c1, ac)],
    cues: [
      { kind: 'line', through: a1.position, direction: a, color: 'a', label: `${displayName(a1.name)}${displayName(a2.name)}` },
      { kind: 'line', through: c1.position, direction: b, color: 'b', label: `${displayName(c1.name)}${displayName(c2.name)}` },
    ],
  });

  const lengthNormal = lengthDerivation(`\\left|\\vec{a} \\times \\vec{b}\\right|`, normal);
  steps.push({
    id: 'common-perpendicular',
    title: 'Общий перпендикуляр',
    lines: [
      `\\vec{a} \\times \\vec{b} = ${crossDeterminantTex(a, b)} = ${vecToTex(normal)}`,
      lengthNormal.tex,
    ],
    note: 'Векторное произведение направляющих векторов перпендикулярно обеим прямым — это направление общего перпендикуляра.',
    cues: [{ kind: 'vector', from: a1.position, to: vAdd(a1.position, normal), color: 'aux', label: 'a×b' }],
  });

  // Общий перпендикуляр — ответ этой задачи, и находится он до шага, который его считает.
  const perpendicular = commonPerpendicular(a1.position, a, c1.position, b);
  const resultCues: Cue[] = [
    { kind: 'line', through: a1.position, direction: a, color: 'a', label: `${displayName(a1.name)}${displayName(a2.name)}` },
    { kind: 'line', through: c1.position, direction: b, color: 'b', label: `${displayName(c1.name)}${displayName(c2.name)}` },
  ];
  if (perpendicular) {
    resultCues.push({ kind: 'segment', from: perpendicular[0], to: perpendicular[1], color: 'result', label: 'd' });
    resultCues.push({ kind: 'point', at: perpendicular[0], color: 'result' });
    resultCues.push({ kind: 'point', at: perpendicular[1], color: 'result' });
  }

  const distance = divideByRoot(radAbs(triple), lengthNormal.value);
  steps.push({
    id: 'distance',
    title: 'Расстояние',
    lines: [
      `d = \\dfrac{\\left|\\left(${vectorTex(a1, c1)}, \\vec{a}, \\vec{b}\\right)\\right|}{\\left|\\vec{a} \\times \\vec{b}\\right|}`,
      `\\left(${vectorTex(a1, c1)}, \\vec{a}, \\vec{b}\\right) = ${tripleDeterminantTex(ac, a, b)} = ${radToTex(triple)}`,
      `d = \\dfrac{${absTex(triple)}}{${lengthNormal.value.tex}} = ${distance.tex}`,
    ],
    note: radIsZero(triple)
      ? 'Смешанное произведение равно нулю — прямые лежат в одной плоскости и пересекаются.'
      : 'Смешанное произведение — объём параллелепипеда; делим его на площадь основания и получаем высоту.',
    cues: resultCues,
  });

  return {
    ok: true,
    solution: {
      question: `Расстояние между прямыми ${displayName(a1.name)}${displayName(a2.name)} и ${displayName(c1.name)}${displayName(c2.name)}`,
      steps,
      answerTex: `d = ${valueAnswerTex(distance)}`,
      cues: resultCues,
      warnings: radIsZero(triple) ? ['Прямые пересекаются, расстояние равно нулю.'] : [],
    },
  };
}

/** Концы общего перпендикуляра двух скрещивающихся прямых (для чертежа). */
function commonPerpendicular(p1: V3, d1: V3, p2: V3, d2: V3): [V3, V3] | null {
  const w = vSub(p1, p2);
  const a = vDot(d1, d1);
  const b = vDot(d1, d2);
  const c = vDot(d2, d2);
  const d = vDot(d1, w);
  const e = vDot(d2, w);
  const denominator = radSub(radMul(a, c), radMul(b, b));
  if (radIsZero(denominator)) return null;
  const t = radDiv(radSub(radMul(b, e), radMul(c, d)), denominator);
  const s = radDiv(radSub(radMul(a, e), radMul(b, d)), denominator);
  if (t === null || s === null) return null;
  return [vAdd(p1, vScale(d1, t)), vAdd(p2, vScale(d2, s))];
}

// ──────────────────── плоскости, площади, объёмы ────────────────────

function solvePlaneEquation(input: SolveInput): SolveOutcome {
  const [p, q, r] = input.slots.plane;
  const normal = normalOfPlane(p, q, r, '\\vec{n}');
  if (!normal) return { ok: false, error: 'Три точки лежат на одной прямой — плоскость не определена' };

  const plane: Plane = { point: p.position, normal: normal.normal };
  const dValue = radNeg(vDot(normal.normal, p.position));
  const integers = toSmallestIntegers([normal.normal.x, normal.normal.y, normal.normal.z, dValue]);

  const planeCues: Cue[] = [
    { kind: 'plane', plane, outline: planeOutline(p, q, r), color: 'a' },
    { kind: 'vector', from: p.position, to: vAdd(p.position, normal.normal), color: 'a', label: 'n' },
  ];
  // Готовое уравнение: нормаль становится ответом, поэтому меняет роль цвета.
  const answerCues: Cue[] = [
    { kind: 'plane', plane, outline: planeOutline(p, q, r), color: 'a', label: `${displayName(p.name)}${displayName(q.name)}${displayName(r.name)}` },
    { kind: 'vector', from: p.position, to: vAdd(p.position, normal.normal), color: 'result', label: 'n' },
  ];
  const pointCue = (point: Pt): Cue => ({ kind: 'point', at: point.position, label: displayName(point.name), color: 'b' });

  const steps: SolutionStep[] = [coordsStep([p, q, r])];
  steps.push({
    id: 'plane-normal',
    title: 'Нормаль плоскости',
    lines: [
      vectorLine(p, q, vSub(q.position, p.position)),
      vectorLine(p, r, vSub(r.position, p.position)),
      ...normal.lines,
    ],
    note: normal.note ?? 'Координаты нормали — это коэффициенты A, B, C уравнения плоскости.',
    cues: planeCues,
  });

  let answerTex: string;
  if (integers) {
    const [A, B, C, D] = integers;
    steps.push({
      id: 'free-term',
      title: 'Свободный член',
      lines: [
        `D = -\\vec{n} \\cdot \\overrightarrow{O${escapeName(p.name)}} = ${radToTex(dValue)}`,
        planeEquationTex(A, B, C, D),
      ],
      note: 'D находим подстановкой координат любой точки плоскости в уравнение Ax + By + Cz + D = 0.',
      // Подставляется именно эта точка — она и выделена среди трёх.
      cues: [...planeCues, pointCue(p)],
    });
    steps.push({
      id: 'check',
      title: 'Проверка',
      lines: [p, q, r].map(
        (point) => `${escapeName(point.name)}:\\ ${substituteEquation(A, B, C, D, point.position)} = 0`,
      ),
      note: 'Подставляем каждую из трёх точек — все они должны обращать уравнение в верное равенство.',
      cues: [...planeCues, pointCue(p), pointCue(q), pointCue(r)],
    });
    answerTex = planeEquationTex(A, B, C, D);
  } else {
    const n = normal.normal;
    answerTex = `${radToTex(n.x)}x + ${radToTex(n.y)}y + ${radToTex(n.z)}z + ${radToTex(dValue)} = 0`;
    steps.push({
      id: 'plane-equation',
      title: 'Уравнение плоскости',
      lines: [answerTex],
      note: 'Коэффициенты иррациональны, поэтому уравнение оставляем с корнями.',
      cues: answerCues,
    });
  }

  return {
    ok: true,
    solution: {
      question: `Уравнение плоскости ${displayName(p.name)}${displayName(q.name)}${displayName(r.name)}`,
      steps,
      answerTex,
      cues: answerCues,
      warnings: [],
    },
  };
}

function solveTriangleArea(input: SolveInput): SolveOutcome {
  const [a, b, c] = input.slots.tri;
  const ab = vSub(b.position, a.position);
  const ac = vSub(c.position, a.position);
  const cross = vCross(ab, ac);

  // Треугольник и два вектора из общей вершины: их произведение и считает площадь.
  const sideCues: Cue[] = [
    { kind: 'polygon', points: [a.position, b.position, c.position], color: 'a', filled: true },
    { kind: 'vector', from: a.position, to: b.position, color: 'a' },
    { kind: 'vector', from: a.position, to: c.position, color: 'b' },
  ];

  const steps: SolutionStep[] = [coordsStep([a, b, c])];
  steps.push({
    id: 'side-vectors',
    title: 'Векторы сторон',
    lines: [vectorLine(a, b, ab), vectorLine(a, c, ac)],
    cues: sideCues,
  });

  if (vIsZero(cross)) {
    /*
     * Треугольника нет — и показать надо именно это: два сонаправленных вектора из общей
     * вершины. Пустой чертёж «нет площади» не объясняет, а прячет причину.
     */
    const collinearCues: Cue[] = [
      { kind: 'vector', from: a.position, to: b.position, color: 'a', label: `${displayName(a.name)}${displayName(b.name)}` },
      { kind: 'vector', from: a.position, to: c.position, color: 'b', label: `${displayName(a.name)}${displayName(c.name)}` },
      { kind: 'point', at: a.position, label: displayName(a.name), color: 'result' },
      { kind: 'point', at: b.position, label: displayName(b.name), color: 'result' },
      { kind: 'point', at: c.position, label: displayName(c.name), color: 'result' },
    ];
    return {
      ok: true,
      solution: {
        question: `Площадь треугольника ${displayName(a.name)}${displayName(b.name)}${displayName(c.name)}`,
        steps: [
          ...steps,
          {
            id: 'degenerate-cross-product',
            title: 'Векторное произведение',
            lines: [`${vectorTex(a, b)} \\times ${vectorTex(a, c)} = \\vec{0}`],
            note: 'Векторное произведение нулевое — точки лежат на одной прямой, треугольника нет.',
            cues: collinearCues,
          },
        ],
        answerTex: 'S = 0',
        cues: collinearCues,
        warnings: ['Точки лежат на одной прямой.'],
      },
    };
  }

  const lengthCross = lengthDerivation(`\\left|${vectorTex(a, b)} \\times ${vectorTex(a, c)}\\right|`, cross);
  // S = ½|AB × AC|, поэтому под корнем берём четверть квадрата длины.
  const area = rootValue(radMul(lengthCross.lengthSquared, radFromRat(rat(1n, 4n))));

  steps.push({
    id: 'cross-product',
    title: 'Векторное произведение',
    lines: [
      `${vectorTex(a, b)} \\times ${vectorTex(a, c)} = ${crossDeterminantTex(ab, ac)} = ${vecToTex(cross)}`,
      lengthCross.tex,
    ],
    note: 'Длина векторного произведения равна площади параллелограмма на этих векторах.',
    cues: sideCues,
  });

  steps.push({
    id: 'area',
    title: 'Площадь',
    lines: [
      `S = \\dfrac{1}{2}\\left|${vectorTex(a, b)} \\times ${vectorTex(a, c)}\\right| = \\dfrac{1}{2}\\cdot${
        lengthCross.value.tex
      } = ${area.tex}`,
    ],
    cues: [{ kind: 'polygon', points: [a.position, b.position, c.position], color: 'result', filled: true }],
  });

  return {
    ok: true,
    solution: {
      question: `Площадь треугольника ${displayName(a.name)}${displayName(b.name)}${displayName(c.name)}`,
      steps,
      answerTex: `S = ${lengthAnswer(area)}`,
      cues: [
        { kind: 'polygon', points: [a.position, b.position, c.position], color: 'result', filled: true },
        { kind: 'vector', from: a.position, to: b.position, color: 'a' },
        { kind: 'vector', from: a.position, to: c.position, color: 'b' },
      ],
      warnings: [],
    },
  };
}

function solveTetrahedronVolume(input: SolveInput): SolveOutcome {
  const [a, b, c, d] = input.slots.tetra;
  const ab = vSub(b.position, a.position);
  const ac = vSub(c.position, a.position);
  const ad = vSub(d.position, a.position);
  const triple = vTriple(ab, ac, ad);

  const steps: SolutionStep[] = [coordsStep([a, b, c, d])];
  steps.push({
    id: 'edge-vectors',
    title: 'Векторы из одной вершины',
    lines: [vectorLine(a, b, ab), vectorLine(a, c, ac), vectorLine(a, d, ad)],
    cues: [
      { kind: 'vector', from: a.position, to: b.position, color: 'a' },
      { kind: 'vector', from: a.position, to: c.position, color: 'b' },
      { kind: 'vector', from: a.position, to: d.position, color: 'aux' },
    ],
  });

  const faces: Cue[] = [
    { kind: 'polygon', points: [a.position, b.position, c.position], color: 'result', filled: true },
    { kind: 'polygon', points: [a.position, b.position, d.position], color: 'result', filled: true },
    { kind: 'polygon', points: [a.position, c.position, d.position], color: 'result', filled: true },
    { kind: 'polygon', points: [b.position, c.position, d.position], color: 'result', filled: true },
  ];

  steps.push({
    id: 'triple-product',
    title: 'Смешанное произведение',
    lines: [
      `\\left(${vectorTex(a, b)}, ${vectorTex(a, c)}, ${vectorTex(a, d)}\\right) = ${tripleDeterminantTex(
        ab,
        ac,
        ad,
      )} = ${radToTex(triple)}`,
    ],
    note: radIsZero(triple)
      ? 'Смешанное произведение равно нулю — четыре точки лежат в одной плоскости, объём нулевой.'
      : 'Модуль смешанного произведения — объём параллелепипеда на этих трёх векторах.',
    cues: faces,
  });

  const volume = scaleExact(radAbs(triple), rat(1n, 6n));
  steps.push({
    id: 'volume',
    title: 'Объём',
    lines: [
      `V = \\dfrac{1}{6}\\left|\\left(${vectorTex(a, b)}, ${vectorTex(a, c)}, ${vectorTex(a, d)}\\right)\\right| = \\dfrac{${absTex(
        triple,
      )}}{6} = ${volume.tex}`,
    ],
    note: 'Объём тетраэдра — шестая часть объёма параллелепипеда.',
    cues: faces,
  });

  return {
    ok: true,
    solution: {
      question: `Объём тетраэдра ${displayName(a.name)}${displayName(b.name)}${displayName(c.name)}${displayName(d.name)}`,
      steps,
      answerTex: `V = ${valueAnswerTex(volume)}`,
      cues: faces,
      warnings: radIsZero(triple) ? ['Точки лежат в одной плоскости.'] : [],
    },
  };
}

// ─────────────────────────────── сечения ───────────────────────────────

function solveSection(input: SolveInput): SolveOutcome {
  const [p, q, r] = input.slots.plane;
  const target = input.targets?.section ?? FIGURE_TARGET;
  if (target !== FIGURE_TARGET) {
    const body = input.bodies?.find((item) => item.id === target);
    if (!body) return { ok: false, error: 'Выбранное тело больше не существует' };
    return solveBodySection(input, body);
  }
  if (!input.faces || input.faces.length === 0) {
    return {
      ok: false,
      error: input.surfaceError ?? 'Для сечения нужна замкнутая выпуклая фигура — добавьте не меньше четырёх вершин',
    };
  }
  const plane = planeFromPoints(p.position, q.position, r.position);
  if (!plane) return { ok: false, error: 'Три точки лежат на одной прямой — плоскость не определена' };

  const outcome = crossSection(input.faces, plane);
  if (!outcome.ok) return { ok: false, error: outcome.error };
  const { polygon, area, warning } = outcome.section;

  const normal = normalOfPlane(p, q, r, '\\vec{n}');
  const steps: SolutionStep[] = [coordsStep([p, q, r])];
  if (normal) {
    const dValue = radNeg(vDot(normal.normal, p.position));
    const integers = toSmallestIntegers([normal.normal.x, normal.normal.y, normal.normal.z, dValue]);
    steps.push({
      id: 'cutting-plane',
      title: 'Секущая плоскость',
      lines: [
        ...normal.lines,
        ...(integers ? [planeEquationTex(integers[0], integers[1], integers[2], integers[3])] : []),
      ],
      note: 'Плоскость сечения задаём уравнением — по нему проверяем, с какой стороны лежит каждая вершина.',
      cues: [{ kind: 'plane', plane, outline: planeOutline(p, q, r), color: 'a' }],
    });
  }

  const labels = labelPolygon(polygon, input.allPoints);
  steps.push({
    id: 'section-polygon',
    title: 'Вершины сечения',
    lines: polygon.map((point, index) => `${labels[index].tex}${vecToTex(point)}`),
    note:
      'На каждом ребре многогранника ищем точку, где меняется знак подстановки в уравнение плоскости — ' +
      'это и есть вершина сечения. Затем точки соединяются по грани.',
    cues: [
      { kind: 'polygon', points: polygon, color: 'result', filled: true },
      ...polygon.map((point, index) => ({ kind: 'point', at: point, label: labels[index].display, color: 'result' }) as Cue),
    ],
  });

  const areaLines = [`S = \\dfrac{1}{2}\\left|\\sum_{i} \\overrightarrow{P_1P_i} \\times \\overrightarrow{P_1P_{i+1}}\\right| = ${area.tex}`];
  steps.push({
    id: 'section-area',
    title: 'Площадь сечения',
    lines: areaLines,
    note: 'Многоугольник разбивается на треугольники с общей вершиной; сумма их векторных произведений даёт удвоенную площадь.',
    cues: [{ kind: 'polygon', points: polygon, color: 'result', filled: true }],
  });

  const kindName = polygonName(polygon.length);
  const context = otherSections(input, plane, null);
  return {
    ok: true,
    solution: {
      question: `Сечение плоскостью ${displayName(p.name)}${displayName(q.name)}${displayName(r.name)}`,
      steps,
      answerTex: `S = ${lengthAnswer(area)}`,
      cues: [
        { kind: 'plane', plane, outline: planeOutline(p, q, r), color: 'a' },
        ...context.cues,
        { kind: 'polygon', points: polygon, color: 'result', filled: true },
      ],
      warnings: [
        `Сечение — ${kindName} (вершин: ${polygon.length}).`,
        ...(warning ? [warning] : []),
        ...context.warnings,
      ],
    },
  };
}

function nameForPoint(point: V3, all: Pt[] | undefined): PolygonLabel | null {
  if (!all) return null;
  const found = all.find((p) => vEq(p.position, point));
  return found ? { tex: escapeName(found.name), display: displayName(found.name) } : null;
}

/**
 * Сечения всего остального, что рассекла та же плоскость.
 *
 * Ответ у задачи один и относится к выбранному телу (D-034), но чертёж обязан показывать
 * то, что есть: плоскость, прошедшая через куб с вписанным шаром, рассекает оба, и рисовать
 * только один из них значило бы показать половину картины. Поэтому остальные сечения
 * приходят приглушённым цветом — они контекст, а не результат.
 */
function otherSections(
  input: SolveInput,
  plane: Plane,
  exceptId: string | null,
): { cues: Cue[]; warnings: string[] } {
  const cues: Cue[] = [];
  const warnings: string[] = [];

  if (exceptId !== null && input.faces && input.faces.length > 0) {
    const outcome = crossSection(input.faces, plane);
    if (outcome.ok && outcome.section.polygon.length >= 3) {
      cues.push({ kind: 'polygon', points: outcome.section.polygon, color: 'aux' });
    }
  }

  for (const body of input.bodies ?? []) {
    if (body.id === exceptId) continue;
    const cut = solidSection(body.geometry, plane);
    if (!cut.ok) {
      if (!cut.reason.includes('не пересекает') && !cut.reason.includes('невырожденного сечения нет') && !cut.reason.includes('вырождается')) {
        warnings.push(`Дополнительное сечение «${body.label}» не показано: ${cut.reason}.`);
      }
      continue;
    }
    cues.push(cut.section.kind === 'circle'
      ? {
          kind: 'circle',
          center: cut.section.center,
          normal: cut.section.normal,
          radiusSq: cut.section.radiusSq,
          color: 'aux',
        }
      : { kind: 'polygon', points: cut.section.polygon, color: 'aux' });
  }
  return { cues, warnings };
}

/**
 * Сечение круглого тела.
 *
 * Разбор случаев целиком лежит в модели (`solidSection`): здесь остаётся объяснить
 * ученику, что получилось, и записать площадь. У круга она приходит с π, у осевого
 * сечения — обычным точным числом.
 */
function solveBodySection(
  input: SolveInput,
  body: { id: string; label: string; geometry: BodyGeometry },
): SolveOutcome {
  const [p, q, r] = input.slots.plane;
  const plane = planeFromPoints(p.position, q.position, r.position);
  if (!plane) return { ok: false, error: 'Три точки лежат на одной прямой — плоскость не определена' };

  const cut = solidSection(body.geometry, plane);
  if (!cut.ok) return { ok: false, error: `Сечение не построено: ${cut.reason}` };

  const steps: SolutionStep[] = [coordsStep([p, q, r])];
  const planeCue: Cue = { kind: 'plane', plane, outline: planeOutline(p, q, r), color: 'a' };

  if (cut.section.kind === 'circle') {
    const { center, normal, radiusSq } = cut.section;
    const radius = rootValue(radiusSq);
    const area = piValue(exactValue(radiusSq));
    steps.push({
      id: 'body-section-circle',
      title: 'Сечение — круг',
      lines: [`O${vecToTex(center)}`, `R = ${lengthAnswer(radius)}`],
      note: cut.note,
      cues: [planeCue, { kind: 'point', at: center, label: 'O', color: 'result' }],
    });
    steps.push({
      id: 'body-section-area',
      title: 'Площадь сечения',
      lines: [`S = \\pi R^2 = ${piValueTex(area)}`],
      note: 'Площадь круга считается по его радиусу; π остаётся в ответе, а не заменяется десятичной дробью.',
      cues: [{ kind: 'circle', center, normal, radiusSq, color: 'result' }],
    });
    const context = otherSections(input, plane, body.id);
    return {
      ok: true,
      solution: {
        question: `Сечение: ${body.label}`,
        steps,
        answerTex: `S = ${piAnswer(area)}`,
        cues: [
          planeCue,
          ...context.cues,
          { kind: 'circle', center, normal, radiusSq, color: 'result' },
        ],
        warnings: [cut.note, ...context.warnings],
      },
    };
  }

  const polygon: V3[] = cut.section.polygon;
  const area = polygonArea(polygon);
  const labels = labelPolygon(polygon, input.allPoints);
  steps.push({
    id: 'body-section-polygon',
    title: 'Вершины сечения',
    lines: polygon.map((point, index) => `${labels[index].tex}${vecToTex(point)}`),
    note: cut.note,
    cues: [planeCue, { kind: 'polygon', points: polygon, color: 'result', filled: true }],
  });
  steps.push({
    id: 'body-section-area',
    title: 'Площадь сечения',
    lines: [`S = ${area.tex}`],
    note: 'Площадь считается тем же разбиением на треугольники, что и у сечения многогранника.',
    cues: [{ kind: 'polygon', points: polygon, color: 'result', filled: true }],
  });
  const context = otherSections(input, plane, body.id);
  return {
    ok: true,
    solution: {
      question: `Сечение: ${body.label}`,
      steps,
      answerTex: `S = ${lengthAnswer(area)}`,
      cues: [
        planeCue,
        ...context.cues,
        { kind: 'polygon', points: polygon, color: 'result', filled: true },
      ],
      warnings: [cut.note, ...context.warnings],
    },
  };
}

function polygonName(count: number): string {
  const names: Record<number, string> = {
    3: 'треугольник',
    4: 'четырёхугольник',
    5: 'пятиугольник',
    6: 'шестиугольник',
    7: 'семиугольник',
    8: 'восьмиугольник',
  };
  return names[count] ?? `${count}-угольник`;
}
