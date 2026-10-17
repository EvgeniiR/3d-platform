import { tr } from '../i18n/messages';
import { cosDeg } from '../math/parse';
import { displayName, radToTex, rootValue, valueInContextTex } from '../math/format';
import { ratioSubstitutionTex, substitutedTerm, substitutionLines } from './helpers';
import { RAD_ZERO, radAdd, radDiv, radEq, radFromInt, radMul, radSub, RAD_ONE, radSquare } from '../math/rad';
import { rat } from '../math/rational';
import { vCentroid, vEq, vLenSq, vSub } from '../math/vec3';
import { resolveTemplateDimensions } from '../model/templates';
import { combineSteps, segmentCue, segmentTitle, texPoint, texSegment } from './schoolText';
import { regularTemplateDimensionSteps } from './templateDimensionSteps';
import { type Pt } from './types';
import type { SchoolProof } from './schoolProof';
import { GENERAL_PROOF_TEMPLATES, HALF, MINUS_ONE, TWO, type Dimension } from './schoolProofState';

/**
 * The facts a figure's definition gives before any argument starts: the lengths of its edges and
 * diagonals, its centres and the divisions its definition implies, each with the step that states them.
 */

export function seedFigure(proof: SchoolProof, vertices: Pt[]): void {
  const template = proof.state.source.template!;
  const dimensions = resolveTemplateDimensions(template.id, template.params);
  const value = (key: string) => dimensions[key];
  const derived = regularTemplateDimensionSteps(template, vertices, dimensions);
  const side = value('a');
  const sideSq = radSquare(side);
  const kind = template.id;
  if ((GENERAL_PROOF_TEMPLATES as readonly string[]).includes(kind)) return;
  if (kind === 'cube' || kind === 'box') {
    const dimensions = [side, kind === 'cube' ? side : value('b'), kind === 'cube' ? side : value('c')];
    // The canonical template's three parallel edge classes are mathematical givens.
    const corners = [
      [0, 0, 0],
      [1, 0, 0],
      [1, 1, 0],
      [0, 1, 0],
      [0, 0, 1],
      [1, 0, 1],
      [1, 1, 1],
      [0, 1, 1],
    ];
    // Whole titles per solid: a genitive slotted into «Ребро {{0}}» has no English counterpart.
    const cube = kind === 'cube';
    const boxDimension = (axes: number): Dimension =>
      axes === 1
        ? cube
          ? { code: 'edge', title: tr('Ребро куба'), plural: tr('Рёбра куба') }
          : { code: 'edge', title: tr('Ребро параллелепипеда'), plural: tr('Рёбра параллелепипеда') }
        : axes === 2
          ? { code: 'face-diagonal', title: tr('Диагональ грани'), plural: tr('Диагонали граней') }
          : cube
            ? { code: 'space-diagonal', title: tr('Диагональ куба'), plural: tr('Диагонали куба') }
            : { code: 'space-diagonal', title: tr('Диагональ параллелепипеда'), plural: tr('Диагонали параллелепипеда') };
    for (let i = 0; i < vertices.length; i++)
      for (let j = i + 1; j < vertices.length; j++) {
        const changed = dimensions.filter((_, axis) => corners[i][axis] !== corners[j][axis]);
        const sq = changed.map(radSquare).reduce(radAdd, RAD_ZERO);
        const name = texSegment(vertices[i], vertices[j]);
        // The diagonal the task gives is a given: the edge step already reads it, and measuring it again from the edges would close a circle.
        const definition = template.params.definition;
        if (
          derived.sides.length &&
          ((definition === 'space-diagonal' && changed.length === 3) ||
            (kind === 'cube' && definition === 'face-diagonal' && changed.length === 2))
        ) {
          proof.addFact(vertices[i], vertices[j], sq, derived.sides);
          continue;
        }
        proof.known(
          vertices[i],
          vertices[j],
          sq,
          boxDimension(changed.length),
          changed.length === 1
            ? [`${name}=${radToTex(changed[0])}`]
            : [
                `${name}^{2}=${changed.map((x) => `\\left(${radToTex(x)}\\right)^2`).join('+')}=${radToTex(sq)}`,
                `${name}=${rootValue(sq).tex}`,
              ],
          changed.length === 1
            ? derived.sides.length
              ? tr('Все рёбра каждого направления равны. Используем длины рёбер, найденные из заданных диагоналей.')
              : kind === 'cube'
                ? tr('Все рёбра куба равны заданному ребру.')
                : tr(
                    'Длины трёх рёбер, выходящих из одной вершины, заданы в условии. Каждое из остальных рёбер равно параллельному ему заданному ребру.',
                  )
            : changed.length === 2
              ? kind === 'cube'
                ? tr('Грань куба — квадрат. По теореме Пифагора квадрат диагонали равен сумме квадратов её сторон.')
                : tr(
                    'Грань прямоугольного параллелепипеда — прямоугольник. По теореме Пифагора квадрат диагонали равен сумме квадратов её сторон.',
                  )
              : tr(
                  'Диагональ — гипотенуза прямоугольного треугольника: один катет — диагональ основания, другой — ребро, перпендикулярное основанию. Теорема Пифагора дважды даёт квадрат диагонали как сумму квадратов трёх рёбер.',
                ),
          derived.sides,
        );
      }
    return;
  }
  if (kind === 'tetrahedron' || kind === 'octahedron') {
    for (let i = 0; i < vertices.length; i++)
      for (let j = i + 1; j < vertices.length; j++) {
        const actualSq = vLenSq(vSub(vertices[i].position, vertices[j].position));
        const edge = radEq(actualSq, sideSq);
        const sq = edge ? sideSq : radMul(radFromInt(2), sideSq);
        const edgeTitle =
          kind === 'tetrahedron'
            ? { title: tr('Ребро тетраэдра'), plural: tr('Рёбра тетраэдра') }
            : { title: tr('Ребро октаэдра'), plural: tr('Рёбра октаэдра') };
        proof.known(
          vertices[i],
          vertices[j],
          sq,
          edge
            ? { code: 'edge', ...edgeTitle }
            : { code: 'octahedron-diagonal', title: tr('Диагональ октаэдра'), plural: tr('Диагонали октаэдра') },
          [`${texSegment(vertices[i], vertices[j])}=${rootValue(sq).tex}`],
          edge
            ? tr('Все рёбра правильного многогранника равны заданному ребру.')
            : tr(
                'Противоположные вершины октаэдра соединяет диагональ его квадратного сечения; по теореме Пифагора её квадрат равен двум квадратам ребра.',
              ),
        );
      }
    return;
  }
  const n = Number(template.params.n);
  const base = vertices.slice(0, n);
  const height = value('h');
  const centralCos = cosDeg(rat(BigInt(360 / n)));
  const radiusSq = radDiv(sideSq, radMul(radFromInt(2), radSub(RAD_ONE, centralCos)))!;
  const radius = rootValue(radiusSq);
  /*
   * A square base says its diagonal instead of the central angle.
   *
   * For n = 4 the general central-angle form degenerates to a²=2R²(1−cos 90°)=2R² —
   * true, but a heavy way to say that the diagonal of a square is a√2 and the centre is
   * its midpoint. Every other base keeps the cosine rule, which is where it is the
   * actual school argument.
   */
  const squareBase = n === 4;
  // The rule is stated in letters before the side goes into it: `R² = 4/2 = 2` printed a
  // division nobody could trace back to the base it divides, and the side of the base is
  // a length the argument has already named.
  const sideName = `${texSegment(base[0], base[1])}^2`;
  // The central cosine is a table value and goes in with the side: `2(1−cos 60°)` left
  // standing is the same rule-and-answer the substitution rule is about, one table
  // lookup further along.
  const centralTerm = `2\\left(1-${valueInContextTex(centralCos, 'subtrahend')}\\right)`;
  /*
   * The radius is a length the class knows how to write for a triangle, a square and a
   * hexagon: the centre divides a median 2 : 1, the radius is half the diagonal of the
   * square, and a hexagon is six equilateral triangles. The cosine rule over the central
   * angle is the argument only for the other bases.
   */
  const sideLength = texSegment(base[0], base[1]);
  const radiusFormula =
    n === 3
      ? [`R=\\dfrac{${sideLength}}{\\sqrt{3}}`, `R=${ratioSubstitutionTex([side], rootValue(radFromInt(3)))}=${radius.tex}`]
      : squareBase
        ? [
            `R=\\dfrac{${sideLength}\\sqrt{2}}{2}`,
            `R=${ratioSubstitutionTex([side, rootValue(radFromInt(2))], rootValue(radFromInt(4)))}=${radius.tex}`,
          ]
        : n === 6
          ? [`R=${sideLength}=${radToTex(side)}`]
          : [
              `R^2=\\dfrac{${sideName}}{2(1-\\cos ${360 / n}^\\circ)}`,
              `R^2=\\dfrac{${radToTex(sideSq)}}{${centralTerm}}=${radToTex(radiusSq)}`,
            ];
  const centerPosition = vCentroid(base.map((point) => point.position));
  /*
   * The centre the scene already names keeps its name even when the task does not mention
   * it: a solution that calls the centre `O₁` beside a figure whose centre is `O` makes the
   * class look for a second point. Only a point whose definition is the centre of this very
   * base qualifies, and it depends on the base vertices alone, so adding it to the proof
   * cannot let an unrelated construction in.
   */
  const namedCenter = (proof.fullScene?.points ?? proof.state.source.points).find((point) => {
    const definition = point.def;
    if (
      ['face-center', 'face-incenter', 'face-circumcenter', 'face-common-circle-center'].includes(definition.kind) &&
      'refs' in definition &&
      definition.refs.length === base.length &&
      base.every((p) => definition.refs.includes(p.id))
    )
      return true;
    if (
      definition.kind === 'foot-plane' &&
      definition.form === undefined &&
      kind === 'pyramid' &&
      definition.point === vertices[n].id &&
      definition.refs.every((id) => base.some((p) => p.id === id))
    )
      return true;
    if (definition.kind !== 'midpoint') return false;
    const first = base.findIndex((p) => p.id === definition.a),
      second = base.findIndex((p) => p.id === definition.b);
    return first >= 0 && second >= 0 && n % 2 === 0 && Math.abs(first - second) === n / 2;
  });
  if (namedCenter && !proof.state.points.some((p) => p.id === namedCenter.id)) {
    const position = proof.fullPositions.get(namedCenter.id);
    if (position && vEq(position, centerPosition)) {
      proof.state.points.push({ id: namedCenter.id, name: namedCenter.name, position });
      proof.state.source = { ...proof.state.source, points: [...proof.state.source.points, namedCenter] };
    }
  }
  const center =
    namedCenter && proof.state.points.some((p) => p.id === namedCenter.id)
      ? proof.point(namedCenter.id)
      : proof.addPoint(centerPosition, 'O');
  proof.state.baseCenters.set(center.id, base);
  if (namedCenter && center.id === namedCenter.id && namedCenter.def.kind !== 'coords' && namedCenter.def.kind !== 'midpoint') {
    const explanation = proof.step(
      tr('Центр правильного основания {{0}}', [
        proof
          .written(base)
          .map((point) => displayName(point.name))
          .join(''),
      ]),
      [`${texPoint(center)}\\in (${proof.written(base).map(texPoint).join('')})`],
      tr(
        'В правильном многоугольнике центр вписанной окружности и центр описанной окружности совпадают. Высота правильной пирамиды проходит через этот центр. Заданное построение определяет именно его.',
      ),
      [{ kind: 'point', at: center.position, label: displayName(center.name), color: 'aux' }],
    );
    proof.state.centerDefinitions.set(center.id, [explanation]);
  }
  if (n % 2 === 0)
    for (let i = 0; i < n / 2; i++)
      proof.registerDivision(
        center,
        base[i],
        base[i + n / 2],
        HALF,
        tr('Центр правильного основания'),
        proof.state.divisions.get(center.id)?.steps ?? [],
        undefined,
        false,
        tr(
          '{{0}} — центр правильного основания, поэтому середина диагонали {{1}}{{2}}: у правильного многоугольника с чётным числом сторон центр делит пополам каждую диагональ, проходящую через него.',
          [displayName(center.name), displayName(base[i].name), displayName(base[i + n / 2].name)],
        ),
      );
  /*
   * A base diagonal is named by the vertices it skips, because a base with eight or
   * twelve sides has several classes of them and a lone «Диагональ основания» would no
   * longer say which one a step is about. A square has one class and keeps the plain
   * name; from five sides up the one through the centre is the long diagonal.
   */
  const baseDiagonal = (k: number): Dimension => {
    if (2 * k === n)
      return n === 4
        ? { code: 'base-diagonal', title: tr('Диагональ основания'), plural: tr('Диагонали основания') }
        : { code: 'base-diagonal', title: tr('Большая диагональ основания'), plural: tr('Большие диагонали основания') };
    const skipped = k - 1 === 1 ? tr('одну вершину') : tr('{{0}} вершины', [k - 1]);
    return {
      code: `base-diagonal-${k}`,
      title: tr('Диагональ основания через {{0}}', [skipped]),
      plural: tr('Диагонали основания через {{0}}', [skipped]),
    };
  };
  const centerNote =
    n === 3
      ? tr(
          'Центр правильного треугольника делит каждую медиану в отношении 2 : 1, считая от вершины. Медиана равна a√3/2, поэтому R = ⅔ · a√3/2 = a/√3.',
        )
      : squareBase
        ? tr(
            'Центр квадрата — середина его диагонали, поэтому он равноудалён от вершин. По теореме Пифагора диагональ квадрата равна a√2, а радиус описанной окружности — её половина: R = a√2/2.',
          )
        : n === 6
          ? tr(
              'Правильный шестиугольник состоит из шести правильных треугольников со стороной a и общей вершиной в центре. Поэтому расстояние от центра до вершины равно стороне: R = a.',
            )
          : tr(
              'Центр правильного основания равноудалён от вершин. Центральный угол между соседними вершинами равен 360°/n; теорема косинусов даёт a²=2R²(1−cos(360°/n)).',
            );
  /*
   * A circumradius the task gives is a given, not a result: rederiving it from the side
   * it was used to find would run the argument in a circle (`R → a → R`). The side step
   * already reads «R = …», so the radius enters the graph with that step as its source.
   */
  const radiusGiven = template.params.baseMeasure === 'circumradius';
  // A side the task gives is stated before the radius that is computed from it.
  const sideFirst = !radiusGiven && derived.sides.length === 0;
  const baseSide: Dimension = { code: 'base-side', title: tr('Сторона основания'), plural: tr('Стороны основания') };
  if (sideFirst)
    proof.known(
      base[0],
      base[1],
      sideSq,
      baseSide,
      [`${texSegment(base[0], base[1])}=${radToTex(side)}`],
      tr('Все стороны правильного основания равны заданной стороне.'),
    );
  const radiusPrerequisites = sideFirst ? proof.state.facts.get(proof.key(base[0], base[1]))!.steps : derived.sides;
  for (const p of base) {
    if (radiusGiven) proof.addFact(center, p, radiusSq, derived.sides);
    else
      proof.known(
        center,
        p,
        radiusSq,
        { code: 'base-radius', title: tr('Радиус основания'), plural: tr('Радиусы основания') },
        [...radiusFormula, `${texSegment(center, p)}=R=${radius.tex}`],
        centerNote,
        radiusPrerequisites,
      );
  }
  // Every dependent step below reuses this same R² instead of re-deriving it: `known`
  // threads it in as a prerequisite, and `combineSteps` keeps it a single printed step
  // even though several facts depend on it.
  const radiusSteps = proof.state.facts.get(proof.key(center, base[0]))!.steps;
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++) {
      const k = Math.min(j - i, n - (j - i));
      const chordSq = radMul(radMul(TWO, radiusSq), radSub(RAD_ONE, cosDeg(rat(BigInt((360 * k) / n)))));
      if (k === 1 && sideFirst && i === 0 && j === 1) continue;
      if (k === 1)
        proof.known(
          base[i],
          base[j],
          sideSq,
          baseSide,
          [`${texSegment(base[i], base[j])}=${radToTex(side)}`],
          derived.sides.length
            ? tr('Все стороны правильного основания равны найденной стороне.')
            : tr('Все стороны правильного основания равны заданной стороне.'),
          derived.sides,
        );
      else if (2 * k === n && squareBase && !radiusGiven)
        proof.known(
          base[i],
          base[j],
          chordSq,
          baseDiagonal(k),
          [
            `${texSegment(base[i], base[j])}^2=${texSegment(base[i], base[(i + 1) % n])}^2+${texSegment(base[(i + 1) % n], base[j])}^2=${radToTex(sideSq)}+${radToTex(sideSq)}=${radToTex(chordSq)}`,
            `${texSegment(base[i], base[j])}=${rootValue(chordSq).tex}`,
          ],
          tr('Основание — квадрат, его угол прямой. По теореме Пифагора квадрат диагонали равен сумме квадратов двух сторон.'),
          derived.sides,
        );
      else if (2 * k === n)
        proof.known(
          base[i],
          base[j],
          chordSq,
          baseDiagonal(k),
          [`${texSegment(base[i], base[j])}=2R=${rootValue(chordSq).tex}`],
          tr('Противоположные вершины правильного многоугольника — концы диаметра. Длина диаметра равна двум радиусам.'),
          radiusSteps,
        );
      else if (n === 6 && k === 2) {
        /*
         * The short diagonal of a regular hexagon from the right triangle on a diameter, not from the cosine of 120°.
         *
         * `BD` with `E` opposite to `B`: `BE` is a diameter, so the inscribed angle `BDE` is right and `DE` is a side.
         * The step brings its own `R = a` and says nothing about the centre, so it needs neither the radius nor the
         * side as steps of their own; only a side that was derived (not given) stays a premise.
         */
        const [low, high] = j - i === 2 ? [i, j] : [j, i],
          far = (low + 3) % n;
        const diameterSq = radMul(radFromInt(4), radiusSq),
          legs = [texSegment(base[low], base[far]), texSegment(base[high], base[far]), texSegment(base[i], base[j])];
        proof.known(
          base[i],
          base[j],
          chordSq,
          baseDiagonal(k),
          [
            `R=${texSegment(base[0], base[1])}=${radToTex(side)}`,
            `${legs[0]}=2R=${rootValue(diameterSq).tex},\\qquad ${legs[1]}=${radToTex(side)}`,
            `\\angle ${texPoint(base[low])}${texPoint(base[high])}${texPoint(base[far])}=90^\\circ`,
            `${legs[2]}^2=${legs[0]}^2-${legs[1]}^2`,
            ...substitutionLines(`${legs[2]}^2`, [substitutedTerm(diameterSq), substitutedTerm(sideSq, MINUS_ONE)], radToTex(chordSq)),
            `${legs[2]}=${rootValue(chordSq).tex}`,
          ],
          tr(
            'В правильном шестиугольнике сторона равна радиусу R описанной окружности, поэтому {{0}} — диаметр. Вписанный угол {{1}} опирается на диаметр, значит, он прямой. По теореме Пифагора квадрат {{2}} равен разности квадратов {{0}} и {{3}}.',
            [
              segmentTitle(base[low], base[far]),
              [base[low], base[high], base[far]].map((p) => displayName(p.name)).join(''),
              segmentTitle(base[i], base[j]),
              segmentTitle(base[high], base[far]),
            ],
          ),
          sideFirst ? [] : derived.sides,
          [
            { kind: 'polygon', points: [base[low], base[high], base[far]].map((p) => p.position), color: 'aux' },
            segmentCue(base[low], base[far]),
            segmentCue(base[high], base[far]),
          ],
        );
      } else {
        const chordCos = cosDeg(rat(BigInt((360 * k) / n)));
        proof.known(
          base[i],
          base[j],
          chordSq,
          baseDiagonal(k),
          [
            `${texSegment(base[i], base[j])}^2=2R^2(1-\\cos ${(360 * k) / n}^\\circ)`,
            `${texSegment(base[i], base[j])}^2=2\\cdot ${valueInContextTex(radiusSq, 'factor')}\\cdot\\left(1-${valueInContextTex(chordCos, 'subtrahend')}\\right)=${radToTex(chordSq)}`,
            `${texSegment(base[i], base[j])}=${rootValue(chordSq).tex}`,
          ],
          tr(
            'Центральный угол между этими вершинами равен {{0}}°. Теорема косинусов в равнобедренном треугольнике с боковыми сторонами R даёт квадрат хорды.',
            [(360 * k) / n],
          ),
          radiusSteps,
        );
      }
    }
  if (kind === 'pyramid') {
    const apex = vertices[n];
    /*
     * The height of a pyramid given by its lateral edge L comes from `h² = L² − R²`; when
     * R is itself given, the step that would derive R from the side is not part of that
     * argument. And the lateral edge is a given: the edges are not rederived from the
     * height that was found out of them.
     */
    const lateralGiven = template.params.heightMode === 'lateral-edge';
    const heightSteps =
      (radiusGiven && lateralGiven) || derived.circumradiusOnly
        ? derived.height.filter((step) => step.id !== 'template-given-base-radii')
        : derived.height;
    const heightGiven = !template.params.heightMode || template.params.heightMode === 'height';
    // A height the task gives is read from the task: a step «OS = 3» would only repeat it.
    if (heightGiven) proof.addFact(center, apex, radSquare(height), combineSteps(derived.sides, heightSteps));
    else
      proof.known(
        center,
        apex,
        radSquare(height),
        { code: 'apex-height', title: tr('Высота пирамиды') },
        [`${texSegment(center, apex)}=${radToTex(height)}`],
        tr('Высота правильной пирамиды проходит через центр основания и перпендикулярна его плоскости.'),
        combineSteps(derived.circumradiusOnly ? radiusSteps : derived.sides, heightSteps),
      );
    for (const p of base)
      if (lateralGiven)
        proof.addFact(p, apex, radAdd(radiusSq, radSquare(height)), combineSteps(radiusGiven ? derived.sides : radiusSteps, heightSteps));
      else
        proof.known(
          p,
          apex,
          radAdd(radiusSq, radSquare(height)),
          { code: 'lateral-edge', title: tr('Боковое ребро'), plural: tr('Боковые рёбра') },
          [
            `${texSegment(p, apex)}^2=R^2+h^2=${radToTex(radiusSq)}+${radToTex(radSquare(height))}=${radToTex(radAdd(radiusSq, radSquare(height)))}`,
            `${texSegment(p, apex)}=${rootValue(radAdd(radiusSq, radSquare(height))).tex}`,
          ],
          tr(
            'Боковое ребро — гипотенуза прямоугольного треугольника, катеты которого равны высоте пирамиды и радиусу описанной окружности основания.',
          ),
          combineSteps(radiusSteps, heightSteps),
        );
  } else {
    const top = vertices.slice(n);
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        const chord = i === j ? null : proof.length(base[i], base[j]);
        const bottom = chord?.sq ?? RAD_ZERO;
        const sq = radAdd(bottom, radSquare(height));
        const across = Math.min(Math.abs(i - j), n - Math.abs(i - j));
        const dimension: Dimension =
          i === j
            ? { code: 'lateral-edge', title: tr('Боковое ребро'), plural: tr('Боковые рёбра') }
            : across === 1
              ? { code: 'lateral-face-diagonal', title: tr('Диагональ боковой грани'), plural: tr('Диагонали боковых граней') }
              : { code: 'prism-diagonal', title: tr('Диагональ призмы'), plural: tr('Диагонали призмы') };
        // The lateral edge of a prism is the height the task gives: no step restates it.
        if (i === j) {
          proof.addFact(base[i], top[j], sq, chord?.steps ?? []);
          continue;
        }
        proof.known(
          base[i],
          top[j],
          sq,
          dimension,
          i === j
            ? [`${texSegment(base[i], top[j])}=${radToTex(height)}`]
            : [
                `${texSegment(base[i], top[j])}^2=${radToTex(bottom)}+${radToTex(radSquare(height))}=${radToTex(sq)}`,
                `${texSegment(base[i], top[j])}=${rootValue(sq).tex}`,
              ],
          i === j
            ? tr('Боковое ребро правильной призмы равно заданной высоте.')
            : across === 1
              ? tr(
                  'В правильной призме боковое ребро перпендикулярно основанию. По теореме Пифагора квадрат наклонной равен сумме квадрата стороны основания и квадрата высоты.',
                )
              : tr(
                  'В правильной призме боковое ребро перпендикулярно основанию. По теореме Пифагора квадрат наклонной равен сумме квадрата диагонали основания и квадрата высоты.',
                ),
          chord?.steps ?? [],
        );
      }
    for (let i = 0; i < n; i++)
      for (let j = i + 1; j < n; j++)
        proof.addFact(top[i], top[j], proof.length(base[i], base[j]).sq, [
          ...proof.length(base[i], base[j]).steps,
          proof.step(
            tr('Равные основания призмы'),
            [`${texSegment(top[i], top[j])}=${texSegment(base[i], base[j])}`],
            tr('Основания призмы равны и параллельны; соответствующие хорды равны.'),
            [segmentCue(base[i], base[j]), segmentCue(top[i], top[j])],
            { group: { code: 'equal-prism-bases', plural: tr('Равные основания призмы'), computation: 'equal' } },
          ),
        ]);
  }
}
