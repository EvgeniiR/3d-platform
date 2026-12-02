/** Read a parallel through equally divided triangle sides, with the face separating it from the final edge. */
import { tr } from '../../i18n/messages';
import { radToPlain, radToTex } from '../../math/format';
import { RAD_ONE, radEq, radFromRat, radSign, radSub } from '../../math/rad';
import { rat } from '../../math/rational';
import { fitsNote } from '../types';
import type { SemanticExplanationNode, SemanticInference } from './semanticExplanationTypes';
import type { Claim, EvidenceRef, LineRef } from './types';

interface Names {
  plain(ids: readonly string[]): string;
  line(ids: LineRef): string;
  plainPlane(id: string): string;
}

const sameLine = (first: LineRef, second: LineRef) => first.every((id) => second.includes(id));
type Division = Extract<Claim, { kind: 'division' }>;

export function sameShareParallelReading(
  node: SemanticExplanationNode,
  inferences: ReadonlyMap<string, SemanticInference>,
  root: EvidenceRef | undefined,
  names: Names,
) {
  const final = root && inferences.get(root.app);
  if (final?.binding.kind !== 'position.parallel-lines' || final.binding.witness.kind !== 'outside-plane' || node.introductions.length)
    return;
  const { first, second, witness } = final.binding;
  const parent = (ref: EvidenceRef) => inferences.get(ref.app);
  const direction = final.premises.find(({ claim }) => claim.kind === 'parallel-directions');
  const transitive = direction && parent(direction.evidence);
  if (transitive?.binding.kind !== 'parallel.transitive') return;
  const steps = transitive.premises.map(({ evidence }) => parent(evidence));
  const thales = steps.find((step) => step?.binding.kind === 'section.thales-converse');
  const triangle = thales?.binding;
  if (!thales || triangle?.kind !== 'section.thales-converse' || !sameLine(triangle.second, first)) return;
  const via = triangle.first;
  if (!sameLine(via, transitive.binding.via)) return;
  const divisions = thales.premises.flatMap(({ claim, evidence }) =>
    claim.kind === 'division' && parent(evidence)?.source ? [claim] : [],
  );
  if (divisions.length !== 2) return;
  const share = (p: Division) => (p.a === triangle.apex ? p.t : radSub(RAD_ONE, p.t));
  const t = share(divisions[0]);
  if (radSign(t) <= 0 || radSign(radSub(RAD_ONE, t)) <= 0 || !radEq(t, share(divisions[1]))) return;
  const midpoint = radEq(t, radFromRat(rat(1, 2)));
  const other = steps.find((step) => step !== thales);
  if (!other) return;
  const b = other.binding;
  const square =
    b.kind === 'regular.parallel-chords' &&
    b.cycle.length === 4 &&
    [via, second].every(([a, c]) => [1, 3].includes(Math.abs(b.cycle.indexOf(a) - b.cycle.indexOf(c)))) &&
    !via.some((id) => second.includes(id))
      ? b.cycle
      : undefined;
  // A parallelogram closure can consume and re-emit a stated edge direction. Read the native edges directly.
  const box =
    b.kind === 'definition.box' ||
    (b.kind === 'section.parallelogram' &&
      other.premises.some(
        ({ claim, evidence }) =>
          claim.kind === 'equal-directed-segments' &&
          parent(evidence)?.rule === 'definition.box' &&
          ((sameLine(claim.first, via) && sameLine(claim.second, second)) ||
            (sameLine(claim.second, via) && sameLine(claim.first, second))),
      ));
  const path = transitive.boxEdgePath;
  const edgePath =
    box &&
    path &&
    ((sameLine(path[0], via) && sameLine(path.at(-1)!, second)) || (sameLine(path[0], second) && sameLine(path.at(-1)!, via)))
      ? path
      : undefined;
  if (!square && !edgePath) return;
  const outside = final.premises.find(({ claim }) => claim.kind === 'not-in-plane');
  const separation = outside && parent(outside.evidence);
  if (separation?.binding.kind !== 'position.division-outside') return;
  const cut = separation.binding;
  if (
    cut.point !== witness.point ||
    cut.plane !== witness.plane ||
    !separation.premises.some(
      ({ claim, evidence }) => claim.kind === 'not-in-plane' && parent(evidence)?.rule === 'position.native-outside',
    )
  )
    return;
  if (!node.owners.includes(final.owner) || !node.owners.includes(thales.owner) || !node.owners.includes(other.owner)) return;
  if (
    !node.inferences.every((step) =>
      [
        'source.admit',
        'incidence.definition',
        'incidence.line-in-plane',
        'section.native-face',
        'section.noncollinear',
        'definition.box',
        'definition.regular-base',
        'regular.parallel-chords',
        'section.parallelogram',
        'section.thales-converse',
        'parallel.transitive',
        'position.native-outside',
        'position.division-outside',
        'position.parallel-lines',
      ].includes(step.rule),
    )
  )
    return;

  const { plain, line } = names;
  const [x, y] = triangle.second;
  const [a, c] = via;
  const p = triangle.apex;
  const frac = (u: string, v: string) => `\\dfrac{${line([p, u])}}{${line([p, v])}}`;
  const note = [
    midpoint
      ? tr('В треугольнике {{0}} отрезок {{1}} — средняя линия, поэтому {{1}} ∥ {{2}}.', [
          plain([a, p, c]),
          plain(triangle.second),
          plain(via),
        ])
      : tr('В треугольнике {{0}} имеем {{1}}/{{2}} = {{3}}/{{4}} = {{5}}. По обратной теореме Фалеса {{6}} ∥ {{7}}.', [
          plain([p, a, c]),
          plain([p, x]),
          plain([p, a]),
          plain([p, y]),
          plain([p, c]),
          radToPlain(t),
          plain(triangle.second),
          plain(via),
        ]),
    square
      ? tr('{{0}} и {{1}} — противоположные стороны квадрата {{2}}, значит, {{0}} ∥ {{1}}.', [plain(via), plain(second), plain(square)])
      : edgePath?.length === 3
        ? tr('На прямоугольных гранях {{0}} ∥ {{1}} и {{1}} ∥ {{2}} как противоположные стороны.', [
            plain(via),
            plain(edgePath[1]),
            plain(second),
          ])
        : tr('{{0}} и {{1}} — противоположные стороны прямоугольной грани, поэтому {{0}} ∥ {{1}}.', [plain(via), plain(second)]),
    tr(
      '{{0}} лежит в ({{1}}), а {{2}} вне этой плоскости, поскольку {{3}} пересекает её лишь в {{4}}. Поэтому {{5}} и {{0}} различны и параллельны.',
      [plain(second), names.plainPlane(witness.plane), plain([cut.point]), plain([cut.a, cut.b]), plain([cut.a]), plain(first)],
    ),
  ].join(' ');
  if (!fitsNote(note)) return;
  return {
    title: tr('Параллельность прямых {{0}} и {{1}}', [plain(first), plain(second)]),
    note,
    lines: [
      ...(!midpoint ? [`${frac(x, a)}=${frac(y, c)}=${radToTex(t)}`] : []),
      `${line(triangle.second)}\\parallel ${line(via)}\\parallel ${line(second)}`,
    ],
  };
}
