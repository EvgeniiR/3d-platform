import { tr } from '../../i18n/messages';
import { sameLine } from '../rules/pilotIncidence';
import { fitsNote } from '../types';
import type { SemanticExplanationNode, SemanticInference } from './semanticExplanationTypes';
import type { Claim, EvidenceRef, LineRef } from './types';

type Names = {
  tex(id: string): string;
  plain(ids: readonly string[]): string;
  line(ids: LineRef): string;
  plane(id: string, brackets: boolean): string;
  plainPlane(id: string): string;
};
const declarations = new Set([
  'definition.box',
  'incidence.definition',
  'incidence.noncollinear-plane',
  'incidence.line-in-plane',
  'section.direction-contained',
  'section.direction-transfer',
  'section.noncollinear',
  'section.native-face',
  'section.nonparallel',
  'position.plane-directions',
]);

function samePair(a: LineRef, b: LineRef, pair: readonly [LineRef, LineRef]): boolean {
  const [c, d] = pair;
  return (sameLine(a, c) && sameLine(b, d)) || (sameLine(a, d) && sameLine(b, c));
}

function diagonalCarrier(
  first: LineRef,
  second: LineRef,
  step: SemanticInference | undefined,
  inferences: ReadonlyMap<string, SemanticInference>,
) {
  if (step?.boxFaceDiagonals && samePair(first, second, step.boxFaceDiagonals))
    return { owner: step.owner, diagonals: [first, second] as const };
  if (step?.binding.kind !== 'parallel.transitive') return;
  const parents = step.premises.map(({ evidence }) => inferences.get(evidence.app));
  const moved = parents.find((parent) => parent?.boxFaceDiagonals);
  const shared = parents.find((parent) => parent?.binding.kind === 'section.collinear-directions');
  if (!moved?.boxFaceDiagonals || shared?.binding.kind !== 'section.collinear-directions') return;
  const via = step.binding.via;
  const collinear = shared.binding;
  const alias = [first, second].find((line) => samePair(line, via, [collinear.first, collinear.second]));
  if (!alias) return;
  const diagonals = [first === alias ? via : first, second === alias ? via : second] as const;
  if (!samePair(...diagonals, moved.boxFaceDiagonals)) return;
  return { owner: moved.owner, diagonals, exchange: { owner: step.owner, shared: shared.owner, alias, via } };
}

/** A box translation proves that corresponding diagonals of opposite faces are parallel.
 * Group the pairs, the trace proving distinctness, and the plane criterion only as their evidence becomes available. */
export function obliquePlaneReading(
  node: SemanticExplanationNode,
  inferences: ReadonlyMap<string, SemanticInference>,
  root: EvidenceRef | undefined,
  names: Names,
) {
  const conclusion = root && inferences.get(root.app);
  if (conclusion?.binding.kind !== 'position.parallel-planes' || node.introductions.length) return;
  const target = conclusion.binding;
  const producer = (step: SemanticInference, kind: Claim['kind']) => {
    const ref = step.premises.find(({ claim }) => claim.kind === kind);
    return ref && inferences.get(ref.evidence.app);
  };
  const direction = producer(conclusion, 'parallel-plane-directions'),
    separation = producer(conclusion, 'not-in-plane');
  if (direction?.binding.kind !== 'position.plane-directions' || separation?.binding.kind !== 'position.outside-spanned') return;
  const apart = separation.binding;
  const carriers = direction.premises.flatMap(({ claim, evidence }) => {
    if (claim.kind !== 'direction-in-plane' || claim.plane !== target.second) return [];
    const line = claim.line;
    const inFirst = direction.premises.find(
      ({ claim: c }) => c.kind === 'direction-in-plane' && c.plane === target.first && line.every((id) => c.line.includes(id)),
    );
    if (!inFirst || inferences.get(inFirst.evidence.app)?.binding.kind !== 'section.direction-contained') return [];
    const transfer = inferences.get(evidence.app);
    if (transfer?.binding.kind !== 'section.direction-transfer') return [];
    const second = transfer.binding.reference;
    const carrier = diagonalCarrier(line, second, producer(transfer, 'parallel-directions'), inferences);
    return carrier ? [{ ...carrier, first: line, second }] : [];
  });
  if (carriers.length !== 2 || carriers[0].owner === carriers[1].owner) return;
  const firstAt = carriers[0].first.find((id) => carriers[1].first.includes(id));
  const secondAt = carriers[0].second.find((id) => carriers[1].second.includes(id));
  if (!firstAt || !secondAt) return;
  // A different certificate for the trace or for noncollinearity must retain its own explanation.
  const traceOutside = producer(separation, 'not-in-plane');
  const nonparallel = producer(direction, 'not-parallel-directions');
  const triangle = nonparallel && producer(nonparallel, 'noncollinear');
  const upper = triangle && producer(triangle, 'not-in-plane');
  if (
    traceOutside?.rule !== 'position.native-outside' ||
    (!direction.binding.definingTriangle &&
      (upper?.binding.kind !== 'position.native-outside' ||
        triangle?.binding.kind !== 'incidence.noncollinear-plane' ||
        upper.binding.point !== firstAt))
  )
    return;
  const sharedSupport = new Set<string>();
  for (const { exchange } of carriers) {
    if (!exchange) continue;
    sharedSupport.add(exchange.owner);
    sharedSupport.add(exchange.shared);
    const parents = inferences.get(exchange.shared)?.premises.map(({ evidence }) => evidence.app) ?? [];
    for (const owner of parents) {
      sharedSupport.add(owner);
      const placement = inferences.get(owner);
      if (placement?.binding.kind === 'incidence.affine') for (const { evidence } of placement.premises) sharedSupport.add(evidence.app);
    }
  }
  if (
    !node.inferences.every(
      (i) =>
        declarations.has(i.rule) ||
        sharedSupport.has(i.owner) ||
        carriers.some((pair) => pair.owner === i.owner) ||
        i.owner === separation.owner ||
        i.owner === conclusion.owner ||
        i.owner === upper?.owner ||
        i.owner === traceOutside.owner,
    )
  )
    return;

  const lines: string[] = [],
    reasons: string[] = [];
  const pairs = carriers.filter((pair) => node.owners.includes(pair.owner));
  const hasTrace = node.owners.includes(separation.owner),
    hasConclusion = node.owners.includes(conclusion.owner);
  const point = (id: string) => names.plain([id]);
  if (pairs.length) {
    for (const {
      diagonals: [first, second],
    } of pairs)
      lines.push(`${names.line(first)}\\parallel ${names.line(second)}`);
    const pair = (i: number) => pairs[i].diagonals.map((line) => names.plain(line)).join(' ∥ ');
    reasons.push(
      pairs.length === 2
        ? tr('Соответствующие диагонали противоположных граней параллельны: {{0}} и {{1}}.', [pair(0), pair(1)])
        : tr('{{0}}, поскольку это соответствующие диагонали противоположных граней.', [pair(0)]),
    );
  }
  for (const { first, second, exchange } of carriers) {
    if (!exchange) continue;
    const hasShared = node.owners.includes(exchange.shared);
    const transferred = node.owners.includes(exchange.owner);
    if (hasShared || transferred) {
      const collinear = [...new Set([...exchange.via, ...exchange.alias])].map(point).join(', ');
      reasons.push(tr('Точки {{0}} лежат на одной прямой {{1}}.', [collinear, names.plain(exchange.via)]));
    }
    if (transferred) lines.push(`${names.line(first)}\\parallel ${names.line(second)}`);
  }
  if (hasTrace) {
    lines.push(
      `${names.plane(apart.support, true)}\\cap ${names.plane(apart.plane, true)}=${names.line(apart.through)}`,
      `${names.tex(apart.point)}\\notin ${names.plane(apart.plane, true)}`,
    );
    reasons.push(
      tr(
        '{{0}} лежит вне ({{1}}), поэтому ({{1}}) и ({{2}}) пересекаются по {{3}}. Точка {{4}} лежит в ({{1}}) вне {{3}}, значит, и вне ({{2}}).',
        [
          point(apart.apart),
          names.plainPlane(apart.support),
          names.plainPlane(apart.plane),
          names.plain(apart.through),
          point(apart.point),
        ],
      ),
    );
  }
  if (hasConclusion) {
    lines.push(`${names.plane(target.first, true)}\\parallel ${names.plane(target.second, true)}`);
    reasons.push(
      tr(
        'В ({{7}}) прямые {{0}} и {{1}} пересекаются в {{2}}, в ({{8}}) прямые {{3}} и {{4}} — в {{5}}. Прямые соответственно параллельны, а {{6}} вне второй плоскости. По признаку параллельности плоскостей ({{7}}) ∥ ({{8}}).',
        [
          names.plain(carriers[0].first),
          names.plain(carriers[1].first),
          point(firstAt),
          names.plain(carriers[0].second),
          names.plain(carriers[1].second),
          point(secondAt),
          point(target.witness),
          names.plainPlane(target.first),
          names.plainPlane(target.second),
        ],
      ),
    );
  }
  if (!reasons.length || !fitsNote(reasons.join(' '))) return;
  return {
    lines,
    note: reasons.join(' '),
    title: hasConclusion
      ? tr('Применим признак параллельности плоскостей')
      : hasTrace
        ? tr('Докажем, что плоскости различны')
        : tr('Сравним диагонали противоположных граней'),
  };
}
