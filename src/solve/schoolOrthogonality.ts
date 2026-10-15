import { tr } from '../i18n/messages';
/**
 * Perpendiculars the figure's own definition gives, as claims a step can rest on.
 *
 * The shorter school arguments (a line against a plane, a dihedral angle, a distance to a
 * vertical plane) stand on a handful of facts a textbook states without proof: an edge of a
 * box or a right prism is perpendicular to the plane of the face it does not lie in and so to
 * every line of that plane, the diagonals of a square are perpendicular, a line perpendicular
 * to two intersecting lines of a plane is perpendicular to the plane. Coordinates here only
 * rule out the pairs that are not perpendicular at all; the reason that is printed is always
 * one of this closed list, never the observation (D-091).
 *
 * A fact is returned as a `Claim` — the formulas, the one sentence that says why, the cues and
 * the steps it rests on — rather than as a step of its own: the arguments say two or three
 * such facts in one step (“AC ⊥ (BDB₁)”), which is how a textbook writes them, and split them
 * into steps only when the sentence would outgrow the explanation column.
 */
import { displayName } from '../math/format';
import { radEq, radIsZero } from '../math/rad';
import { vCross, vDot, vIsZero, vSub } from '../math/vec3';
import { SchoolProof } from './schoolProof';
import { combineSteps, segmentCue, texPoint, texSegment } from './schoolText';
import { type Cue, type Pt, type SolutionStep, fitsNote } from './types';

export type Line = readonly [Pt, Pt];

/** A fact stated by the figure's definition. */
export interface Claim {
  /** What the claim is called when it has a step of its own. */
  title: string;
  /** The formulas that state it. */
  lines: string[];
  /** The sentence that says why it holds. */
  note: string;
  cues: Cue[];
  /** The steps it rests on: memberships and lengths. They stand before the step that says the claim. */
  before: SolutionStep[];
  /** The right angles the lines of the claim state besides the one it is called by: at `at` between the rays to the two points. */
  stated?: { at: Pt; rays: [Pt, Pt] }[];
}

const plain = (proof: SchoolProof, points: readonly Pt[]): string =>
  proof
    .written(points)
    .map((p) => displayName(p.name))
    .join('');
const tex = (proof: SchoolProof, points: readonly Pt[]): string => proof.written(points).map(texPoint).join('');
const segmentName = (a: Pt, b: Pt): string => displayName(a.name) + displayName(b.name);

type Axis = 'x' | 'y' | 'z';

/**
 * The axis a segment between two vertices of the figure runs along, when that is one of the
 * directions the figure's definition makes perpendicular to a family of planes: any edge
 * direction of a cube or a box, the lateral edges of a prism.
 */
export function edgeAxis(proof: SchoolProof, line: Line): Axis | null {
  if (!line.every((p) => proof.isNative(p))) return null;
  const direction = vSub(line[1].position, line[0].position);
  const axes: Axis[] = ['cube', 'box'].includes(proof.templateId) ? ['x', 'y', 'z'] : proof.templateId === 'prism' ? ['z'] : [];
  return (
    axes.find(
      (axis) => !radIsZero(direction[axis]) && (['x', 'y', 'z'] as const).every((other) => other === axis || radIsZero(direction[other])),
    ) ?? null
  );
}

/**
 * The faces of the figure that are perpendicular to `axis`: three vertices of a face whose
 * plane the axis is normal to, in the figure's own order. A pyramid's base counts only for its
 * vertical axis, which no edge of it runs along.
 */
function facesAcross(proof: SchoolProof, axis: Axis): Pt[][] {
  const groups: Pt[][] = [];
  for (const vertex of proof.vertices) {
    const group = groups.find((members) => radEq(members[0].position[axis], vertex.position[axis]));
    if (group) group.push(vertex);
    else groups.push([vertex]);
  }
  return groups.filter((group) => group.length >= 3).map((group) => group.slice(0, 3));
}

/** A face perpendicular to `axis` that holds every one of `points`, with the proof that it does. */
export function faceHolding(proof: SchoolProof, axis: Axis, points: readonly Pt[]): { face: Pt[]; steps: SolutionStep[] } | null {
  for (const face of facesAcross(proof, axis)) {
    const memberships = points.map((point) => proof.planeMembership(point, face));
    if (memberships.every((found) => found !== null)) return { face, steps: combineSteps(...(memberships as SolutionStep[][])) };
  }
  return null;
}

/**
 * Whether the figure's definition makes the edge `edge` perpendicular to the plane of a face
 * across its axis, in the sentence that says so for this figure.
 */
function edgeNote(proof: SchoolProof, edge: Line, face: readonly Pt[], inside: string): string {
  const solid = proof.templateId === 'cube' ? tr('куба') : tr('прямоугольного параллелепипеда');
  return proof.templateId === 'prism'
    ? tr(
        'Боковое ребро {{0}} прямой призмы перпендикулярно плоскости основания {{1}}, а значит, и любой прямой этой плоскости: {{2}} лежит в ней.',
        [segmentName(...edge), plain(proof, face), inside],
      )
    : tr('Ребро {{0}} {{1}} перпендикулярно плоскости грани {{2}}, а значит, и любой прямой этой плоскости: {{3}} лежит в ней.', [
        segmentName(...edge),
        solid,
        plain(proof, face),
        inside,
      ]);
}

/** What makes a face a square without measuring it, in the words of the sentence: a face of a cube, a base of a regular prism or pyramid. */
function squareByDefinition(proof: SchoolProof, ring: readonly Pt[]): string | null {
  if (!proof.facts.rectangleNote(ring)) return null;
  if (proof.templateId === 'cube') return tr('грань куба');
  const n = proof.vertices.length / (proof.templateId === 'prism' ? 2 : 1);
  const inBase = (base: readonly Pt[]) => ring.every((p) => base.some((q) => q.id === p.id));
  if (
    proof.templateId === 'prism' &&
    ring.length === 4 &&
    n === 4 &&
    (inBase(proof.vertices.slice(0, 4)) || inBase(proof.vertices.slice(4)))
  )
    return tr('основание правильной призмы');
  if (proof.templateId === 'pyramid' && ring.length === 4 && inBase(proof.vertices.slice(0, 4)) && proof.vertices.length === 5)
    return tr('основание правильной пирамиды');
  return null;
}

/**
 * Two lines are perpendicular by the figure's definition, whether or not they meet:
 * 1. they leave one point and the figure gives the right angle there (`figureRight`);
 * 2. one is an edge of a box or a lateral edge of a right prism and the other lies in a face
 *    plane across it (a perpendicular to a plane is perpendicular to all its lines);
 * 2b. one is the height of a regular pyramid and the other lies in the plane of the base;
 * 3. they are the diagonals of a square face, or parts of them.
 */
export function perpendicularClaim(proof: SchoolProof, first: Line, second: Line): Claim | null {
  const along = (line: Line) => vSub(line[1].position, line[0].position);
  if (vIsZero(along(first)) || vIsZero(along(second)) || !radIsZero(vDot(along(first), along(second)))) return null;
  const title = tr('{{0}} ⊥ {{1}}', [segmentName(...first), segmentName(...second)]);
  // 1. A common end.
  for (const [a, x] of [
    [first[0], first[1]],
    [first[1], first[0]],
  ] as [Pt, Pt][])
    for (const [b, y] of [
      [second[0], second[1]],
      [second[1], second[0]],
    ] as [Pt, Pt][]) {
      if (a.id !== b.id) continue;
      const right = proof.figureRight(a, x, y);
      if (right) {
        const premise = right.at(-1)!;
        return { title, lines: premise.lines, note: premise.note ?? '', cues: premise.cues, before: right.slice(0, -1) };
      }
    }
  // 2. An edge across a face plane.
  for (const [edge, other] of [
    [first, second],
    [second, first],
  ] as [Line, Line][]) {
    const axis = edgeAxis(proof, edge);
    if (!axis) continue;
    const held = faceHolding(proof, axis, other);
    if (!held) continue;
    return {
      title,
      lines: [`${texSegment(...edge)}\\perp ${texSegment(...other)}`],
      note: edgeNote(proof, edge, held.face, segmentName(...other)),
      cues: [
        segmentCue(...edge, 'a'),
        segmentCue(...other, 'b'),
        { kind: 'polygon', points: held.face.map((p) => p.position), color: 'aux' },
      ],
      before: held.steps,
    };
  }
  // 2b. The height of a regular pyramid across a line of the base plane, wherever that line lies.
  const apex = proof.templateId === 'pyramid' ? proof.vertices.at(-1) : undefined,
    centre = proof.regularBase;
  if (apex && centre)
    for (const [height, other] of [
      [first, second],
      [second, first],
    ] as [Line, Line][]) {
      if (!height.every((p) => vIsZero(vCross(vSub(p.position, apex.position), vSub(centre.center.position, apex.position))))) continue;
      const memberships = other.map((point) => proof.planeMembership(point, centre.vertices.slice(0, 3)));
      if (memberships.some((found) => found === null)) continue;
      return {
        title,
        lines: [`${texSegment(...height)}\\perp ${texSegment(...other)}`],
        note: tr(
          'Высота {{0}} правильной пирамиды перпендикулярна плоскости основания {{1}}, а значит, и любой прямой этой плоскости: {{2}} лежит в ней.',
          [segmentName(apex, centre.center), plain(proof, centre.vertices), segmentName(...other)],
        ),
        cues: [
          segmentCue(...height, 'a'),
          segmentCue(...other, 'b'),
          { kind: 'polygon', points: centre.vertices.map((p) => p.position), color: 'aux' },
        ],
        before: combineSteps(centre.steps, ...(memberships as SolutionStep[][])),
      };
    }
  // 3. The diagonals of a square, or parts of them: BO ⊥ AC for O the centre of the square ABCD.
  const carriers = (line: Line): Line[] =>
    line.every((p) => proof.isNative(p))
      ? [line]
      : proof.vertices.flatMap((u) =>
          proof.vertices
            .filter((v) => u.id < v.id && line.every((p) => vIsZero(vCross(vSub(p.position, u.position), vSub(v.position, u.position)))))
            .map((v): Line => [u, v]),
        );
  // A point of a diagonal that is not a vertex is on it by the figure's own construction (the centre halves it).
  const lying = (part: Line, carrier: Line): SolutionStep[] | null => {
    const steps = part.filter((p) => !proof.isNative(p)).map((p) => proof.lineMembership(p, carrier[0], carrier[1]));
    return steps.some((found) => found === null) ? null : combineSteps(...(steps as SolutionStep[][]));
  };
  for (const one of carriers(first))
    for (const two of carriers(second)) {
      const ring = [one[0], two[0], one[1], two[1]];
      if (new Set(ring.map((p) => p.id)).size !== 4 || !proof.facts.rectangleNote(ring)) continue;
      const onFirst = lying(first, one),
        onSecond = lying(second, two);
      if (!onFirst || !onSecond) continue;
      const parts = (
        [
          [first, one],
          [second, two],
        ] as [Line, Line][]
      ).filter(([part]) => !part.every((p) => proof.isNative(p)));
      const onParts = parts
        .map(([part, carrier]) => tr(' {{0}} лежит на диагонали {{1}}.', [segmentName(...part), segmentName(...carrier)]))
        .join('');
      const cues: Cue[] = [
        { kind: 'polygon', points: ring.map((p) => p.position), color: 'aux' },
        segmentCue(...first, 'a'),
        segmentCue(...second, 'b'),
      ];
      const lines = [`${texSegment(...first)}\\perp ${texSegment(...second)}`];
      // The face of a cube and the base of a regular prism or pyramid are squares by the figure's definition: no side is measured.
      const given = squareByDefinition(proof, ring);
      if (given)
        return {
          title,
          lines,
          note: tr('{{0}} — {{1}}, то есть квадрат, а диагонали квадрата перпендикулярны.', [plain(proof, ring), given]) + onParts,
          cues,
          before: combineSteps(onFirst, onSecond),
        };
      try {
        const side = proof.length(ring[0], ring[1]),
          next = proof.length(ring[1], ring[2]);
        if (radEq(side.sq, next.sq)) {
          return {
            title,
            lines,
            note:
              tr('{{0}} — квадрат: у него равны смежные стороны и все углы прямые, а диагонали квадрата перпендикулярны.', [
                plain(proof, ring),
              ]) + onParts,
            cues,
            before: combineSteps(side.steps, next.steps, onFirst, onSecond),
          };
        }
      } catch {
        /* the lengths of the sides are not derivable here: no claim */
      }
    }
  return null;
}

/**
 * A step that says a fact or two and what follows from them, split into the facts' own steps
 * when one sentence would not fit the explanation column. `opening` is what the step says
 * before the facts (the edge two planes share), `lead` the sentence that goes with it.
 */
export function claimsStep(
  proof: SchoolProof,
  title: string,
  said: readonly Claim[],
  conclusion: { opening?: string[]; lead?: string; lines: string[]; note: string; cues: Cue[] },
): SolutionStep[] {
  // A claim whose every formula an earlier claim already writes (the right angle a later proof
  // of three perpendiculars contains) is not said twice.
  const claims = said.filter(
    (claim, index) => !claim.lines.every((line) => said.slice(0, index).some((earlier) => earlier.lines.includes(line))),
  );
  const note = [conclusion.lead, ...claims.map((claim) => claim.note), conclusion.note].filter(Boolean).join(' ');
  const before = combineSteps(...claims.map((claim) => claim.before));
  if (fitsNote(note)) {
    const lines = [...new Set([...(conclusion.opening ?? []), ...claims.flatMap((claim) => claim.lines), ...conclusion.lines])];
    const step = proof.step(title, lines, note, [...claims.flatMap((claim) => claim.cues), ...conclusion.cues]);
    for (const claim of claims) for (const right of claim.stated ?? []) proof.stateRight(right.at, right.rays, step);
    return combineSteps(before, [step]);
  }
  const parts = claims.map((claim) => {
    const step = proof.step(claim.title, claim.lines, claim.note, claim.cues);
    for (const right of claim.stated ?? []) proof.stateRight(right.at, right.rays, step);
    return step;
  });
  return combineSteps(before, parts, [
    proof.step(
      title,
      [...(conclusion.opening ?? []), ...conclusion.lines],
      [conclusion.lead, conclusion.note].filter(Boolean).join(' '),
      conclusion.cues,
    ),
  ]);
}

/**
 * A line is perpendicular to a plane by the figure's definition:
 * an edge across a face plane, or a line perpendicular to two intersecting lines of the plane
 * (the criterion of perpendicularity of a line and a plane), each by `perpendicularClaim`.
 * The two lines are taken from the sides of the triangle that names the plane and from `inPlane`,
 * lines the caller has shown to lie in it (the segments from the foot of the perpendicular to
 * the points that name the plane).
 */
export function perpendicularToPlane(
  proof: SchoolProof,
  line: Line,
  plane: readonly Pt[],
  inPlane: readonly Line[] = [],
): SolutionStep[] | null {
  const normal = vCross(vSub(plane[1].position, plane[0].position), vSub(plane[2].position, plane[0].position));
  if (vIsZero(normal) || !vIsZero(vCross(normal, vSub(line[1].position, line[0].position)))) return null;
  const axis = edgeAxis(proof, line);
  const held = axis && faceHolding(proof, axis, plane);
  if (axis && held && proof.isSimpleTemplatePlane([...plane])) {
    const solid = proof.templateId === 'cube' ? tr('куба') : tr('прямоугольного параллелепипеда');
    return combineSteps(held.steps, [
      proof.step(
        tr('{{0}} ⊥ плоскости {{1}}', [segmentName(...line), plain(proof, plane)]),
        [`${texSegment(...line)}\\perp (${tex(proof, plane)})`],
        proof.templateId === 'prism'
          ? tr('Боковое ребро {{0}} прямой призмы перпендикулярно плоскости основания {{1}}.', [segmentName(...line), plain(proof, plane)])
          : tr('Ребро {{0}} {{1}} перпендикулярно плоскости грани {{2}}.', [segmentName(...line), solid, plain(proof, plane)]),
        [segmentCue(...line, 'a'), { kind: 'polygon', points: plane.map((p) => p.position), color: 'b' }],
      ),
    ]);
  }
  const lines: Line[] = [[plane[0], plane[1]], [plane[0], plane[2]], [plane[1], plane[2]], ...inPlane];
  const pairs: [Line, Line][] = [];
  for (let i = 0; i < lines.length; i++)
    for (let j = i + 1; j < lines.length; j++) {
      if (!vIsZero(vCross(vSub(lines[i][1].position, lines[i][0].position), vSub(lines[j][1].position, lines[j][0].position))))
        pairs.push([lines[i], lines[j]]);
    }
  let best: { claims: Claim[]; size: number } | undefined;
  for (const [one, two] of pairs) {
    const first = perpendicularClaim(proof, line, one),
      second = first && perpendicularClaim(proof, line, two);
    if (!first || !second) continue;
    const size = combineSteps(first.before, second.before).length;
    if (!best || size < best.size) best = { claims: [first, second], size };
  }
  if (!best) return null;
  return claimsStep(proof, tr('{{0}} ⊥ плоскости {{1}}', [segmentName(...line), plain(proof, plane)]), best.claims, {
    lines: [`${texSegment(...line)}\\perp (${tex(proof, plane)})`],
    note: tr('Прямая {{0}} перпендикулярна двум пересекающимся прямым плоскости {{1}}, значит, перпендикулярна этой плоскости.', [
      segmentName(...line),
      plain(proof, plane),
    ]),
    cues: [segmentCue(...line, 'a'), { kind: 'polygon', points: plane.map((p) => p.position), color: 'b' }],
  });
}
