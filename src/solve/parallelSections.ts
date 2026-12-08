import { tr } from '../i18n/messages';
/**
 * The parts of “Construct parallel sections through two lines” that the coordinate method
 * and the trace method write the same way: the decision (`parallelSectionsGate`), the names of
 * the two plane steps, the colours the two sections are drawn in, and the answer.
 *
 * The answer is method-independent — “Sections ACD₁ and A₁BC₁ lie in parallel planes” —
 * so a teacher who switches the method compares two arguments for one result. It imports
 * nothing from the solvers, so both of them can call it.
 */

import { crossSection, type SectionResult, type SectionSupport } from '../geometry/section';
import { crossLines } from '../geometry/cross';
import {
  displayName,
  escapeName,
  linearFormTex,
  plainName,
  radToTex,
  simplifyDirection,
  toSmallestIntegers,
  valueInContextTex,
  vecToTex,
} from '../math/format';
import { RAD_ONE, type Rad, radAdd, radCmp, radDiv, radEq, radIsZero, radSub } from '../math/rad';
import { type V3, vAdd, vCentroid, vCross, vDot, vEq, vIsZero, vMid, vParallel, vScale, vSub } from '../math/vec3';
import { abbreviatedLabel, abbreviatedName, quotientValueTex, sectionLabels, vectorTex, type PolygonLabel } from './helpers';
import { parallelSectionPlanes } from './givenPlane';
import { readFigure, translatedFaceIndices } from './figureParallels';
import { coordinateSymbols } from './dimensions';
import { faceRefsForDisplay } from '../model/sceneNames';
import { contactPlace } from './sectionKind';
import { inPlane, onLine, pointKey, readFaces, withinSegment } from './traceFaces';
import { onFace } from './traceSentences';
import { segmentCue } from './tracePrimitives';
import { authoredShare } from './traceTriangleLandings';
import type { TraceOutcome } from './traceTypes';

import { fitsNote, type Cue, type CueColor, type GivenPlane, type Pt, type SolutionStep, type SolveInput } from './types';

export interface ParallelSectionPair {
  alpha: GivenPlane;
  beta: GivenPlane;
  alphaPolygon: V3[];
  betaPolygon: V3[];
  supports: [SectionSupport[], SectionSupport[]];
  alphaIsFace: boolean;
  betaIsFace: boolean;
}

/**
 * What every method refuses alike: lines that are not skew, no polyhedron, or a plane of the
 * pair that does not cut it in a polygon. The sentences are the drawing press's own
 * (`planParallelSectionPair`, D-072); a refusal that names a plane says which of the two it is.
 */
export function parallelSectionsGate(input: SolveInput): ParallelSectionPair | string {
  const planes = parallelSectionPlanes(input);
  if (typeof planes === 'string') return planes;
  if (!input.faces || input.faces.length === 0) {
    return input.surfaceError ?? tr('Для сечения нужна замкнутая выпуклая фигура — добавьте не меньше четырёх вершин');
  }
  const [a, b] = input.slots.l1;
  const [c, d] = input.slots.l2;
  const first = `${displayName(a.name)}${displayName(b.name)}`;
  const second = `${displayName(c.name)}${displayName(d.name)}`;
  const sections: Extract<SectionResult, { kind: 'polygon' }>[] = [];
  for (const [given, of, to] of [
    [planes.alpha, first, second],
    [planes.beta, second, first],
  ] as const) {
    const cut = crossSection(input.faces, given.plane);
    if (!cut.ok) return tr('Сечение через {{0}} ∥ {{1}} не строится. {{2}}.', [of, to, cut.error]);
    if (cut.section.kind !== 'polygon') {
      return tr('Сечение через {{0}} ∥ {{1}} не строится. Плоскость касается многогранника {{2}}.', [
        of,
        to,
        touchedPlace(input, cut.section),
      ]);
    }
    sections.push(cut.section);
  }
  const [alpha, beta] = sections;
  return {
    ...planes,
    alphaPolygon: alpha.polygon,
    betaPolygon: beta.polygon,
    supports: [alpha.supports, beta.supports],
    alphaIsFace: alpha.coincidesWithFace,
    betaIsFace: beta.coincidesWithFace,
  };
}

/**
 * Where the plane touches, worded as the drawing press words it: an edge is named by the
 * project's one display rule, so the sentence says «AB» whichever way the walk met its ends.
 */
function touchedPlace(input: SolveInput, section: Exclude<SectionResult, { kind: 'polygon' }>): string {
  if (section.kind === 'segment' && input.scene) {
    const named = section.endpoints.map((end) => (input.allPoints ?? []).find((point) => vEq(point.position, end)));
    if (named.every((point): point is Pt => point !== undefined)) {
      const byId = new Map(named.map((point) => [point.id, point]));
      const ids = faceRefsForDisplay(
        input.scene,
        named.map((point) => point.id),
      );
      return tr('по ребру {{0}}', [ids.map((id) => displayName((byId.get(id) as Pt).name)).join('')]);
    }
  }
  return contactPlace(input, section);
}

/** A step or a list of cues drawn in the colour of its section: the result colour is the section's own. */
export function recoloured<T extends { color: CueColor }>(cues: readonly T[], from: CueColor, to: CueColor): T[] {
  return cues.map((cue) => (cue.color === from ? { ...cue, color: to } : cue));
}

/** `step` with its result-coloured cues drawn in the colour of one section of the pair. */
export function retinted(step: SolutionStep, color: CueColor, from: CueColor = 'result'): SolutionStep {
  return { ...step, cues: recoloured(step.cues, from, color) };
}

/** How the plane step of a pair is named; the two normals are told apart by their index. */
export function pairPlaneStep(
  given: GivenPlane,
  second: boolean,
): { id: string; title: string; pointsNote: string; normal: 'n_1' | 'n_2' } {
  return {
    id: second ? 'beta-cutting-plane' : 'cutting-plane',
    title: pairPlaneTitle(given, second),
    pointsNote: '',
    normal: second ? 'n_2' : 'n_1',
  };
}

/** «Плоскость α через AB параллельно CD». */
function pairPlaneTitle(given: GivenPlane, second: boolean): string {
  const [p, q] = given.through;
  const [c, d] = given.lines[0];
  return tr('Плоскость {{0}} через {{1}}{{2}} параллельно {{3}}{{4}}', [
    second ? 'β' : 'α',
    displayName(p.name),
    displayName(q.name),
    displayName(c.name),
    displayName(d.name),
  ]);
}

/**
 * The corners of the first section as points the second one's names must not reuse: a corner
 * the scene has no letter for is numbered `P₁, P₂, …`, and the other section would number its
 * own from one again.
 */
export function alphaCorners(polygon: readonly V3[], labels: readonly PolygonLabel[]): Pt[] {
  return polygon.map((position, index) => ({ id: `section-alpha-${index}`, name: plainName(labels[index].display), position }));
}

/** The letters of the two sections, named by the one rule: the second sees the first's corners. */
export function pairLabels(
  input: SolveInput,
  pair: ParallelSectionPair,
  extra: readonly Pt[] = [],
): { alpha: PolygonLabel[]; beta: PolygonLabel[] } {
  const alpha = sectionLabels(pair.alphaPolygon, input.allPoints);
  return {
    alpha,
    beta: sectionLabels(pair.betaPolygon, [...(input.allPoints ?? []), ...alphaCorners(pair.alphaPolygon, alpha), ...extra]),
  };
}

/** «Сечения ACD₁ и A₁BC₁ лежат в параллельных плоскостях» — the answer of every method. */
export function constructedPair(
  alphaLabels: readonly PolygonLabel[],
  betaLabels: readonly PolygonLabel[],
): { answerText: string; answerTex: string } {
  return {
    answerText: tr('Сечения {{0}} и {{1}} лежат в параллельных плоскостях', [
      abbreviatedLabel(alphaLabels.map((label) => label.display)),
      abbreviatedLabel(betaLabels.map((label) => label.display)),
    ]),
    answerTex: `(${abbreviatedName(alphaLabels.map((label) => label.tex))})\\parallel(${abbreviatedName(betaLabels.map((label) => label.tex))})`,
  };
}

/** The two polygons of the pair with their corners: the first in the colour `a`, the second in `b`. */
export function pairCues(
  alphaPolygon: readonly V3[],
  alphaLabels: readonly PolygonLabel[],
  betaPolygon: readonly V3[],
  betaLabels: readonly PolygonLabel[],
): Cue[] {
  const section = (polygon: readonly V3[], labels: readonly PolygonLabel[], color: CueColor): Cue[] => [
    { kind: 'polygon', points: [...polygon], color, filled: true },
    ...polygon.map((at, index): Cue => ({ kind: 'point', at, label: labels[index].display, color })),
  ];
  return [...section(alphaPolygon, alphaLabels, 'a'), ...section(betaPolygon, betaLabels, 'b')];
}

/** With one normal, each vertex has one level and each edge has one interval of levels. */
export function parallelSectionCoordinateSteps(
  input: SolveInput,
  pair: ParallelSectionPair,
  labels: ReturnType<typeof pairLabels>,
  vertices: Pt[],
  normal: V3,
  planeCues: readonly [Cue, Cue],
): { opening: SolutionStep[]; corners: [SolutionStep[], SolutionStep[]] } | null {
  const read = readFaces({ ...input, allPoints: vertices }, input.faces ?? [], '');
  if (!read.ok) return null;
  const symbols = coordinateSymbols(input.scale);
  const coefficients = [normal.x, normal.y, normal.z];
  const scalarForm = coefficients.every((value) => value.terms.every(({ c, r }) => r === 1n && c.d === 1n))
    ? linearFormTex(normal.x.terms[0]?.c.n ?? 0n, normal.y.terms[0]?.c.n ?? 0n, normal.z.terms[0]?.c.n ?? 0n, 0n, symbols)
    : `\\vec{n_1}\\cdot(${symbols.join(';')})`;
  const byPoint = new Map(vertices.map(({ position }) => [pointKey(position), vDot(normal, position)]));
  const level = (point: V3) => byPoint.get(pointKey(point))!;
  const named = new Map(vertices.map((vertex) => [pointKey(vertex.position), vertex]));
  const [alphaPoint, alphaEnd] = pair.alpha.through;
  const [betaPoint, betaEnd] = pair.beta.through;
  const lineCues = (from: Pt, to: Pt, color: CueColor): Cue[] => [
    { kind: 'segment', from: from.position, to: to.position, label: `${displayName(from.name)}${displayName(to.name)}`, color },
    { kind: 'point', at: from.position, label: displayName(from.name), color },
    { kind: 'point', at: to.position, label: displayName(to.name), color },
  ];
  const alphaLevel = vDot(normal, alphaPoint.position);
  const betaLevel = vDot(normal, betaPoint.position);
  const vertexCues: Cue[] = vertices.map(({ position, name }) => ({ kind: 'point', at: position, label: displayName(name), color: 'aux' }));
  const opening: SolutionStep[] = [
    {
      id: 'parallel-section-planes',
      title: tr('Две плоскости с общей нормалью'),
      lines: [
        `f(${symbols.join(';')})=${scalarForm}`,
        `\\alpha:\\quad f=\\lambda_\\alpha=f(${escapeName(alphaPoint.name)})=f(${escapeName(alphaEnd.name)})=${radToTex(alphaLevel)}`,
        `\\beta:\\quad f=\\lambda_\\beta=f(${escapeName(betaPoint.name)})=f(${escapeName(betaEnd.name)})=${radToTex(betaLevel)}`,
      ],
      note: tr(
        'Обе плоскости имеют общую нормаль. На каждой исходной прямой функция f постоянна, потому что направление прямой перпендикулярно нормали. Её значение задаёт уровень соответствующей плоскости.',
      ),
      cues: [...planeCues, ...lineCues(alphaPoint, alphaEnd, 'a'), ...lineCues(betaPoint, betaEnd, 'b')],
    },
  ];

  // Supporting inequalities certify the faces. Their closed edge incidences
  // establish that the listed faces cover the entire hull boundary.
  const support: string[] = [];
  const faceOutlines: Cue[] = [];
  for (const face of read.faces) {
    const direction = simplifyDirection(face.plane.normal).vector;
    const rhs = vDot(direction, face.plane.point);
    const faceCorners = new Set(face.vertices.map(pointKey));
    let side = 0;
    for (const [key, { position }] of named) {
      const sign = radCmp(vDot(direction, position), rhs);
      if (faceCorners.has(key) !== (sign === 0)) return null;
      if (sign === 0) continue;
      if (side !== 0 && side !== sign) return null;
      side = sign;
    }
    if (side === 0) return null;
    const comparison = side > 0 ? '\\ge' : '\\le';
    const ints = toSmallestIntegers([direction.x, direction.y, direction.z, rhs]);
    const inequality = ints
      ? `${linearFormTex(ints[0], ints[1], ints[2], 0n, symbols)}${comparison} ${ints[3]}`
      : `${vecToTex(direction)}\\cdot(${symbols.join(';')})${comparison} ${radToTex(rhs)}`;
    support.push(`${face.edges.map((edge) => edge.fromName.tex).join('')}:\\quad ${inequality}`);
    faceOutlines.push({
      kind: 'polygon',
      points: face.vertices,
      label: face.edges.map((edge) => edge.fromName.display).join(''),
      color: 'aux',
    });
  }
  const groups: { value: Rad; names: string[] }[] = [];
  for (const vertex of vertices) {
    const value = level(vertex.position);
    const group = groups.find((candidate) => radEq(candidate.value, value));
    const label = `f(${escapeName(vertex.name)})`;
    if (group) group.names.push(label);
    else groups.push({ value, names: [label] });
  }
  const levelRows = groups.flatMap(({ names, value }) =>
    Array.from(
      { length: Math.ceil(names.length / 3) },
      (_, index) => `${names.slice(index * 3, index * 3 + 3).join('=')}=${radToTex(value)}`,
    ),
  );
  const appendRows = (id: string, title: string, lines: string[], note: string, cuesForRows: (offset: number) => Cue[]) => {
    for (let offset = 0; offset < lines.length; offset += 6) {
      opening.push({
        id: offset ? `${id}-${offset}` : id,
        title: offset ? `${title} (${offset / 6 + 1})` : title,
        lines: lines.slice(offset, offset + 6),
        note,
        cues: cuesForRows(offset),
      });
    }
  };
  appendRows(
    'parallel-section-hull',
    tr('Опорные плоскости и рёбра многогранника'),
    support,
    tr(
      'Равенство достигается в названных вершинах, остальные лежат по одну сторону. Грани выпуклой оболочки связаны через общие рёбра. Путь к пропущенной грани пересёк бы ребро с одной гранью из списка, а у каждого ребра показанных граней в списке уже две.',
    ),
    (offset) => faceOutlines.slice(offset, offset + 6),
  );
  appendRows(
    'parallel-section-levels',
    tr('Значения общей функции в вершинах'),
    levelRows,
    tr(
      'Вычисляем f один раз для каждой вершины. При уровне λ берём вершины с f = λ и рёбра, у которых λ строго между значениями на концах. Ребро с двумя равенствами уже учтено своими концами.',
    ),
    () => vertexCues,
  );
  opening.push({
    id: 'parallel-section-edge-rule',
    title: tr('Одно правило пересечения ребра для двух плоскостей'),
    lines: [
      '\\lambda\\in\\{\\lambda_\\alpha,\\lambda_\\beta\\}',
      'X(t)=U+t(V-U),\\quad 0<t<1',
      'f(X(t))=f(U)+t(f(V)-f(U))=\\lambda',
      't=\\dfrac{\\lambda-f(U)}{f(V)-f(U)}',
    ],
    note: tr(
      'На ребре UV функция f линейна. Если выбранный уровень λ строго между значениями на концах, формула даёт единственную точку внутри ребра. Вершины обоих сечений выпуклого многогранника находятся на его вершинах и рёбрах.',
    ),
    cues: [...planeCues],
  });

  const corners = (second: boolean, lambda: Rad): SolutionStep[] | null => {
    const polygon = second ? pair.betaPolygon : pair.alphaPolygon;
    const names = second ? labels.beta : labels.alpha;
    const through = second ? pair.beta.through : pair.alpha.through;
    const color = second ? 'b' : 'a';
    const planeSymbol = second ? '\\beta' : '\\alpha';
    const parameters: { first: Rad; last: Rad; name: string }[] = [];
    const supports = pair.supports[second ? 1 : 0];
    const records: { lines: string[]; cues: Cue[]; defines?: string }[] = [];
    for (const [index, position] of polygon.entries()) {
      const name = names[index];
      const dot: Cue = { kind: 'point', at: position, label: name.display, color };
      const levelLine = `f(${name.tex})=${radToTex(lambda)}`;
      const witness = supports[index];
      if (witness.kind === 'vertex') {
        if (!radEq(level(witness.at), lambda)) return null;
        records.push({ lines: [levelLine], cues: [dot] });
        continue;
      }
      const ascending = radCmp(level(witness.from), level(witness.to)) < 0;
      const from = named.get(pointKey(ascending ? witness.from : witness.to))!;
      const to = named.get(pointKey(ascending ? witness.to : witness.from))!;
      const first = level(from.position);
      const last = level(to.position);
      if (radCmp(first, lambda) * radCmp(last, lambda) >= 0) return null;
      const offset = radSub(lambda, first);
      const span = radSub(last, first);
      const t = radDiv(offset, span);
      if (t === null || !vEq(vAdd(from.position, vScale(vSub(to.position, from.position), t)), position)) return null;
      const edgeName = `${displayName(from.name)}${displayName(to.name)}`;
      const direction = `${escapeName(from.name)}${escapeName(to.name)}`;
      const cues: Cue[] = [{ kind: 'segment', from: from.position, to: to.position, color: 'aux', label: edgeName }, dot];
      if (through.some((point) => vEq(point.position, position) && displayName(point.name) === name.display)) {
        records.push({ lines: [`${name.tex}\\in [${direction}]\\cap ${planeSymbol}`], cues });
        continue;
      }
      const parameter = `t_{${name.tex}}`;
      const reused = parameters.find((previous) => radEq(first, previous.first) && radEq(last, previous.last));
      if (!reused) parameters.push({ first, last, name: parameter });
      records.push({
        lines: [
          `${parameter}=${reused?.name ?? quotientValueTex([{ tex: radToTex(offset) }], [radToTex(span)], radToTex(t))}`,
          `${name.tex}=${escapeName(from.name)}+${parameter}\\,\\overrightarrow{${direction}}=${vecToTex(position)}`,
        ],
        cues,
        ...(!input.allPoints?.some((point) => vEq(point.position, position) && displayName(point.name) === name.display)
          ? { defines: name.display }
          : {}),
      });
    }
    const title = second ? tr('Пересечения на уровне β') : tr('Пересечения на уровне α');
    const cards: SolutionStep[] = [];
    for (let offset = 0; offset < records.length; offset += 2) {
      const page = records.slice(offset, offset + 2);
      cards.push({
        id: `parallel-section-${color}-corners-${offset}`,
        title: records.length > 2 ? `${title} (${offset / 2 + 1})` : title,
        lines: page.flatMap(({ lines }) => lines),
        note: tr(
          'Подставляем параметр в координаты ребра. При одинаковых значениях f на соответствующих концах параметр тот же. Вершину или данную точку, уже лежащую в плоскости, используем сразу.',
        ),
        cues: [planeCues[second ? 1 : 0], ...page.flatMap(({ cues }) => cues)],
        definedPoints: page.flatMap(({ defines }) => (defines === undefined ? [] : [defines])),
      });
    }
    return cards;
  };
  const first = corners(false, alphaLevel);
  const second = corners(true, betaLevel);
  return first && second ? { opening, corners: [first, second] } : null;
}

/** Central symmetry carries a known section to its partner when an image vertex belongs to the second line. */
export function reflectedPairStep(
  input: SolveInput,
  pair: ParallelSectionPair,
  labels: ReturnType<typeof pairLabels>,
): SolutionStep | undefined {
  const vertices = (input.faces ?? []).flat().filter((point, index, all) => all.findIndex((other) => vEq(point, other)) === index);
  // Four opposite pairs fit in one card. The usual edge calculation handles larger hulls and unnamed corners.
  if (vertices.length === 0 || vertices.length > 8 || vertices.length % 2 !== 0) return undefined;
  const named = vertices.map((vertex) => input.allPoints?.find((point) => vEq(point.position, vertex)));
  if (named.some((point) => !point)) return undefined;
  const center = vCentroid(vertices);
  const twiceCenter = vAdd(center, center);
  const opposite = (point: V3) => vSub(twiceCenter, point);
  const matchingIndex = (points: readonly V3[], position: V3) => points.findIndex((point) => vEq(point, position));
  const matches = vertices.map((vertex) => matchingIndex(vertices, opposite(vertex)));
  if (matches.some((index, from) => index < 0 || index === from)) return undefined;

  const { alphaPolygon, betaPolygon, beta } = pair;
  if ([...alphaPolygon, ...betaPolygon].some((point) => matchingIndex(vertices, point) < 0)) return undefined;
  const images = alphaPolygon.map((point) => matchingIndex(betaPolygon, opposite(point)));
  if (images.some((index) => index < 0) || images.length !== betaPolygon.length) return undefined;
  const witness = images.findIndex((image) => beta.through.some(({ position }) => vEq(position, betaPolygon[image])));
  if (witness < 0) return undefined;

  const pairNames = matches.flatMap((to, from) =>
    from < to ? [`${escapeName(named[from]!.name)}\\leftrightarrow ${escapeName(named[to]!.name)}`] : [],
  );
  const target = images[witness];
  return {
    id: 'beta-section-reflection',
    title: tr('Второе сечение по центральной симметрии'),
    lines: [
      pairNames.slice(0, 2).join(',\\qquad '),
      pairNames.slice(2).join(',\\qquad '),
      `R(${labels.alpha[witness].tex})=${labels.beta[target].tex}\\in\\beta,\\quad R(\\alpha)=\\beta`,
      `R(${abbreviatedName(labels.alpha.map(({ tex }) => tex))})=${abbreviatedName(labels.beta.map(({ tex }) => tex))}`,
    ].filter(Boolean),
    note: tr(
      'По координатам все указанные пары вершин имеют общую середину. Симметрия R относительно неё переставляет вершины и сохраняет весь многогранник. Она переводит α в параллельную плоскость через {{0}}, то есть в β, и весь первый многоугольник — во второй.',
      [labels.beta[target].display],
    ),
    cues: [
      ...pairCues(alphaPolygon, labels.alpha, betaPolygon, labels.beta),
      { kind: 'segment', from: alphaPolygon[witness], to: betaPolygon[target], color: 'aux', dashed: true },
      { kind: 'point', at: center, color: 'aux' },
    ],
  };
}

/** Opposite native face diagonals give both directions of a pair of triangular sections. */
export function nativeDiagonalPairSteps(
  input: SolveInput,
  pair: ParallelSectionPair,
  labels: ReturnType<typeof pairLabels>,
  constructions: readonly [Extract<TraceOutcome, { ok: true }>, Extract<TraceOutcome, { ok: true }>],
): SolutionStep[] | null {
  const { alpha, beta, alphaPolygon, betaPolygon } = pair;
  const { scene, faces } = input;
  if (input.route || !faces || alphaPolygon.length !== 3 || betaPolygon.length !== 3) return null;
  const exactPolygons = [alphaPolygon, betaPolygon];
  const sameBoundaries = constructions.every(
    ({ polygon }, index) => polygon.length === 3 && polygon.every((point) => exactPolygons[index].some((q) => vEq(point, q))),
  );
  if (!sameBoundaries) return null;
  const figure = readFigure(scene, faces);
  if (!figure) return null;
  const { vertices } = figure;
  const oppositeFaces = translatedFaceIndices(figure)
    .map(([first, second]) => [first.map((index) => vertices[index]), second.map((index) => vertices[index])] as const)
    .filter(([first, second]) => {
      const native = (ring: V3[]) =>
        ring.length === 4 && faces.some((face) => face.length === 4 && ring.every((p) => face.some((q) => vEq(p, q))));
      if (!native(first) || !native(second)) return false;
      const shift = vSub(second[0], first[0]);
      return first.every((point, index) => vEq(shift, vSub(second[index], point)));
    });
  type Edge = readonly [V3, V3];
  const same = ([a, b]: Edge, [p, q]: Edge) => (vEq(a, p) && vEq(b, q)) || (vEq(a, q) && vEq(b, p));
  const diagonals = (ring: V3[]): readonly Edge[] => [
    [ring[0], ring[2]],
    [ring[1], ring[3]],
  ];
  const original = [alpha, beta].map(({ through: [a, b] }): Edge => [a.position, b.position]);
  const sides = [alphaPolygon, betaPolygon].map((cycle) => cycle.map((point, index): Edge => [point, cycle[(index + 1) % cycle.length]]));
  const alignedDiagonals = oppositeFaces.flatMap(([first, second]) => {
    const others = diagonals(second);
    return diagonals(first).map((diagonal, index) => [diagonal, others[index]] as const);
  });
  if (!sides.flat().every((edge) => alignedDiagonals.some((pair) => pair.some((diagonal) => same(edge, diagonal))))) return null;
  const counterparts = original.map((edge, index) => {
    if (!sides[index].some((side) => same(side, edge))) return;
    for (const [first, second] of alignedDiagonals) {
      const other = same(first, edge) ? second : same(second, edge) ? first : null;
      if (other && sides[1 - index].some((side) => same(side, other))) return other;
    }
  });
  if (!counterparts[0] || !counterparts[1]) return null;
  const points = new Map([
    ...alphaPolygon.map((point, i) => [pointKey(point), labels.alpha[i]] as const),
    ...betaPolygon.map((point, i) => [pointKey(point), labels.beta[i]] as const),
  ]);
  const label = (edge: Edge, key: 'tex' | 'display') => edge.map((point) => points.get(pointKey(point))![key]).join('');
  const pairs = [
    [original[0], counterparts[0]],
    [counterparts[1], original[1]],
  ];
  const [firstName, secondName] = [labels.alpha, labels.beta].map((corners) => abbreviatedName(corners.map(({ tex }) => tex)));
  const cues = pairCues(alphaPolygon, labels.alpha, betaPolygon, labels.beta);
  const lines = [firstName, secondName].map(
    (name, index) => `${index === 0 ? '\\alpha' : '\\beta'}\\cap \\text{${tr('многогранник')}}=\\triangle ${name}`,
  );
  return [
    {
      id: 'pair-opposite-face-diagonals',
      title: tr('Диагонали противоположных граней'),
      lines: [
        `\\alpha=(${firstName}),\\quad\\beta=(${secondName})`,
        ...pairs.map(([a, b]) => `${label(a, 'tex')}\\parallel ${label(b, 'tex')}`),
        '\\alpha\\parallel\\beta',
      ],
      note: tr(
        'В каждой паре одна грань получается из другой параллельным переносом. Поэтому соответственные диагонали параллельны. В каждой секущей плоскости эти диагонали пересекаются, поэтому выполняется признак параллельности плоскостей. Плоскости различны, поскольку данные прямые скрещиваются.',
      ),
      cues: pairs.flatMap((edges) =>
        edges.map((edge, index): Cue => ({
          kind: 'segment',
          from: edge[0],
          to: edge[1],
          label: label(edge, 'display'),
          color: index === 0 ? 'a' : 'b',
        })),
      ),
    },
    {
      id: 'pair-native-triangles',
      title: tr('Два треугольных сечения'),
      lines,
      note:
        tr(
          'Каждая сторона этих треугольников лежит в секущей плоскости и в грани многогранника. Три таких следа замыкают границу каждого сечения.',
        ) + (figure.templateId === 'cube' ? tr(' В кубе диагонали граней равны, поэтому оба треугольника равносторонние.') : ''),
      cues,
    },
  ];
}

/** Transfer the first trace on a common triangular face to the second plane. */
export function transferredPairSteps(
  input: SolveInput,
  pair: ParallelSectionPair,
  labels: ReturnType<typeof pairLabels>,
  first: Extract<TraceOutcome, { ok: true }>,
): SolutionStep[] | null {
  if (input.route || !input.faces || first.built.length !== 1) return null;
  const [built] = first.built;
  const how = built.how;
  if (built.kind !== 'corner' || how.kind !== 'parallel' || how.carrier.kind !== 'face' || how.carrier.points.length !== 3) return null;

  const same = (p: Pt, q: Pt) => vEq(p.position, q.position);
  const m = how.through;
  const a = pair.alpha.through.find((p) => !same(m, p));
  const b = pair.beta.through.find((p) => how.carrier.points.some((q) => same(p, q)));
  const n = pair.beta.through.find((p) => p !== b);
  if (!a || !b || !n || !pair.alpha.through.some((p) => same(p, m))) return null;
  if (!how.along.some((p) => same(p, b)) || !how.along.some((p) => same(p, n))) return null;

  const inside = (from: V3, to: V3, at: V3) =>
    !vEq(at, from) && !vEq(at, to) && onLine({ from, to }, at) && withinSegment({ from, to }, at);
  const c = how.on.find((p) => inside(b.position, p.position, m.position));
  const d = how.on.find((p) => p !== c);
  if (!c || !d || !inside(c.position, d.position, n.position) || !inside(c.position, n.position, built.at)) return null;

  const read = readFaces(input, input.faces, '');
  if (!read.ok) return null;
  const face = (...points: Pt[]) =>
    read.faces.find(({ vertices }) => vertices.length === points.length && points.every((p) => vertices.some((v) => vEq(p.position, v))));
  const start = face(b, c, d);
  const transfer = face(a, c, d);
  const alphaSide = face(a, b, c);
  const betaSide = face(a, b, d);
  if (!start || !transfer || !alphaSide || !betaSide || inPlane(alphaSide, d.position)) return null;

  const { alphaPolygon, betaPolygon } = pair;
  const q = crossLines(n.position, vSub(built.at, a.position), d.position, vSub(a.position, d.position));
  if (!q.ok || !inside(a.position, d.position, q.at)) return null;
  const cornerAt = (polygon: V3[], names: PolygonLabel[], position: V3) => names[polygon.findIndex((p) => vEq(p, position))];
  const triangle = (polygon: V3[], ...points: V3[]) => polygon.length === 3 && points.every((p) => polygon.some((v) => vEq(p, v)));
  if (!triangle(alphaPolygon, a.position, m.position, built.at) || !triangle(betaPolygon, b.position, n.position, q.at)) return null;
  const p1 = cornerAt(alphaPolygon, labels.alpha, built.at);
  const p2 = cornerAt(betaPolygon, labels.beta, q.at);
  const share = authoredShare(input, m, c, b);
  const midline = share !== undefined && radEq(radAdd(share, share), RAD_ONE) && vEq(built.at, vMid(c.position, n.position));
  const [A, B, C, D, M, N] = [a, b, c, d, m, n].map(({ name }) => ({ display: displayName(name), tex: escapeName(name) }));
  const segment = (from: V3, to: V3, label: string, color: CueColor): Cue => ({ kind: 'segment', from, to, label, color });
  const point = (at: V3, label: PolygonLabel, color: 'a' | 'b'): Cue => ({ kind: 'point', at, label: label.display, color });
  const faceCue = (points: V3[]): Cue => ({ kind: 'polygon', points, color: 'aux', filled: false });
  const alphaName = abbreviatedName(labels.alpha.map(({ tex }) => tex));
  const betaName = abbreviatedName(labels.beta.map(({ tex }) => tex));
  const steps: SolutionStep[] = [
    {
      id: 'pair-directions',
      title: tr('Проверяем, что прямые скрещиваются'),
      lines: [
        `${M.tex}\\in[${B.tex}${C.tex}],\\quad ${N.tex}\\in[${C.tex}${D.tex}],\\quad ${N.tex}\\ne ${C.tex}`,
        `${D.tex}\\notin(${alphaSide.name.tex})\\quad\\Rightarrow\\quad ${N.tex}\\notin(${alphaSide.name.tex})`,
        `\\alpha\\supset\\overleftrightarrow{${A.tex}${M.tex}},\\quad \\alpha\\parallel\\overleftrightarrow{${B.tex}${N.tex}}`,
      ],
      note: tr(
        'Общая плоскость прямых {{0}} и {{1}} содержала бы точку {{2}} и точки {{3}}, {{4}} ребра {{5}}, поэтому совпала бы с плоскостью грани {{6}}. Но {{7}} лежит внутри ребра {{8}}, выходящего из этой плоскости. Через {{0}} проводим α параллельно {{1}}.',
        [
          A.display + M.display,
          B.display + N.display,
          A.display,
          B.display,
          M.display,
          B.display + C.display,
          alphaSide.name.display,
          N.display,
          C.display + D.display,
        ],
      ),
      cues: [
        faceCue(alphaSide.vertices),
        segment(a.position, m.position, A.display + M.display, 'a'),
        segment(b.position, n.position, B.display + N.display, 'b'),
        segment(c.position, d.position, C.display + D.display, 'aux'),
      ],
    },
    {
      id: midline ? 'pair-midline-corner' : 'pair-first-corner',
      title: tr('Находим точку {{0}} на ребре {{1}}', [p1.display, C.display + D.display]),
      lines: [
        `\\alpha\\cap(${start.name.tex})=\\overleftrightarrow{${M.tex}${p1.tex}}\\parallel\\overleftrightarrow{${B.tex}${N.tex}}`,
        midline
          ? `${C.tex}${p1.tex}=${p1.tex}${N.tex}=\\dfrac{${C.tex}${N.tex}}{2},\\quad ${p1.tex}\\in[${C.tex}${N.tex}]`
          : `\\dfrac{${C.tex}${p1.tex}}{${C.tex}${N.tex}}=\\dfrac{${C.tex}${M.tex}}{${C.tex}${B.tex}}<1,\\quad ${p1.tex}\\in[${C.tex}${N.tex}]`,
      ],
      note: midline
        ? tr('{{0}} — середина {{1}}, а {{2}} ∥ {{3}}. Значит, {{2}} — средняя линия треугольника {{4}}, и {{5}} — середина {{6}}.', [
            M.display,
            B.display + C.display,
            M.display + p1.display,
            B.display + N.display,
            C.display + B.display + N.display,
            p1.display,
            C.display + N.display,
          ])
        : tr(
            'Поскольку α параллельна прямой {{0}} в грани {{1}}, проводим через {{2}} след параллельно {{0}}. Он отсекает в треугольнике {{3}} подобный треугольник и пересекает {{4}} во внутренней точке {{5}}.',
            [B.display + N.display, start.name.display, M.display, C.display + B.display + N.display, C.display + N.display, p1.display],
          ),
      defines: p1.display,
      view: onFace(start),
      cues: [
        faceCue(start.vertices),
        segment(b.position, n.position, B.display + N.display, 'b'),
        segment(m.position, built.at, M.display + p1.display, 'a'),
        point(built.at, p1, 'a'),
      ],
    },
    {
      id: 'pair-common-face',
      title: tr('Переносим след на общей грани {{0}}', [transfer.name.display]),
      lines: [
        `\\alpha\\cap(${transfer.name.tex})=\\overleftrightarrow{${A.tex}${p1.tex}}`,
        `\\overleftrightarrow{${N.tex}${p2.tex}}\\parallel\\overleftrightarrow{${A.tex}${p1.tex}}`,
        `\\dfrac{${D.tex}${p2.tex}}{${D.tex}${A.tex}}=\\dfrac{${D.tex}${N.tex}}{${D.tex}${p1.tex}}<1,\\quad ${p2.tex}\\in[${A.tex}${D.tex}]`,
        `\\beta=(${B.tex}${N.tex}${p2.tex})`,
      ],
      note: tr(
        'Точки {{0}} и {{1}} задают след α на грани {{2}}. Через {{3}} проводим параллель к {{0}}{{1}}. Точка {{3}} находится внутри {{4}}, поэтому параллель отсекает подобный треугольник и пересекает сторону {{5}} в точке {{6}}. Эта прямая и {{7}} задают β.',
        [
          A.display,
          p1.display,
          transfer.name.display,
          N.display,
          D.display + p1.display,
          A.display + D.display,
          p2.display,
          B.display + N.display,
        ],
      ),
      defines: p2.display,
      view: onFace(transfer),
      cues: [
        faceCue(transfer.vertices),
        segment(a.position, built.at, A.display + p1.display, 'a'),
        segment(n.position, q.at, N.display + p2.display, 'b'),
        point(built.at, p1, 'a'),
        point(q.at, p2, 'b'),
      ],
    },
    {
      id: 'pair-close-triangles',
      title: tr('Два треугольных сечения'),
      lines: [
        `${A.tex}${p1.tex}\\parallel ${N.tex}${p2.tex},\\quad ${M.tex}${p1.tex}\\parallel ${B.tex}${N.tex}\\quad\\Rightarrow\\quad\\alpha\\parallel\\beta`,
        `\\alpha:\\quad ${A.tex}${M.tex},\\ ${M.tex}${p1.tex},\\ ${p1.tex}${A.tex}\\quad\\Rightarrow\\quad \\triangle ${alphaName}`,
        `\\beta:\\quad ${B.tex}${N.tex},\\ ${N.tex}${p2.tex},\\ ${p2.tex}${B.tex}\\quad\\Rightarrow\\quad \\triangle ${betaName}`,
      ],
      note: tr(
        'Две прямые через {{0}} в α параллельны двум через {{1}} в β. По признаку параллельности плоскостей α ∥ β. Они различны, поскольку исходные прямые скрещиваются. Стороны {{2}} и {{3}} на гранях {{4}} и {{5}} замыкают контуры сечений выпуклого многогранника.',
        [p1.display, N.display, A.display + M.display, B.display + p2.display, alphaSide.name.display, betaSide.name.display],
      ),
      cues: [
        ...pairCues(alphaPolygon, labels.alpha, betaPolygon, labels.beta),
        segment(a.position, built.at, A.display + p1.display, 'a'),
        segment(m.position, built.at, M.display + p1.display, 'a'),
        segment(n.position, q.at, N.display + p2.display, 'b'),
        segment(b.position, n.position, B.display + N.display, 'b'),
        segment(a.position, m.position, A.display + M.display, 'a'),
        segment(b.position, q.at, B.display + p2.display, 'b'),
      ],
    },
  ];
  return steps.every(({ note }) => !note || fitsNote(note)) ? steps : null;
}

/**
 * «Плоскости параллельны»: the normals are proportional, and a point of the second plane is not
 * in the first, so the planes do not coincide. Both normals are those the plane steps found.
 */
export function parallelPlanesStep(
  alpha: GivenPlane,
  beta: GivenPlane,
  alphaNormal: V3,
  betaNormal: V3,
  alphaCue: Cue,
  betaCue: Cue,
  polygons: Cue[],
): SolutionStep {
  const [a] = alpha.through;
  const [c] = beta.through;
  const axis = (['x', 'y', 'z'] as const).find((name) => !radIsZero(alphaNormal[name]));
  const factor = axis === undefined ? null : radDiv(betaNormal[axis], alphaNormal[axis]);
  const proportional = factor !== null && vIsZero(vCross(alphaNormal, betaNormal));
  const outside = vDot(alphaNormal, vSub(c.position, a.position));
  return {
    id: 'planes-parallel',
    title: tr('Плоскости параллельны'),
    lines: [
      proportional ? `\\vec{n_2}=${valueInContextTex(factor, 'factor')}\\cdot\\vec{n_1}` : '\\vec{n_2}\\parallel\\vec{n_1}',
      `\\vec{n_1}\\cdot${vectorTex(a, c)}=${radToTex(outside)}\\ne 0`,
    ],
    note: tr(
      'Нормали плоскостей пропорциональны, значит, плоскости параллельны или совпадают. Точка {{0}} плоскости β не лежит в α: скалярное произведение не равно нулю, плоскости различны.',
      [displayName(c.name)],
    ),
    cues: [alphaCue, betaCue, ...polygons],
  };
}

/**
 * «Плоскости параллельны» by the criterion of parallel planes: two intersecting lines of one plane are
 * parallel to two intersecting lines of the other. α holds the first line `l₁` and is parallel to the second
 * `l₂`; β holds `l₂` and is parallel to `l₁`. So α holds a line through a point of `l₁` parallel to `l₂` (a
 * side of the section when one passes through that point, else an auxiliary line `m`), and β holds one
 * through a point of `l₂` parallel to `l₁`. Both pass through the point of the other line they are drawn from.
 */
export function parallelPlanesByLinesStep(
  alpha: GivenPlane,
  beta: GivenPlane,
  polygons: { alpha: readonly V3[]; beta: readonly V3[] },
  labels: { alpha: readonly PolygonLabel[]; beta: readonly PolygonLabel[] },
  cues: Cue[],
): SolutionStep {
  const l1: readonly [Pt, Pt] = [alpha.through[0], alpha.through[1]];
  const l2: readonly [Pt, Pt] = [beta.through[0], beta.through[1]];
  const direction = (line: readonly [Pt, Pt]): V3 => vSub(line[1].position, line[0].position);
  const lineTex = (line: readonly [Pt, Pt]): string => `${escapeName(line[0].name)}${escapeName(line[1].name)}`;
  const lineName = (line: readonly [Pt, Pt]): string => `${displayName(line[0].name)}${displayName(line[1].name)}`;
  /** The line of a plane through a point of `own` parallel to `other`: a side of its section, or an auxiliary line named `aux`. */
  const through = (
    own: readonly [Pt, Pt],
    other: readonly [Pt, Pt],
    polygon: readonly V3[],
    polygonLabels: readonly PolygonLabel[],
    aux: string,
    symbol: string,
  ) => {
    for (let i = 0; i < polygon.length; i += 1) {
      const next = (i + 1) % polygon.length;
      const from = own.find((point) => vEq(point.position, polygon[i]));
      const to = own.find((point) => vEq(point.position, polygon[next]));
      const end = from ?? to;
      if (!end || (from && to) || !vParallel(vSub(polygon[next], polygon[i]), direction(other))) continue;
      const tex = `${polygonLabels[i].tex}${polygonLabels[next].tex}`;
      return {
        tex,
        display: `${polygonLabels[i].display}${polygonLabels[next].display}`,
        point: end,
        side: true as const,
        symbol,
        from: polygon[i],
        to: polygon[next],
      };
    }
    return { tex: aux, display: aux, point: own[0], side: false as const, symbol };
  };
  const m = through(l1, l2, polygons.alpha, labels.alpha, 'm', '\\alpha');
  const n = through(l2, l1, polygons.beta, labels.beta, 'n', '\\beta');
  const lines = [
    ...[
      { own: l1, drawn: m, plane: '\\alpha', other: l2 },
      { own: l2, drawn: n, plane: '\\beta', other: l1 },
    ].map(({ own, drawn, plane, other }) =>
      drawn.side
        ? `${lineTex(own)}\\subset${plane},\\quad ${drawn.tex}\\subset${plane},\\quad ${lineTex(own)}\\cap ${drawn.tex}=${escapeName(drawn.point.name)}`
        : `${escapeName(drawn.point.name)}\\in ${drawn.tex},\\quad ${drawn.tex}\\parallel ${lineTex(other)},\\quad ${plane}\\parallel ${lineTex(other)}\\ \\Rightarrow\\ ${drawn.tex}\\subset${plane}`,
    ),
    `${lineTex(l1)}\\parallel ${n.tex},\\quad ${m.tex}\\parallel ${lineTex(l2)}`,
    '\\alpha\\parallel\\beta',
  ];
  const parts = [m, n].filter((drawn) => !drawn.side);
  return {
    id: 'planes-parallel',
    title: tr('Плоскости α и β параллельны'),
    lines,
    note:
      tr('В α лежат пересекающиеся прямые {{0}} и {{1}}, в β — {{2}} и {{3}}; {{0}} ∥ {{3}}, {{1}} ∥ {{2}}. ', [
        lineName(l1),
        m.display,
        lineName(l2),
        n.display,
      ]) +
      parts
        .map((drawn) =>
          tr('Прямая {{0}} через {{1}} параллельна {{2}} и лежит в {{3}}: эта плоскость параллельна {{2}} и содержит {{1}}. ', [
            drawn.display,
            displayName(drawn.point.name),
            drawn === m ? lineName(l2) : lineName(l1),
            drawn === m ? 'α' : 'β',
          ]),
        )
        .join('') +
      tr('По признаку параллельности плоскостей α ∥ β.'),
    cues: [
      ...cues,
      segmentCue(...l1, 'a'),
      segmentCue(...l2, 'b'),
      ...(m.side ? [{ kind: 'segment' as const, from: m.from, to: m.to, label: m.display, color: 'a' as const }] : []),
      ...(n.side ? [{ kind: 'segment' as const, from: n.from, to: n.to, label: n.display, color: 'b' as const }] : []),
    ],
  };
}
