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
import {
  constructedPair,
  pairCues,
  pairLabels,
  pairPlaneStep,
  parallelPlanesStep,
  parallelSectionsGate,
  recoloured,
  retinted,
} from './parallelSections';
import { sectionCoordinatePoints, sectionCoordinateSteps } from './sectionCoordinates';
import { coordinateSteps } from './constructedPoints';
import { cuttingPlaneStep, planeOutline } from './planeSteps';
import { planeOfSlot } from './givenPlane';
import { planeLabel, sectionInNamedOrder } from './planeNames';
import { roundSectionRoute, sectionCenterName } from './roundSectionProof';
import { roundAxialAreaLines, roundCircleRadiusSteps, roundSectionAreaTex, roundSectionPlaneStep } from './roundSectionDerivation';
import { circleRadiusWitness } from './roundSectionWitnesses';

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
  const head = figureSectionHead(input, given, undefined, operations);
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
  steps.push(
    ...sectionCoordinateSteps(input, plane, polygon, labels, { faceSection: section.coincidesWithFace }),
    sectionPolygonStep(polygon, labels, section.coincidesWithFace),
  );

  steps.push(...polygonAreaSteps(labels, polygon, (triangle) => planeLabel(triangle, input)?.display ?? null, operations));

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
): FigureSectionHead {
  const plane = given.plane;
  const outcome = crossSection(input.faces ?? [], plane);
  if (!outcome.ok) return { ok: false, error: outcome.error };
  const section =
    outcome.section.kind === 'polygon'
      ? { ...outcome.section, polygon: sectionInNamedOrder(outcome.section.polygon, input.planeNames) }
      : outcome.section;
  const cutting = cuttingPlaneStep(given, input.scale, section.kind === 'polygon' ? section.polygon : undefined, look?.step, operations);
  const steps: SolutionStep[] =
    look?.coordinates === false ? [] : coordinateSteps(input, [...(cutting?.points ?? given.through), ...sectionCoordinatePoints(input)]);
  // The steps that open the solution: the coordinates, and the points a scene derives before them.
  const opening = steps.length;
  if (cutting) steps.push(...cutting.steps);
  return { ok: true, plane, section, cutting, steps, opening, context: otherSections(input, plane, null) };
}

/** «Вершины сечения»: the corners of a section polygon with their coordinates. */
function sectionPolygonStep(polygon: readonly V3[], labels: readonly PolygonLabel[], coincidesWithFace: boolean): SolutionStep {
  return {
    id: 'section-polygon',
    title: tr('Вершины сечения'),
    lines: [labels.map((label) => label.tex).join('\\to ')],
    note:
      tr('Найденные точки соединяем по общим граням; вершины перечислены в порядке обхода. ') +
      tr('Сечение — {{0}} {{1}}.', [polygonName(polygon.length), labels.map((label) => label.display).join('')]) +
      (coincidesWithFace ? tr(' Секущая плоскость совпадает с плоскостью грани.') : ''),
    cues: [
      { kind: 'polygon', points: [...polygon], color: 'result', filled: true },
      ...polygon.map((point, index) => ({ kind: 'point', at: point, label: labels[index].display, color: 'result' }) as Cue),
    ],
  };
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
  const head = figureSectionHead(input, given, undefined, operations);
  if (!head.ok) return head;
  const { plane, section, cutting, steps, context } = head;
  if (section.kind !== 'polygon') return { ok: false, error: sectionKindGate(input) ?? tr('Сечения-многоугольника нет.') };
  const { polygon } = section;
  const labels = sectionLabels(polygon, input.allPoints);
  steps.push(
    ...sectionCoordinateSteps(input, plane, polygon, labels, { faceSection: section.coincidesWithFace }),
    sectionPolygonStep(polygon, labels, section.coincidesWithFace),
  );
  const kind = sectionKindSteps(polygon, labels);
  return {
    ok: true,
    solution: {
      coordinateOperations: operations.evidence(),
      question: tr('Вид сечения плоскостью {{0}}', [given.name.display]),
      steps: [...steps, ...kind.steps],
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
    ...sectionCoordinateSteps(input, plane, polygon, labels, { faceSection: section.coincidesWithFace }),
    sectionPolygonStep(polygon, labels, section.coincidesWithFace),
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
  // The planes are cut by the same two directions, so the second normal is the first one's cross product read the other way round.
  const operations = new CoordinateOperations(input);
  const first = figureSectionHead(input, alpha, { step: pairPlaneStep(alpha, false), coordinates: true }, operations);
  if (!first.ok) return first;
  const second = figureSectionHead(
    input,
    beta,
    { step: { ...pairPlaneStep(beta, true), crossStep: 'beta-cutting-plane' }, coordinates: false },
    operations,
  );
  if (!second.ok) return second;
  if (!first.cutting || !second.cutting || first.section.kind !== 'polygon' || second.section.kind !== 'polygon') {
    return { ok: false, error: tr('Сечения-многоугольника нет.') };
  }
  const labels = pairLabels(input, pair);

  first.steps.splice(
    0,
    first.opening,
    ...coordinateSteps(input, [...first.cutting.points, ...second.cutting.points, ...sectionCoordinatePoints(input)]),
  );

  const alphaCue = first.cutting.step.cues[0];
  const betaCue = recoloured(second.cutting.step.cues, 'a', 'b')[0];
  const owned = (step: SolutionStep, second: boolean): SolutionStep => ({
    ...step,
    title: tr('{{0}} — {{1}} сечение', [step.title, second ? tr('второе') : tr('первое')]),
  });
  const steps: SolutionStep[] = [
    ...first.steps,
    ...sectionCoordinateSteps(input, alpha.plane, alphaPolygon, labels.alpha, { given: alpha }).map((step) =>
      owned(retinted(step, 'a'), false),
    ),
    {
      ...retinted(sectionPolygonStep(alphaPolygon, labels.alpha, first.section.coincidesWithFace), 'a'),
      title: tr('Вершины первого сечения'),
    },
    { ...second.cutting.step, cues: [betaCue] },
    ...sectionCoordinateSteps(input, beta.plane, betaPolygon, labels.beta, { idPrefix: 'beta-', planeSymbol: '\\beta', given: beta }).map(
      (step) => owned(retinted(step, 'b'), true),
    ),
    {
      ...retinted(sectionPolygonStep(betaPolygon, labels.beta, second.section.coincidesWithFace), 'b'),
      id: 'beta-section-polygon',
      title: tr('Вершины второго сечения'),
    },
    parallelPlanesStep(
      alpha,
      beta,
      first.cutting.normal,
      second.cutting.normal,
      alphaCue,
      betaCue,
      pairCues(alphaPolygon, labels.alpha, betaPolygon, labels.beta).filter((cue) => cue.kind === 'polygon'),
    ),
  ];

  return {
    ok: true,
    solution: {
      coordinateOperations: operations.evidence(),
      question: getTaskSpec('construct-parallel-sections').title,
      steps,
      ...constructedPair(labels.alpha, labels.beta),
      cues: [
        alphaCue,
        betaCue,
        ...pairCues(alphaPolygon, labels.alpha, betaPolygon, labels.beta),
        ...first.context.cues,
        ...second.context.cues,
      ],
      warnings: [...first.context.warnings, ...second.context.warnings],
    },
  };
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
  // A plane given by parallelism has no three points to read a level or a cross product from:
  // it is stated as the construction it is, and the school arguments below (through the axis,
  // one height share, through the centre, one latitude) do not apply to it.
  const parallel = given.form !== 'points';
  const defaultPlaneCue: Cue = {
    kind: 'plane',
    plane,
    ...(parallel ? {} : { outline: planeOutline(selected[0], selected[1], selected[2]) }),
    color: 'a',
  };
  const route = parallel ? null : roundSectionRoute(input.scene, body, selected, cut.section, defaultPlaneCue);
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
  const cutting = parallel ? cuttingPlaneStep(given, input.scale, cut.section.kind === 'polygon' ? cut.section.polygon : undefined) : null;
  if (parallel && !cutting) return { ok: false, error: tr('Плоскость сечения не определена') };
  const planeSteps = cutting
    ? [...coordinateSteps(input, cutting.points), ...cutting.steps]
    : [...coordinateSteps(input, selected), roundSectionPlaneStep(plane, selected, input.scale)];
  const steps: SolutionStep[] = [...(evidence?.steps ?? []), ...(route?.premises ?? planeSteps)];
  const planeCue: Cue = cutting?.step.cues[0] ?? defaultPlaneCue;

  if (cut.section.kind === 'circle') {
    const { center, normal, radiusSq } = cut.section;
    const radius = rootValue(radiusSq);
    const area = piValue(exactValue(radiusSq));
    const centerName = sectionCenterName(input.allPoints ?? cutting?.points ?? selected, input.scene);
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
          index === radiusSteps.length - 1 ? { ...step, note: `${cut.note} ${step.note ?? ''}`.trim() } : step,
        ),
      );
    }
    const areaSymbol = route?.circleAreaSymbol ?? roundSectionAreaTex();
    const factor = route?.circleRadiusSquared ? valueInContextTex(radiusSq, 'factor') : `${valueInContextTex(radius.tex, 'power-base')}^2`;
    steps.push({
      id: 'body-section-area',
      title: tr('Площадь сечения'),
      lines: [`${areaSymbol} = \\pi R^2 = \\pi\\cdot${factor} = ${piValueTex(area)}`],
      note: route?.circleRadiusSquared
        ? tr('В формулу площади круга подставляем найденный квадрат радиуса R².')
        : tr('Площадь круга считается по его радиусу; π остаётся в ответе, а не заменяется десятичной дробью.'),
      cues: [{ kind: 'circle', center, normal, radiusSq, color: 'result' }],
    });
    const context = otherSections(input, plane, body.id);
    return {
      ok: true,
      solution: {
        // The body is named, not described, and the cutting plane is named beside it:
        // sizes already stand in the statement three lines above (bodyGenitiveName).
        question: tr('Сечение {{0}} плоскостью {{1}}', [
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
      ...(body.geometry.kind === 'cylinder' && polygon.length === 4
        ? [
            { kind: 'segment' as const, from: polygon[0], to: polygon[1], color: 'a' as const, label: '2r' },
            { kind: 'segment' as const, from: polygon[1], to: polygon[2], color: 'b' as const, label: 'h' },
          ]
        : []),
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
