import { tr } from '../i18n/messages';
import { footOnPlane, planeFromPoints } from '../geometry/section';
import { displayName, exactValue, preferredAngle, radToTex, rootValue, valueInContextTex } from '../math/format';
import {
  type Rad,
  radAbs,
  radDiv,
  radEq,
  radFromInt,
  radIsZero,
  radMul,
  radMulRat,
  radSign,
  radSqrt,
  radSub,
  radSquare as square,
} from '../math/rad';
import { rat } from '../math/rational';
import { vAdd, vDot, vEq, vSub } from '../math/vec3';
import { angleFromValue, tangentLines, tangentNote, divideRoots, productSubstitutionTex, ratioSubstitutionTex } from './helpers';
import { SchoolProof } from './schoolProof';
import { SchoolProofError } from './schoolProofError';
import { otherMethodsTail } from './methodSupport';
import { type Cue, type Pt, type SolutionStep } from './types';
import {
  planeOf,
  planeCue,
  texPlane,
  polygonPlain,
  polygonCue,
  texPointName,
  combineSteps,
  segmentCue,
  segmentTitle,
  texPoint,
  texSegment,
} from './schoolText';
import { certifyPerpendicular, projection } from './schoolProjection';
import { type Argument, type Ctx, type RouteSpec, Candidates, runPlan, tryOnFork } from './schoolChoose';
import { printedShape } from './schoolFinish';
import { type Area, triangleArea } from './schoolArea';

/**
 * The volume method: a volume found independently of the distance it serves, then `d = 3V/S`. Every argument that
 * finds a distance, an angle of a line with a plane or the distance between skew lines through a volume lives here.
 */

const ZERO = radFromInt(0);
/**
 * `supportingHeightSq` is the height the volume was actually measured with, when it was
 * measured from a base of its own: the quantity D-091 requires to have been obtained
 * independently of the one being asked for. A caller that divides this volume by a base
 * area to recover a height compares the two, because in a figure symmetric enough — a
 * regular tetrahedron — «another base» is the same measurement under another name.
 */
export interface Volume {
  sq: Rad;
  steps: SolutionStep[];
  cues: Cue[];
  supportingHeightSq?: Rad;
  /** The other bases the volume was measured from, each with the fork of the proof it was built on (`volumeDistance` may prefer one). */
  others?: Volume[];
  fork?: SchoolProof;
}

/**
 * The volume of a tetrahedron on four pairwise non-adjacent vertices of a box (`B₁ACD₁`): the box
 * less the four corner tetrahedra the other vertices cut off, each a sixth of it — `V = V₀/3`.
 * It rests on the edges of the box and on nothing the tetrahedron's own heights say, so a
 * distance divided out of it is independent of that distance (D-091).
 */
export function inscribedTetrahedronVolume(proof: SchoolProof, tetra: Pt[]): Volume | null {
  if (!['cube', 'box'].includes(proof.templateId) || tetra.length !== 4 || !tetra.every((p) => proof.isNative(p))) return null;
  const v = proof.vertices as Pt[],
    index = tetra.map((p) => v.findIndex((q) => q.id === p.id));
  const adjacent = (i: number, j: number): boolean => (i < 4 === j < 4 ? ((i - j + 4) % 4) % 2 === 1 : i % 4 === j % 4);
  if (new Set(index).size !== 4 || index.some((i) => index.some((j) => i !== j && adjacent(i, j)))) return null;
  const ab = proof.length(v[0], v[1]),
    ad = proof.length(v[0], v[3]),
    aa = proof.length(v[0], v[4]);
  const wholeSq = radMul(radMul(ab.sq, ad.sq), aa.sq),
    sq = radDiv(wholeSq, radFromInt(9));
  if (!sq) return null;
  const whole = radSqrt(wholeSq);
  if (!whole) return null;
  const corners = v
    .map((w, i) => ({ w, i }))
    .filter(({ i }) => !index.includes(i))
    .map(({ w, i }) => [w, ...v.filter((_, j) => j !== i && adjacent(i, j))]);
  const answer = radDiv(whole, radFromInt(3))!;
  if (!radEq(square(answer), sq) || !corners.every((corner) => corner.length === 4)) return null;
  const tex = (points: Pt[]) => points.map(texPoint).join('');
  const box = proof.step(
    tr('Объём прямоугольного параллелепипеда'),
    [
      `V_0=${texSegment(v[0], v[1])}\\cdot ${texSegment(v[0], v[3])}\\cdot ${texSegment(v[0], v[4])}=${valueInContextTex(rootValue(ab.sq), 'factor')}\\cdot ${valueInContextTex(rootValue(ad.sq), 'factor')}\\cdot ${valueInContextTex(rootValue(aa.sq), 'factor')}=${radToTex(whole)}`,
    ],
    tr('Обозначим объём параллелепипеда V₀. Он равен произведению трёх рёбер, выходящих из одной вершины.'),
    [polygonCue(v.slice(0, 4), 'a'), segmentCue(v[0], v[4])],
  );
  const cut = proof.step(
    tr('Четыре угловых тетраэдра'),
    corners.map(
      (corner) =>
        `V_{${tex(corner)}}=\\dfrac13\\cdot\\dfrac12\\,${texSegment(corner[0], corner[1])}\\cdot ${texSegment(corner[0], corner[2])}\\cdot ${texSegment(corner[0], corner[3])}=\\dfrac16\\,V_0`,
    ),
    tr(
      'Каждая вершина вне тетраэдра отсекает от параллелепипеда угол: три ребра при ней попарно перпендикулярны, основание пирамиды — половина грани, а высота — третье ребро. Объём такой пирамиды — шестая часть произведения трёх рёбер, то есть объёма параллелепипеда.',
    ),
    corners.map((corner) => polygonCue(corner, 'aux')),
    { dependsOn: [box.id] },
  );
  const cues: Cue[] = [polygonCue(tetra, 'result')];
  const step = proof.step(
    tr('Объём тетраэдра {{0}}', [polygonPlain(proof, tetra)]),
    [
      `V=V_0-4\\cdot\\dfrac{V_0}{6}=\\dfrac{V_0}{3}`,
      `V=\\dfrac13\\cdot ${valueInContextTex(exactValue(whole), 'factor')}=${radToTex(answer)}`,
    ],
    tr('Тетраэдр — то, что остаётся от параллелепипеда после отсечения четырёх угловых тетраэдров.'),
    cues,
    { dependsOn: [cut.id] },
  );
  return { sq, steps: combineSteps(ab.steps, ad.steps, aa.steps, [box, cut, step]), cues };
}

/** The step that reads the height to `base` out of the volume of the tetrahedron `point`+`base`: `d = 3V/S`. */
export function heightFromVolume(
  proof: SchoolProof,
  point: Pt,
  base: Pt[],
  v: Volume,
  area: Area,
  squared: Rad,
): { step: SolutionStep; cues: Cue[] } {
  const foot = footOnPlane(point.position, planeOf(base));
  const cues: Cue[] = [
    planeCue(proof, base),
    ...(foot ? [{ kind: 'segment' as const, from: point.position, to: foot, color: 'result' as const, label: 'd' }] : []),
  ];
  const step = proof.step(
    tr('Тот же объём с основанием {{0}}', [polygonPlain(proof, base)]),
    [
      `V=\\dfrac13 S_{${texPlane(proof, base)}}\\,d,\\qquad d=\\dfrac{3V}{S_{${texPlane(proof, base)}}}`,
      `d=${ratioSubstitutionTex([radFromInt(3), rootValue(v.sq)], rootValue(area.sq))}=${rootValue(squared).tex}`,
    ],
    tr(
      'Объём одного и того же тетраэдра не зависит от выбора основания. Теперь берём основание в заданной плоскости и выражаем искомую высоту.',
    ),
    cues,
  );
  return { step, cues };
}

/** The distance from `point` to the plane `base` by volumes (`d = 3V/S`), with the steps that prove it. */
export interface VolumeDistance {
  steps: SolutionStep[];
  squared: Rad;
  cues: Cue[];
  /** The foot of the perpendicular when the figure gave it outright, so the closing step names it instead of introducing another letter. */
  foot?: Pt;
}

/** Where the volume of the tetrahedron `point` + `base` comes from: the part of the volume method that depends on the figure. */
export interface VolumeSource {
  /**
   * The volume measured from each base of its own, the one preferred first, each carrying the fork of the proof it
   * was built on (`Volume.fork`). It throws the refusal when no base gives one.
   */
  volumes(proof: SchoolProof): Volume[];
  /** The squared distance, where the figure knows it independently of the volumes: the method then checks that the volume leads back to it. */
  expected?: Rad;
}

/**
 * The general figure: the volume of the tetrahedron `point` + `base`, from the base with the fewest steps as built (already
 * the proof's own, `volume`), the other bases after it in the order they were tried.
 */
const figureVolumes = (point: Pt, base: Pt[]): VolumeSource => ({
  volumes: (proof) => {
    const found = volume(proof, [point, ...base], base);
    return [found, ...(found.others ?? [])];
  },
});

/** The perpendicular counts as given by the figure when the geometric argument states it in at most this many steps. */
const IMMEDIATE_PERPENDICULAR_STEPS = 3;

/**
 * The distance from `point` to the plane `base` when the figure states the perpendicular outright (the lateral edge of a
 * prism, a point of it, the height of a pyramid): the geometric method's own steps for it, and no volume at all. The volume
 * method keeps its name for the figures where the height must be found, and says here what it would otherwise only restate.
 */
function immediatePerpendicular(proof: SchoolProof, point: Pt, base: Pt[]): VolumeDistance | null {
  return tryOnFork(proof, (fork) => {
    let found: ReturnType<typeof projection>;
    try {
      found = projection(fork, point, base);
    } catch (error) {
      if (error instanceof SchoolProofError) return null;
      throw error;
    }
    if (radIsZero(found.height.sq) || printedShape(fork, found.steps).steps > IMMEDIATE_PERPENDICULAR_STEPS) return null;
    return {
      steps: found.steps,
      squared: found.height.sq,
      cues: [planeCue(fork, base), segmentCue(point, found.point, 'result')],
      foot: found.point,
    };
  });
}

/**
 * `purpose` only words what the distance is for: the distance itself, or the sine of an angle
 * (`angleByVolume`). The refusals are the volume method's own either way (D-069, D-091), and
 * the figure only supplies the volumes (`VolumeSource`): the general figure here, the tetrahedron
 * on six edges in `sixEdgeTetrahedron.ts`.
 */
export function volumeDistance(
  proof: SchoolProof,
  point: Pt,
  base: Pt[],
  purpose: 'distance' | 'angle',
  figure?: VolumeSource,
): VolumeDistance {
  // A perpendicular the figure gives at once is the distance: a volume found to be divided back into it would prove nothing.
  const immediate = figure ? null : immediatePerpendicular(proof, point, base);
  if (immediate) return immediate;
  const source = figure ?? figureVolumes(point, base);
  const volumes = source.volumes(proof),
    v = volumes[0];
  // A point of the plane makes the tetrahedron flat: V = 0, so d = 3V/S = 0 and the area of the base is not needed.
  if (radIsZero(v.sq)) {
    const flat = proof.step(
      tr('Точка {{0}} лежит в плоскости {{1}}', [displayName(point.name), polygonPlain(proof, base)]),
      [`V_{${[point, ...base].map(texPoint).join('')}}=0,\\qquad d=\\dfrac{3V}{S_{${texPlane(proof, base)}}}=0`],
      tr(
        'Объём равен нулю, а площадь S треугольника {{0}} не равна нулю: его вершины не лежат на одной прямой. Поэтому расстояние d = 3V / S равно 0.',
        [polygonPlain(proof, base)],
      ),
      [planeCue(proof, base), { kind: 'point', at: point.position, label: displayName(point.name), color: 'result' }],
    );
    return { steps: combineSteps(v.steps, [flat]), squared: ZERO, cues: flat.cues };
  }
  // The area is measured on a copy: which volume is printed is not known yet, and the area is derived on the proof that holds it.
  const squared = radDiv(radMul(radFromInt(9), v.sq), triangleArea(proof.fork(), base).sq);
  if (!squared) throw new SchoolProofError(tr('Площадь основания равна нулю или деление не представимо точно.'));
  /*
   * The volume has to be independent of the height it is then divided back into (D-091).
   * Choosing another base of the tetrahedron is what usually makes it so — but in a
   * regular tetrahedron every face is at the same distance from the opposite vertex, so
   * «another base» measures the very thing being asked for: the answer appears three
   * steps early, and the volume, having been built out of it, adds nothing to the proof.
   * The method says so by name instead of printing the same number by a longer route.
   * A zero distance is excluded: the point is in the plane, both heights are zero
   * because the figure is flat there, and showing that is the whole of what the
   * method has to say — it is not an answer restated.
   * The first base is taken as it is when it did not measure its volume from a height of its own
   * (`inscribedTetrahedronVolume`); the others must have.
   */
  const independent = volumes.find((candidate) =>
    candidate.supportingHeightSq === undefined ? candidate === v : radIsZero(squared) || !radEq(candidate.supportingHeightSq, squared),
  );
  if (!independent)
    throw new SchoolProofError(
      purpose === 'angle'
        ? tr(
            'Высота, на которой держится объём, равна расстоянию от точки до плоскости, которое метод должен найти: синус угла стоял бы в решении раньше, чем метод его выводит, и независимости, ради которой берут другое основание, здесь нет. ',
          ) + otherMethodsTail('angle-line-plane', 'volume')
        : tr(
            'Высота, на которой держится объём, равна искомому расстоянию: ответ стоял бы в решении раньше, чем метод его выводит, и независимости, ради которой берут другое основание, здесь нет. Выберите геометрический метод.',
          ),
    );
  if (source.expected && !radEq(squared, source.expected))
    throw new SchoolProofError(tr('Высота тетраэдра не подтвердилась в точной модели.'));
  // The volume of the base chosen stands on its own fork; what another one wrote is not in this argument.
  if (independent.fork) proof.adopt(independent.fork);
  const area = triangleArea(proof, base);
  const { step, cues } = heightFromVolume(proof, point, base, independent, area, squared);
  const names = [point, ...base].map((p) => displayName(p.name)).join('');
  const strategy = proof.step(
    tr('Идея метода объёмов'),
    [`V=V_{${[point, ...base].map(texPoint).join('')}},\\qquad d=\\dfrac{3V}{S_{${texPlane(proof, base)}}}`],
    purpose === 'angle'
      ? tr(
          'Сначала найдём объём тетраэдра {{0}}, используя другое основание и известную высоту. Затем возьмём основание {{1}} в заданной плоскости: высота к нему — расстояние d от точки {{2}} до этой плоскости.',
          [names, polygonPlain(proof, base), displayName(point.name)],
        )
      : tr(
          'Сначала найдём объём тетраэдра {{0}}, используя другое основание и известную высоту. Затем возьмём основание {{1}} в заданной плоскости: высота к нему равна искомому расстоянию.',
          [names, polygonPlain(proof, base)],
        ),
    [polygonCue(base, 'a'), ...base.map((vertex) => segmentCue(point, vertex, 'b'))],
  );
  return { steps: combineSteps([strategy], independent.steps, area.steps, [step]), squared, cues };
}

export function volume(proof: SchoolProof, tetra: Pt[], forbiddenBase?: Pt[], depth = 0): Volume {
  for (let i = 0; i < tetra.length; i++)
    for (let j = i + 1; j < tetra.length; j++)
      if (vEq(tetra[i].position, tetra[j].position)) {
        const equality = proof.length(tetra[i], tetra[j]);
        const step = proof.step(
          tr('Вырожденный тетраэдр'),
          [`${texPoint(tetra[i])}=${texPoint(tetra[j])},\\qquad V=0`],
          tr('Две вершины совпадают, поэтому невырожденный тетраэдр не образуется и его объём равен нулю.'),
          tetra.map((p) => ({ kind: 'point', at: p.position, label: displayName(p.name), color: 'aux' })),
        );
        return { sq: ZERO, steps: combineSteps(equality.steps, [step]), cues: step.cues };
      }
  const canonical = tetra.map((p) => proof.canonicalPoint(p));
  if (canonical.some((p, i) => p.point.id !== tetra[i].id)) {
    const result = volume(
      proof,
      canonical.map((p) => p.point),
      forbiddenBase?.map((p) => proof.canonicalPoint(p).point),
      depth + 1,
    );
    return { ...result, steps: combineSteps(...canonical.map((p) => p.steps), result.steps) };
  }
  const inscribed = inscribedTetrahedronVolume(proof, tetra);
  if (inscribed) return inscribed;
  const forbiddenNative = new Set(forbiddenBase?.map((p) => p.id) ?? []);
  for (const apex of tetra) {
    const base = tetra.filter((p) => p.id !== apex.id);
    if (forbiddenNative.size === 3 && base.every((p) => forbiddenNative.has(p.id))) continue;
    const centralSquare = proof.facts.octahedralBase(apex)?.base;
    const octaPartition = Boolean(centralSquare?.length === 4 && base.every((p) => centralSquare.some((q) => q.id === p.id)));
    if (!proof.isNative(apex) || (!proof.isSimpleTemplatePlane(base) && !octaPartition)) continue;
    const height = projection(proof, apex, base);
    // A flat tetrahedron says the fourth vertex is in the plane of the other three, rather
    // than measuring `AA`, a height whose two ends are one point, and multiplying by it.
    if (radIsZero(height.height.sq)) {
      const step = proof.step(
        tr('Вершина {{0}} в плоскости {{1}}', [displayName(apex.name), polygonPlain(proof, base)]),
        ['V=0'],
        tr(
          'Четвёртая вершина лежит в плоскости основания: высота к нему равна нулю, тетраэдр вырождается в плоскую фигуру и его объём равен нулю.',
        ),
        [polygonCue(base, 'a'), { kind: 'point', at: apex.position, label: displayName(apex.name), color: 'result' }],
      );
      return { sq: ZERO, steps: combineSteps(height.steps, [step]), cues: step.cues };
    }
    const area = triangleArea(proof, base),
      sq = radMulRat(radMul(area.sq, height.height.sq), rat(1n, 9n));
    const wholePrism = proof.templateId === 'prism' && proof.vertices.length === 6;
    const cues: Cue[] = [...area.cues, segmentCue(apex, height.point, 'result')];
    const partition = octaPartition
      ? [
          proof.step(
            tr('Разбиение октаэдра'),
            [`S_{${texPlane(proof, base)}}=\\dfrac12S_{${centralSquare!.map(texPoint).join('')}}`, 'V=\\dfrac12V_1=\\dfrac14V_0'],
            tr(
              'Квадратное сечение через четыре вершины делит правильный октаэдр объёма V₀ на две равные квадратные пирамиды объёма V₁, а диагональ квадрата делит основание каждой пополам. При общей высоте объёмы относятся как площади оснований.',
            ),
            [...cues, { kind: 'polygon', points: centralSquare!.map((p) => p.position), color: 'aux' }],
          ),
        ]
      : [];
    // A volume that another (the similar tetrahedron's) is then measured from has its own name: two `V` in one solution would not say which is which.
    const vName = depth > 0 ? `V_{${[apex, ...base].map(texPoint).join('')}}` : 'V';
    const step = proof.step(
      wholePrism ? tr('Призма и пирамида с общим основанием') : tr('Объём через основание фигуры'),
      [
        ...(wholePrism ? [`V_0=S_{${texPlane(proof, base)}}\\cdot ${texSegment(apex, height.point)}`] : []),
        `${vName}=\\dfrac13 S_{${texPlane(proof, base)}}\\cdot ${texSegment(apex, height.point)}`,
        `${vName}=\\dfrac13\\cdot ${valueInContextTex(rootValue(area.sq), 'factor')}\\cdot ${valueInContextTex(rootValue(height.height.sq), 'factor')}=${rootValue(sq).tex}`,
        ...(wholePrism ? ['V=\\dfrac13V_0'] : []),
      ],
      wholePrism
        ? tr(
            'Обозначим объём призмы через V₀. Основание тетраэдра совпадает с основанием треугольной призмы. Их высоты равны расстоянию между основаниями призмы. Объём призмы равен Sh, а пирамиды с тем же основанием и высотой — Sh/3.',
          )
        : octaPartition
          ? tr(
              'Основание выбранного тетраэдра — половина центрального квадратного сечения октаэдра. Используем уже найденную перпендикулярную высоту; объём равен трети произведения площади этого основания на высоту.',
            )
          : tr(
              'Берём основание в плоскости грани фигуры и уже известную перпендикулярную высоту. Объём пирамиды равен трети произведения площади основания на эту высоту.',
            ),
      cues,
    );
    return { sq, steps: combineSteps(area.steps, height.steps, partition, [step]), cues };
  }
  if (depth < 12)
    for (const apex of tetra) {
      const rays = tetra
        .filter((p) => p.id !== apex.id)
        .map((point) => {
          const division = proof.divisionOf(point);
          if (!division) return { point, base: point, t: radFromInt(1), steps: [] };
          if (division.a.id === apex.id) return { point, base: division.b, t: division.t, steps: division.steps };
          if (division.b.id === apex.id) return { point, base: division.a, t: radSub(radFromInt(1), division.t), steps: division.steps };
          return { point, base: point, t: radFromInt(1), steps: [] };
        });
      if (rays.length !== 3 || rays.some((ray) => !ray)) continue;
      const defined = rays as { point: Pt; base: Pt; t: Rad; steps: SolutionStep[] }[];
      if (new Set(defined.map((ray) => ray.base.id)).size !== 3 || defined.every((ray) => ray.point.id === ray.base.id)) continue;
      const original = volume(proof, [apex, ...defined.map((ray) => ray.base)], undefined, depth + 1);
      const factor = defined.map((ray) => ray.t).reduce(radMul, radFromInt(1));
      const sq = radMul(square(factor), original.sq);
      if (radIsZero(original.sq)) {
        const step = proof.step(
          tr('Точки остаются в одной плоскости'),
          ['V=0'],
          tr(
            'Исходный тетраэдр имеет доказанную нулевую высоту. Его вершины лежат в одной плоскости; каждая новая точка лежит на прямой через две из этих вершин. Поэтому все новые вершины также лежат в этой плоскости и объём равен нулю.',
          ),
          defined.map((ray) => segmentCue(apex, ray.point)),
        );
        return { sq: ZERO, steps: combineSteps(original.steps, ...defined.map((ray) => ray.steps), [step]), cues: step.cues };
      }
      const same = defined.every((ray) => radEq(ray.t, defined[0].t));
      // Both tetrahedra are named: `V` alone was the volume of the whole one a step earlier.
      const vNew = depth > 0 ? 'V' : `V_{${tetra.map(texPoint).join('')}}`;
      const vOld = `V_{${[apex, ...defined.map((ray) => ray.base)].map(texPoint).join('')}}`;
      const step = proof.step(
        same ? tr('Объёмы подобных пирамид') : tr('Отношения объёмов по трём рёбрам'),
        [
          ...defined
            .filter((ray) => ray.point.id !== ray.base.id)
            .map((ray) => `\\dfrac{${texSegment(apex, ray.point)}}{${texSegment(apex, ray.base)}}=${radToTex(radAbs(ray.t))}`),
          `${vNew}=${defined.map((ray) => valueInContextTex(radAbs(ray.t), 'factor')).join('\\cdot')}\\cdot ${vOld}`,
          `${vNew}=${productSubstitutionTex([...defined.map((ray) => radAbs(ray.t)), rootValue(original.sq)])}=${rootValue(sq).tex}`,
        ],
        same
          ? tr(
              'Каждое из трёх рёбер от общей вершины умножено на один и тот же коэффициент{{0}}: пирамиды подобны. Объёмы подобных тел относятся как куб коэффициента подобия.',
              [radSign(defined[0].t) < 0 ? tr(' (на противоположных лучах)') : ''],
            )
          : tr(
              'По очереди заменяем конец каждого из трёх рёбер точкой на нём. На каждом шаге тетраэдры имеют общее противоположное основание, а их высоты относятся как отрезки на пересекающей основание прямой. Поэтому объём умножается на соответствующую долю.',
            ),
        [
          { kind: 'polygon', points: defined.map((ray) => ray.point.position), color: 'result', filled: true },
          ...defined.map((ray) => segmentCue(apex, ray.point, 'result')),
        ],
      );
      return { sq, steps: combineSteps(original.steps, ...defined.map((ray) => ray.steps), [step]), cues: step.cues };
    }
  // Each base is measured on a fork of the proof; the shortest wins by the steps as built, and its fork becomes the proof.
  const candidates = new Candidates<Volume>(proof);
  const forbidden = new Set(forbiddenBase?.map((p) => p.id) ?? []);
  for (let index = 0; index < 4; index++) {
    const apex = tetra[index],
      base = tetra.filter((_, i) => i !== index);
    if (forbidden.size === 3 && base.every((p) => forbidden.has(p.id))) continue;
    candidates.attempt((proof) => {
      if (!planeFromPoints(base[0].position, base[1].position, base[2].position)) return null;
      const flat = projection(proof, apex, base);
      /*
       * A degenerate tetrahedron says so, instead of measuring a height from a point to
       * itself. `V = ⅓·S_{CBD}·AA = ⅓·8·0 = 0` printed a segment whose two ends are one
       * point, under a title about the volume of a pyramid that is not there; what the
       * class needs to read is that the fourth vertex lies in the plane of the other three.
       */
      if (radIsZero(flat.height.sq)) {
        const named = polygonPlain(proof, base);
        const step = proof.step(
          tr('Вершина {{0}} в плоскости {{1}}', [displayName(apex.name), named]),
          ['V=0'],
          tr(
            'Четвёртая вершина лежит в плоскости основания: высота к нему равна нулю, тетраэдр вырождается в плоскую фигуру и его объём равен нулю.',
          ),
          [polygonCue(base, 'a'), { kind: 'point', at: apex.position, label: displayName(apex.name), color: 'result' }],
        );
        return { sq: ZERO, steps: combineSteps(flat.steps, [step]), cues: step.cues, fork: proof };
      }
      const area = triangleArea(proof, base),
        height = flat;
      const sq = radMulRat(radMul(area.sq, height.height.sq), rat(1n, 9n));
      const cues: Cue[] = [...area.cues, segmentCue(apex, height.point, 'result')];
      // The step names the pyramid it measures and the base it measures it from: «Объём
      // через известную высоту» stands over one of two volume steps of the same solution
      // and says which neither of them is about.
      const step = proof.step(
        tr('Объём пирамиды {{0}}{{1}} через основание {{2}}', [texPointName(apex), polygonPlain(proof, base), polygonPlain(proof, base)]),
        [
          `V=\\dfrac13 S_{${texPlane(proof, base)}}\\cdot ${texSegment(apex, height.point)}`,
          `V=\\dfrac13\\cdot ${valueInContextTex(rootValue(area.sq), 'factor')}\\cdot ${valueInContextTex(rootValue(height.height.sq), 'factor')}=${rootValue(sq).tex}`,
        ],
        forbiddenBase
          ? tr(
              'Выбрано другое основание тетраэдра. Его площадь и соответствующая высота найдены независимо от искомого расстояния; поэтому объём не использует искомую величину.',
            )
          : tr('Объём тетраэдра равен трети произведения площади основания на перпендикулярную этому основанию высоту.'),
        cues,
      );
      return { sq, steps: combineSteps(area.steps, height.steps, [step]), cues, supportingHeightSq: height.height.sq, fork: proof };
    });
  }
  // Counted as built: the printed count prefers a base with fewer constructed points, which prints more steps once the area and the height of that base are argued.
  const best = candidates.best('raw');
  if (!best)
    throw new SchoolProofError(
      tr(
        'Не удалось независимо вывести площадь другого основания и его высоту школьными теоремами. Метод объёмов для этих данных недоступен.',
      ),
    );
  /*
   * The shortest chain wins, but the caller may have to refuse it: a base whose height is
   * the very distance being asked for proves nothing (D-091), and which base is shortest is
   * decided here, before that question is asked. The others travel with it so the caller
   * can take the next one instead of losing the method over an accident of brevity.
   */
  return { ...best, others: candidates.values.filter((candidate) => candidate !== best) };
}

/**
 * `6V = a·b·d·sinφ` derived in steps the class can follow, not asserted in one sentence.
 *
 * The second line has already been carried to the first vertex, so `AK ∥ CD` and `AK = CD`.
 * That makes `AKDC` a parallelogram, hence `KD ∥ AC`: the apexes `K` and `D` stand at one
 * height over the base `ABC`, and the tetrahedron `ABCK` carries the volume found from a
 * base of the figure — nothing here uses the distance being sought. Read from the other
 * base `ABK`, the plane through the first line parallel to the second, that same volume has
 * the sought distance as its height, and the base area is `½·AB·CD·sinφ`. Dividing closes
 * the identity instead of opening with it.
 *
 * Each claim gets its own step, its own drawing and the foot `P` of the perpendicular gets
 * a name: the parallelepiped the old single sentence described was never on the figure, and
 * the triangle it named as the common base was in no step of the solution.
 */
export function skewVolumeSteps(
  proof: SchoolProof,
  line1: [Pt, Pt],
  line2: [Pt, Pt],
  translated: Pt,
  volumeSq: Rad,
  sinSq: Rad,
  abSq: Rad,
  cdSq: Rad,
  squared: Rad,
): { steps: SolutionStep[]; cues: Cue[] } {
  const [a, b] = line1,
    [c, d] = line2;
  const base = [a, b, c],
    face = [a, b, translated],
    plane = planeOf(face);
  const perpendicular = footOnPlane(c.position, plane);
  if (!perpendicular) throw new SchoolProofError(tr('Перпендикуляр к построенной плоскости не определён.'));
  const foot = proof.addPoint(perpendicular, 'P');
  certifyPerpendicular(c, foot, plane);
  const baseTex = texPlane(proof, base),
    faceTex = face.map(texPoint).join('');
  const basePlain = polygonPlain(proof, base),
    facePlain = polygonPlain(proof, face);
  const height: Cue[] = [
    { kind: 'segment', from: c.position, to: foot.position, color: 'result', label: 'd' },
    { kind: 'point', at: foot.position, label: displayName(foot.name), color: 'aux' },
  ];
  const sine = rootValue(sinSq),
    area = rootValue(radMulRat(radMul(radMul(abSq, cdSq), sinSq), rat(1n, 4n)));
  const perpendicularLines = radIsZero(radSub(sinSq, radFromInt(1)));
  const equalVolumes = proof.step(
    tr('Равные объёмы с общим основанием {{0}}', [basePlain]),
    [
      `${texSegment(translated, d)}\\parallel ${texSegment(a, c)},\\qquad ${texSegment(translated, d)}\\parallel (${baseTex})`,
      `V_{${[...base, translated].map(texPoint).join('')}}=V=${rootValue(volumeSq).tex}`,
    ],
    tr(
      '{{0}} — параллелограмм: {{1}} и {{2}} равны и параллельны по построению. Значит, {{3}} ∥ {{4}}, а эта прямая лежит в плоскости {{5}}: точки {{6}} и {{7}} равноудалены от неё. Тетраэдры с общим основанием {{8}} и равными высотами равны по объёму.',
      [
        [a, translated, d, c].map((p) => displayName(p.name)).join(''),
        segmentTitle(a, translated),
        segmentTitle(c, d),
        segmentTitle(translated, d),
        segmentTitle(a, c),
        basePlain,
        displayName(translated.name),
        displayName(d.name),
        basePlain,
      ],
    ),
    [polygonCue(base, 'a'), segmentCue(a, c), segmentCue(c, d, 'b'), segmentCue(a, translated, 'b'), segmentCue(translated, d, 'result')],
  );
  const parallelPlane = proof.step(
    tr('Вторая прямая параллельна плоскости {{0}}', [facePlain]),
    [
      `${texSegment(a, translated)}\\parallel ${texSegment(c, d)},\\qquad ${texSegment(c, d)}\\parallel (${faceTex})`,
      `${texSegment(c, foot)}\\perp (${faceTex}),\\qquad ${texSegment(c, foot)}=d`,
    ],
    tr(
      'Плоскость {{0}} проходит через первую прямую и содержит {{1}} ∥ {{2}}, поэтому вторая прямая параллельна плоскости и все её точки равноудалены от неё. Общий перпендикуляр исходных прямых перпендикулярен {{3}} и {{4}}, то есть всей плоскости, и равен {{5}}.',
      [facePlain, segmentTitle(a, translated), segmentTitle(c, d), segmentTitle(a, b), segmentTitle(a, translated), segmentTitle(c, foot)],
    ),
    [planeCue(proof, face), segmentCue(a, b, 'a'), segmentCue(c, d, 'b'), segmentCue(a, translated, 'b'), ...height],
  );
  const faceArea = proof.step(
    tr('Площадь треугольника {{0}} по синусу угла', [facePlain]),
    [
      ...(perpendicularLines
        ? ['\\sin\\varphi=\\sin 90^\\circ=1']
        : [`\\sin^{2}\\varphi=1-\\cos^{2}\\varphi=${radToTex(sinSq)}`, `\\sin\\varphi=${sine.tex}`]),
      `S_{${faceTex}}=\\dfrac12\\,${texSegment(a, b)}\\cdot ${texSegment(a, translated)}\\sin\\varphi`,
      `S_{${faceTex}}=\\dfrac12\\cdot ${valueInContextTex(rootValue(abSq), 'factor')}\\cdot ${valueInContextTex(rootValue(cdSq), 'factor')}${perpendicularLines ? '' : `\\cdot ${valueInContextTex(sine, 'factor')}`}=${area.tex}`,
    ],
    tr(
      'Площадь треугольника равна половине произведения двух сторон на синус угла между ними. Стороны {{0}} и {{1}} уже найдены, причём {{2}}={{3}} по построению, а φ — угол между исходными прямыми.',
      [segmentTitle(a, b), segmentTitle(a, translated), segmentTitle(a, translated), segmentTitle(c, d)],
    ),
    [
      polygonCue(face, 'result'),
      segmentCue(a, b, 'a'),
      segmentCue(a, translated, 'b'),
      segmentCue(c, d, 'b'),
      { kind: 'angle', at: a.position, toward1: b.position, toward2: translated.position, color: 'result', label: 'φ' },
    ],
  );
  const conclusion = proof.step(
    tr('Тот же объём с основанием {{0}}', [facePlain]),
    [
      `V=\\dfrac13 S_{${faceTex}}\\,d,\\qquad d=\\dfrac{3V}{S_{${faceTex}}}`,
      // Through the shared generator, so a volume or an area that is itself a fraction is
      // divided with a colon rather than stacked into a third storey.
      `d=${ratioSubstitutionTex([radFromInt(3), rootValue(volumeSq)], area)}=${rootValue(squared).tex}`,
      `6V=${texSegment(a, b)}\\cdot ${texSegment(c, d)}\\cdot d\\sin\\varphi`,
    ],
    tr(
      'Объём тетраэдра не зависит от выбора основания. Тот же тетраэдр читаем от основания {{0}}: высота к нему — искомое расстояние, а объём найден выше независимо от него. Подстановка площади даёт привычное тождество метода объёмов.',
      [facePlain],
    ),
    [polygonCue(face, 'a'), segmentCue(c, d, 'b'), ...height],
  );
  return {
    steps: [equalVolumes, parallelPlane, faceArea, conclusion],
    cues: [planeCue(proof, face), segmentCue(a, b, 'a'), segmentCue(c, d, 'b'), segmentCue(a, translated, 'b'), ...height],
  };
}

/**
 * The closing of the volume method for the angle of a line with a plane: `sin φ = d : PQ`, where `P`
 * is the point of the plane on the line (or on the segment of the figure carried parallel to it),
 * `Q` the other end and `d` the distance from `Q` to the plane, found by `volumeDistance`. The
 * figure's own tetrahedron on six edges closes through the same function (`sixEdgeTetrahedron.ts`).
 * `parallel` is the sentence that carries the line to `PQ`, empty when `PQ` is the line itself.
 */
export function sineByVolume(proof: SchoolProof, p: Pt, q: Pt, base: Pt[], found: VolumeDistance, parallel: string): Argument {
  const plane = planeOf(base);
  const length = proof.length(p, q);
  const sine = divideRoots(rootValue(found.squared), rootValue(length.sq));
  const perpendicular = radEq(found.squared, length.sq);
  const foot = footOnPlane(q.position, plane);
  if (!foot) throw new SchoolProofError(tr('Основание перпендикуляра не выражается в поддерживаемых точных числах.'));
  const known = found.foot ?? proof.points.find((point) => vEq(point.position, foot));
  const projected = perpendicular ? null : (known ?? proof.addPoint(foot, 'H'));
  // The distance is written under the name of the perpendicular the figure gave, else as `d`.
  const given = found.foot !== undefined && projected !== null;
  const dTex = given ? texSegment(q, projected) : 'd';
  const pq = texSegment(p, q),
    substituted = ratioSubstitutionTex([rootValue(found.squared)], rootValue(length.sq));
  const cues: Cue[] = [
    planeCue(proof, base),
    segmentCue(p, q, 'a'),
    ...(projected
      ? [
          segmentCue(q, projected, 'result'),
          segmentCue(p, projected),
          { kind: 'angle' as const, at: p.position, toward1: q.position, toward2: foot, color: 'result' as const, label: 'φ' },
        ]
      : []),
  ];
  // With the perpendicular given and the answer written by the tangent, the leg `PH` of the right triangle is read off instead of the line `PQ`.
  const adjacent =
    given && sine.exact !== null && preferredAngle('arcsin', sine.exact).fn === 'arctg' && !vEq(p.position, projected!.position)
      ? tryOnFork(proof, (fork) => {
          try {
            return fork.length(p, projected!);
          } catch (error) {
            if (error instanceof SchoolProofError) return null;
            throw error;
          }
        })
      : null;
  if (adjacent && projected) {
    const projectedFoot = projected;
    const rise = rootValue(found.squared),
      run = rootValue(adjacent.sq);
    const tangent = divideRoots(rise, run);
    const ratio = `\\dfrac{${rise.tex}}{${run.tex}}`;
    const closing = proof.step(
      tr('Тангенс угла прямой с плоскостью'),
      [
        `\\varphi=\\angle ${texPoint(q)}${texPoint(p)}${texPoint(projectedFoot)}`,
        `\\operatorname{tg}\\varphi=\\dfrac{${dTex}}{${texSegment(p, projectedFoot)}}${[rise.tex, run.tex].every((part) => !part.includes('\\dfrac')) && ratio !== tangent.tex ? `=${ratio}` : ''}=${tangent.tex}`,
      ],
      parallel +
        tr(
          'Точка {{0}} лежит в плоскости {{1}}, а {{2}} перпендикулярна ей (найдено выше). {{3}} — проекция {{4}} на плоскость, поэтому угол между прямой и плоскостью равен углу {{5}}. В прямоугольном треугольнике {{6}}: tg φ = {{2}} : {{3}}.',
          [
            displayName(p.name),
            polygonPlain(proof, base),
            segmentTitle(q, projectedFoot),
            segmentTitle(p, projectedFoot),
            segmentTitle(p, q),
            `${displayName(q.name)}${displayName(p.name)}${displayName(projectedFoot.name)}`,
            `${displayName(p.name)}${displayName(projectedFoot.name)}${displayName(q.name)}`,
          ],
        ),
      cues,
    );
    return {
      steps: combineSteps(found.steps, adjacent.steps, [closing]),
      answer: `\\varphi = ${angleFromValue('arcsin', sine).tex}`,
      cues,
    };
  }
  const closing = proof.step(
    tr('Синус угла прямой с плоскостью'),
    perpendicular
      ? [`d=${pq}`, `\\sin\\varphi=\\dfrac{d}{${pq}}=1`]
      : [
          `\\sin\\varphi=\\dfrac{${dTex}}{${pq}}`,
          `\\sin\\varphi=${substituted}${substituted === sine.tex ? '' : `=${sine.tex}`}`,
          ...tangentLines('arcsin', sine),
        ],
    parallel +
      (projected
        ? given
          ? tr(
              'Точка {{0}} лежит в плоскости {{1}}, а {{2}} перпендикулярна ей (найдено выше). {{3}} — проекция {{4}} на плоскость, поэтому угол между прямой и плоскостью равен углу {{5}}. В прямоугольном треугольнике {{6}}: sin φ = {{2}} : {{4}}.',
              [
                displayName(p.name),
                polygonPlain(proof, base),
                segmentTitle(q, projected),
                segmentTitle(p, projected),
                segmentTitle(p, q),
                `${displayName(q.name)}${displayName(p.name)}${displayName(projected.name)}`,
                `${displayName(p.name)}${displayName(projected.name)}${displayName(q.name)}`,
              ],
            ) + tangentNote('arcsin', sine)
          : tr(
              'Точка {{0}} лежит в плоскости {{1}}. Пусть {{2}} — перпендикуляр из {{3}} к плоскости, его длина d найдена выше. {{4}} — проекция {{5}} на плоскость, поэтому угол между прямой и плоскостью равен углу {{6}}. В прямоугольном треугольнике {{7}}: sin φ = {{2}} : {{5}} = d : {{5}}.',
              [
                displayName(p.name),
                polygonPlain(proof, base),
                segmentTitle(q, projected),
                displayName(q.name),
                segmentTitle(p, projected),
                segmentTitle(p, q),
                `${displayName(q.name)}${displayName(p.name)}${displayName(projected.name)}`,
                `${displayName(p.name)}${displayName(projected.name)}${displayName(q.name)}`,
              ],
            ) + tangentNote('arcsin', sine)
        : tr(
            'Точка {{0}} лежит в плоскости {{1}}. Расстояние от {{2}} до плоскости равно {{3}}: отрезок {{3}} — кратчайший из отрезков от {{2}} до плоскости, то есть перпендикуляр. Прямая перпендикулярна плоскости, угол равен 90°.',
            [displayName(p.name), polygonPlain(proof, base), displayName(q.name), segmentTitle(p, q)],
          )),
    cues,
  );
  return { steps: combineSteps(found.steps, length.steps, [closing]), answer: `\\varphi = ${angleFromValue('arcsin', sine).tex}`, cues };
}

/** The two readings of the angle by volumes, as routes inside the one that offers them to the plan of the kind. */
export const VOLUME_ANGLE_ROUTES = ['line-plane.volume-in-plane', 'line-plane.volume-carried'] as const;

/**
 * The volume method for the angle of a line with a plane (D-069, D-091): `sin φ = d : PQ`, where
 * `P` is a point of the plane on the line — or on the segment `PQ` of the figure carried
 * parallel to it through a vertex of the plane — and `d` is the distance from the other end `Q`
 * to the plane, found by volumes with the independence rule of `volumeDistance`. It is offered
 * only where `P` is named: a point of the line the task or the figure gives in the plane, or a
 * vertex of the plane with a figure segment of the line's direction and length through it.
 */
export function angleByVolume(proof: SchoolProof, ctx: Ctx, line: Pt[], base: Pt[]): Argument {
  const [a, b] = line,
    plane = planeOf(base);
  const tail = otherMethodsTail('angle-line-plane', 'volume');
  if (radIsZero(vDot(vSub(b.position, a.position), plane.normal)))
    throw new SchoolProofError(
      tr('Прямая параллельна плоскости или лежит в ней: угол равен 0°, и метод объёмов здесь ничего не измеряет. ') + tail,
    );
  const attempts: RouteSpec<void>[] = [];
  const through = (p: Pt, q: Pt, setup: (proof: SchoolProof) => SolutionStep[], carried: boolean) =>
    attempts.push({
      id: carried ? VOLUME_ANGLE_ROUTES[1] : VOLUME_ANGLE_ROUTES[0],
      build: (_, proof) => {
        const prefix = setup(proof);
        const found = volumeDistance(proof, q, base, 'angle');
        const parallel = carried
          ? tr('{{0}} ∥ {{1}}, поэтому искомый угол — угол прямой {{0}} с плоскостью. ', [segmentTitle(p, q), segmentTitle(a, b)])
          : '';
        const closed = sineByVolume(proof, p, q, base, found, parallel);
        return { ...closed, steps: combineSteps(prefix, closed.steps) };
      },
    });
  // The line meets the plane at a point the task names: that point is P.
  for (const [p, q] of [
    [a, b],
    [b, a],
  ] as [Pt, Pt][]) {
    const membership = proof.planeMembership(p, base);
    if (membership) through(p, q, () => membership, false);
  }
  // Otherwise the line is carried through a vertex of the plane to the vertex of the figure that its direction and length reach.
  if (attempts.length === 0 && proof.isNative(a) && proof.isNative(b))
    for (const p of base) {
      const forward = proof.vertices.find((v) => vEq(v.position, vAdd(p.position, vSub(b.position, a.position))));
      const backward = proof.vertices.find((v) => vEq(v.position, vAdd(p.position, vSub(a.position, b.position))));
      if (forward) through(p, forward, (proof) => proof.translationStep(p, a, b, forward), true);
      else if (backward) through(p, backward, (proof) => proof.translationStep(p, b, a, backward), true);
    }
  if (attempts.length === 0)
    throw new SchoolProofError(
      tr(
        'Метод объёмов находит угол прямой с плоскостью через расстояние от точки прямой до плоскости, когда прямая или параллельный ей отрезок фигуры проходит через точку плоскости, названную в задаче. Здесь такой точки нет. ',
      ) + tail,
    );
  return runPlan({ cheapest: attempts }, undefined, proof, ctx);
}
