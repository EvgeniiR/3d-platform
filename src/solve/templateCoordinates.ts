import { replayedTetrahedronRegularity } from './figureProperties';
import { tetrahedronEdges } from './claim/sectionTruth';
/** Coordinate frames follow the template's construction, checked against the current scene. */
import { tr } from '../i18n/messages';
import { displayName, escapeName, radToPlain, radToTex, vecToTex } from '../math/format';
import { cosDeg, parseExact, sinDeg } from '../math/parse';
import { RAD_ZERO, radDiv, radIsZero, radNeg, radAdd, radMul, radMulRat, radSign, radSub, type Rad } from '../math/rad';
import { rat } from '../math/rational';
import { type V3, v3, vCentroid, vEq, vSub } from '../math/vec3';
import { TEMPLATES, isRoundTemplate, resolveTemplateDimensions } from '../model/templates';
import { regularTemplateDimensionSteps } from './templateDimensionSteps';
import { roundDimensionEvidence } from './roundDimensions';
import { roundTemplateGivens } from '../model/roundBodyGivens';
import { resolveBodyGeometry } from '../model/bodies';
import { templateNativeSlots } from '../model/templateNativeSlots';
import { figureFollowsTemplate } from '../model/sceneTemplate';
import { coordinateSymbols } from './dimensions';
import { coordinateListSteps, TABLE_ROWS } from './coordinateLists';
import { equalityChainTex, factorTex, freshPointName } from './helpers';
import { physicalRows, STEP_ROW_LIMIT } from './claim/stepRows';

import type { Cue, Pt, SolutionStep, SolveInput } from './types';

export interface TemplateCoordinateEvidence {
  steps: SolutionStep[];
  derivedIds: ReadonlySet<string>;
  trapezoidMeasure?: { area: Rad; prismHeight: Rad; areaFactors: readonly [Rad, Rad, Rad]; bases: readonly [string, string] };
  rightPyramidMeasure?: { base: readonly [Pt, Pt, Pt]; apex: Pt; legs: readonly [Rad, Rad]; height: Rad };
}

export function templateCoordinateSteps(
  input: SolveInput,
  points: readonly Pt[],
  purpose?: 'trapezoid-volume' | 'right-pyramid-volume',
): TemplateCoordinateEvidence {
  const empty = (): TemplateCoordinateEvidence => ({ steps: [], derivedIds: new Set() });
  const state = input.scene?.template;
  const template = TEMPLATES.find((candidate) => candidate.id === state?.id);
  if (!state || !template || !input.scene) return empty();
  if (purpose === 'trapezoid-volume' && state.id !== 'trapezoid-prism') return empty();
  if (purpose === 'right-pyramid-volume' && state.id !== 'general-triangular-pyramid' && state.id !== 'general-tetrahedron') return empty();
  // A changed hull withdraws the polyhedron's template givens. Round bodies certify
  // their own radius and axis independently of unrelated objects in the scene.
  if (!isRoundTemplate(state.id) && !figureFollowsTemplate(input.scene)) return empty();
  const raw = (key: string) => state.params[key] ?? template.params.find((parameter) => parameter.key === key)?.default ?? '';
  if (purpose && raw('volumeUnknown') !== 'none') return empty();
  const native = templateNativeSlots(template, input.scene);
  if (!native?.complete) return empty();
  const built = native.built;
  let dimensions: Record<string, Rad>;
  try {
    dimensions = resolveTemplateDimensions(state.id, state.params);
  } catch {
    return empty();
  }
  const nativeIds = native.points.map((point) => point!.id);
  const supplied = nativeIds.map((id) => input.allPoints?.find((candidate) => candidate.id === id));
  if (supplied.some((point, index) => !point || !vEq(point.position, built.points[index].position))) return empty();
  const vertices = supplied as Pt[];
  const regularity =
    state.id === 'general-tetrahedron' && raw('baseMode') === 'six-edges' ? replayedTetrahedronRegularity(input.scene) : null;
  const regularSixEdges = regularity !== null;
  if (!points.some((point) => vertices.some((vertex) => vertex.id === point.id))) return empty();
  const symbols = coordinateSymbols(input.scale);
  const triple = `(${symbols.join(';')})`;
  const name = (index: number) => escapeName(vertices[index].name);
  const value = (key: string) => radToTex(dimensions[key] ?? parseExact(raw(key)));
  const dimensionSteps = regularTemplateDimensionSteps(state, vertices, dimensions, input.scale);
  const pointCue = (point: Pt): Cue => ({ kind: 'point', at: point.position, label: displayName(point.name), color: 'aux' });
  const cues = vertices.filter((vertex) => points.some((point) => point.id === vertex.id)).map(pointCue);
  const frameCues = (orientation: readonly Pt[]): Cue[] => [
    { kind: 'coordinate-frame', color: 'aux' },
    ...vertices.filter((vertex) => orientation.includes(vertex) || points.some((point) => point.id === vertex.id)).map(pointCue),
  ];
  const segment = (from: V3, to: V3, label?: string, color: Cue['color'] = 'a'): Cue => ({
    kind: 'segment',
    from,
    to,
    ...(label ? { label } : {}),
    color,
  });
  const triangle = (first: V3, second: V3, third: V3): Cue => ({
    kind: 'polygon',
    points: [first, second, third],
    color: 'aux',
    filled: true,
  });
  const rightAngle = (at: V3, toward1: V3, toward2: V3): Cue => ({ kind: 'angle', at, toward1, toward2, color: 'aux' });
  const frame: SolutionStep = {
    id: 'coordinate-frame',
    title: tr('Система координат'),
    lines: ['\\vec e_x\\perp\\vec e_y,\\quad\\vec e_z\\perp Oxy', '|\\vec e_x|=|\\vec e_y|=|\\vec e_z|=1'],
    // The sentence is set by each branch below: which edge Oz runs along depends on the figure.
    note: '',
    cues: frameCues([]),
  };
  const baseLevel = symbols[2];
  if (state.id === 'cylinder' || state.id === 'cone' || state.id === 'sphere') {
    const body = native.bodies[0];
    if (!body || body.kind !== state.id) return empty();
    const verified = roundTemplateGivens(input.scene, body);
    if (!verified || (body.kind !== 'sphere' && !verified.heightMatches)) return empty();
    const geometry = resolveBodyGeometry(body, (id) => input.allPoints?.find((point) => point.id === id)?.position ?? 'missing point');
    if (typeof geometry === 'string') return empty();
    // A sphere's radius premise survives a redefined centre, but the old native
    // point no longer justifies choosing the origin at that sphere's centre.
    if (
      body.kind === 'sphere' &&
      (geometry.kind !== 'sphere' || body.center !== vertices[0].id || !vEq(geometry.center, vertices[0].position))
    )
      return empty();
    const evidence = roundDimensionEvidence(input.scene, body, geometry);
    if (evidence.error || evidence.warnings.length > 0) return empty();
    const lines = [`${name(0)}=(0;0;0)`];
    // The height was fixed by the statement or by the evidence steps before this one; it is not restated.
    if (body.kind !== 'sphere')
      lines.push(`Oz\\uparrow\\uparrow ${name(0)}${name(1)}`, `${name(1)}=(0;0;h)=${vecToTex(vertices[1].position)}`);
    return {
      steps: [
        ...evidence.steps,
        {
          id: 'coordinate-round-axis',
          title: tr('Система координат для круглого тела'),
          lines,
          note:
            body.kind === 'sphere'
              ? tr('Начало координат выбираем в центре шара. Оси образуют прямоугольную систему координат.')
              : tr(
                  'Начало координат выбираем в центре основания; ось Oz направляем вдоль оси тела. Высота определяет третью координату второго конца оси.',
                ),
          cues: frameCues(vertices.slice(0, state.id === 'sphere' ? 1 : 2)),
        },
      ],
      derivedIds: new Set(nativeIds),
    };
  }
  if (state.id === 'general-tetrahedron' && raw('baseMode') === 'orthogonal-edges') {
    const [a, b, c, d] = vertices;
    if (purpose === 'right-pyramid-volume') {
      return {
        ...empty(),
        rightPyramidMeasure: {
          base: [d, a, b],
          apex: c,
          legs: [dimensions.apexEdgeA, dimensions.apexEdgeB],
          height: dimensions.apexEdgeC,
        },
      };
    }
    const edges = [a, b, c].map((point) => displayName(d.name) + displayName(point.name));
    frame.cues = frameCues(vertices);
    frame.lines.push(
      `${name(3)}=(0;0;0)`,
      `Ox\\uparrow\\uparrow ${name(3)}${name(0)},\\quad Oy\\uparrow\\uparrow ${name(3)}${name(1)},\\quad Oz\\uparrow\\uparrow ${name(3)}${name(2)}`,
    );
    frame.note = tr('Начало координат — вершина {{0}}. Оси Ox, Oy и Oz направляем вдоль перпендикулярных рёбер {{1}}, {{2}} и {{3}}.', [
      displayName(d.name),
      ...edges,
    ]);
    const used = vertices.filter((vertex) => points.some((point) => point.id === vertex.id));
    return {
      steps: [frame, ...coordinateListSteps(used, input.scale)],
      derivedIds: new Set(used.map((point) => point.id)),
    };
  }
  if (state.id === 'cube' || state.id === 'box') {
    frame.cues = frameCues([vertices[0], vertices[1], vertices[3], vertices[4]]);
    frame.lines.push(
      `${name(0)}=(0;0;0)`,
      `Ox\\uparrow\\uparrow ${name(0)}${name(1)},\\quad Oy\\uparrow\\uparrow ${name(0)}${name(3)},\\quad Oz\\uparrow\\uparrow ${name(0)}${name(4)}`,
    );
    frame.note = tr(
      'Начало координат — вершина {{0}}; оси Ox, Oy, Oz направлены вдоль рёбер {{1}}, {{2}}, {{3}}. Основание лежит в плоскости Oxy ({{4}} = 0).',
      [
        displayName(vertices[0].name),
        displayName(vertices[0].name) + displayName(vertices[1].name),
        displayName(vertices[0].name) + displayName(vertices[3].name),
        displayName(vertices[0].name) + displayName(vertices[4].name),
        baseLevel,
      ],
    );
    /*
     * The coordinates of the vertices the solution uses, with the one reason they are what they
     * are. The reason used to be a step of its own — the edges and the product
     * `{0,ℓ}×{0,b}×{0,c}` — followed by a table of the same coordinates, so the class read the
     * same eight points twice. The edge lengths stand in the note: they were fixed by the
     * statement or by the "template-given-side" step before this one.
     */
    const usedVertices = points.filter((point) => vertices.some((vertex) => vertex.id === point.id));
    const edgeNote =
      state.id === 'cube'
        ? tr('У куба с ребром {{0}} каждая координата вершины равна нулю или длине ребра.', [
            radToPlain(dimensions.a ?? parseExact(raw('a'))),
          ])
        : tr(
            'У прямоугольного параллелепипеда с рёбрами {{0}}, {{1}}, {{2}} вдоль осей Ox, Oy, Oz каждая координата вершины равна нулю или длине ребра, идущего вдоль этой оси.',
            ['a', 'b', 'c'].map((key) => radToPlain(dimensions[key] ?? parseExact(raw(key)))),
          );
    const listed = coordinateListSteps(usedVertices, input.scale).map((step, index, all) => ({
      ...step,
      id: index === 0 ? 'coordinate-box' : `coordinate-box-${index + 1}`,
      ...(all.length === 1 ? { title: tr('Координаты вершин') } : {}),
      ...(index === 0 ? { note: edgeNote } : {}),
    }));
    return { steps: [frame, ...dimensionSteps.sides, ...listed], derivedIds: new Set(usedVertices.map((point) => point.id)) };
  }
  if (state.id === 'prism' || state.id === 'frustum-pyramid' || state.id === 'pyramid' || state.id === 'tetrahedron' || regularSixEdges) {
    const frustum = state.id === 'frustum-pyramid';
    const n = state.id === 'tetrahedron' || regularSixEdges ? 3 : Number(raw('n'));
    const base = vertices.slice(0, n);
    const upper = vertices.slice(n);
    const isUsed = (point: Pt) => points.some((candidate) => candidate.id === point.id);
    const center = vCentroid(base.map((point) => point.position));
    const shifted = !regularSixEdges && state.id !== 'tetrahedron' && raw('origin') === 'center';
    const offset = shifted ? { x: radNeg(base[0].position.x), y: radNeg(base[0].position.y), z: RAD_ZERO } : center;
    // The origin at the base centre is named by the scene's own point there, or by a fresh letter.
    const centrePoint = shifted ? input.allPoints?.find((point) => vEq(point.position, center)) : undefined;
    const originRaw = centrePoint?.name ?? freshPointName(input.allPoints ?? vertices, ['O', 'Q', 'T']);
    const centreCue: Cue = { kind: 'point', at: center, label: displayName(originRaw), color: 'aux' };
    const originTex = shifted ? escapeName(originRaw) : name(0);
    const firstSide = displayName(vertices[0].name) + displayName(vertices[1].name);
    const origin = shifted ? originTex : 'O';
    if (shifted) frame.lines[0] = `\\vec e_x\\perp\\vec e_y,\\quad\\vec e_z\\perp(${name(0)}${name(1)}${name(2)})`;
    frame.lines.push(`${originTex}=(0;0;0),\\quad ${origin}x\\uparrow\\uparrow ${name(0)}${name(1)}`);
    const roof = displayName(upper[0].name);
    const positiveY = base.find((point) => radSign(point.position.y) > 0)!;
    frame.cues = frameCues([base[0], base[1], positiveY, upper[0]]);
    if (shifted) {
      frame.cues.push(centreCue);
      if (!centrePoint) frame.defines = displayName(originRaw);
    }
    frame.note = shifted
      ? tr(
          'Начало координат — центр основания {{0}}. Ось x направлена так же, как вектор {{1}}. Ось y лежит в плоскости основания и выбрана так, что у {{2}} координата y положительна. Ось z перпендикулярна основанию и направлена в сторону вершины {{3}}. У основания {{4}} = 0.',
          [displayName(originRaw), firstSide, displayName(positiveY.name), roof, baseLevel],
        )
      : state.id === 'prism'
        ? tr(
            'Начало координат — вершина {{0}}; Ox — вдоль {{1}}, Oy — в плоскости основания, Oz — вдоль бокового ребра {{2}}. Основание лежит в плоскости Oxy ({{3}} = 0).',
            [displayName(vertices[0].name), firstSide, displayName(vertices[0].name) + roof, baseLevel],
          )
        : tr(
            'Начало координат — вершина {{0}}; Ox — вдоль {{1}}, Oy — в плоскости основания, Oz — перпендикулярно основанию, в сторону вершины {{2}}. Основание лежит в плоскости Oxy ({{3}} = 0).',
            [displayName(vertices[0].name), firstSide, roof, baseLevel],
          );
    // The vector from the first vertex to the centre of the base: half a side and the inradius of the base.
    const centreLine = equalityChainTex([
      '\\vec c',
      n === 4
        ? '\\left(\\dfrac{\\ell}{2};\\dfrac{\\ell}{2};0\\right)'
        : `\\left(\\dfrac{\\ell}{2};\\dfrac{\\ell}{2\\operatorname{tg} ${180 / n}^\\circ};0\\right)`,
      vecToTex(offset),
    ]);
    const baseLines = [`\\ell=${name(0)}${name(1)}=${value('a')}`];
    /*
     * A prism's top vertex is written as its base vertex lifted by the height, so that base vertex is
     * listed too. The lifted vertices stand in this step only while they fit one readable step (as many
     * as a coordinate table holds); past that the rule is shown on the first of them and the table
     * lists the others.
     */
    const liftedUpper = state.id === 'prism' || frustum ? upper.filter(isUsed) : [];
    const liftedHere = frustum || liftedUpper.length <= TABLE_ROWS ? liftedUpper : liftedUpper.slice(0, 1);
    const isListed = (point: Pt, index: number) => isUsed(point) || liftedHere.includes(upper[index]);
    const lastListed = base.reduce((last, point, index) => (isListed(point, index) ? index : last), -1);
    const basePicture: Cue[] = base
      .filter(isListed)
      .map((point) => ({ kind: 'point', at: point.position, label: displayName(point.name), color: 'aux' }));
    let baseNote: string;
    let header = baseLines.length;
    if (n === 3) {
      frame.lines.splice(0, 2);
      if (!shifted)
        frame.note = tr(
          'Начало прямоугольной системы координат — {{0}}. Ось Ox сонаправлена с {{1}}, а в плоскости Oxy лежит основание, причём у {{2}} положительная координата y. Ось Oz направлена вверх.',
          [displayName(base[0].name), firstSide, displayName(base[2].name)],
        );
      const usesAltitude = lastListed === 2 || (shifted && lastListed >= 0);
      if (usesAltitude) {
        const midpoint = vCentroid([base[0].position, base[1].position]);
        const altitude = vSub(base[2].position, midpoint).y;
        baseLines.push(`t=\\ell\\sin 60^\\circ=\\dfrac{\\ell\\sqrt3}{2}=${radToTex(altitude)}`);
        base.forEach((point, index) => {
          if (!isListed(point, index)) basePicture.push(pointCue(point));
        });
        basePicture.push(segment(base[2].position, midpoint, 't'), rightAngle(midpoint, base[1].position, base[2].position), {
          kind: 'angle',
          at: base[0].position,
          toward1: base[1].position,
          toward2: base[2].position,
          color: 'aux',
          label: '60°',
        });
      }
      const expressions = shifted ? ['(-\\ell/2;-t/3;0)', '(\\ell/2;-t/3;0)', '(0;2t/3;0)'] : ['(0;0;0)', '(\\ell;0;0)', '(\\ell/2;t;0)'];
      base.forEach((point, index) => {
        if (isListed(point, index) && (shifted || index > 0))
          baseLines.push(equalityChainTex([name(index), expressions[index], vecToTex(point.position)]));
      });
      baseNote = usesAltitude
        ? tr('Высота из {{0}} падает на середину {{1}}. Угол {{2}} равностороннего основания равен 60°.', [
            displayName(base[2].name),
            firstSide,
            displayName(base[2].name) + firstSide,
          ]) + (shifted ? tr(' Центр основания делит высоту в отношении 2:1 от вершины.') : '')
        : tr('Сторона {{0}} лежит на оси Ox.', [firstSide]);
    } else if (n === 4) {
      const expressions = shifted
        ? ['(-\\ell/2;-\\ell/2;0)', '(\\ell/2;-\\ell/2;0)', '(\\ell/2;\\ell/2;0)', '(-\\ell/2;\\ell/2;0)']
        : ['(0;0;0)', '(\\ell;0;0)', '(\\ell;\\ell;0)', '(0;\\ell;0)'];
      base.forEach((point, index) => {
        if (isListed(point, index) && (shifted || index > 0))
          baseLines.push(equalityChainTex([name(index), expressions[index], vecToTex(point.position)]));
      });
      baseNote = shifted
        ? tr('Вершины квадрата смещены от центра на половину стороны вдоль каждой из двух осей основания.')
        : tr('Стороны квадрата параллельны осям основания. Каждая координата вершины равна нулю или длине стороны.');
    } else {
      baseLines[0] += `,\\quad n=${n},\\quad\\theta=\\dfrac{360^\\circ}{n}=${360 / n}^\\circ`;
      if (shifted) baseLines.push(centreLine);
      header = baseLines.length;
      // Two or more vertices past the second are one rule applied again and again: the first shows it, the values of all are listed two to a row.
      const tabled = base.filter((_, index) => index >= 2 && index <= lastListed);
      const byValue = tabled.length >= 2;
      base.forEach((point, index) => {
        if (index > lastListed || (index === 0 && !shifted) || (byValue && index >= 2)) return;
        const previous = base[index - 1];
        const side = `\\ell\\left(\\cos ${(360 / n) * (index - 1)}^\\circ;\\ \\sin ${(360 / n) * (index - 1)}^\\circ;\\ 0\\right)`;
        const expression =
          index === 0
            ? '-\\vec c'
            : index === 1
              ? shifted
                ? '(\\ell;0;0)-\\vec c'
                : '(\\ell;0;0)'
              : `${escapeName(previous.name)}+${side}`;
        baseLines.push(equalityChainTex([escapeName(point.name), expression, vecToTex(point.position)]));
      });
      if (byValue) {
        baseLines.push(`${escapeName(tabled[0].name)}=${escapeName(base[1].name)}+\\ell\\left(\\cos\\theta;\\ \\sin\\theta;\\ 0\\right)`);
        for (let at = 0; at < tabled.length; at += 2)
          baseLines.push(
            tabled
              .slice(at, at + 2)
              .map((point) => `${escapeName(point.name)}=${vecToTex(point.position)}`)
              .join(',\\quad '),
          );
      }
      baseNote = shifted
        ? tr(
            'Сторона {{0}} параллельна оси x и направлена в сторону роста x. Переходя к каждой следующей стороне, поворачиваем на θ. Вектор c идёт от первой вершины в центр {{1}}. Его компоненты — половина стороны и апофема: в прямоугольном треугольнике до середины стороны апофема прилежит к углу θ/2.',
            [firstSide, displayName(originRaw)],
          )
        : tr(
            'ℓ — сторона основания, первая лежит на Ox, каждая следующая повёрнута на θ: вершина — предыдущая плюс ℓ(cos φ; sin φ), φ = 0°, θ, 2θ и т. д.',
          );
    }
    const baseStep: SolutionStep = {
      id: 'coordinate-base',
      title: tr('Координаты вершин основания'),
      lines: baseLines,
      note: baseNote,
      cues: shifted ? [...basePicture, centreCue] : basePicture,
    };
    const hasBase = baseLines.length > header;
    const hasUpper = upper.some(isUsed);
    const h = upper[0].position.z;
    const apexLines = (): string[] => {
      const apexName = escapeName(upper[0].name);
      if (state.id === 'tetrahedron' || regularSixEdges) {
        return [
          centreLine,
          'R=\\dfrac{\\ell}{\\sqrt3}',
          `h^2=\\ell^2-R^2=\\dfrac{2\\ell^2}{3}=${radToTex(radMul(h, h))}`,
          `h=${radToTex(h)}`,
          `${apexName}=\\vec c+(0;0;h)=${vecToTex(upper[0].position)}`,
        ];
      }
      return [...(shifted ? [] : [centreLine]), `${apexName}=${shifted ? '(0;0;h)' : '\\vec c+(0;0;h)'}=${vecToTex(upper[0].position)}`];
    };
    const frustumUpper = (): SolutionStep[] => {
      const topName = (index: number) => escapeName(upper[index].name);
      const rules = [
        ...(!shifted ? [centreLine] : []),
        `k=\\frac{${topName(0)}${topName(1)}}{${name(0)}${name(1)}}=\\frac{${value('b')}}{${value('a')}}`,
        `\\mathbf r'=(1-k)${shifted ? '(0;0;0)' : '\\vec c'}+k\\mathbf r+(0;0;${radToTex(h)})`,
      ];
      const room = Math.min(TABLE_ROWS, STEP_ROW_LIMIT - physicalRows(rules));
      const pages = Math.ceil(liftedUpper.length / room);
      const pageSize = Math.ceil(liftedUpper.length / pages);
      const table = Array.from(
        { length: pages },
        (_, page) => coordinateListSteps(liftedUpper.slice(page * pageSize, (page + 1) * pageSize), input.scale)[0],
      );
      const topNote = tr(
        'У правильной усечённой пирамиды верхнее основание получается из нижнего уменьшением в k раз относительно его центра и переносом вверх на высоту. В формуле r и r′ — радиус-векторы соответствующих вершин.',
      );
      return table.map((step, index) => ({
        ...step,
        id: index === 0 ? 'coordinate-height' : `coordinate-height-${index + 1}`,
        title: tr('Координаты верхних вершин'),
        lines: index === 0 ? [...rules, ...step.lines] : step.lines,
        note: index === 0 ? topNote : step.note,
        cues: [
          ...step.cues,
          ...(index === 0 ? [{ kind: 'coordinate-frame' as const, color: 'aux' as const }, ...base.slice(0, 2).map(pointCue)] : []),
        ],
      }));
    };
    const heightStep: SolutionStep = {
      id: 'coordinate-height',
      // A prism lifts a whole base; a pyramid has one apex.
      title: state.id === 'prism' ? tr('Координаты верхних вершин') : tr('Координаты вершины {{0}}', [displayName(upper[0].name)]),
      lines:
        state.id === 'prism'
          ? [
              `h=${radToTex(h)}`,
              ...liftedHere.map(
                (point) => `${escapeName(point.name)}=${escapeName(base[upper.indexOf(point)].name)}+(0;0;h)=${vecToTex(point.position)}`,
              ),
            ]
          : apexLines(),
      // The sentence is about the figure on the board: a prism lifts its base, a pyramid has one apex.
      note:
        state.id === 'prism'
          ? tr(
              'Боковые рёбра правильной призмы перпендикулярны основанию и равны h, поэтому у вершины верхнего основания те же x и y, что у соответствующей вершины нижнего, а z = h.',
            )
          : state.id === 'pyramid'
            ? tr('Вершина правильной пирамиды проектируется в центр основания, поэтому её x и y — координаты центра, а z равна высоте h.')
            : tr(
                'Вершина правильного тетраэдра проектируется в центр основания на расстоянии R = ℓ/√3 от его вершин. Высота h — катет прямоугольного треугольника с гипотенузой ℓ и катетом R.',
              ),
      cues: [...upper.map(pointCue), ...(shifted && state.id === 'pyramid' ? [centreCue] : [])],
    };
    return {
      steps: [
        ...(regularity
          ? [
              {
                id: 'coordinate-regular-tetrahedron',
                title: tr('Правильный тетраэдр {{0}}', [vertices.map((point) => displayName(point.name)).join('')]),
                lines: [
                  tetrahedronEdges(regularity.source.vertices)
                    .map((edge) => edge.map((id) => escapeName(vertices.find((point) => point.id === id)!.name)).join(''))
                    .join('=') + `=${value('a')}`,
                ],
                note: tr('Все шесть рёбер тетраэдра равны, поэтому тетраэдр правильный.'),
                cues,
              },
            ]
          : []),
        frame,
        ...dimensionSteps.sides,
        ...(hasBase ? [baseStep] : []),
        ...(hasUpper ? [...dimensionSteps.height, ...(frustum ? frustumUpper() : [heightStep])] : []),
      ],
      derivedIds: new Set([
        ...base.map((point) => point.id),
        ...(frustum
          ? liftedUpper.map((point) => point.id)
          : hasUpper && state.id !== 'prism'
            ? upper.map((point) => point.id)
            : liftedUpper.length <= TABLE_ROWS
              ? liftedUpper.map((point) => point.id)
              : []),
      ]),
    };
  }
  if (
    ['parallelepiped', 'general-prism', 'parallelogram-pyramid', 'general-triangular-pyramid', 'general-tetrahedron'].includes(state.id)
  ) {
    const prismLike = state.id === 'parallelepiped' || state.id === 'general-prism';
    const parallelogram = state.id === 'parallelepiped' || state.id === 'parallelogram-pyramid';
    const sixEdges = state.id === 'general-tetrahedron' && raw('baseMode') === 'six-edges';
    const sss = sixEdges || (!parallelogram && raw('baseMode') === 'sss');
    const diagonal = parallelogram && ['diagonal', 'rhombus-diagonals'].includes(raw('baseMode'));
    const diagonalName = name(0) + name(2);
    const n = parallelogram ? 4 : 3;
    const base = vertices.slice(0, n),
      top = vertices.slice(n),
      last = name(n - 1);
    const u = base[n - 1].position.x,
      v = base[n - 1].position.y;
    if (purpose === 'right-pyramid-volume') {
      if (sss || diagonal || raw('verticalMode') === 'lateral-edge' || !radIsZero(u) || !dimensions.h) return empty();
      const [origin, x, y, apex] = vertices;
      return {
        ...empty(),
        rightPyramidMeasure: { base: [origin, x, y], apex, legs: [x.position.x, v], height: dimensions.h },
      };
    }
    frame.lines.push(`${name(0)}=(0;0;0),\\quad Ox\\uparrow\\uparrow ${name(0)}${name(1)}`);
    frame.cues = frameCues([base[0], base[1], base[n - 1], top[0]]);
    frame.note = tr(
      'Начало координат — вершина {{0}}; Ox — вдоль {{1}}. Ось Oy в плоскости основания выбираем так, чтобы ордината {{2}} была положительна. Ось Oz перпендикулярна основанию и направлена в сторону {{3}}. В основании {{4}} = 0.',
      [
        displayName(vertices[0].name),
        displayName(vertices[0].name) + displayName(vertices[1].name),
        displayName(base[n - 1].name),
        displayName(top[0].name),
        baseLevel,
      ],
    );
    const baseLines = [
      `\\ell=${name(0)}${name(1)}=${value('a')},\\quad b=${value('b')}${sss ? `,\\quad c=${value('c')}` : diagonal ? `,\\quad ${diagonalName}=${value('baseDiagonal')}` : `,\\quad\\varphi=${raw('angle')}^\\circ`}`,
    ];
    baseLines.push(`${name(1)}=(\\ell;0;0)=${vecToTex(base[1].position)}`);
    if (sss)
      baseLines.push(
        `u^2+v^2=b^2,\\quad (u-\\ell)^2+v^2=c^2`,
        `u=\\dfrac{\\ell^2+b^2-c^2}{2\\ell}=${radToTex(u)}`,
        `v=\\sqrt{b^2-u^2}=${radToTex(v)}>0`,
      );
    else if (diagonal)
      baseLines.push(
        `u^2+v^2=b^2,\\quad ${diagonalName}^2=(u+\\ell)^2+v^2`,
        `u=\\dfrac{${diagonalName}^2-\\ell^2-b^2}{2\\ell}=${radToTex(u)}`,
        `v=\\sqrt{b^2-u^2}=${radToTex(v)}>0`,
      );
    else baseLines.push(`u=b\\cos\\varphi=${radToTex(u)},\\quad v=b\\sin\\varphi=${radToTex(v)}`);
    baseLines.push(`${last}=(u;v;0)=${vecToTex(base[n - 1].position)}`);
    if (parallelogram) baseLines.push(`${name(2)}=${name(1)}+${last}=${vecToTex(base[2].position)}`);
    const basePicture: Cue[] = [
      ...base.map((point) => ({ kind: 'point' as const, at: point.position, label: displayName(point.name), color: 'aux' as const })),
      triangle(base[0].position, base[1].position, base[n - 1].position),
      segment(base[0].position, base[1].position, 'ℓ'),
      segment(base[0].position, base[n - 1].position, 'b', 'b'),
    ];
    if (sss) basePicture.push(segment(base[1].position, base[n - 1].position, 'c', 'result'));
    else if (diagonal)
      basePicture.push(
        { kind: 'polygon', points: base.map((point) => point.position), color: 'aux' },
        triangle(base[0].position, base[1].position, base[2].position),
        segment(base[1].position, base[2].position, 'b', 'b'),
        segment(base[0].position, base[2].position, displayName(base[0].name) + displayName(base[2].name), 'result'),
      );
    else
      basePicture.push({
        kind: 'angle',
        at: base[0].position,
        toward1: base[1].position,
        toward2: base[n - 1].position,
        color: 'result',
        label: 'φ',
      });
    const baseStep: SolutionStep = {
      id: 'coordinate-base',
      title: tr('Координаты вершин основания'),
      lines: baseLines,
      note: diagonal
        ? tr(
            'Квадраты длин стороны {{0}} и диагонали {{1}} дают два уравнения для координат {{2}}. Вычитаем их и выбираем положительную ординату. Вершину {{3}} получаем сложением векторов {{4}} и {{0}}.',
            [
              displayName(base[0].name) + displayName(base[3].name),
              displayName(base[0].name) + displayName(base[2].name),
              displayName(base[3].name),
              displayName(base[2].name),
              displayName(base[0].name) + displayName(base[1].name),
            ],
          )
        : sss
          ? tr(
              'Расстояния до концов первой стороны дают два уравнения для координат третьей вершины. Вычитаем уравнения и выбираем положительную ординату: основание лежит в полуплоскости y > 0 от оси Ox.',
            )
          : tr('Проекции второй заданной стороны на Ox и Oy равны b cos φ и b sin φ.') +
            (parallelogram ? tr(' В параллелограмме четвёртую вершину получаем сложением векторов сторон.') : ''),
      cues: basePicture,
    };
    if (sixEdges) {
      const apex = top[0].position,
        heightSq = radMul(apex.z, apex.z);
      return {
        steps: [
          frame,
          baseStep,
          {
            id: 'coordinate-height',
            title: tr('Координаты вершины по трём рёбрам'),
            lines: [
              `L_A=${name(0)}${name(3)}=${value('d')},\\quad L_B=${name(1)}${name(3)}=${value('e')},\\quad L_C=${name(2)}${name(3)}=${value('f')}`,
              `p=\\dfrac{\\ell^2+L_A^2-L_B^2}{2\\ell}=${radToTex(apex.x)}`,
              `q=\\dfrac{b^2+L_A^2-L_C^2-2up}{2v}=${radToTex(apex.y)}`,
              `h^2=L_A^2-p^2-q^2=${radToTex(heightSq)},\\quad h=${radToTex(apex.z)}>0`,
              `${escapeName(top[0].name)}=(p;q;h)=${vecToTex(apex)}`,
            ],
            note: tr(
              'Записываем квадраты расстояний от вершины до трёх вершин основания. Их разности дают p и q; затем находим положительную высоту h. Отражённый тетраэдр имеет те же шесть рёбер.',
            ),
            cues: [
              ...cues,
              ...base.map((point, index) =>
                segment(
                  point.position,
                  apex,
                  `${displayName(point.name)}${displayName(top[0].name)}`,
                  index === 0 ? 'a' : index === 1 ? 'b' : 'result',
                ),
              ),
            ],
          },
        ],
        derivedIds: new Set(vertices.map((point) => point.id)),
      };
    }
    if (prismLike && top.every((point) => !points.some((candidate) => candidate.id === point.id)))
      return { steps: [frame, ...dimensionSteps.sides, baseStep], derivedIds: new Set(base.map((point) => point.id)) };
    const foot = raw('foot');
    const footExpressions: Record<string, string> = {
      A: name(0),
      B: name(1),
      C: name(2),
      ...(parallelogram ? { D: name(3) } : {}),
      'mid-AB': `\\dfrac{${name(0)}+${name(1)}}2`,
      'mid-AD': `\\dfrac{${name(0)}+${last}}2`,
      'mid-AC': `\\dfrac{${name(0)}+${last}}2`,
      'mid-BC': `\\dfrac{${name(1)}+${name(2)}}2`,
      ...(parallelogram ? { 'mid-CD': `\\dfrac{${name(2)}+${name(3)}}2` } : {}),
      center: `\\dfrac{${name(0)}+${name(2)}}2`,
      centroid: `\\dfrac{${base.map((point) => escapeName(point.name)).join('+')}}3`,
      circumcenter: '\\left(\\dfrac{\\ell}{2};\\dfrac{b^2-\\ell u}{2v};0\\right)',
      incenter: `\\dfrac{c${name(0)}+b${name(1)}+\\ell ${last}}{\\ell+b+c}`,
      orthocenter: '\\left(u;\\dfrac{u(\\ell-u)}{v};0\\right)',
    };
    const footExpr = footExpressions[foot];
    if (!footExpr) return empty();
    const apexPosition = top[0].position;
    const footPosition = v3(apexPosition.x, apexPosition.y, RAD_ZERO);
    const fLine = (expression: string) => equalityChainTex(['\\vec f', expression, vecToTex(footPosition)]);
    const heightLines = [
      ...(foot === 'circumcenter' ? [`|\\vec f-${name(0)}|^2=|\\vec f-${name(1)}|^2=|\\vec f-${last}|^2,\\quad f_z=0`] : []),
      fLine(footExpr),
    ];
    // Every translated top vertex reads both the reference edge and its own lower vertex.
    const usedTop = top.slice(1).filter((point) => points.some((candidate) => candidate.id === point.id));
    const translationPoints = usedTop.length ? [base[0], ...usedTop.map((point) => base[top.indexOf(point)])] : [];
    const heightPicture: Cue[] = vertices
      .filter((point) => point === top[0] || translationPoints.includes(point) || points.some((used) => used.id === point.id))
      .map(pointCue);
    if (foot === 'incenter' && !sss) heightLines.unshift(`c^2=\\ell^2+b^2-2\\ell u,\\quad c=${value('c')}`);
    if (foot === 'orthocenter') heightLines.unshift(`f_x=u,\\quad u(u-\\ell)+vf_y=0`);
    // A right angle at the first vertex puts the incentre at (r; r) with r = (ℓ + b − c)/2.
    const rightIncenter = foot === 'incenter' && !parallelogram && radIsZero(u);
    if (rightIncenter) {
      const inradius = footPosition.x;
      heightLines.splice(
        heightLines.findIndex((line) => line.startsWith('\\vec f')),
        1,
        `r=\\dfrac{\\ell+b-c}{2}=${radToTex(inradius)}`,
        equalityChainTex(['\\vec f', '(r;r;0)', vecToTex(footPosition)]),
      );
    }
    let heightSymbol = `(0;0;${value('h')})`;
    if (raw('verticalMode') === 'lateral-edge') {
      const rhoSq = radAdd(radMul(apexPosition.x, apexPosition.x), radMul(apexPosition.y, apexPosition.y));
      heightLines.push(
        `L=${radToTex(parseExact(raw('l')))},\\quad\\rho^2=f_x^2+f_y^2=${radToTex(rhoSq)}`,
        `h^2=L^2-\\rho^2=${radToTex(radMul(apexPosition.z, apexPosition.z))},\\quad h=${value('h')}`,
      );
      heightSymbol = '(0;0;h)';
      const projection = footPosition;
      if (vEq(projection, base[0].position)) heightPicture.push(segment(base[0].position, apexPosition, 'h = L', 'result'));
      else
        heightPicture.push(
          triangle(base[0].position, projection, apexPosition),
          segment(base[0].position, projection, 'ρ', 'b'),
          segment(projection, apexPosition, 'h', 'result'),
          segment(base[0].position, apexPosition, 'L'),
          { kind: 'point', at: projection, color: 'aux' },
          rightAngle(projection, base[0].position, apexPosition),
        );
    }
    // A prism's other top vertices are one translation of the base; a pyramid has only its apex.
    heightLines.push(
      `${escapeName(top[0].name)}=\\vec f+${heightSymbol}=${vecToTex(apexPosition)}`,
      ...usedTop.map(
        (point) =>
          `${escapeName(point.name)}=${escapeName(base[top.indexOf(point)].name)}+\\overrightarrow{${name(0)}${escapeName(top[0].name)}}=${vecToTex(point.position)}`,
      ),
    );
    const apexOnly =
      raw('verticalMode') === 'lateral-edge'
        ? tr(
            'Находим заданную проекцию верхней вершины. Боковое ребро, его проекция и высота образуют прямоугольный треугольник; теорема Пифагора даёт h.',
          )
        : tr('Сначала вычисляем координаты заданного основания высоты в плоскости основания. Прибавляем высоту по Oz.');
    return {
      steps: [
        frame,
        ...dimensionSteps.sides,
        baseStep,
        {
          id: 'coordinate-height',
          title: prismLike
            ? tr('Координаты верхних вершин')
            : state.id === 'general-tetrahedron'
              ? tr('Координаты вершины тетраэдра')
              : tr('Координаты вершины пирамиды'),
          lines: heightLines,
          note:
            (prismLike ? apexOnly + ' ' + tr('Остальные верхние вершины получаем тем же переносом.') : apexOnly) +
            (rightIncenter
              ? ' ' +
                tr('В прямоугольном треугольнике r = (ℓ + b − c)/2, а центр вписанной окружности (r; r) удалён на r от обоих катетов.')
              : ''),
          cues: heightPicture,
        },
      ],
      derivedIds: new Set(vertices.map((point) => point.id)),
    };
  }
  if (state.id === 'trapezoid-prism') {
    frame.lines.push(`${name(0)}=(0;0;0),\\quad Ox\\uparrow\\uparrow ${name(0)}${name(1)}`);
    frame.note = tr(
      'Начало координат — вершина {{0}}; Ox — вдоль {{1}}, Oy — в плоскости основания, Oz — вдоль бокового ребра {{2}}. Основание лежит в плоскости Oxy ({{3}} = 0).',
      [
        displayName(vertices[0].name),
        displayName(vertices[0].name) + displayName(vertices[1].name),
        displayName(vertices[0].name) + displayName(vertices[4].name),
        baseLevel,
      ],
    );
    const baseLines = [`\\ell=${name(0)}${name(1)}=${value('a')},\\quad b=${value('b')},\\quad t=\\dfrac{\\ell-b}{2}`];
    if (raw('baseGiven') === 'leg') baseLines.push(`L=${radToTex(parseExact(raw('l')))},\\quad k^2=L^2-t^2,\\quad k=${value('k')}`);
    else if (raw('baseGiven') === 'angle')
      baseLines.push(`\\alpha=${raw('baseAngle')}^\\circ,\\quad k=t\\operatorname{tg}\\alpha=${value('k')}`);
    else baseLines.push(`k=${value('k')}`);
    baseLines.push(
      `${name(1)}=(\\ell;0;0)=${vecToTex(vertices[1].position)}`,
      `${name(2)}=\\left(\\dfrac{\\ell+b}{2};k;0\\right)=${vecToTex(vertices[2].position)}`,
      `${name(3)}=(t;k;0)=${vecToTex(vertices[3].position)}`,
    );
    const foot = v3(vertices[3].position.x, RAD_ZERO, RAD_ZERO);
    const legLabel =
      raw('baseGiven') === 'leg' ? (purpose ? displayName(vertices[0].name) + displayName(vertices[3].name) : 'L') : undefined;
    const basePicture: Cue[] = [
      ...cues,
      triangle(vertices[0].position, foot, vertices[3].position),
      segment(vertices[0].position, foot, 't'),
      segment(foot, vertices[3].position, 'k', 'result'),
      segment(vertices[0].position, vertices[3].position, legLabel, 'b'),
      rightAngle(foot, vertices[0].position, vertices[3].position),
    ];
    if (raw('baseGiven') === 'angle')
      basePicture.push({ kind: 'angle', at: vertices[0].position, toward1: foot, toward2: vertices[3].position, color: 'a', label: 'α' });
    if (purpose === 'trapezoid-volume') {
      if (points.length !== 4 || !vertices.slice(0, 4).every((vertex) => points.some((point) => point.id === vertex.id))) return empty();
      const [x, y] = symbols;
      const { a, b, k, h } = dimensions;
      const offset = radMulRat(radSub(a, b), rat(1n, 2n));
      const baseGiven = raw('baseGiven');
      const otherFoot = v3(vertices[2].position.x, RAD_ZERO, RAD_ZERO);
      const degree = baseGiven === 'angle' ? rat(BigInt(raw('baseAngle'))) : undefined;
      const tangent = degree && radDiv(sinDeg(degree), cosDeg(degree));
      const heightLines =
        baseGiven === 'leg'
          ? [`k=\\sqrt{${name(0)}${name(3)}^{2}-t^2}=\\sqrt{${factorTex(parseExact(raw('l')))}^{2}-${factorTex(offset)}^{2}}=${value('k')}`]
          : tangent
            ? [
                `\\alpha=${raw('baseAngle')}^\\circ,\\quad k=t\\operatorname{tg}\\alpha`,
                `k=${factorTex(offset)}\\cdot ${factorTex(tangent)}=${value('k')}`,
              ]
            : [];
      const trapezoidHeight: SolutionStep = {
        id: 'coordinate-trapezoid-height',
        title: tr('Высота трапеции в координатах'),
        lines: [
          `${name(0)}=(0;0),\\quad O${x}\\uparrow\\uparrow ${name(0)}${name(1)}`,
          ...(heightLines.length
            ? [
                `${x}_{${name(3)}}=t=\\dfrac{${name(0)}${name(1)}-${name(2)}${name(3)}}{2}=\\dfrac{${factorTex(a)}-${factorTex(b)}}{2}=${radToTex(offset)}`,
                ...heightLines,
              ]
            : []),
          `${y}_{${name(2)}}=${y}_{${name(3)}}=k${heightLines.length ? '' : '=' + value('k')}`,
        ],
        note:
          baseGiven === 'height'
            ? tr(
                'Ось O{{0}} идёт по большему основанию, ось O{{1}} направлена к малому. Ордината малого основания равна заданной высоте трапеции.',
                [x, y],
              )
            : tr(
                'Ось O{{0}} направляем к малому основанию. По симметрии равнобедренной трапеции отступы от концов большего основания равны.',
                [y],
              ) +
              ' ' +
              (baseGiven === 'leg'
                ? tr('Общую ординату k находим по теореме Пифагора в прямоугольном треугольнике с катетом t.')
                : tr('Общую ординату k находим через тангенс угла при большем основании.')),
        cues: [
          { kind: 'coordinate-frame', color: 'aux' },
          ...basePicture,
          segment(vertices[1].position, otherFoot, 't'),
          segment(otherFoot, vertices[2].position, undefined, 'aux'),
          rightAngle(otherFoot, vertices[1].position, vertices[2].position),
        ],
      };
      return {
        steps: [trapezoidHeight],
        derivedIds: new Set(vertices.slice(0, 4).map((point) => point.id)),
        trapezoidMeasure: {
          area: radMul(radMulRat(radAdd(a, b), rat(1n, 2n)), k),
          prismHeight: h,
          areaFactors: [a, b, k],
          bases: [name(0) + name(1), name(2) + name(3)],
        },
      };
    }
    return {
      steps: [
        frame,
        ...dimensionSteps.sides,
        {
          id: 'coordinate-base',
          title: tr('Координаты вершин основания'),
          lines: baseLines,
          note: tr(
            'В равнобедренной трапеции проекции боковых сторон на большее основание равны половине разности оснований. Высоту трапеции находим из заданных размеров прямоугольного треугольника.',
          ),
          cues: basePicture,
        },
        {
          id: 'coordinate-height',
          title: tr('Координаты верхних вершин'),
          lines: [
            `h=${value('h')}`,
            ...vertices
              .slice(4)
              .filter((point) => points.some((candidate) => candidate.id === point.id))
              .map((point) => `${escapeName(point.name)}=${name(vertices.indexOf(point) - 4)}+(0;0;h)=${vecToTex(point.position)}`),
          ],
          note: tr(
            'Боковые рёбра прямой призмы перпендикулярны основанию и равны h, поэтому у вершины верхнего основания те же x и y, что у соответствующей вершины нижнего, а z = h.',
          ),
          cues,
        },
      ],
      derivedIds: new Set(vertices.map((point) => point.id)),
    };
  }
  if (state.id === 'octahedron') {
    frame.lines.push(
      `\\ell=${value('a')},\\quad r=\\dfrac{\\ell\\sqrt2}{2}`,
      `\\begin{aligned}${triple}\\in\\{&(\\pm r;0;0),\\\\&(0;\\pm r;0),\\\\&(0;0;\\pm r)\\}\\end{aligned}`,
    );
    frame.note = tr(
      'Начало — центр квадратного сечения октаэдра; оси направлены к трём попарно не противоположным вершинам. Полудиагональ квадрата равна половине стороны, умноженной на √2. Высота каждой пирамиды равна этой полудиагонали по теореме Пифагора.',
    );
    return { steps: [...dimensionSteps.sides, frame], derivedIds: new Set() };
  }
  return empty();
}
