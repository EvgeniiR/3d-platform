import { tr } from '../i18n/messages';
/** Dependent coordinates are derived in dependency order before a solver uses them. */

import { displayName, escapeName, radToTex, vecToTex, valueInContextTex } from '../math/format';
import { type V3, vAdd, vCentroid, vCross, vDot, vEq, vLenSq, vScale, vScaleRat, vSub } from '../math/vec3';
import { parseExact } from '../math/parse';
import { RAD_ONE, type Rad, radAbs, radAdd, radDiv, radEq, radFromInt, radIsZero, radMul, radSign, radSqrt, radSub } from '../math/rad';
import { rat } from '../math/rational';
import { templateCoordinateSteps } from './templateCoordinates';
import { roundPointCoordinates } from './roundPointCoordinates';
import { isBodySurfaceDef } from '../model/bodySurface';
import { faceRefsForDisplay } from '../model/sceneNames';
import { isCoordinatePlaneForm } from '../model/planeRef';
import { namedPlane } from './planeNames';
import type { PointDef, ScenePoint } from '../model/types';
import { givenPlane } from './givenPlane';
import { cuttingPlaneStep } from './planeSteps';
import { coordinateListSteps } from './coordinateLists';
import { meetingLines, relateLines } from './lineMeeting';
import { planeMeetingLines, segmentMeetsPlane } from './segmentPlane';
import { approximateWidth, CHAIN_GLYPHS, equalityChainTex, quotientSubstitutionTex, quotientValueTex, vectorTex } from './helpers';
import { coordinateSymbols } from './dimensions';

import type { Cue, GivenPlane, Pt, SolutionStep, SolveInput } from './types';

type Derived = Exclude<PointDef, { kind: 'coords' }>;

function derivedDefinition(point: ScenePoint | undefined): Derived | null {
  const def = point?.def;
  if (!def) return null;
  if (def.kind === 'coords' || (def.kind === 'cross-plane' && def.shift !== undefined)) return null;
  return def;
}

interface Built {
  /** The points the derivation is written from, in the order they are needed. */
  refs: Pt[];
  step: SolutionStep;
  before?: SolutionStep[];
}

/** The first line of a derived point: from `a`, along `b − a` or along the `along` pair. */
function firstLine(
  def: Extract<PointDef, { kind: 'cross-plane' | 'cross-lines' }>,
  at: (id: string) => Pt | undefined,
): { origin: Pt; end: Pt; direction: { tex: string; vec: V3 }; words: string; label: string; refs: Pt[] } | null {
  const origin = at(def.a);
  if (!origin) return null;
  if (def.b !== undefined) {
    const end = at(def.b);
    if (!end) return null;
    return {
      origin,
      end,
      refs: [origin, end],
      direction: { tex: vectorTex(origin, end), vec: vSub(end.position, origin.position) },
      words: tr('прямой {{0}}{{1}}', [displayName(origin.name), displayName(end.name)]),
      label: `${displayName(origin.name)}${displayName(end.name)}`,
    };
  }
  const [from, to] = def.along.map(at);
  if (!from || !to) return null;
  return {
    origin,
    end: origin,
    refs: [origin, from, to],
    direction: { tex: vectorTex(from, to), vec: vSub(to.position, from.position) },
    words: tr('прямой, проведённой через {{0}} параллельно {{1}}{{2}}', [
      displayName(origin.name),
      displayName(from.name),
      displayName(to.name),
    ]),
    label: `${displayName(from.name)}${displayName(to.name)}`,
  };
}

/**
 * A point on a line and in a plane parallel to a coordinate plane (a base, a face of a box in the frame
 * of its edges): the plane is `axis = c`, so the parameter comes from one coordinate and no normal is needed.
 */
function coordinatePlaneMeeting(
  point: Pt,
  first: NonNullable<ReturnType<typeof firstLine>>,
  given: GivenPlane,
  t: Rad,
  input: SolveInput,
): Built | null {
  const { normal, point: onPlane } = given.plane;
  const axes = (['x', 'y', 'z'] as const).filter((axis) => !radIsZero(normal[axis]));
  if (axes.length !== 1 || given.form !== 'points') return null;
  const axis = axes[0];
  // The plane is `axis = c` because the points that name it all stand at that level.
  if (given.through.some((through) => !radEq(through.position[axis], onPlane[axis]))) return null;
  const symbol = coordinateSymbols(input.scale)[['x', 'y', 'z'].indexOf(axis)];
  const start = first.origin.position[axis],
    step = first.direction.vec[axis],
    level = onPlane[axis];
  const name = displayName(point.name),
    nameTex = escapeName(point.name);
  const signed = (value: Rad): string => (radSign(value) < 0 ? `(${radToTex(value)})` : radToTex(value));
  const lines = [
    `${vectorTex(first.origin, point)}=t\\,${first.direction.tex}`,
    `${symbol}_{${nameTex}}=${radToTex(start)}+${signed(step)}\\,t=${radToTex(level)}`,
    `t=${quotientValueTex([{ tex: radToTex(radSub(level, start)) }], [radToTex(step)], radToTex(t))}`,
    `${nameTex}${vecToTex(point.position)}`,
  ];
  return {
    refs: first.refs,
    step: {
      id: `derive-${point.id}`,
      title: tr('Точка {{0}}', [name]),
      lines,
      note: tr(
        'У точек {{0}} координата {{2}} равна {{3}}, поэтому уравнение плоскости {{1}} имеет вид {{2}} = {{3}}. Точка {{4}} лежит на {{5}}. Приравниваем её координату {{2}} к {{3}}, находим t и вычисляем остальные координаты по направляющему вектору.',
        [
          given.through.map((through) => displayName(through.name)).join(', '),
          given.name.display,
          symbol,
          radToTex(level),
          name,
          first.words,
        ],
      ),
      cues: [
        { kind: 'line', through: first.origin.position, direction: first.direction.vec, color: 'a', label: first.label },
        { kind: 'point', at: point.position, label: name, color: 'b' },
      ],
    },
  };
}

function buildDerivation(
  point: Pt,
  def: Derived,
  input: SolveInput,
  at: (id: string) => Pt | undefined,
  byId: ReadonlyMap<string, Pt>,
): Built | null {
  if (isBodySurfaceDef(def)) return roundPointCoordinates(point, def, input, at);
  if (def.kind !== 'cross-plane' && def.kind !== 'cross-lines') return simpleDerivation(point, def, input, at, byId);
  const first = firstLine(def, at);
  if (!first) return null;
  const name = displayName(point.name);
  const nameTex = escapeName(point.name);
  const lineCue: Cue = { kind: 'line', through: first.origin.position, direction: first.direction.vec, color: 'b', label: first.label };
  const pointCue: Cue = { kind: 'point', at: point.position, label: name, color: 'b' };

  if (def.kind === 'cross-plane') {
    const given = givenPlane({ refs: def.refs, form: def.form }, byId, undefined, true);
    if (typeof given === 'string') return null;
    const meeting = segmentMeetsPlane(first.origin.position, vAdd(first.origin.position, first.direction.vec), given.plane);
    if (!meeting.ok || !vEq(meeting.point, point.position)) return null;
    const flat = coordinatePlaneMeeting(point, first, given, meeting.t, input);
    if (flat) return flat;
    const cutting = cuttingPlaneStep(given, input.scale, undefined, {
      id: 'cutting-plane',
      title: tr('Плоскость {{0}}', [given.name.display]),
      pointsNote: tr('Плоскость задаём уравнением — по нему находим точку пересечения с прямой.'),
    });
    if (!cutting) return null;
    return {
      refs: [...first.refs, ...cutting.points],
      before: cutting.steps.map((step, index) => ({ ...step, id: `derive-${point.id}-plane${index === 0 ? '-normal' : ''}` })),
      step: {
        id: `derive-${point.id}`,
        title: tr('Точка {{0}}', [name]),
        lines: [...planeMeetingLines(first.origin, first.direction, given.through[0], cutting.normal, meeting, nameTex)],
        note: tr('Точка {{0}} — пересечение {{1}} с плоскостью {{2}}: подставляем точку прямой в уравнение плоскости и находим t.', [
          name,
          first.words,
          given.name.display,
        ]),
        cues: [cutting.step.cues[0], lineCue, pointCue],
      },
    };
  }

  const c = at(def.c);
  const d = at(def.d);
  if (!c || !d) return null;
  const v = vSub(d.position, c.position);
  const relation = relateLines(first.origin.position, first.direction.vec, c.position, v);
  if (relation.kind !== 'intersect' || !vEq(relation.point, point.position)) return null;
  return {
    refs: [...first.refs, c, d],
    step: {
      id: `derive-${point.id}`,
      title: tr('Точка {{0}}', [name]),
      lines: meetingLines(first.origin, first.end, c, d, relation, nameTex, first.direction),
      note:
        tr('Точка {{0}} задана как пересечение {{1}} и прямой {{2}}{{3}}. ', [
          name,
          first.words,
          displayName(c.name),
          displayName(d.name),
        ]) + tr('Общая точка лежит на обеих прямых: исключаем параметр второй прямой, находим t и подставляем его в уравнение первой.'),
      cues: [
        { ...lineCue, color: 'a' },
        { kind: 'line', through: c.position, direction: v, color: 'b', label: `${displayName(c.name)}${displayName(d.name)}` },
        pointCue,
      ],
    },
  };
}

/** The directed fraction measured from either endpoint of an authored line division. */
export function divisionParameterReading(def: Extract<PointDef, { kind: 'midpoint' | 'ratio' | 'on-line' }>, reverse = false) {
  if (def.kind === 'ratio') {
    const m = parseExact(reverse ? def.n : def.m),
      n = parseExact(reverse ? def.m : def.n);
    const t = radDiv(m, radAdd(m, n));
    return (
      t && {
        t,
        parts: [m, n] as const,
        row: `t=${quotientValueTex([{ tex: radToTex(m) }], [`${radToTex(m)}+${radToTex(n)}`], radToTex(t))}`,
      }
    );
  }
  const given = def.kind === 'midpoint' ? parseExact('1/2') : parseExact(def.t);
  const t = reverse ? radSub(RAD_ONE, given) : given;
  const expression = reverse && def.kind === 'on-line' ? `1-${valueInContextTex(given, 'subtrahend')}=` : '';
  return { t, row: `t=${expression}${radToTex(t)}` };
}

/** The coordinate substitution for P = A + t AB, including a wide pair of triples. */
export function affinePointCoordinateRow(point: Pt, a: Pt, b: Pt, t: Rad): string {
  const factor = valueInContextTex(t, 'factor');
  return equalityChainTex([
    escapeName(point.name),
    `${escapeName(a.name)}+${factor}\\,${vectorTex(a, b)}`,
    hangingSumTex(vecToTex(a.position), `${factor}\\,${vecToTex(vSub(b.position, a.position))}`),
    vecToTex(point.position),
  ]);
}

function simpleDerivation(
  point: Pt,
  def: Derived,
  input: SolveInput,
  at: (id: string) => Pt | undefined,
  byId: ReadonlyMap<string, Pt>,
): Built | null {
  const name = escapeName(point.name);
  const coord = (p: Pt) => vecToTex(p.position);
  const text = (p: Pt) => escapeName(p.name);
  let refs: Pt[] = [];
  let lines: string[] = [];
  let position: V3 | null = null;
  let note = '';
  let extraCues: Cue[] = [];
  let before: SolutionStep[] = [];
  if (def.kind === 'midpoint' || def.kind === 'ratio' || def.kind === 'on-line') {
    // Frame references never reach the solver: solverFrameView (D-069).
    if (def.kind === 'on-line' && def.axis !== undefined) return null;
    const a = at(def.a),
      b = at(def.b);
    if (!a || !b) return null;
    refs = [a, b];
    const division = divisionParameterReading(def);
    if (!division) return null;
    const { t } = division;
    if (def.kind === 'ratio') lines.push(division.row);
    position = vAdd(a.position, vScale(vSub(b.position, a.position), t));
    lines.push(
      def.kind === 'midpoint'
        ? equalityChainTex([name, `\\dfrac{${text(a)}+${text(b)}}2`, averageSubstitutionTex([coord(a), coord(b)]), coord(point)])
        : affinePointCoordinateRow(point, a, b, t),
    );
    note =
      def.kind === 'midpoint'
        ? tr('Координаты середины — полусуммы соответствующих координат концов отрезка.')
        : tr(
            'Точка {{0}} отрезка {{1}}{{2}} имеет вид {{1}} + t({{2}} − {{1}}). При делении отрезка в отношении m : n параметр t равен m/(m+n), считая от первого конца.',
            [displayName(point.name), displayName(a.name), displayName(b.name)],
          );
    extraCues = [{ kind: 'segment', from: a.position, to: b.position, color: 'aux' }];
  } else if (def.kind === 'face-center' || def.kind === 'polyhedron-center') {
    refs = def.refs.map(at).filter((p): p is Pt => !!p);
    if (refs.length !== def.refs.length || !refs.length) return null;
    position = vCentroid(refs.map((p) => p.position));
    // A face is named by the traversal the whole platform names it by, not by the order the hull happened to list its corners.
    // A face the task itself names is written in the order the task gives.
    const named =
      namedPlane(
        refs.map((p) => p.position),
        input.planeNames,
      ) ?? (input.scene ? faceRefsForDisplay(input.scene, def.refs) : def.refs).map(at).filter((p): p is Pt => !!p);
    const names = named.map((p) => displayName(p.name)).join('');
    // A centre of symmetry is the midpoint of any segment between opposite vertices: the diagonal of a parallelogram face or of the figure.
    const opposite =
      def.kind === 'face-center' && def.definition === 'parallelogram-diagonals'
        ? ([refs[0], refs[2]] as const)
        : def.kind === 'polyhedron-center' && def.definition === 'center-of-symmetry'
          ? (refs
              .slice(1)
              .map((other) => [refs[0], other] as const)
              .find(([first, second]) => vEq(vScaleRat(vAdd(first.position, second.position), rat(1n, 2n)), position!)) ?? null)
          : null;
    if (opposite) {
      const [first, second] = opposite;
      lines = [
        equalityChainTex([
          name,
          `\\dfrac{${text(first)}+${text(second)}}2`,
          averageSubstitutionTex([coord(first), coord(second)]),
          coord(point),
        ]),
      ];
      const diagonal = `${displayName(first.name)}${displayName(second.name)}`;
      note =
        def.kind === 'face-center'
          ? tr(
              '{{0}} — центр грани {{1}}, точка пересечения диагоналей параллелограмма. Она делит диагональ {{2}} пополам, поэтому её координаты — полусуммы координат вершин {{3}} и {{4}}.',
              [displayName(point.name), names, diagonal, displayName(first.name), displayName(second.name)],
            )
          : tr(
              '{{0}} — центр симметрии многогранника: середина диагонали {{1}}. Её координаты — полусуммы координат вершин {{2}} и {{3}}.',
              [displayName(point.name), diagonal, displayName(first.name), displayName(second.name)],
            );
    } else if (def.kind === 'face-center' && def.definition === 'triangle-medians') {
      lines = [equalityChainTex([name, `\\dfrac{${refs.map(text).join('+')}}3`, averageSubstitutionTex(refs.map(coord)), coord(point)])];
      note = tr(
        '{{0}} — центр треугольника {{1}}, точка пересечения его медиан. Медианы делятся ею в отношении 2 : 1, считая от вершины, поэтому её координаты — среднее координат трёх вершин.',
        [displayName(point.name), names],
      );
    } else {
      lines = [
        `${name}=\\dfrac{1}{${refs.length}}\\sum_{j=1}^{${refs.length}}(${coordinateSymbols(input.scale)
          .map((symbol) => `${symbol}_j`)
          .join(';')})`,
        ...(['x', 'y', 'z'] as const).map((axis, index) => {
          const groups: { value: Rad; count: number }[] = [];
          for (const ref of refs) {
            const value = ref.position[axis];
            const group = groups.find((group) => radEq(group.value, value));
            if (group) group.count += 1;
            else groups.push({ value, count: 1 });
          }
          const sum = groups.map((group) => ({
            tex:
              group.count === 1 ? radToTex(radAbs(group.value)) : `${group.count}\\cdot${valueInContextTex(radAbs(group.value), 'factor')}`,
            negative: radSign(group.value) < 0,
          }));
          return `${coordinateSymbols(input.scale)[index]}_{${name}}=${quotientSubstitutionTex(sum, [String(refs.length)])}=${radToTex(point.position[axis])}`;
        }),
        `${name}=${coord(point)}`,
      ];
      note =
        def.kind === 'polyhedron-center'
          ? tr(
              '{{0}} — центр правильного тетраэдра {{1}}, точка пересечения его высот. Её координаты — среднее координат четырёх вершин.',
              [displayName(point.name), names],
            )
          : tr(
              '{{0}} — центр правильного многоугольника {{1}}: поворот вокруг него на 360°/n переводит многоугольник в себя, переставляя вершины, и потому не сдвигает их среднее арифметическое. В плоскости многоугольника неподвижен только центр, поэтому его координаты — средние координат вершин.',
              [displayName(point.name), names],
            );
    }
  } else if (def.kind === 'face-circumcenter' || def.kind === 'face-incenter' || def.kind === 'face-common-circle-center') {
    refs = def.refs.map(at).filter((p): p is Pt => !!p);
    if (refs.length !== def.refs.length || refs.length < 3) return null;
    const [a, b, c] = refs;
    if (def.kind === 'face-incenter' && refs.length === 3) {
      const wa = radSqrt(vLenSq(vSub(c.position, b.position))),
        wb = radSqrt(vLenSq(vSub(a.position, c.position))),
        wc = radSqrt(vLenSq(vSub(b.position, a.position)));
      if (!wa || !wb || !wc) return null;
      const total = radAdd(radAdd(wa, wb), wc),
        inverse = radDiv(RAD_ONE, total);
      if (!inverse) return null;
      position = vScale(vAdd(vScale(a.position, wa), vAdd(vScale(b.position, wb), vScale(c.position, wc))), inverse);
      lines = [
        `p=|${text(b)}${text(c)}|=${radToTex(wa)},\\quad q=|${text(c)}${text(a)}|=${radToTex(wb)},\\quad r=|${text(a)}${text(b)}|=${radToTex(wc)}`,
        `${name}=\\dfrac{p${text(a)}+q${text(b)}+r${text(c)}}{p+q+r}=${quotientSubstitutionTex([{ tex: `${valueInContextTex(wa, 'factor')}\\,${coord(a)}+${valueInContextTex(wb, 'factor')}\\,${coord(b)}+${valueInContextTex(wc, 'factor')}\\,${coord(c)}` }], [radToTex(total)])}=${coord(point)}`,
      ];
      note = tr(
        'Центр вписанной окружности — пересечение биссектрис. Его барицентрические веса равны длинам противоположных сторон треугольника.',
      );
    } else if (def.kind === 'face-incenter') {
      const previous = refs.at(-1)!;
      const ab = vSub(b.position, a.position),
        ap = vSub(previous.position, a.position),
        ba = vSub(a.position, b.position),
        bc = vSub(c.position, b.position);
      const lab = radSqrt(vLenSq(ab)),
        lap = radSqrt(vLenSq(ap)),
        lbc = radSqrt(vLenSq(bc));
      if (!lab || !lap || !lbc) return null;
      const u = vAdd(vScale(ab, lap), vScale(ap, lab)),
        v = vAdd(vScale(ba, lbc), vScale(bc, lab));
      const cross = vCross(u, v),
        numerator = vDot(vCross(vSub(b.position, a.position), v), cross),
        denominator = vLenSq(cross);
      const t = radDiv(numerator, denominator);
      if (!t) return null;
      position = vAdd(a.position, vScale(u, t));
      lines = [
        `\\vec u=|${text(a)}${text(previous)}|${vectorTex(a, b)}+|${text(a)}${text(b)}|${vectorTex(a, previous)}=${vecToTex(u)}`,
        `\\vec v=|${text(b)}${text(c)}|${vectorTex(b, a)}+|${text(b)}${text(a)}|${vectorTex(b, c)}=${vecToTex(v)}`,
        `${name}=${text(a)}+t\\vec u=${text(b)}+s\\vec v`,
        `t=\\dfrac{(\\overrightarrow{${text(a)}${text(b)}}\\times\\vec v)\\cdot(\\vec u\\times\\vec v)}{|\\vec u\\times\\vec v|^2}=${quotientValueTex([{ tex: radToTex(numerator) }], [radToTex(denominator)], radToTex(t))}`,
        `${name}=${text(a)}+${valueInContextTex(t, 'factor')}\\vec u=${coord(point)}`,
      ];
      note = tr(
        'Направление внутренней биссектрисы — сумма единичных векторов сторон; умножение на произведение их длин убирает знаменатели. Находим пересечение двух таких биссектрис.',
      );
    } else {
      const u = vSub(b.position, a.position),
        v = vSub(c.position, a.position),
        n = vCross(u, v);
      const u2 = vLenSq(u),
        v2 = vLenSq(v),
        n2 = vLenSq(n);
      const inverse = radDiv(RAD_ONE, radMul(radFromInt(2), n2));
      if (!inverse) return null;
      const w = vScale(vAdd(vScale(vCross(n, u), v2), vScale(vCross(v, n), u2)), inverse);
      position = vAdd(a.position, w);
      lines = [
        `\\vec u=${vectorTex(a, b)}=${vecToTex(u)},\\quad\\vec v=${vectorTex(a, c)}=${vecToTex(v)}`,
        `\\vec n=\\vec u\\times\\vec v=${vecToTex(n)}`,
        `2\\vec w\\cdot\\vec u=|\\vec u|^2,\\quad2\\vec w\\cdot\\vec v=|\\vec v|^2,\\quad\\vec w\\cdot\\vec n=0`,
        `\\vec w=\\dfrac{|\\vec v|^2(\\vec n\\times\\vec u)+|\\vec u|^2(\\vec v\\times\\vec n)}{2|\\vec n|^2}=${vecToTex(w)}`,
        `${name}=${text(a)}+\\vec w=${coord(point)}`,
      ];
      note = tr(
        'Равенства расстояний до трёх вершин дают два линейных уравнения для вектора от первой вершины к центру. Третье уравнение удерживает центр в плоскости грани; решаем эту систему.',
      );
    }
  } else if (def.kind === 'on-face') {
    refs = def.refs.map(at).filter((p): p is Pt => !!p);
    if (refs.length !== def.refs.length || refs.length < 3) return null;
    const [a, b] = refs,
      d = refs.at(-1)!;
    const u = parseExact(def.u),
      v = parseExact(def.v);
    position = vAdd(a.position, vAdd(vScale(vSub(b.position, a.position), u), vScale(vSub(d.position, a.position), v)));
    lines = [
      `${name}=${text(a)}+${valueInContextTex(u, 'factor')}\\,${vectorTex(a, b)}+${valueInContextTex(v, 'factor')}\\,${vectorTex(a, d)}=${coord(point)}`,
    ];
    note = tr('Положение на грани задано долями двух направлений из её первой вершины: складываем соответствующие векторы.');
  } else if (def.kind === 'reflect-point') {
    const p = at(def.point),
      center = at(def.center);
    if (!p || !center) return null;
    refs = [p, center];
    position = vSub(vScaleRat(center.position, rat(2n)), p.position);
    lines = [`${name}=2${text(center)}-${text(p)}=2${coord(center)}-${coord(p)}=${coord(point)}`];
    note = tr('Центр симметрии — середина отрезка между исходной точкой и её образом.');
  } else if (def.kind === 'foot-line') {
    // Frame references never reach the solver: solverFrameView (D-069).
    if (def.axis !== undefined) return null;
    const p = at(def.point),
      a = at(def.a),
      b = at(def.b);
    if (!p || !a || !b) return null;
    refs = [p, a, b];
    const direction = vSub(b.position, a.position);
    const numerator = vDot(vSub(p.position, a.position), direction),
      denominator = vLenSq(direction);
    const t = radDiv(numerator, denominator);
    if (!t) return null;
    position = vAdd(a.position, vScale(direction, t));
    lines = [
      `${name}=${text(a)}+t\\,${vectorTex(a, b)},\\quad\\overrightarrow{${name}${text(p)}}\\cdot${vectorTex(a, b)}=0`,
      `t=\\dfrac{${vectorTex(a, p)}\\cdot${vectorTex(a, b)}}{|${vectorTex(a, b)}|^2}=${quotientValueTex([{ tex: radToTex(numerator) }], [radToTex(denominator)], radToTex(t))}`,
      `${name}=${coord(a)}+${valueInContextTex(t, 'factor')}\\,${vecToTex(direction)}=${coord(point)}`,
    ];
    note = tr(
      'Основание перпендикуляра лежит на прямой. Условие перпендикулярности даёт нулевое скалярное произведение и определяет параметр t.',
    );
    extraCues = [{ kind: 'segment', from: p.position, to: point.position, color: 'b' }];
  } else if (def.kind === 'foot-plane' || def.kind === 'reflect-plane') {
    const p = at(def.point);
    if (!p) return null;
    // Frame references never reach the solver: solverFrameView (D-069).
    if (isCoordinatePlaneForm(def.form)) return null;
    const given = givenPlane({ refs: def.refs, form: def.form }, byId);
    if (typeof given === 'string') return null;
    const cutting = cuttingPlaneStep(given, input.scale, undefined, {
      id: 'cutting-plane',
      title: tr('Плоскость {{0}}', [given.name.display]),
      pointsNote: tr('Плоскость задаём уравнением — по нему находим основание перпендикуляра.'),
    });
    if (!cutting) return null;
    refs = [p, ...cutting.points];
    const n = cutting.normal,
      origin = given.through[0];
    const numerator = vDot(n, vSub(p.position, origin.position)),
      denominator = vLenSq(n);
    const t = radDiv(numerator, denominator);
    if (!t) return null;
    const foot = vSub(p.position, vScale(n, t));
    position = def.kind === 'foot-plane' ? foot : vSub(vScaleRat(foot, rat(2n)), p.position);
    before = cutting.steps.map((step, index) => ({ ...step, id: `derive-${point.id}-plane${index === 0 ? '-normal' : ''}` }));
    lines = [
      `t=\\dfrac{\\vec n\\cdot${vectorTex(origin, p)}}{|\\vec n|^2}=${quotientValueTex([{ tex: radToTex(numerator) }], [radToTex(denominator)], radToTex(t))}`,
      `${name}=${text(p)}-${def.kind === 'reflect-plane' ? '2t' : 't'}\\vec n=${coord(point)}`,
    ];
    note =
      def.kind === 'reflect-plane'
        ? tr(
            'Перпендикуляр к плоскости направлен вдоль её нормали. Подставляем точку на этой прямой в уравнение плоскости; при отражении проходим за основание перпендикуляра на такое же расстояние.',
          )
        : tr(
            'Перпендикуляр к плоскости направлен вдоль её нормали. Подставляем выражение для основания перпендикуляра в уравнение плоскости и находим параметр t.',
          );
    extraCues = [cutting.step.cues[0]];
  } else if (def.kind === 'normal-offset') {
    const p = at(def.point),
      toward = at(def.toward);
    if (!p || !toward) return null;
    const given = givenPlane({ refs: def.refs, form: def.form }, byId);
    if (typeof given === 'string') return null;
    const cutting = cuttingPlaneStep(given, input.scale, undefined, {
      id: 'cutting-plane',
      title: tr('Плоскость {{0}}', [given.name.display]),
      pointsNote: tr('Плоскость задаём уравнением — её нормаль задаёт направление перпендикуляра.'),
    });
    if (!cutting) return null;
    const n = cutting.normal,
      origin = given.through[0];
    let heightSq: Rad;
    const heightLines: string[] = [];
    let heightRefs: Pt[] = [];
    if (def.length.kind === 'expr') {
      const height = parseExact(def.length.value);
      heightSq = radMul(height, height);
      heightLines.push(`h=${radToTex(height)},\\quad h^2=${radToTex(heightSq)}`);
    } else {
      const from = at(def.length.from),
        to = at(def.length.to);
      if (!from || !to) return null;
      heightRefs = [from, to];
      heightSq = vLenSq(vSub(to.position, from.position));
      heightLines.push(`h=|${vectorTex(from, to)}|,\\quad h^2=${radToTex(heightSq)}`);
    }
    const normalSq = vLenSq(n);
    const ratio = radDiv(heightSq, normalSq);
    const k = ratio && radSqrt(ratio);
    if (!k) return null;
    const side = radSign(vDot(vSub(toward.position, origin.position), n));
    if (side === 0) return null;
    const sign = def.opposite === true ? -side : side;
    position = vAdd(p.position, vScale(n, sign > 0 ? k : radMul(k, radFromInt(-1))));
    refs = [p, toward, ...heightRefs, ...cutting.points];
    before = cutting.steps.map((step, index) => ({ ...step, id: `derive-${point.id}-plane${index === 0 ? '-normal' : ''}` }));
    lines = [
      ...heightLines,
      `k=\\dfrac{h}{|\\vec n|}=\\sqrt{\\dfrac{h^2}{|\\vec n|^2}}=\\sqrt{\\dfrac{${radToTex(heightSq)}}{${radToTex(normalSq)}}}=${radToTex(k)}`,
      `\\vec n\\cdot${vectorTex(origin, toward)}=${radToTex(vDot(vSub(toward.position, origin.position), n))}${side > 0 ? '>0' : '<0'}`,
      `${name}=${text(p)}${sign > 0 ? '+' : '-'}k\\vec n=${coord(point)}`,
    ];
    note = tr(
      'Перпендикуляр к плоскости направлен вдоль её нормали, а его длина равна h. Знак скалярного произведения нормали и вектора к заданной точке показывает, с какой стороны от плоскости она лежит; по эту сторону (или по другую, если этого требует условие) откладываем вектор k·n, где k = h/|n|.',
    );
    extraCues = [cutting.step.cues[0]];
  }
  if (!position || !vEq(position, point.position)) return null;
  return {
    refs,
    before,
    step: {
      id: `derive-${point.id}`,
      title: tr('Точка {{0}}', [displayName(point.name)]),
      lines,
      note,
      cues: [
        ...refs.map((p) => ({ kind: 'point' as const, at: p.position, label: displayName(p.name), color: 'aux' as const })),
        ...extraCues,
        { kind: 'point', at: point.position, label: displayName(point.name), color: 'b' },
      ],
    },
  };
}

/** The frame and independent coordinates precede dependent definitions in dependency order. */

/**
 * `A+B` of two coordinate triples. When it is wider than the explanation column the second
 * summand hangs under the first, inside the `aligned` block that `equalityChainTex` makes
 * of the surrounding chain.
 */
function hangingSumTex(first: string, second: string): string {
  return approximateWidth(`${first}+${second}`) > CHAIN_GLYPHS ? `${first}\\\\&{}+${second}` : `${first}+${second}`;
}

/** The substituted mean of coordinate triples: their sum over the count, the sum hanging when it is wide. */
function averageSubstitutionTex(parts: string[]): string {
  const sum = parts.join('+');
  if (approximateWidth(sum) <= CHAIN_GLYPHS) return quotientSubstitutionTex([{ tex: sum }], [String(parts.length)]);
  return `\\bigl(${parts.join('\\\\&{}+')}\\bigr):${parts.length}`;
}

type CoordinateAxis = keyof V3;

/** Two independent divisions along the same coordinate direction use one common explanation. */
function groupParallelDivisions(
  derivations: SolutionStep[],
  readings: ReadonlyMap<string, { axis: CoordinateAxis; name: string; lines: string[] }>,
): SolutionStep[] {
  const groups: SolutionStep[] = [];
  const aliases = new Map<string, string>();
  for (let index = 0; index < derivations.length; index++) {
    const step = derivations[index];
    const first = readings.get(step.id);
    const next = derivations[index + 1];
    const second = next && readings.get(next.id);
    if (!first || !second || first.axis !== second.axis) {
      groups.push(step);
      continue;
    }
    aliases.set(next.id, step.id);
    groups.push({
      ...step,
      title: tr('Координаты точек {{0}}', [`${first.name}, ${second.name}`]),
      lines: [...first.lines, ...second.lines],
      note: tr(
        'Вдоль каждого из этих отрезков меняется только координата {{0}}. Для отношения m : n берём долю t = m/(m+n) от первого конца. К его координате прибавляем эту долю разности координат концов.',
        [first.axis],
      ),
      cues: [...step.cues, ...next.cues],
    });
    index++;
  }
  return groups.map((step) => {
    if (!step.dependsOn?.some((id) => aliases.has(id))) return step;
    return { ...step, dependsOn: [...new Set(step.dependsOn.map((id) => aliases.get(id) ?? id))] };
  });
}

export function coordinateSteps(input: SolveInput, points: readonly Pt[], knownCoordinates?: ReadonlySet<string>): SolutionStep[] {
  const scene = input.scene;
  const sceneById = new Map((scene?.points ?? []).map((point) => [point.id, point]));
  if (!scene) return coordinateListSteps(points, input.scale);

  const byId = new Map<string, Pt>();
  for (const point of [...(input.allPoints ?? []), ...points]) byId.set(point.id, point);
  const at = (id: string) => byId.get(id);

  const given: Pt[] = [];
  const derivations: SolutionStep[] = [];
  const parallelDivisions = new Map<string, { axis: CoordinateAxis; name: string; lines: string[] }>();
  const introducedBefore = new Set<string>();
  const settled = new Set<string>();
  const visiting = new Set<string>();
  const visit = (point: Pt): void => {
    if (settled.has(point.id)) return;
    const def = visiting.has(point.id) ? null : derivedDefinition(sceneById.get(point.id));
    const built = def ? buildDerivation(point, def, input, at, byId) : null;
    if (!built) {
      settled.add(point.id);
      given.push(point);
      return;
    }
    visiting.add(point.id);
    for (const ref of built.refs) visit(ref);
    visiting.delete(point.id);
    settled.add(point.id);
    const prerequisites = built.refs.flatMap((ref) => derivations.filter((step) => step.id === `derive-${ref.id}`).map((step) => step.id));
    if (def?.kind === 'ratio' && !prerequisites.length && !built.before?.length) {
      const [a, b] = built.refs;
      const delta = vSub(b.position, a.position);
      const axes = (['x', 'y', 'z'] as const).filter((axis) => !radIsZero(delta[axis]));
      const division = divisionParameterReading(def);
      if (axes.length === 1 && division) {
        const [axis] = axes;
        const symbol = escapeName(point.name);
        const term = `${valueInContextTex(division.t, 'factor')}\\cdot ${valueInContextTex(delta[axis], 'factor')}`;
        const sum = radIsZero(a.position[axis]) ? term : `${radToTex(a.position[axis])}+${term}`;
        const scalar = `${axis}_{${symbol}}=${sum}=${radToTex(point.position[axis])}`;
        const coordinates = `${symbol}=${vecToTex(point.position)}`;
        const combined = `${scalar},\\quad ${coordinates}`;
        parallelDivisions.set(built.step.id, {
          axis,
          name: displayName(point.name),
          lines: [
            division.row.replace(/^t/, `t_{${symbol}}`),
            ...(approximateWidth(combined) <= CHAIN_GLYPHS ? [combined] : [scalar, coordinates]),
          ],
        });
      }
    }
    for (const step of built.before ?? []) {
      if (introducedBefore.has(step.id)) continue;
      introducedBefore.add(step.id);
      derivations.push({
        ...step,
        ...(prerequisites.length ? { dependsOn: [...new Set([...(step.dependsOn ?? []), ...prerequisites])] } : {}),
      });
    }
    derivations.push({
      ...built.step,
      ...(prerequisites.length ? { dependsOn: [...new Set([...(built.step.dependsOn ?? []), ...prerequisites])] } : {}),
    });
  };
  for (const point of points) visit(point);
  const frame = templateCoordinateSteps(input, given);
  const remaining = given.filter((point) => !frame.derivedIds.has(point.id) && !knownCoordinates?.has(point.id));
  return [...frame.steps, ...coordinateListSteps(remaining, input.scale), ...groupParallelDivisions(derivations, parallelDivisions)];
}
