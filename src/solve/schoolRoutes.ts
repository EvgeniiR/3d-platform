import { tr } from '../i18n/messages';
/**
 * Shorter school arguments for an angle or a distance, tried before the general machinery.
 *
 * The general argument carries a line to a common point, builds a parallelogram, measures
 * every segment it met on the way with the median-length formula and finishes with the law of
 * cosines — ten to thirty steps where a textbook has four or five. A textbook uses what the
 * figure already gives: a line perpendicular to a plane, a perpendicular at a vertex of the
 * edge of a dihedral angle, the common midpoint of the diagonals of a parallelogram, a segment
 * of the figure parallel to a line. Each function here is one such argument; it is offered only
 * when every perpendicular and parallel it states is a premise of the figure
 * (`schoolOrthogonality.ts`, `SchoolProof.figureParallel`) and it returns `null` otherwise.
 * `school.ts` builds the general argument as well and prints the cheaper of the two
 * (`routes.ts`): these are shortcuts, not replacements, and a task none of them reaches keeps
 * the general argument and its refusals unchanged.
 *
 */
import { footOnPlane, planeFromPoints } from '../geometry/section';
import { displayName, lengthAnswer, preferredAngle, radToTex, rootValue } from '../math/format';
import { cosDeg } from '../math/parse';
import { rat } from '../math/rational';
import { type Rad, radAdd, radEq, radFromInt, radIsZero, radMul, radSign, radSub, radToNumber } from '../math/rad';
import { type V3, vCross, vDot, vEq, vIsZero, vParallel, vSub } from '../math/vec3';
import { angleFromValue, divideRoots, substitutedTerm, substitutionLines, tangentLines, tangentNote } from './helpers';
import { SchoolProof } from './schoolProof';
import { type LengthFact } from './schoolProofState';
import { SchoolProofError } from './schoolProofError';
import { claimsStep, edgeAxis, faceHolding, perpendicularClaim, perpendicularToPlane, type Claim, type Line } from './schoolOrthogonality';
import { THETA, lineAngle, triangleAngle } from './schoolAngle';
import { nativeParallel } from './schoolParallel';
import { planeCue, combineSteps, segmentCue, texPoint, texSegment } from './schoolText';
import { perpendicularByShare, projection } from './schoolProjection';
import { Candidates, tryOnFork, type Argument } from './schoolChoose';
import { type Cue, type Pt, type SolutionStep, fitNote, fitsNote } from './types';

interface Projected {
  point: Pt;
  height: LengthFact;
  steps: SolutionStep[];
}

const ONE = radFromInt(1);
const name = (points: readonly Pt[]): string => points.map((p) => displayName(p.name)).join('');
const written = (proof: SchoolProof, points: readonly Pt[]): string => name(proof.written(points));
const texWritten = (proof: SchoolProof, points: readonly Pt[]): string => proof.written(points).map(texPoint).join('');
/** The points of the task and of the figure, never one an earlier attempt built. */
const known = (proof: SchoolProof): Pt[] => proof.points.filter((p) => !proof.isAuxiliary(p));

/**
 * A line against a plane through a perpendicular to the plane: the angle of the line with the
 * perpendicular is the complement of the one asked for, `sin φ = cos θ`. The perpendicular is
 * a line of the figure (`schoolOrthogonality.ts`), the angle θ the figure's own angle between
 * two lines — often a right triangle the figure gives.
 */
export function angleThroughNormal(proof: SchoolProof, line: Line, plane: Pt[]): Argument | null {
  const normal = vCross(vSub(plane[1].position, plane[0].position), vSub(plane[2].position, plane[0].position));
  if (vIsZero(normal)) return null;
  const options = new Candidates<Argument>(proof);
  const vertices = proof.vertices;
  for (let i = 0; i < vertices.length; i++)
    for (let j = i + 1; j < vertices.length; j++) {
      if (!vParallel(vSub(vertices[j].position, vertices[i].position), normal)) continue;
      // The perpendicular is common to the candidates of this pair; each reading of the angle is built on a fork of it.
      const pair = proof.fork();
      const perpendicular = perpendicularToPlane(pair, [vertices[i], vertices[j]], plane);
      if (!perpendicular) continue;
      // The line is parallel to the perpendicular, so it is perpendicular to the plane itself.
      const parallel = nativeParallel(pair, line[0], line[1], vertices[i], vertices[j]);
      if (parallel) {
        const closing = pair.step(
          tr('Угол между {{0}} и плоскостью {{1}}', [name(line), written(pair, plane)]),
          [`${texSegment(...line)}\\perp (${texWritten(pair, plane)})`, `\\varphi=90^\\circ`],
          tr(
            '{{0}} перпендикулярна плоскости {{1}}, а {{2}} параллельна ей, поэтому и {{2}} перпендикулярна плоскости: угол между прямой и плоскостью равен 90°.',
            [name([vertices[i], vertices[j]]), written(pair, plane), name(line)],
          ),
          [planeCue(pair, plane), segmentCue(...line, 'a'), segmentCue(vertices[i], vertices[j], 'b')],
        );
        options.add({ steps: combineSteps(perpendicular, parallel, [closing]), answer: '\\varphi = 90^\\circ', cues: closing.cues }, pair);
        continue;
      }
      for (const ell of [
        [vertices[i], vertices[j]],
        [vertices[j], vertices[i]],
      ] as Pt[][])
        for (const first of [
          [line[0], line[1]],
          [line[1], line[0]],
        ]) {
          options.attempt((proof) => {
            const angle = lineAngle(proof, first, ell, THETA);
            if (!angle.cosSq || radIsZero(angle.cosSq) || radEq(angle.cosSq, ONE)) return null;
            const sine = rootValue(angle.cosSq);
            const closing = proof.step(
              tr('Угол между {{0}} и плоскостью {{1}}', [name(line), written(proof, plane)]),
              [`\\varphi=90^\\circ-\\theta`, `\\sin\\varphi=\\cos\\theta=${sine.tex}`, ...tangentLines('arcsin', sine)],
              tr(
                '{{0}} перпендикулярна плоскости {{1}}, поэтому угол φ между {{2}} и плоскостью дополняет до 90° угол θ между {{2}} и {{0}}: sin φ = cos θ.',
                [name(ell), written(proof, plane), name(line)],
              ) + tangentNote('arcsin', sine),
              [planeCue(proof, plane), ...angle.cues],
            );
            return {
              steps: combineSteps(perpendicular, angle.steps, [closing]),
              answer: `\\varphi = ${angleFromValue('arcsin', sine).tex}`,
              cues: angle.cues,
            };
          }, pair);
        }
    }
  return options.best();
}

/** Why the ray `focus → ray` is perpendicular to the edge `focus → along` at its foot, by the figure. */
function rayClaim(proof: SchoolProof, focus: Pt, ray: Pt, along: Pt): Claim | null {
  const title = tr('{{0}} ⊥ {{1}}', [name([focus, ray]), name([focus, along])]);
  const right = proof.figureRight(focus, ray, along);
  if (right) {
    const premise = right.at(-1)!;
    return { title, lines: premise.lines, note: premise.note ?? '', cues: premise.cues, before: right.slice(0, -1) };
  }
  // The three perpendiculars: a slanted line is perpendicular to a line of the base when its projection is.
  const vertical = proof.verticalOf(ray);
  if (!vertical || vEq(vertical.foot.position, focus.position)) return null;
  const memberships = [focus, along].map((point) => proof.planeMembership(point, vertical.base.slice(0, 3)));
  if (memberships.some((found) => found === null)) return null;
  const projection = proof.figureRight(focus, vertical.foot, along);
  if (!projection) return null;
  const premise = projection.at(-1)!;
  const baseName = written(proof, vertical.base);
  return {
    title: tr('Теорема о трёх перпендикулярах — {{0}} ⊥ {{1}}', [name([focus, ray]), name([focus, along])]),
    lines: [
      `${texSegment(ray, vertical.foot)}\\perp (${texWritten(proof, vertical.base)})`,
      ...premise.lines,
      `${texSegment(focus, ray)}\\perp ${texSegment(focus, along)}`,
    ],
    // The reason of the projection's right angle goes with it when the sentence fits: a bare «DB ⊥ DE» is a claim.
    note: fitNote(
      `${tr('{{0}} перпендикулярна плоскости основания {{1}}, а проекция {{2}} наклонной {{3}} перпендикулярна {{4}}.', [name([ray, vertical.foot]), baseName, name([focus, vertical.foot]), name([focus, ray]), name([focus, along])])} ${proof.isInscribedRight(premise) ? (premise.note ?? '') : ''} ${tr('По теореме о трёх перпендикулярах {{0}} ⊥ {{1}}.', [name([focus, ray]), name([focus, along])])}`.replace(
        / {2,}/g,
        ' ',
      ),
      tr(
        '{{0}} перпендикулярна плоскости основания {{1}}, а проекция {{2}} наклонной {{3}} перпендикулярна {{4}}. По теореме о трёх перпендикулярах {{3}} ⊥ {{4}}.',
        [name([ray, vertical.foot]), baseName, name([focus, vertical.foot]), name([focus, ray]), name([focus, along])],
      ),
    ),
    cues: [
      segmentCue(ray, vertical.foot),
      segmentCue(focus, vertical.foot),
      segmentCue(focus, ray, 'result'),
      segmentCue(focus, along, 'a'),
    ],
    before: combineSteps(vertical.steps, vertical.onVertical, ...(memberships as SolutionStep[][]), projection.slice(0, -1)),
    // The vertical is perpendicular to the base plane, so it is to the projection `focus`–`foot` as well.
    stated: [{ at: vertical.foot, rays: [ray, focus] }],
  };
}

export interface DihedralContext {
  kind: 'angle-planes' | 'dihedral-edge';
  planes: Pt[][];
  edge: Pt[];
  /** The points whose half-planes the dihedral angle is between: they fix the side of the edge. */
  sides: [Pt, Pt];
  /** The proof that the points of the edge lie in both planes. */
  membership: SolutionStep[];
  /**
   * Points an earlier part of the argument built and proved to lie in the planes, which are
   * not points of the task or of the figure and so are not looked for otherwise.
   */
  provedIn?: { point: Pt; plane: 0 | 1 }[];
}

/**
 * The linear angle of a dihedral angle from the perpendiculars the figure gives at one point
 * of the edge: `CB ⊥ AB` by the definition of the cube and `NB ⊥ AB` by the theorem of three
 * perpendiculars (`NC ⊥ (ABC)`), so `∠NBC` is the linear angle — no foot of a perpendicular is
 * measured from three lengths.
 */
export function dihedralByFigure(proof: SchoolProof, context: DihedralContext): Argument | null {
  const [e0, e1] = context.edge,
    direction = vSub(e1.position, e0.position);
  const onEdge = (p: Pt) => vIsZero(vCross(vSub(p.position, e0.position), direction));
  const points = [...known(proof), ...(context.provedIn ?? []).map((entry) => entry.point)];
  const proved = (proof: SchoolProof, point: Pt, index: number): SolutionStep[] | null =>
    context.provedIn?.some((entry) => entry.point.id === point.id && entry.plane === index)
      ? []
      : proof.planeMembership(point, context.planes[index]);
  const foci = points.filter(onEdge);
  const sameSide = (candidate: Pt, original: Pt) =>
    context.kind === 'angle-planes' ||
    radSign(vDot(vCross(direction, vSub(candidate.position, e0.position)), vCross(direction, vSub(original.position, e0.position)))) > 0;
  const options = new Candidates<Argument>(proof);
  for (const focus of foci)
    for (const along of foci) {
      if (focus.id === along.id || vEq(focus.position, along.position)) continue;
      // The claims of the rays are common to the candidates of this pair of points; each angle is built on a fork of it.
      const pair = proof.fork();
      const rays = context.planes.map((_plane, index) =>
        points.flatMap((candidate) => {
          if (
            onEdge(candidate) ||
            !radIsZero(vDot(vSub(candidate.position, focus.position), direction)) ||
            !sameSide(candidate, context.sides[index])
          )
            return [];
          const inPlane = proved(pair, candidate, index);
          const claim = inPlane && rayClaim(pair, focus, candidate, along);
          return claim ? [{ point: candidate, claim: { ...claim, before: combineSteps(inPlane, claim.before) } }] : [];
        }),
      );
      for (const first of rays[0])
        for (const second of rays[1]) {
          if (vIsZero(vCross(vSub(first.point.position, focus.position), vSub(second.point.position, focus.position)))) continue;
          options.attempt((proof) => {
            // The step that says the claims is written before the angle is built on the proof itself, so that the angle cites the right angles it states; which letter it is called by is known from a trial on a copy.
            const trial = triangleAngle(proof.fork(), focus, first.point, second.point, context.kind === 'angle-planes');
            const common =
              context.kind === 'angle-planes'
                ? tr('{{0}} — линия пересечения плоскостей: обе содержат точки {{1}} и {{2}}.', [
                    name(context.edge),
                    displayName(e0.name),
                    displayName(e1.name),
                  ])
                : '';
            const chosen =
              context.kind === 'angle-planes'
                ? tr(' Угол между плоскостями — не больший из двух смежных линейных углов.')
                : tr(' Он и есть двугранный угол между заданными полуплоскостями: смежным его не заменяют, даже если он тупой.');
            const steps = claimsStep(proof, tr('Линейный угол двугранного угла'), [first.claim, second.claim], {
              opening:
                context.kind === 'angle-planes'
                  ? [`(${texWritten(proof, context.planes[0])})\\cap (${texWritten(proof, context.planes[1])})=${texSegment(e0, e1)}`]
                  : [],
              lead: common,
              lines: [
                `${trial.supplementary ? '\\theta' : '\\varphi'}=\\angle ${texPoint(first.point)}${texPoint(focus)}${texPoint(second.point)}`,
              ],
              note: tr('Угол этих перпендикуляров — линейный угол двугранного угла.{{0}}', [chosen]),
              cues: [planeCue(proof, context.planes[0], 'a'), planeCue(proof, context.planes[1], 'b'), ...trial.cues],
            });
            const angle = triangleAngle(proof, focus, first.point, second.point, context.kind === 'angle-planes');
            return {
              steps: combineSteps(context.membership, steps, angle.steps),
              answer: angle.answer,
              cues: [planeCue(proof, context.planes[0], 'a'), planeCue(proof, context.planes[1], 'b'), ...angle.cues],
              cosSq: angle.cosSq,
            };
          }, pair);
        }
    }
  return options.best();
}

/**
 * The plane a task names through a point of an edge, as the plane of the figure it coincides
 * with: `ASM` for `M` on `SC` is the diagonal section `ASC`. Two points of the line `SC` lie in
 * the plane, so the whole line does, `C` among its points; the step says it once, and every
 * perpendicular and projection after it is stated against the plane the figure names.
 * `null` when no point of the plane can be exchanged for a vertex.
 */
function samePlaneAs(proof: SchoolProof, plane: readonly Pt[]): { plane: Pt[]; steps: SolutionStep[] } | null {
  let current = [...plane];
  const steps: SolutionStep[] = [];
  for (let round = 0; round < 3 && !current.every((p) => proof.isNative(p)); round++) {
    const exchange = current.flatMap((point, index) => {
      const division = proof.isNative(point) ? undefined : proof.divisionOf(point);
      if (!division) return [];
      const others = current.filter((_p, i) => i !== index);
      return (
        [
          [division.a, division.b],
          [division.b, division.a],
        ] as [Pt, Pt][]
      ).flatMap(([kept, other]) => {
        if (
          !others.some((p) => p.id === kept.id) ||
          others.some((p) => p.id === other.id) ||
          !proof.isNative(other) ||
          vEq(point.position, kept.position)
        )
          return [];
        const next = current.map((p, i) => (i === index ? other : p));
        if (vIsZero(vCross(vSub(next[1].position, next[0].position), vSub(next[2].position, next[0].position)))) return [];
        return [{ index, point, kept, other, next, premises: division.steps }];
      });
    })[0];
    if (!exchange) break;
    const { point, kept, other, next } = exchange;
    steps.push(
      ...exchange.premises,
      proof.step(
        tr('Плоскость {{0}} — это плоскость {{1}}', [written(proof, current), written(proof, next)]),
        [`${texPoint(point)}\\in ${texSegment(kept, other)},\\qquad (${texWritten(proof, current)})=(${texWritten(proof, next)})`],
        tr(
          'Точки {{0}} и {{1}} лежат в плоскости {{2}}, поэтому и вся прямая {{3}} лежит в ней, в том числе {{4}}. Три точки {{5}} не лежат на одной прямой, значит, плоскость {{2}} — это плоскость {{5}}.',
          [
            displayName(kept.name),
            displayName(point.name),
            written(proof, current),
            name([kept, other]),
            displayName(other.name),
            written(proof, next),
          ],
        ),
        [planeCue(proof, next), segmentCue(kept, other, 'a')],
      ),
    );
    current = next;
  }
  return steps.length ? { plane: current, steps: combineSteps(steps) } : null;
}

/**
 * The distance from a point to a plane through a perpendicular the figure gives: a segment
 * from the point to a point of the plane that is perpendicular to two intersecting lines of
 * the plane (`schoolOrthogonality.ts`), each of them a premise of the figure. `BO` for `B` a
 * vertex of the base of a regular pyramid, `O` its centre and the plane `ASM` with `M` on
 * `SC`: `BO ⊥ AC` (the diagonals of a square) and `BO ⊥ SO` (the height), so `BO ⊥ (ASC)` —
 * no foot is found from three lengths. The plane is first replaced by the plane of the figure
 * it coincides with (`samePlaneAs`).
 */
export function distanceByFigurePerpendicular(proof: SchoolProof, point: Pt, plane: Pt[]): Projected | null {
  const named = samePlaneAs(proof, plane);
  const target = named?.plane ?? plane;
  const normal = vCross(vSub(target[1].position, target[0].position), vSub(target[2].position, target[0].position));
  if (vIsZero(normal)) return null;
  const options = new Candidates<Argument & { foot: Pt; height: LengthFact }>(proof);
  for (const foot of known(proof)) {
    if (foot.id === point.id || vEq(foot.position, point.position) || !vIsZero(vCross(normal, vSub(foot.position, point.position))))
      continue;
    options.attempt((proof) => {
      const membership = proof.planeMembership(foot, target);
      if (!membership) return null;
      const through = target.filter((p) => !vEq(p.position, foot.position)).map((p): Line => [foot, p]);
      const perpendicular = perpendicularToPlane(proof, [point, foot], target, through);
      if (!perpendicular) return null;
      const height = proof.length(point, foot);
      return { steps: combineSteps(named?.steps ?? [], membership, perpendicular, height.steps), answer: '', cues: [], foot, height };
    });
  }
  const best = options.best();
  return best ? { point: best.foot, height: best.height, steps: best.steps } : null;
}

/**
 * The angle of a line with a plane through a plane of the figure that is perpendicular to it.
 * Take a line `ℓ` of the figure parallel to the given one that meets the given plane at `V`, and
 * a line `e` of the given plane that is perpendicular to two intersecting lines of a plane `Π`
 * through `ℓ`: then `Π ⊥ e`, so `Π` is perpendicular to the given plane, and the projection of
 * `ℓ` on it is the line `VO` along which they meet. The angle `φ` is read in the right triangle
 * `WVO`. For `AA₁` and the plane `BDC₁` of a cube: `CC₁ ∥ AA₁`, `BD ⊥ AC` and `BD ⊥ CC₁`, so
 * `(ACC₁) ⊥ (BDC₁)`, the projection of `CC₁` is `C₁O` and `sin φ = CO / C₁O`. The answer is
 * the sine of the angle, as in the general argument.
 */
export function angleByPerpendicularPlane(proof: SchoolProof, line: Line, given: Pt[]): Argument | null {
  const named = samePlaneAs(proof, given),
    plane = named?.plane ?? given;
  const normal = vCross(vSub(plane[1].position, plane[0].position), vSub(plane[2].position, plane[0].position));
  const direction = vSub(line[1].position, line[0].position);
  if (vIsZero(normal) || radIsZero(vDot(direction, normal)) || !plane.every((p) => proof.isNative(p))) return null;
  const inPlane = (p: Pt) => radIsZero(vDot(vSub(p.position, plane[0].position), normal));
  const index = (p: Pt) => proof.vertices.findIndex((q) => q.id === p.id);
  const planeName = written(proof, plane);
  const options = new Candidates<Argument>(proof);
  for (const [i, j] of [
    [0, 1],
    [0, 2],
    [1, 2],
  ]) {
    const e: Line = [plane[i], plane[j]];
    for (const v of proof.vertices)
      for (const far of proof.vertices) {
        if (!inPlane(v) || inPlane(far) || !vParallel(vSub(far.position, v.position), direction)) continue;
        const parallel = nativeParallel(proof, line[0], line[1], v, far);
        const along = parallel && perpendicularClaim(proof, [v, far], e);
        if (!parallel || !along) continue;
        for (const x of proof.vertices)
          for (const f of [
            [far, x],
            [v, x],
          ] as Line[]) {
            // Π = (V, W, x) holds ℓ and f; e and f are the diagonals of one face, which meet at O.
            const ring = [e[0], f[0], e[1], f[1]];
            if (x.id === v.id || x.id === far.id || vIsZero(vCross(vSub(far.position, v.position), vSub(x.position, v.position)))) continue;
            if (new Set(ring.map((p) => p.id)).size !== 4 || !proof.facts.rectangleNote(ring)) continue;
            options.attempt((proof) => {
              const across = perpendicularClaim(proof, f, e);
              if (!across) return null;
              const face = proof.displayCycle(ring);
              const centre = proof.parallelogramCentre(face[0], face[1], face[2], face[3], {
                lines: [],
                note: proof.facts.rectangleNote(ring)!,
              });
              const pi = [v, far, x].sort((one, other) => index(one) - index(other));
              const o = centre.point,
                onE = proof.lineMembership(o, e[0], e[1]),
                inPi = proof.planeMembership(o, pi);
              if (vEq(o.position, v.position) || !onE || !inPi) return null;
              // The right angle of the triangle WVO: at W (the hypotenuse VO) or at O (the hypotenuse VW).
              const triangle = (
                [
                  [far, v, o],
                  [o, v, far],
                ] as [Pt, Pt, Pt][]
              ).flatMap(([corner, a, b]) => {
                const stated = proof.statedRight(corner, a, b),
                  premise = stated ? [stated] : proof.figureRight(corner, a, b);
                return premise ? [{ corner, hypotenuse: corner.id === far.id ? [v, o] : [v, far], premise }] : [];
              })[0];
              if (!triangle) return null;
              const leg = proof.length(far, o),
                other = proof.length(v, far);
              // The hypotenuse VO is found from the legs; VW is the leg already measured.
              const throughLegs = triangle.corner.id === far.id;
              const long = throughLegs ? { sq: radAdd(leg.sq, other.sq), steps: combineSteps(leg.steps, other.steps) } : other;
              const sine = divideRoots(rootValue(leg.sq), rootValue(long.sq));
              const piName = written(proof, pi);
              const perpendicularPlanes = claimsStep(
                proof,
                tr('Плоскость {{0}} перпендикулярна плоскости {{1}}', [piName, planeName]),
                [along, across],
                {
                  opening: parallel.flatMap((step) => step.lines),
                  lead: parallel.map((step) => step.note ?? '').join(' '),
                  lines: [
                    `${texSegment(...e)}\\perp (${texWritten(proof, pi)})`,
                    `(${texWritten(proof, pi)})\\perp (${texWritten(proof, plane)})`,
                  ],
                  note: tr(
                    '{{0}} ⊥ двум пересекающимся прямым плоскости {{1}}, значит, {{0}} ⊥ {{1}}. Плоскость {{2}} содержит {{0}}, поэтому {{2}} ⊥ {{1}}.',
                    [name(e), piName, planeName],
                  ),
                  cues: [planeCue(proof, pi, 'a'), planeCue(proof, plane, 'b'), segmentCue(...e, 'result')],
                },
              );
              const [h0, h1] = triangle.hypotenuse;
              // Parallel lines make equal angles with a plane; the perpendicular from W to the given plane lies in the perpendicular plane Π, so it falls on VO.
              const sameLine = line.some((p) => p.id === v.id) && line.some((p) => p.id === far.id);
              const projection =
                (sameLine
                  ? ''
                  : tr('{{0}} ∥ {{1}}, а значит, углы с плоскостью {{2}} равны.', [name(line), name([v, far]), planeName]) + ' ') +
                tr(
                  'Так как {{0}} ⊥ {{1}}, перпендикуляр из {{2}} к плоскости {{1}} лежит в {{0}} и падает на {{3}}: {{3}} — проекция {{4}}, φ = ∠{{5}}.',
                  [piName, planeName, displayName(far.name), name([v, o]), name([v, far]), name([far, v, o])],
                );
              // The tangent of the right angle at the far end needs no hypotenuse: the leg opposite φ over the leg beside it.
              const byTangent = throughLegs && sine.exact !== null && preferredAngle('arcsin', sine.exact).fn === 'arctg';
              const tangentValue = byTangent ? divideRoots(rootValue(leg.sq), rootValue(other.sq)) : null;
              const triangleName = name([far, v, o]);
              const reading = byTangent
                ? tr('В прямоугольном треугольнике {{0}}: tg φ = {{1}} : {{2}}.', [triangleName, name([far, o]), name([v, far])])
                : throughLegs
                  ? tr('В прямоугольном треугольнике {{0}}: {{1}}² = {{2}}² + {{3}}², sin φ = {{3}} : {{1}}.', [
                      triangleName,
                      name([h0, h1]),
                      name([v, far]),
                      name([far, o]),
                    ])
                  : tr('В прямоугольном треугольнике {{0}} sin φ — отношение катета {{1}} к гипотенузе {{2}}.', [
                      triangleName,
                      name([far, o]),
                      name([h0, h1]),
                    ]);
              const right = triangle.premise.at(-1)!;
              // The right angle is said in this step when the sentence still fits, otherwise in a step of its own.
              const tangent = byTangent ? '' : tangentNote('arcsin', sine);
              const folded = fitsNote(`${right.note ?? ''} ${projection} ${reading}${tangent}`);
              const closing = proof.step(
                tr('Угол между {{0}} и плоскостью {{1}}', [name(line), written(proof, given)]),
                [
                  ...(folded ? right.lines : []),
                  `(${texWritten(proof, pi)})\\cap (${texWritten(proof, plane)})=${texSegment(v, o)}`,
                  `\\varphi=\\angle ${texPoint(far)}${texPoint(v)}${texPoint(o)}`,
                  ...(tangentValue
                    ? [`\\operatorname{tg}\\varphi=\\dfrac{${texSegment(far, o)}}{${texSegment(v, far)}}=${tangentValue.tex}`]
                    : [
                        ...(throughLegs
                          ? [
                              `${texSegment(v, o)}^2=${texSegment(v, far)}^2+${texSegment(far, o)}^2`,
                              ...substitutionLines(
                                `${texSegment(v, o)}^2`,
                                [substitutedTerm(other.sq), substitutedTerm(leg.sq)],
                                radToTex(long.sq),
                              ),
                              `${texSegment(v, o)}=${rootValue(long.sq).tex}`,
                            ]
                          : []),
                        `\\sin\\varphi=\\dfrac{${texSegment(far, o)}}{${texSegment(h0, h1)}}=${sine.tex}`,
                        ...tangentLines('arcsin', sine),
                      ]),
                ],
                folded ? `${right.note ?? ''} ${projection} ${reading}${tangent}` : `${projection} ${reading}${tangent}`,
                [
                  planeCue(proof, plane),
                  segmentCue(...line, 'a'),
                  segmentCue(v, far),
                  segmentCue(v, o, 'result'),
                  // The angle the step names, and the right angle of the triangle it is read in.
                  { kind: 'angle', at: v.position, toward1: far.position, toward2: o.position, color: 'result', label: 'φ' },
                  {
                    kind: 'angle',
                    at: triangle.corner.position,
                    toward1: v.position,
                    toward2: (triangle.corner.id === far.id ? o : far).position,
                    color: 'a',
                  },
                ],
              );
              const premises = folded ? triangle.premise.slice(0, -1) : triangle.premise;
              return {
                steps: combineSteps(named?.steps ?? [], centre.steps, onE, inPi, perpendicularPlanes, premises, long.steps, [closing]),
                answer: `\\varphi = ${angleFromValue('arcsin', sine).tex}`,
                cues: closing.cues,
              };
            });
          }
      }
  }
  return options.best();
}

/** The ways two segments of the figure are parallel and equal by its definition, word for word. */
const EQUAL_BY_DEFINITION: ReadonlySet<string> = new Set(['template-edges', 'lateral-edges', 'corresponding-bases']);

/**
 * The angle between two lines that are the diagonals of a parallelogram of the figure: they
 * meet at the common midpoint, and the angle stands in a triangle of half-diagonals and a side.
 * `ABC₁D₁` of a box is a parallelogram because `AB` and `D₁C₁` are parallel edges.
 */
export function angleBetweenDiagonals(proof: SchoolProof, first: Line, second: Line): Argument | null {
  const [a, c] = first,
    [b, d] = second;
  const corners = [a, b, c, d];
  if (new Set(corners.map((p) => p.id)).size !== 4 || !corners.every((p) => proof.isNative(p))) return null;
  // The two pairs of opposite sides of the quadrilateral abcd.
  for (const [[p, q], [r, s]] of [
    [
      [a, b],
      [d, c],
    ],
    [
      [b, c],
      [a, d],
    ],
  ] as [Pt, Pt][][]) {
    const premise = proof.facts.parallel(p, q, r, s);
    if (!premise) continue;
    // Each pair of sides is argued on a fork: one that does not give the angle leaves nothing in the proof.
    const found = tryOnFork(proof, (proof) => {
      let equality: SolutionStep[] = [];
      if (!EQUAL_BY_DEFINITION.has(premise.kind)) {
        try {
          const one = proof.length(p, q),
            other = proof.length(r, s);
          if (!radEq(one.sq, other.sq)) return null;
          equality = combineSteps(one.steps, other.steps);
        } catch (error) {
          if (!(error instanceof SchoolProofError)) throw error;
          return null;
        }
      }
      try {
        const centre = proof.parallelogramCentre(a, b, c, d, {
          lines: [`${texSegment(p, q)}\\parallel ${texSegment(r, s)},\\qquad ${texSegment(p, q)}=${texSegment(r, s)}`],
          note: tr('{{0}} и {{1}} — {{2}}: они параллельны и равны, поэтому {{3}} — параллелограмм.', [
            name([p, q]),
            name([r, s]),
            premise.text,
            name(corners),
          ]),
          premises: equality,
        });
        // The acute angle: rays whose scalar product is not negative, so no opposite ray is built.
        const options = new Candidates<Argument>(proof);
        for (const x of [a, c])
          for (const y of [b, d]) {
            if (radSign(vDot(vSub(x.position, centre.point.position), vSub(y.position, centre.point.position))) < 0) continue;
            options.attempt((proof) => {
              const angle = triangleAngle(proof, centre.point, x, y, true);
              return { steps: combineSteps(centre.steps, angle.steps), answer: angle.answer, cues: angle.cues };
            });
          }
        return options.best();
      } catch (error) {
        if (!(error instanceof SchoolProofError)) throw error;
        return null;
      }
    });
    if (found) return found;
  }
  return null;
}

/**
 * The distance from a point of a face to a plane through an edge of the figure that is
 * perpendicular to that face: the perpendicular lies in the face. The plane `AA₁C₁` of a box
 * stands on the base along `AC`; the distance from `B` to it is the altitude `BH` of the base
 * triangle `ABC`, which is perpendicular to `AC` and to the edge `AA₁`.
 */
export function distanceToEdgePlane(proof: SchoolProof, point: Pt, plane: Pt[]): Projected | null {
  const natives = plane.filter((p) => proof.isNative(p));
  if (natives.length !== 3) return null;
  for (const [x, y, z] of [
    [0, 1, 2],
    [0, 2, 1],
    [1, 2, 0],
  ].map(([i, j, k]) => [natives[i], natives[j], natives[k]])) {
    const axis = edgeAxis(proof, [x, y]);
    if (!axis) continue;
    const held = faceHolding(proof, axis, [point]);
    if (!held) continue;
    // Where each point of the plane stands over the face: itself, or the vertex under/over it.
    const trace: Pt[] = [];
    for (const p of [x, y, z]) {
      const under = proof.vertices.find(
        (v) =>
          radEq(v.position[axis], held.face[0].position[axis]) &&
          (['x', 'y', 'z'] as const).every((k) => k === axis || radEq(v.position[k], p.position[k])),
      );
      if (under && !trace.some((t) => t.id === under.id)) trace.push(under);
    }
    if (trace.length !== 2) continue;
    try {
      // On a fork: a foot or a claim that does not lead to the plane leaves nothing in the proof.
      const found = tryOnFork(proof, (proof) => {
        const drop = proof.footLine(point, trace[0], trace[1]);
        if (radIsZero(drop.height.sq)) return null;
        const claim = perpendicularClaim(proof, [x, y], [point, drop.foot]);
        if (!claim) return null;
        const planeName = written(proof, plane);
        const steps = claimsStep(proof, tr('Перпендикуляр {{0}} к плоскости {{1}}', [name([point, drop.foot]), planeName]), [claim], {
          opening: [`${texSegment(point, drop.foot)}\\perp ${texSegment(trace[0], trace[1])}`],
          lead: tr('Плоскость {{0}} проходит через ребро {{1}}, перпендикулярное плоскости {{2}}, и пересекает её по прямой {{3}}.', [
            planeName,
            name([x, y]),
            written(proof, held.face),
            name(trace),
          ]),
          lines: [`${texSegment(point, drop.foot)}\\perp (${texWritten(proof, plane)})`],
          note: tr('{{0}} перпендикулярна двум пересекающимся прямым плоскости: {{1}} и {{2}}.', [
            name([point, drop.foot]),
            name(trace),
            name([x, y]),
          ]),
          cues: [planeCue(proof, plane), segmentCue(trace[0], trace[1], 'a'), segmentCue(point, drop.foot, 'result')],
        });
        return { point: drop.foot, height: drop.height, steps: combineSteps(held.steps, drop.steps, steps) };
      });
      if (found) return found;
    } catch (error) {
      if (!(error instanceof SchoolProofError)) throw error;
    }
  }
  return null;
}

/**
 * The distance from a point `M` of a segment `XY` to a plane, as a share of the height of `Y`:
 * `X` lies in the plane, `YO` is the perpendicular from `Y` (the height of the pyramid, the
 * edge of the prism), and `M` divides `XY` at `XM : XY = t`. The line through `M` parallel to
 * `YO` meets `XO` at `M₁`; being parallel to a perpendicular to the plane it is perpendicular
 * to it too, and the triangles `XMM₁` and `XYO` are similar, so `MM₁ = t · YO`. For the
 * midpoint of the edge `AD` of a regular tetrahedron: `MM₁ = ½ · DO`. A point on the
 * perpendicular itself, one beyond the segment (`t` outside `0 < t < 1`) and an end of the
 * segment in the plane are left to the other routes.
 */
export function distanceByHeightShare(proof: SchoolProof, point: Pt, plane: Pt[]): Projected | null {
  const division = proof.divisionOf(point);
  if (!division) return null;
  const exactPlane = planeFromPoints(plane[0].position, plane[1].position, plane[2].position);
  if (!exactPlane) return null;
  for (const ray of [
    { anchor: division.a, other: division.b, t: division.t },
    { anchor: division.b, other: division.a, t: radSub(radFromInt(1), division.t) },
  ]) {
    if (radSign(ray.t) <= 0 || radSign(radSub(ray.t, radFromInt(1))) >= 0) continue;
    const anchored = proof.planeMembership(ray.anchor, plane);
    if (!anchored) continue;
    try {
      const found = tryOnFork(proof, (proof) => {
        const top = projection(proof, ray.other, plane);
        if (radIsZero(top.height.sq) || vEq(top.point.position, ray.anchor.position)) return null;
        const foot = proof.divide(ray.anchor, top.point, ray.t, 'H');
        const exact = footOnPlane(point.position, exactPlane);
        if (!exact || !vEq(exact, foot.position)) return null;
        const sq = radMul(radMul(ray.t, ray.t), top.height.sq);
        const step = perpendicularByShare(proof, point, plane, ray, top.point, foot, ray.t, top.height.sq, sq, null);
        return {
          point: foot,
          height: { a: point, b: foot, sq, steps: combineSteps(top.steps, anchored, division.steps, [step]) },
          steps: combineSteps(top.steps, anchored, division.steps, [step]),
        };
      });
      if (found) return found;
    } catch (error) {
      if (!(error instanceof SchoolProofError)) throw error;
    }
  }
  return null;
}

/**
 * The distance between two skew lines through a segment of the figure parallel to one of them:
 * the plane through the first line and that segment is parallel to the second line, so the
 * distance is that from a point of the second line to the plane. No point is carried to
 * a vertex, no parallelogram built — the figure's own edge does it.
 */
export function distanceBetweenSkewLines(proof: SchoolProof, first: Line, second: Line): Argument | null {
  const options = new Candidates<Argument>(proof);
  for (const [carrier, other] of [
    [first, second],
    [second, first],
  ] as [Line, Line][])
    for (const p of carrier) {
      if (!proof.isNative(p)) continue;
      for (const q of proof.vertices) {
        if (q.id === p.id || carrier.some((c) => c.id === q.id)) continue;
        const plane = [carrier[0], carrier[1], q];
        if (vIsZero(vCross(vSub(carrier[1].position, carrier[0].position), vSub(q.position, carrier[0].position)))) continue;
        const parallel = proof.facts.parallel(p, q, other[0], other[1]);
        if (!parallel) continue;
        for (const target of other) {
          options.attempt((proof) => {
            const aside = distanceToEdgePlane(proof, target, plane);
            const projected = aside ?? projection(proof, target, plane);
            const foot = projected.point;
            const reason = proof.step(
              tr('{{0}} ∥ {{1}}', [name([p, q]), name(other)]),
              [`${texSegment(p, q)}\\parallel ${texSegment(...other)}`],
              `${parallel.text.charAt(0).toUpperCase()}${parallel.text.slice(1)}.`,
              [segmentCue(p, q), segmentCue(...other, 'b')],
            );
            const closing = proof.step(
              tr('Расстояние от {{0}} до плоскости {{1}}', [displayName(target.name), written(proof, plane)]),
              [
                `${texSegment(...other)}\\parallel ${texSegment(p, q)}\\subset (${texWritten(proof, plane)})`,
                `d=${texSegment(target, foot)}=${rootValue(projected.height.sq).tex}`,
              ],
              tr(
                'Плоскость {{0}} содержит {{1}} и прямую {{2}}, параллельную {{3}}, поэтому {{3}} параллельна плоскости и все её точки равноудалены от неё. Расстояние между прямыми равно расстоянию от {{4}} до плоскости.',
                [written(proof, plane), name(carrier), name([p, q]), name(other), displayName(target.name)],
              ),
              [planeCue(proof, plane), segmentCue(...carrier, 'a'), segmentCue(...other, 'b'), segmentCue(target, foot, 'result')],
            );
            return {
              steps: combineSteps([reason], projected.steps, [closing]),
              answer: `d = ${lengthAnswer(rootValue(projected.height.sq))}`,
              cues: closing.cues,
            };
          });
        }
      }
    }
  return options.best();
}

/** What the task asks about, for an angle the figure itself is defined by. */
export type GivenAngleAsk =
  | { kind: 'planes'; planes: [Pt[], Pt[]] }
  | { kind: 'dihedral'; edge: Pt[]; sides: [Pt, Pt] }
  | { kind: 'line-plane'; line: Pt[]; plane: Pt[] };

/**
 * The angle the figure is defined by, asked for by name: a regular pyramid given by the
 * inclination of its lateral face (or edge) to the base. The angle between the plane of a
 * lateral face and the plane of the base is that inclination — it is the figure's definition,
 * not a result to derive from a height that was itself derived from it. The shape is read from
 * the planes the task names; coordinates only confirm that the angle asked for is the given one.
 */
export function angleGivenByFigure(proof: SchoolProof, ask: GivenAngleAsk): Argument | null {
  if (proof.templateId !== 'pyramid') return null;
  const parameters = proof.templateParameters;
  const mode = parameters.heightMode;
  const vertices = proof.vertices,
    n = vertices.length - 1,
    apex = vertices[n],
    base = vertices.slice(0, n);
  const inclination =
    mode === 'face-inclination' ? parameters.faceInclination : mode === 'edge-inclination' ? parameters.edgeInclination : undefined;
  if (!inclination || (ask.kind === 'line-plane') !== (mode === 'edge-inclination')) return null;
  const degrees = rat(BigInt(inclination));
  const cosine = cosDeg(degrees),
    sineSq = radSub(radFromInt(1), radMul(cosine, cosine));
  const inBase = (points: readonly Pt[]) => points.every((point) => proof.planeMembership(point, base.slice(0, 3)) !== null);
  const squareOf = (value: Rad) => radMul(value, value);
  const norm = (u: V3) => vDot(u, u);
  let cues: Cue[], title: string, note: string;
  if (ask.kind === 'line-plane') {
    const [p, q] = ask.line;
    const edge = [p, q].find((point) => point.id === apex.id),
      foot = [p, q].find((point) => base.some((b) => b.id === point.id));
    if (!edge || !foot || !inBase(ask.plane)) return null;
    const normal = vCross(vSub(base[1].position, base[0].position), vSub(base[2].position, base[0].position)),
      along = vSub(edge.position, foot.position);
    if (!radEq(squareOf(vDot(along, normal)), radMul(sineSq, radMul(norm(along), norm(normal))))) return null;
    title = tr('Угол бокового ребра с основанием задан условием');
    note = tr(
      'Пирамида задана углом наклона бокового ребра к плоскости основания, и {{0}} — боковое ребро, а {{1}} — плоскость основания: угол, о котором спрашивает задача, совпадает с заданным.',
      [name([edge, foot]), written(proof, ask.plane)],
    );
    cues = [planeCue(proof, base.slice(0, 3)), segmentCue(foot, edge, 'a')];
  } else {
    const [first, second] =
      ask.kind === 'planes'
        ? ask.planes
        : [
            [ask.edge[0], ask.edge[1], ask.sides[0]],
            [ask.edge[0], ask.edge[1], ask.sides[1]],
          ];
    const side = base.findIndex((point, index) => {
      const next = base[(index + 1) % n];
      return (
        first.every((p) => proof.planeMembership(p, [apex, point, next]) !== null) &&
        second.every((p) => proof.planeMembership(p, base.slice(0, 3)) !== null)
      );
    });
    if (side < 0) return null;
    const face = [apex, base[side], base[(side + 1) % n]];
    const normalOf = (points: readonly Pt[]) =>
      vCross(vSub(points[1].position, points[0].position), vSub(points[2].position, points[0].position));
    const m = normalOf(face),
      k = normalOf(base);
    if (!radEq(squareOf(vDot(m, k)), radMul(radMul(cosine, cosine), radMul(norm(m), norm(k))))) return null;
    title = tr('Угол между боковой гранью и основанием задан условием');
    note = tr(
      'Пирамида задана углом наклона боковой грани к плоскости основания. Плоскость {{0}} — боковая грань, плоскость {{1}} — основание: угол, о котором спрашивает задача, совпадает с заданным.',
      [written(proof, face), written(proof, base.slice(0, 3))],
    );
    cues = [planeCue(proof, face, 'a'), planeCue(proof, base.slice(0, 3), 'b')];
  }
  const value = { exact: cosine, tex: radToTex(cosine), approx: radToNumber(cosine) };
  const step = proof.step(title, [`\\varphi=${inclination}^\\circ`], note, cues);
  return { steps: [step], answer: `\\varphi = ${angleFromValue('arccos', value).tex}`, cues };
}
