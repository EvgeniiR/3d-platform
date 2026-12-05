import { CoordinateOperations } from './coordinateOperations';
/** The coordinate method for sections of a polyhedron and of a round body, and for the constructions that answer with one. */
import { tr } from '../i18n/messages';

import { polygonName } from '../geometry/polygonKind';
import { crossSection, polygonArea, type Plane, type SectionResult } from '../geometry/section';
import type { BodyGeometry } from '../model/bodies';
import { solidSection } from '../model/solidSection';
import { roundDimensionEvidence } from './roundDimensions';
import { bodyGenitiveName } from '../tasks/bodyStatement';
import {
  radToTex,
  rootValue,
  valueInContextTex,
  vecToTex,
  displayName,
  escapeName,
  exactValue,
  lengthAnswer,
  piAnswer,
  piValue,
  piValueTex,
} from '../math/format';
import { type V3, vDot, vSub, vEq } from '../math/vec3';
import { sectionLabels, type PolygonLabel, polygonAreaSteps } from './helpers';
import {
  FIGURE_TARGET,
  getTaskSpec,
  type Cue,
  type GivenPlane,
  type Pt,
  type SolutionStep,
  type SolveInput,
  type SolveOutcome,
} from './types';
import { constructedSection, contactPlace, sectionKindSteps } from './sectionKind';
import { coordinatePyramidChordSteps } from './coordinatePyramidChord';
import {
  constructedPair,
  pairCues,
  pairLabels,
  pairPlaneStep,
  parallelPlanesStep,
  parallelSectionCoordinateSteps,
  parallelSectionsGate,
  recoloured,
  reflectedPairStep,
  retinted,
} from './parallelSections';
import {
  axisTrapezoidAreaStep,
  compactCoordinateSection,
  regularPyramidRadialArea,
  sectionCoordinatePoints,
  sectionCoordinateSteps,
  tetrahedronLevelSection,
  trapezoidAreaFromPlaneProduct,
} from './sectionCoordinates';
import { coordinateSteps } from './constructedPoints';
import { cuttingPlaneStep, planeOutline } from './planeSteps';
import { planeOfSlot } from './givenPlane';
import { planeLabel, sectionInNamedOrder } from './planeNames';
import { roundSectionRoute, sectionCenterName } from './roundSectionProof';
import { lookAcross } from './stepViews';
import { roundAxialAreaLines, roundCircleRadiusSteps, roundSectionAreaTex, roundSectionPlaneStep } from './roundSectionDerivation';
import { circleRadiusWitness } from './roundSectionWitnesses';
import { STEP_ROW_LIMIT } from './claim/stepRows';
import { membership, readFaces } from './traceFaces';

// The one reader of a plane field for every method; it lives beside `givenPlane`.

export function solveSection(input: SolveInput): SolveOutcome {
  const given = planeOfSlot(input, 'plane');
  if (typeof given === 'string') return { ok: false, error: given };
  const [p] = given.through;
  const planeName = given.name.display;
  const target = input.targets?.section ?? FIGURE_TARGET;
  if (target !== FIGURE_TARGET) {
    const body = input.bodies?.find((item) => item.id === target);
    if (!body) return { ok: false, error: tr('Выбранное тело больше не существует') };
    return solveBodySection(input, body);
  }
  if (!input.faces || input.faces.length === 0) {
    return {
      ok: false,
      error: input.surfaceError ?? tr('Для сечения нужна замкнутая выпуклая фигура — добавьте не меньше четырёх вершин'),
    };
  }
  const operations = new CoordinateOperations(input);
  const head = figureSectionHead(input, given, undefined, operations, 'area');
  if (!head.ok) return head;
  const { plane, section, cutting, steps, opening, context } = head;
  const { area } = section;
  const normal = cutting?.normal ?? null;

  if (section.kind !== 'polygon') {
    const contact = section.kind === 'point' ? [section.point] : section.endpoints;
    const vertices = input.faces.flat().filter((point, index, all) => all.findIndex((other) => vEq(point, other)) === index);
    const vertexLabels = sectionLabels(vertices, input.allPoints);
    const labels = contact.map((point) => vertexLabels[vertices.findIndex((vertex) => vEq(vertex, point))]);
    const contactCues: Cue[] = [
      ...(section.kind === 'segment'
        ? [{ kind: 'segment' as const, from: section.endpoints[0], to: section.endpoints[1], color: 'result' as const }]
        : []),
      ...contact.map((at, index): Cue => ({ kind: 'point', at, label: labels[index].display, color: 'result' })),
    ];
    const contactName = labels.map((label) => label.display).join('');
    steps.splice(
      0,
      opening,
      ...coordinateSteps(input, [
        ...(cutting?.points ?? given.through),
        ...vertices.map(
          (position, index) =>
            input.allPoints?.find((point) => vEq(point.position, position)) ?? {
              id: `section-vertex-${index}`,
              name: vertexLabels[index].display,
              position,
            },
        ),
      ]),
    );
    steps.push(
      {
        id: 'section-contact',
        title: section.kind === 'point' ? tr('Касание в вершине') : tr('Касание по ребру'),
        lines: [
          ...vertices.map(
            (vertex, index) =>
              `\\vec n\\cdot\\overrightarrow{${escapeName(p.name)}${vertexLabels[index].tex}}=${radToTex(vDot(normal!, vSub(vertex, p.position)))}`,
          ),
          `\\alpha\\cap\\mathcal P=${section.kind === 'point' ? `\\{${labels[0].tex}\\}` : labels.map((label) => label.tex).join('')}`,
        ],
        note: tr(
          'Скалярное произведение нормали и вектора от точки {{0}} до вершины равно нулю ровно для вершин в плоскости. Все найденные значения имеют один знак или равны нулю. Выпуклый многогранник целиком лежит в соответствующем полупространстве; в плоскости остаётся только {{1}}.',
          [
            displayName(p.name),
            section.kind === 'point'
              ? tr('вершина {{0}}', [contactName])
              : tr('ребро {{0}}, соединяющее вершины с нулевыми значениями', [contactName]),
          ],
        ),
        cues: contactCues,
      },
      {
        id: 'section-contact-area',
        title: tr('Площадь пересечения'),
        lines: ['S = 0'],
        note: tr('{{0}} не образует невырожденного многоугольника и имеет нулевую площадь в плоскости.', [
          section.kind === 'point' ? tr('Точка') : tr('Отрезок'),
        ]),
        cues: contactCues,
      },
    );
    return {
      ok: true,
      solution: {
        question: tr('Сечение плоскостью {{0}}', [planeName]),
        steps,
        answerTex: 'S = 0',
        cues: [cutting?.step.cues[0] ?? { kind: 'plane', plane, color: 'a' }, ...context.cues, ...contactCues],
        warnings: context.warnings,
      },
    };
  }
  const { polygon } = section;
  const labels = sectionLabels(polygon, input.allPoints);
  if (!head.compact)
    steps.push(
      ...sectionCoordinateSteps(input, plane, polygon, labels, { faceSection: section.coincidesWithFace }),
      ...sectionPolygonSteps(input, polygon, labels, section.coincidesWithFace),
    );

  if (!head.compact?.areaIncluded) {
    const trapezoid =
      axisTrapezoidAreaStep(input, labels, polygon) ?? (cutting ? trapezoidAreaFromPlaneProduct(given, labels, polygon, operations) : null);
    const radial = normal ? regularPyramidRadialArea(input, polygon, labels, normal) : null;
    steps.push(
      ...(trapezoid
        ? [trapezoid]
        : (radial ??
          polygonAreaSteps(
            labels,
            polygon,
            (triangle) => planeLabel(triangle, input)?.display ?? null,
            operations,
            normal ? { normal, occupiedNames: (input.allPoints ?? []).map(({ name }) => name) } : undefined,
          ))),
    );
  }

  return {
    ok: true,
    solution: {
      coordinateOperations: operations.evidence(),
      question: tr('Сечение плоскостью {{0}}', [planeName]),
      steps,
      answerTex: `S = ${lengthAnswer(area)}`,
      cues: [
        cutting?.step.cues[0] ?? { kind: 'plane', plane, color: 'a' },
        ...context.cues,
        { kind: 'polygon', points: polygon, color: 'result', filled: true },
      ],
      warnings: context.warnings,
    },
  };
}

/** What every polyhedron section starts from: the plane, its step, the exact crossing and the other bodies' sections. */
type FigureSectionHead =
  | { ok: false; error: string }
  | {
      ok: true;
      plane: Plane;
      section: SectionResult;
      cutting: ReturnType<typeof cuttingPlaneStep>;
      /** «Координаты» and, for a plane that is not three points, the step that finds it. */
      steps: SolutionStep[];
      /** How many of `steps` open the solution — the coordinates and the points derived before them. */
      opening: number;
      compact?: { steps: SolutionStep[]; areaIncluded: boolean; kindIncluded?: boolean };
      context: { cues: Cue[]; warnings: string[] };
    };

/**
 * The prefix of the area task and of the kind task on a polyhedron: the given points, the
 * plane step, the crossing itself. This is one code path for both tasks, not a copy.
 */
function figureSectionHead(
  input: SolveInput,
  given: GivenPlane,
  /** How the plane step is named, and whether the coordinates open the solution (the second plane of a pair adds none). */
  look?: {
    step: { id: string; title: string; pointsNote: string; normal?: 'n' | 'n_1' | 'n_2'; crossStep?: string };
    coordinates: boolean;
  },
  operations?: CoordinateOperations,
  compactFor?: 'area' | 'kind',
): FigureSectionHead {
  const plane = given.plane;
  const outcome = crossSection(input.faces ?? [], plane);
  if (!outcome.ok) return { ok: false, error: outcome.error };
  const section =
    outcome.section.kind === 'polygon'
      ? { ...outcome.section, polygon: sectionInNamedOrder(outcome.section.polygon, input.planeNames) }
      : outcome.section;
  if (compactFor && section.kind === 'polygon' && !section.coincidesWithFace) {
    const labels = sectionLabels(section.polygon, input.allPoints);
    let compact: Extract<FigureSectionHead, { ok: true }>['compact'];
    if (compactFor === 'area' && operations) {
      compact = compactCoordinateSection(input, given, section.polygon, labels, operations) ?? undefined;
    } else if (compactFor === 'kind') {
      const level = tetrahedronLevelSection(input, given, section.polygon, labels);
      const apex = level ? null : coordinatePyramidChordSteps(input, given, section.polygon, labels);
      if (level) compact = { steps: level, areaIncluded: false, kindIncluded: true };
      else if (apex) compact = { steps: apex, areaIncluded: false };
    }
    if (compact)
      return {
        ok: true,
        plane,
        section,
        cutting: null,
        steps: compact.steps,
        opening: 0,
        compact,
        context: otherSections(input, plane, null),
      };
  }
  const cutting = cuttingPlaneStep(given, input.scale, section.kind === 'polygon' ? section.polygon : undefined, look?.step, operations);
  const steps: SolutionStep[] =
    look?.coordinates === false ? [] : coordinateSteps(input, [...(cutting?.points ?? given.through), ...sectionCoordinatePoints(input)]);
  // The steps that open the solution: the coordinates, and the points a scene derives before them.
  const opening = steps.length;
  if (cutting) steps.push(...cutting.steps);
  return { ok: true, plane, section, cutting, steps, opening, context: otherSections(input, plane, null) };
}

/** Each side of the retained contour stays in a convex face containing both endpoints. */
function sectionPolygonSteps(
  input: SolveInput,
  polygon: readonly V3[],
  labels: readonly PolygonLabel[],
  coincidesWithFace: boolean,
): SolutionStep[] {
  const faces =
    !coincidesWithFace && input.faces ? readFaces({ ...input, allPoints: sectionCoordinatePoints(input) }, input.faces, '') : null;
  const sides = faces?.ok
    ? polygon.flatMap((from, index) => {
        const next = (index + 1) % polygon.length;
        const to = polygon[next];
        const face = faces.faces.find((face) =>
          [from, to].every((point) => {
            const place = membership(face, point);
            return place && place.kind !== 'edge-line';
          }),
        );
        if (!face) return [];
        return [
          {
            line: `${labels[index].tex}${labels[next].tex}\\subset ${face.name.tex}`,
            cue: { kind: 'segment', from, to, label: labels[index].display + labels[next].display, color: 'a' } as Cue,
          },
        ];
      })
    : [];
  const shown = sides.length === polygon.length;
  const cues: Cue[] = [
    { kind: 'polygon', points: [...polygon], color: 'result', filled: true },
    ...polygon.map((at, index): Cue => ({ kind: 'point', at, label: labels[index].display, color: 'result' })),
  ];
  const contour = labels.map((label) => label.tex);
  const contourWidth = 8;
  const lines =
    contour.length <= contourWidth
      ? [contour.join('\\to ')]
      : Array.from({ length: Math.ceil((contour.length - 1) / (contourWidth - 1)) }, (_, index) => {
          const start = index * (contourWidth - 1);
          return contour.slice(start, start + contourWidth).join('\\to ');
        });
  const figure = tr('Сечение — {{0}} {{1}}.', [polygonName(polygon.length), labels.map((label) => label.display).join('')]);
  const firstSides = shown ? STEP_ROW_LIMIT - 1 - lines.length : 0; // Leave a row for the parallel-plane conclusion.
  const reason = tr(
    'Концы каждой указанной стороны лежат в одной грани. Из выпуклости грани весь отрезок лежит на ней и на границе сечения.',
  );
  const steps: SolutionStep[] = [
    {
      id: 'section-polygon',
      title: tr('Вершины сечения'),
      lines: [...lines, ...sides.slice(0, firstSides).map(({ line }) => line)],
      note:
        (shown ? reason + ' ' : tr('Вершины перечислены в порядке обхода. ')) +
        figure +
        (coincidesWithFace ? tr(' Секущая плоскость совпадает с плоскостью грани.') : ''),
      cues: [...cues, ...sides.slice(0, firstSides).map(({ cue }) => cue)],
    },
  ];
  if (!shown) return steps;
  for (let start = firstSides; start < sides.length; start += STEP_ROW_LIMIT - 1) {
    const page = sides.slice(start, start + STEP_ROW_LIMIT - 1);
    steps.push({
      id: `section-polygon-faces-${start}`,
      title: tr('Стороны сечения и грани'),
      lines: page.map(({ line }) => line),
      note: reason,
      cues: [...cues, ...page.map(({ cue }) => cue)],
    });
  }
  return steps;
}

/**
 * What every method refuses alike for «Вид сечения»: no polyhedron, or a plane that only touches
 * it. A point or a segment has no kind; the sentence says where the contact is.
 */
export function sectionKindGate(input: SolveInput): string | null {
  if (!input.faces || input.faces.length === 0) {
    return input.surfaceError ?? tr('Для сечения нужна замкнутая выпуклая фигура — добавьте не меньше четырёх вершин');
  }
  const given = planeOfSlot(input, 'plane');
  if (typeof given === 'string') return given;
  const outcome = crossSection(input.faces, given.plane);
  if (!outcome.ok) return outcome.error;
  const { section } = outcome;
  if (section.kind === 'polygon') return null;
  return tr('Плоскость касается многогранника {{0}}: сечения-многоугольника нет.', [contactPlace(input, section)]);
}

/** «Вид сечения» by the coordinate method: the section of the area task, then the kind of its polygon. */
export function solveSectionKind(input: SolveInput): SolveOutcome {
  const given = planeOfSlot(input, 'plane');
  if (typeof given === 'string') return { ok: false, error: given };
  const operations = new CoordinateOperations(input);
  const head = figureSectionHead(input, given, undefined, operations, 'kind');
  if (!head.ok) return head;
  const { plane, section, cutting, steps, context } = head;
  if (section.kind !== 'polygon') return { ok: false, error: sectionKindGate(input) ?? tr('Сечения-многоугольника нет.') };
  const { polygon } = section;
  const labels = sectionLabels(polygon, input.allPoints);
  if (!head.compact)
    steps.push(
      ...sectionCoordinateSteps(input, plane, polygon, labels, { faceSection: section.coincidesWithFace }),
      ...sectionPolygonSteps(input, polygon, labels, section.coincidesWithFace),
    );
  const kind = sectionKindSteps(polygon, labels);
  return {
    ok: true,
    solution: {
      coordinateOperations: operations.evidence(),
      question: tr('Вид сечения плоскостью {{0}}', [given.name.display]),
      steps: head.compact?.kindIncluded ? steps : [...steps, ...kind.steps],
      answerTex: kind.answerTex,
      answerText: kind.answerText,
      cues: [
        cutting?.step.cues[0] ?? { kind: 'plane', plane, color: 'a' },
        ...context.cues,
        { kind: 'polygon', points: polygon, color: 'result', filled: true },
      ],
      warnings: context.warnings,
    },
  };
}

/**
 * «Построить сечение» by the coordinate method: the section of the area task and its corners —
 * the answer is the section itself, named by its corners and by the kind of polygon it is.
 * The specific kind (a rectangle, a trapezoid) is another task's question (`section-kind`).
 */
export function solveConstructSection(input: SolveInput): SolveOutcome {
  const given = planeOfSlot(input, 'plane');
  if (typeof given === 'string') return { ok: false, error: given };
  const operations = new CoordinateOperations(input);
  const head = figureSectionHead(input, given, undefined, operations);
  if (!head.ok) return head;
  const { plane, section, cutting, steps, context } = head;
  if (section.kind !== 'polygon') return { ok: false, error: sectionKindGate(input) ?? tr('Сечения-многоугольника нет.') };
  const { polygon } = section;
  const labels = sectionLabels(polygon, input.allPoints);
  steps.push(
    ...sectionCoordinateSteps(input, plane, polygon, labels, { faceSection: section.coincidesWithFace, showSupportingFaces: true }),
    ...sectionPolygonSteps(input, polygon, labels, section.coincidesWithFace),
  );
  return {
    ok: true,
    solution: {
      coordinateOperations: operations.evidence(),
      question: tr('Сечение плоскостью {{0}}', [given.name.display]),
      steps,
      ...constructedSection(polygon, labels),
      cues: [
        cutting?.step.cues[0] ?? { kind: 'plane', plane, color: 'a' },
        ...context.cues,
        { kind: 'polygon', points: polygon, color: 'result', filled: true },
      ],
      warnings: context.warnings,
    },
  };
}

/**
 * «Построить параллельные сечения через две прямые» by the coordinate method: the plane
 * through each line parallel to the other, the polygon each cuts out of the figure, and the
 * fact that the two planes are parallel. The answer is the pair of sections, the same for
 * every method.
 */
export function solveConstructParallelSections(input: SolveInput): SolveOutcome {
  const pair = parallelSectionsGate(input);
  if (typeof pair === 'string') return { ok: false, error: pair };
  const { alpha, beta, alphaPolygon, betaPolygon } = pair;
  const operations = new CoordinateOperations(input);
  const opening = cuttingPlaneStep(alpha, input.scale, alphaPolygon, pairPlaneStep(alpha, false), operations);
  if (!opening) return { ok: false, error: tr('Сечения-многоугольника нет.') };
  const vertices = sectionCoordinatePoints(input);
  const coordinatePoints = [...opening.points, ...vertices];
  const labels = pairLabels(input, pair);
  const alphaContext = otherSections(input, alpha.plane, null);
  const betaContext = otherSections(input, beta.plane, null);
  const outlines = pairCues(alphaPolygon, labels.alpha, betaPolygon, labels.beta);
  const reflected = reflectedPairStep(input, pair, labels);
  const levelCues: [Cue, Cue] = [
    { kind: 'plane', plane: alpha.plane, color: 'a', label: 'α' },
    { kind: 'plane', plane: beta.plane, color: 'b', label: 'β' },
  ];
  const finish = (alphaCue: Cue, betaCue: Cue, steps: SolutionStep[]): SolveOutcome => ({
    ok: true,
    solution: {
      coordinateOperations: operations.evidence(),
      question: getTaskSpec('construct-parallel-sections').title,
      steps,
      ...constructedPair(labels.alpha, labels.beta),
      cues: [alphaCue, betaCue, ...outlines, ...alphaContext.cues, ...betaContext.cues],
      warnings: [...alphaContext.warnings, ...betaContext.warnings],
    },
  });
  const alphaContours = sectionPolygonSteps(input, alphaPolygon, labels.alpha, pair.alphaIsFace).map((step, index) => ({
    ...retinted(step, 'a'),
    ...(index === 0 ? { title: tr('Вершины первого сечения') } : {}),
  }));
  const betaContours = sectionPolygonSteps(input, betaPolygon, labels.beta, pair.betaIsFace).map((step, index) => ({
    ...retinted(step, 'b'),
    id: `beta-${step.id}`,
    ...(index === 0 ? { title: tr('Вершины второго сечения') } : {}),
  }));
  const compact = reflected ? null : parallelSectionCoordinateSteps(input, pair, labels, vertices, opening.normal, levelCues);
  if (compact) {
    const betaContour = betaContours.at(-1)!;
    const [first, second] = compact.corners;
    const [normalStep] = opening.steps;
    const directionLabel = (points: readonly Pt[]) => points.map(({ name }) => displayName(name)).join('');
    const normalCues = normalStep.cues.map((cue): Cue => {
      if (cue.kind === 'plane') return levelCues[0];
      if (cue.kind !== 'vector') return cue;
      if (cue.label === 'u') return { ...cue, label: directionLabel(alpha.through) };
      if (cue.label === 'v') return { ...cue, label: directionLabel(beta.through) };
      return cue;
    });
    const scene = input.scene;
    const knownCoordinates =
      scene && (!scene.template || scene.template.id === 'empty')
        ? new Set(scene.points.filter(({ def }) => def.kind === 'coords').map(({ id }) => id))
        : undefined;
    return finish(levelCues[0], levelCues[1], [
      ...coordinateSteps(input, coordinatePoints, knownCoordinates),
      { ...normalStep, cues: normalCues },
      ...compact.opening,
      ...first,
      ...alphaContours,
      ...second,
      ...betaContours.slice(0, -1),
      {
        ...betaContour,
        id: 'planes-parallel',
        title: tr('Второе сечение и параллельность плоскостей'),
        lines: [...betaContour.lines, '\\lambda_\\alpha\\ne\\lambda_\\beta\\quad\\Longrightarrow\\quad\\alpha\\parallel\\beta'],
        cues: [{ kind: 'polygon', points: alphaPolygon, color: 'a' }, ...betaContour.cues],
      },
    ]);
  }

  // The reflection uses the signed normal witness. The edge walk remains available
  // when a closed inventory of supporting faces cannot be established.
  const second = cuttingPlaneStep(
    beta,
    input.scale,
    betaPolygon,
    { ...pairPlaneStep(beta, true), crossStep: 'beta-cutting-plane' },
    operations,
  );
  if (!second) return { ok: false, error: tr('Сечения-многоугольника нет.') };
  const alphaCue = opening.step.cues[0];
  const betaCue = recoloured(second.step.cues, 'a', 'b')[0];
  const owned = (step: SolutionStep, second: boolean): SolutionStep => ({
    ...step,
    title: tr('{{0}} — {{1}} сечение', [step.title, second ? tr('второе') : tr('первое')]),
  });
  const secondSection = reflected
    ? [reflected]
    : [
        ...sectionCoordinateSteps(input, beta.plane, betaPolygon, labels.beta, {
          idPrefix: 'beta-',
          planeSymbol: '\\beta',
          given: beta,
        }).map((step) => owned(retinted(step, 'b'), true)),
        ...betaContours,
      ];
  return finish(alphaCue, betaCue, [
    ...coordinateSteps(input, coordinatePoints),
    ...opening.steps,
    ...sectionCoordinateSteps(input, alpha.plane, alphaPolygon, labels.alpha, { given: alpha, faceSection: pair.alphaIsFace }).map((step) =>
      owned(retinted(step, 'a'), false),
    ),
    ...alphaContours,
    { ...second.step, cues: [betaCue] },
    ...secondSection,
    parallelPlanesStep(
      alpha,
      beta,
      opening.normal,
      second.normal,
      alphaCue,
      betaCue,
      outlines.filter((cue) => cue.kind === 'polygon'),
    ),
  ]);
}

/** Match the renderer's primitive to the exact intersection dimension. */
function polyhedronSectionCues(section: SectionResult, color: 'result' | 'aux', all?: Pt[]): Cue[] {
  if (section.kind === 'polygon') return [{ kind: 'polygon', points: section.polygon, color }];
  const points = section.kind === 'point' ? [section.point] : section.endpoints;
  const labels = sectionLabels(points, all);
  return [
    ...(section.kind === 'segment' ? [{ kind: 'segment' as const, from: section.endpoints[0], to: section.endpoints[1], color }] : []),
    ...points.map((at, index): Cue => ({ kind: 'point', at, label: labels[index].display, color })),
  ];
}

/**
 * Sections of every other body intersected by the same plane.
 *
 * A section task has one answer for its selected target, but the drawing must show the
 * complete geometry. A plane through a cube and its inscribed sphere intersects both.
 * Other intersections therefore use a muted color as context rather than as results.
 */
export function otherSections(input: SolveInput, plane: Plane, exceptId: string | null): { cues: Cue[]; warnings: string[] } {
  const cues: Cue[] = [];
  const warnings: string[] = [];

  if (exceptId !== null && input.faces && input.faces.length > 0) {
    const outcome = crossSection(input.faces, plane);
    if (outcome.ok) cues.push(...polyhedronSectionCues(outcome.section, 'aux', input.allPoints));
  }

  for (const body of input.bodies ?? []) {
    if (body.id === exceptId) continue;
    const cut = solidSection(body.geometry, plane);
    if (!cut.ok) {
      if (cut.kind !== 'empty' && cut.kind !== 'contact') {
        warnings.push(tr('Дополнительное сечение «{{0}}» не показано: {{1}}.', [body.label, cut.reason]));
      }
      continue;
    }
    cues.push(
      cut.section.kind === 'circle'
        ? {
            kind: 'circle',
            center: cut.section.center,
            normal: cut.section.normal,
            radiusSq: cut.section.radiusSq,
            color: 'aux',
          }
        : { kind: 'polygon', points: cut.section.polygon, color: 'aux' },
    );
  }
  return { cues, warnings };
}

/** Explain exact round-body sections, preferring available geometric premises. */
function solveBodySection(input: SolveInput, body: { id: string; label: string; geometry: BodyGeometry }): SolveOutcome {
  // The school arguments below are written for a cylinder, a cone and a sphere; the section of a frustum is drawn exactly, not argued.
  if (body.geometry.kind === 'frustum')
    return { ok: false, error: tr('Площадь сечения усечённого конуса площадка пока не считает: само сечение строится на чертеже точно.') };
  const given = planeOfSlot(input, 'plane');
  if (typeof given === 'string') return { ok: false, error: given };
  const plane = given.plane;
  const selected = given.through;
  const planeName = given.name.display;
  const sphereReference = body.geometry.kind === 'sphere' && given.form === 'parallel-plane' ? given.parallelTo : null;

  const cut = solidSection(body.geometry, plane);
  // An oblique cut is drawn as a true curve on the scene, but no exact measure and no school argument stands behind it.
  if (!cut.ok && cut.kind === 'unsupported')
    return { ok: false, error: tr('Площадь этого сечения площадка не вычисляет: {{0}}', [cut.reason]) };
  if (!cut.ok) return { ok: false, error: tr('Сечение не построено: {{0}}', [cut.reason]) };
  // A rectangle off the axis and a triangle through the apex are drawn exactly, but the school argument below is the axial one.
  if (cut.section.kind === 'polygon' && cut.section.shape !== 'axial')
    return {
      ok: false,
      error:
        cut.section.shape === 'parallel-to-axis'
          ? tr('Площадь сечения цилиндра плоскостью, параллельной оси, площадка пока не считает: само сечение строится на чертеже точно.')
          : tr('Площадь сечения конуса плоскостью через вершину площадка пока не считает: само сечение строится на чертеже точно.'),
    };

  const definition = input.scene?.bodies.find((candidate) => candidate.id === body.id);
  const parallel = given.form !== 'points';
  const defaultPlaneCue: Extract<Cue, { kind: 'plane' }> = {
    kind: 'plane',
    plane,
    ...(parallel ? {} : { outline: planeOutline(selected[0], selected[1], selected[2]) }),
    color: 'a',
  };
  const route = roundSectionRoute(input.scene, body, selected, cut.section, defaultPlaneCue, given, input.allPoints);
  // A transverse cylinder section uses its radius, independently of the axis length, and so do
  // the level and latitude arguments. Axial sections and non-base cone circles found by
  // coordinates also consume the body's height.
  const needsHeight = route
    ? route.needsHeight
    : body.geometry.kind !== 'sphere' &&
      (cut.section.kind === 'polygon' || (body.geometry.kind === 'cone' && !vEq(cut.section.center, body.geometry.base)));
  const evidence =
    input.scene && definition ? roundDimensionEvidence(input.scene, definition, body.geometry, { height: needsHeight }) : null;
  if (evidence?.error) return { ok: false, error: evidence.error };
  const cutting =
    parallel && !route ? cuttingPlaneStep(given, input.scale, cut.section.kind === 'polygon' ? cut.section.polygon : undefined) : null;
  if (parallel && !route && !cutting) return { ok: false, error: tr('Плоскость сечения не определена') };
  const planeSteps =
    route?.premises ??
    (cutting
      ? [...coordinateSteps(input, cutting.points), ...cutting.steps]
      : [...coordinateSteps(input, selected), roundSectionPlaneStep(plane, selected, input.scale)]);
  const dimensionSteps = (evidence?.steps ?? []).filter(
    (step) => step.id !== 'solid-r-diameter' || !planeSteps.some((planeStep) => planeStep.lines.join('\n') === step.lines.join('\n')),
  );
  const steps: SolutionStep[] = [...dimensionSteps, ...planeSteps];
  const planeCue: Cue = cutting?.step.cues[0] ?? defaultPlaneCue;

  if (cut.section.kind === 'circle') {
    const { center, normal, radiusSq } = cut.section;
    const radius = rootValue(radiusSq);
    const area = piValue(exactValue(radiusSq));
    const centerName = route?.circleCenterName ?? sectionCenterName(input.allPoints ?? cutting?.points ?? selected, input.scene);
    const witness = circleRadiusWitness(cut.section, selected, [
      ...(input.allPoints ?? selected),
      ...(input.scene?.points ?? []),
      { name: centerName },
    ]);
    const needsWitness =
      body.geometry.kind === 'sphere'
        ? !vEq(center, body.geometry.center)
        : body.geometry.kind === 'cone' && !vEq(center, body.geometry.base);
    if (!witness && needsWitness) return { ok: false, error: tr('Точка окружности сечения не выражается точно.') };
    const bodyCenterName =
      definition?.kind === 'sphere' ? input.scene?.points.find((point) => point.id === definition.center)?.name : undefined;
    if (route) steps.push(...route.circle({ center, radiusSq, centerName, planeCue, witness }));
    else {
      const radiusSteps = roundCircleRadiusSteps(body.geometry, plane, center, centerName, radiusSq, input.scale, witness, bodyCenterName);
      if (!radiusSteps) return { ok: false, error: tr('Положение сечения на оси не выражается точно.') };
      steps.push(
        ...radiusSteps.map((step, index) =>
          index === radiusSteps.length - 1 && body.geometry.kind !== 'sphere'
            ? { ...step, note: `${cut.note} ${step.note ?? ''}`.trim() }
            : step,
        ),
      );
    }
    const areaSymbol = route?.circleAreaSymbol ?? roundSectionAreaTex();
    const factor = route?.circleRadiusSquared ? valueInContextTex(radiusSq, 'factor') : `${valueInContextTex(radius.tex, 'power-base')}^2`;
    const sectionView = sphereReference
      ? lookAcross(normal, tr('на секущую плоскость {{0}}', ['α']), center, { full: tr('сечение'), short: 'α' })
      : undefined;
    steps.push({
      id: 'body-section-area',
      title: tr('Площадь сечения'),
      ...(sectionView ? { view: sectionView } : {}),
      lines: [`${areaSymbol} = \\pi R^2 = \\pi\\cdot${factor} = ${piValueTex(area)}`],
      note: route?.circleRadiusSquared
        ? tr('В формулу площади круга подставляем найденный квадрат радиуса R².')
        : tr('Площадь круга считается по его радиусу; π остаётся в ответе, а не заменяется десятичной дробью.'),
      cues: [
        { kind: 'circle', center, normal, radiusSq, color: 'result' },
        ...(needsWitness && witness
          ? [
              { kind: 'point' as const, at: center, label: displayName(centerName), color: 'aux' as const },
              { kind: 'point' as const, at: witness.point.position, label: displayName(witness.point.name), color: 'a' as const },
              { kind: 'segment' as const, from: center, to: witness.point.position, label: 'R', color: 'result' as const },
            ]
          : []),
      ],
    });
    const context = otherSections(input, plane, body.id);
    return {
      ok: true,
      solution: {
        // The body is named, not described, and the cutting plane is named beside it:
        // sizes already stand in the statement three lines above (bodyGenitiveName).
        question: sphereReference
          ? tr('Сечение {{0}} плоскостью α, проходящей через {{1}} параллельно плоскости {{2}}', [
              input.scene && definition ? bodyGenitiveName(input.scene, definition) : body.label,
              displayName(selected[0].name),
              `(${sphereReference.map((point) => displayName(point.name)).join('')})`,
            ])
          : tr('Сечение {{0}} плоскостью {{1}}', [
              input.scene && definition ? bodyGenitiveName(input.scene, definition) : body.label,
              planeName,
            ]),
        steps,
        answerTex: `S = ${piAnswer(area)}`,
        cues: [planeCue, ...context.cues, { kind: 'circle', center, normal, radiusSq, color: 'result' }],
        warnings: [...(evidence?.warnings ?? []), ...context.warnings],
      },
    };
  }

  const polygon: V3[] = cut.section.polygon;
  const area = polygonArea(polygon);
  if (body.geometry.kind === 'sphere')
    return { ok: false, error: tr('Сечение шара — круг, но здесь круг не найден: площадь сечения не вычисляется.') };
  const far = body.geometry.kind === 'cone' ? body.geometry.apex : body.geometry.top;
  if (!route)
    steps.push({
      id: 'body-section-polygon',
      title: tr('Осевое сечение'),
      lines: [`\\vec b=${vecToTex(body.geometry.base)}`, `\\vec f=${vecToTex(far)}`, 'd=2r'],
      note: tr(
        'b и f — радиус-векторы центра нижнего основания и {{0}}, d — диаметр основания. Оба конца оси удовлетворяют уравнению α, поэтому ось лежит в сечении. {{1}} Ось перпендикулярна основанию и его диаметру.',
        [body.geometry.kind === 'cone' ? tr('вершины', [], undefined, 'cone.apex') : tr('центра верхнего основания'), cut.note],
      ),
      cues: [planeCue, { kind: 'polygon', points: polygon, color: 'result', filled: true }],
    });
  steps.push({
    id: 'body-section-area',
    title: tr('Площадь сечения'),
    lines: roundAxialAreaLines(body.geometry, area.tex),
    note:
      body.geometry.kind === 'cylinder'
        ? tr('Умножим диаметр основания 2r на длину образующей h.')
        : tr(
            'Осевое сечение — равнобедренный треугольник с основанием 2r. Ось конуса перпендикулярна диаметру основания и является высотой этого треугольника, равной h. Его площадь равна половине произведения основания на высоту.',
          ),
    cues: [
      { kind: 'polygon', points: polygon, color: 'result', filled: true },
      ...(route?.polygonDimensions ?? [
        { kind: 'segment' as const, from: polygon[0], to: polygon[1], color: 'a' as const, label: '2r' },
        {
          kind: 'segment' as const,
          from: body.geometry.kind === 'cone' ? body.geometry.base : polygon[1],
          to: polygon[2],
          color: 'b' as const,
          label: 'h',
        },
      ]),
    ],
  });
  const context = otherSections(input, plane, body.id);
  return {
    ok: true,
    solution: {
      // Same heading shape as the circular branch above: body first, cutting plane second.
      question: tr('Сечение {{0}} плоскостью {{1}}', [
        input.scene && definition ? bodyGenitiveName(input.scene, definition) : body.label,
        planeName,
      ]),
      steps,
      answerTex: `S = ${lengthAnswer(area)}`,
      cues: [planeCue, ...context.cues, { kind: 'polygon', points: polygon, color: 'result', filled: true }],
      warnings: [...(evidence?.warnings ?? []), ...context.warnings],
    },
  };
}
