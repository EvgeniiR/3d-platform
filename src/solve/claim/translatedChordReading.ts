import { tr } from '../../i18n/messages';
import { radToTex, valueInContextTex } from '../../math/format';
import { RAD_ONE, radAsRat, radCmp, radSign, radSub } from '../../math/rad';
import { bigLcm } from '../../math/rational';
import { sameLine } from '../rules/pilotIncidence';
import type { SemanticExplanationNode, SemanticInference } from './semanticExplanationTypes';
import type { EvidenceRef, LineRef, RuleBinding } from './types';

type Boundary = Extract<RuleBinding, { kind: 'section.boundary' }>;

function faceTrace(node: SemanticExplanationNode, boundary: Boundary) {
  const cut = node.inferences.find(({ rule }) => rule === 'section.translated-chord-intercept');
  const b = cut?.binding;
  if (!cut || b?.kind !== 'section.translated-chord-intercept') return;
  if (
    !node.inferences.every(({ binding }) => {
      switch (binding.kind) {
        case 'section.translated-chord-direction':
          return binding.first === b.first && binding.second === b.second && binding.end === b.end;
        case 'section.translated-chord-intercept':
        case 'construction.parallel-intersection':
        case 'section.parallel-membership':
          return binding.point === b.point;
        default:
          return (
            binding.kind.startsWith('incidence.') ||
            binding.kind.startsWith('definition.') ||
            ['source.admit', 'section.native-face', 'section.plane-definition', 'construction.midpoint', 'construction.division'].includes(
              binding.kind,
            )
          );
      }
    })
  )
    return;

  const intro = node.introductions[0];
  const carrier: LineRef = [b.thirdEdge[0], b.end];
  if (
    node.introductions.length !== 1 ||
    intro.point !== b.point ||
    intro.definition.kind !== 'parallel-intersection' ||
    intro.definition.through !== b.through ||
    !sameLine(intro.definition.direction, [b.first, b.second]) ||
    !sameLine(intro.definition.carrier, carrier)
  )
    return;
  const originalFace = boundary.faces.find((face) => [...b.firstEdge, ...b.secondEdge].every((id) => face.includes(id)));
  const opposite = boundary.faces.find((face) => [...b.thirdEdge, b.end].every((id) => face.includes(id)));
  if (!originalFace || !opposite || originalFace.some((id) => opposite.includes(id))) return;

  const share = (point: string, edge: LineRef) => {
    const claim = cut.premises
      .map((entry) => entry.claim)
      .find((claim) => claim.kind === 'division' && claim.point === point && sameLine([claim.a, claim.b], edge));
    if (claim?.kind !== 'division') return;
    const value = claim.a === edge[0] ? claim.t : radSub(RAD_ONE, claim.t);
    return radSign(value) > 0 && radCmp(value, RAD_ONE) < 0 ? value : undefined;
  };
  const first = share(b.first, b.firstEdge),
    second = share(b.second, b.secondEdge),
    through = share(b.through, b.thirdEdge);
  const intercept = node.assertions.find(({ evidence, claim }) => evidence.app === cut.owner && claim.kind === 'division')?.claim;
  if (
    !first ||
    !second ||
    !through ||
    intercept?.kind !== 'division' ||
    intercept.a !== carrier[0] ||
    intercept.b !== b.end ||
    radSign(intercept.t) <= 0 ||
    radCmp(intercept.t, RAD_ONE) >= 0
  )
    return;

  return { b, carrier, opposite, first, second, through, intercept };
}

/** Read a parallel trace and its checked intercept as one construction on the opposite face. */
export function translatedChordReading(
  node: SemanticExplanationNode,
  paragraphs: readonly SemanticExplanationNode[],
  inferences: ReadonlyMap<string, SemanticInference>,
  root: EvidenceRef | undefined,
  names: { plain(ids: readonly string[]): string; line(ids: LineRef): string },
) {
  const boundary = root && inferences.get(root.app)?.binding;
  if (boundary?.kind !== 'section.boundary') return;
  const current = faceTrace(node, boundary);
  if (!current) return;
  const { b, carrier, opposite, first, second, through, intercept } = current;
  // Measure the three heights from the face opposite the two intercepts, in one common unit.
  const origins = [b.firstEdge[1], b.secondEdge[1], b.thirdEdge[1]];
  const marked = [b.first, b.second, b.through];
  const lengths = marked.map((point, i) => names.line([origins[i], point]));
  const oriented = [first, second, through].map((value) => radSub(RAD_ONE, value));
  const shares = oriented.map(radAsRat);
  let full = '1';
  let parts = oriented.map((value) => valueInContextTex(value, 'subtrahend'));
  if (shares.every((share) => share !== null)) {
    const denominator = shares.reduce((lcm, value) => bigLcm(lcm, value.d), 1n);
    full = String(denominator);
    parts = shares.map((share) => String((share.n * denominator) / share.d));
  }

  const wholeEdge: LineRef = [origins[0], b.firstEdge[0]];
  // The companion construction exchanges the two marked edges and uses the same directed height axis.
  // The full explanation and the proportions must actually have appeared in an earlier paragraph.
  const directed = (first: LineRef, second: LineRef) => first[0] === second[0] && first[1] === second[1];
  const paired = paragraphs.slice(0, paragraphs.indexOf(node)).some((earlier) => {
    const witness = faceTrace(earlier, boundary)?.b;
    return (
      witness &&
      witness.end === b.end &&
      witness.first === b.first &&
      witness.second === b.through &&
      witness.through === b.second &&
      witness.point !== b.point &&
      directed(witness.firstEdge, b.firstEdge) &&
      directed(witness.secondEdge, b.thirdEdge) &&
      directed(witness.thirdEdge, b.secondEdge)
    );
  });
  const proportions = paired ? [] : [`${[names.line(wholeEdge), ...lengths].join(':')}=${[full, ...parts].join(':')}`];
  const fraction = (numerator: string, denominator: string) => `\\dfrac{${numerator}}{${denominator}}`;
  const result = fraction(names.line([carrier[0], b.point]), names.line(carrier));
  const fullRun: LineRef = [b.firstEdge[0], b.secondEdge[0]];
  const cutRun: LineRef = [carrier[0], b.point];
  const referenceSlope = fraction(`${lengths[1]}-${lengths[0]}`, names.line(fullRun));
  const cutSlope = fraction(`${names.line([origins[2], b.thirdEdge[0]])}-${lengths[2]}`, names.line(cutRun));
  const substitution = fraction(`${full}-${parts[2]}`, `${parts[1]}-${parts[0]}`);
  const description = [
    names.plain([b.first, b.second]),
    names.plain([b.through, b.point]),
    names.plain(wholeEdge),
    names.plain(fullRun),
    names.plain(cutRun),
    names.plain([b.point]),
    names.plain(carrier),
  ];
  return {
    title: tr('Построим след на грани {{0}}', [names.plain(opposite)]),
    introduction: tr('Соединим {{0}} и {{1}}. Через {{2}} проведём прямую, параллельную {{3}}, до пересечения с {{4}} в точке {{5}}.', [
      names.plain([b.first]),
      names.plain([b.second]),
      names.plain([b.through]),
      names.plain([b.first, b.second]),
      names.plain(carrier),
      names.plain([b.point]),
    ]),
    note: paired
      ? tr(
          'Аналогично сравним подъёмы {{0}} и {{1}} с длинами их проекций {{3}} и {{4}} вдоль {{2}}. Доля между 0 и 1, поэтому {{5}} лежит внутри {{6}}.',
          description,
        )
      : tr(
          'Следы на противоположных гранях параллельны. Проекции {{0}} и {{1}} вдоль {{2}} — {{3}} и {{4}}. По подобию подъёмы относятся как длины проекций. Доля между 0 и 1, поэтому {{5}} лежит внутри {{6}}.',
          description,
        ),
    lines: [
      `${names.line([b.through, b.point])}\\parallel ${names.line([b.first, b.second])},\\quad ${names.line(fullRun)}=${names.line(carrier)}`,
      ...proportions,
      `${referenceSlope}=${cutSlope}`,
      `${result}=${substitution}=${radToTex(intercept.t)}`,
    ],
  };
}
