import { tr } from '../../i18n/messages';
import { radToPlain } from '../../math/format';
import { RAD_ONE, radEq, radFromRat, radSign, radSub } from '../../math/rad';
import { rat } from '../../math/rational';
import type { SemanticExplanationNode, SemanticInference } from './semanticExplanationTypes';
import type { EvidenceRef, LineRef, RuleBinding, Square } from './types';
import { fitsNote } from '../types';

interface Names {
  plain(ids: readonly string[]): string;
  plainPlane(id: string): string;
}

const sameLine = (first: LineRef, second: LineRef) => first.every((point) => second.includes(point));

/** The checked common-midpoint theorem already gives the unique meeting of the diagonals. */
export function diagonalIntersectionReading(
  node: SemanticExplanationNode,
  inferences: ReadonlyMap<string, SemanticInference>,
  root: EvidenceRef | undefined,
  names: Names & { line(ids: LineRef): string; tex(id: string): string },
) {
  const target = root && inferences.get(root.app)?.binding;
  if (target?.kind !== 'position.intersection' || !root) return;
  const diagonals = [...inferences.values()].find(({ binding }) => {
    if (binding.kind !== 'section.diagonal-midpoints' || binding.point !== target.point) return false;
    const first: LineRef = [binding.cycle[0], binding.cycle[2]];
    const second: LineRef = [binding.cycle[1], binding.cycle[3]];
    return (
      (sameLine(first, target.first) && sameLine(second, target.second)) ||
      (sameLine(first, target.second) && sameLine(second, target.first))
    );
  });
  if (diagonals?.binding.kind !== 'section.diagonal-midpoints') return;
  const { first, second, point } = target;
  if (node.owners.includes(diagonals.owner) && !node.owners.includes(root.app)) {
    const shape = diagonals.premises.find(({ claim }) => claim.kind === 'shape');
    const parallelogram = shape && inferences.get(shape.evidence.app);
    const prism = parallelogram?.premises.find(({ evidence }) => inferences.get(evidence.app)?.binding.kind === 'definition.prism');
    const introduction = node.introductions[0];
    if (
      parallelogram?.binding.kind !== 'section.parallelogram' ||
      !node.owners.includes(parallelogram.owner) ||
      !prism ||
      !node.owners.includes(prism.evidence.app) ||
      node.introductions.length !== 1 ||
      introduction.point !== point ||
      introduction.definition.kind !== 'midpoint' ||
      node.owners.some(
        (owner) =>
          owner !== parallelogram.owner && owner !== prism.evidence.app && owner !== introduction.owner && owner !== diagonals.owner,
      )
    )
      return;
    const face = names.plain(parallelogram.binding.cycle);
    const name = names.tex(point);
    return {
      title: tr('Диагонали боковой грани {{0}}', [face]),
      lines: [first, second].map(([a, b]) => `${names.tex(a)}${name}=${name}${names.tex(b)}`),
      note: tr('Боковая грань {{0}} призмы — параллелограмм. Его диагонали {{1}} и {{2}} делят друг друга пополам.', [
        face,
        names.plain(first),
        names.plain(second),
      ]),
    };
  }
  if (!node.owners.includes(root.app) || node.introductions.length || node.owners.includes(diagonals.owner)) return;
  return {
    title: tr('Общая середина диагоналей'),
    lines: [`${names.line(first)}\\cap ${names.line(second)}=${names.tex(point)}`],
    note: tr(
      'Прямые {{0}} и {{1}} содержат разные диагонали параллелограмма. Их единственная общая точка {{2}} — середина обеих диагоналей.',
      [names.plain(first), names.plain(second), names.plain([point])],
    ),
  };
}

function concurrencyDiagonals(root: SemanticInference, inferences: ReadonlyMap<string, SemanticInference>) {
  if (root.binding.kind !== 'position.concurrent') return;
  const {
    point,
    segments: [first, second],
  } = root.binding;
  for (const { evidence } of root.premises.slice(0, 2)) {
    const binding = inferences.get(evidence.app)?.binding;
    if (binding?.kind !== 'section.diagonal-midpoints' || binding.point !== point) continue;
    const [a, b, c, d] = binding.cycle;
    if ((sameLine([a, c], first) && sameLine([b, d], second)) || (sameLine([a, c], second) && sameLine([b, d], first)))
      return binding.cycle;
  }
}

function concurrencyNote(binding: Extract<RuleBinding, { kind: 'position.concurrent' }>, names: Names, cycle: Square | undefined) {
  const [first, second, third] = binding.segments.map(names.plain);
  const point = names.plain([binding.point]);
  return cycle
    ? tr('Диагонали {{0}} и {{1}} параллелограмма {{2}} пересекаются только в {{3}}. Отрезок {{4}} тоже проходит через {{3}}.', [
        first,
        second,
        names.plain(cycle),
        point,
        third,
      ])
    : tr('Непараллельные прямые {{0}} и {{1}} пересекаются только в {{2}}. Эта точка лежит внутри всех трёх отрезков.', [
        first,
        second,
        point,
      ]);
}

const CONCURRENCY_DIAGONAL_GUARDS = new Set([
  'incidence.affine',
  'incidence.definition',
  'incidence.replace-collinear',
  'section.collinear-directions',
  'section.noncollinear',
  'section.nonparallel',
  'section.nonparallel-transfer',
]);

/** A checked diagonal premise explains the uniqueness guards of the closing concurrency paragraph. */
export function concurrencyDiagonalReading(
  node: SemanticExplanationNode,
  inferences: ReadonlyMap<string, SemanticInference>,
  root: SemanticInference | undefined,
  names: Names & { line(ids: LineRef): string; tex(id: string): string },
) {
  if (root?.binding.kind !== 'position.concurrent' || !node.owners.includes(root.owner) || node.introductions.length) return;
  if (node.inferences.some(({ owner, rule }) => owner !== root.owner && !CONCURRENCY_DIAGONAL_GUARDS.has(rule))) return;
  const cycle = concurrencyDiagonals(root, inferences);
  if (!cycle) return;
  const { segments, point } = root.binding;
  return {
    title: tr('Общая точка трёх отрезков'),
    lines: [`${segments.map(names.line).join('\\cap ')}=\\{${names.tex(point)}\\}`],
    note: concurrencyNote(root.binding, names, cycle),
  };
}

/** Recover a line actually contained in the plane from the two common ways of proving its direction. */
function carrierPair(direction: SemanticInference, plane: string, inferences: ReadonlyMap<string, SemanticInference>) {
  const b = direction.binding;
  if (b.kind !== 'position.plane-directions') return undefined;
  const lines = b.directions.map((line) => {
    const ref = direction.premises.find(
      ({ claim }) => claim.kind === 'direction-in-plane' && claim.plane === plane && claim.line.every((id) => line.includes(id)),
    );
    const producer = ref && inferences.get(ref.evidence.app);
    if (producer?.binding.kind === 'section.direction-contained') return producer.binding.line;
    if (producer?.binding.kind === 'section.direction-transfer') {
      const evidence = producer.premises.find(({ claim }) => claim.kind === 'direction-in-plane');
      const original = evidence && inferences.get(evidence.evidence.app)?.binding;
      if (original?.kind === 'section.direction-contained' && original.plane === plane) return original.line;
    }
  });
  const [first, second] = lines;
  return first && second && first.some((id) => second.includes(id)) ? ([first, second] as const) : undefined;
}

/** Name opposite diagonals when their direction contributes to a strict line comparison. */
export function positionBoxDiagonals(
  inference: SemanticInference,
  root: SemanticInference | undefined,
  inferences: ReadonlyMap<string, SemanticInference>,
) {
  if (root?.binding.kind !== 'position.parallel-lines' || !inference.boxFaceDiagonals) return;
  for (const consumer of inferences.values())
    if (consumer.premises.some(({ claim, evidence }) => claim.kind === 'parallel-directions' && evidence.app === inference.owner))
      return inference.boxFaceDiagonals;
}

/** A theorem sentence may state its own routine premises; the board still carries their evidence. */
export function positionPremiseInNote(
  producer: SemanticInference,
  paragraph: readonly SemanticInference[],
  inferences: ReadonlyMap<string, SemanticInference>,
  root: SemanticInference | undefined,
) {
  if (producer.binding.kind === 'definition.box')
    return (
      producer.conclusions.length > 0 &&
      producer.conclusions.every((ref) =>
        paragraph.some(
          (consumer) =>
            positionBoxDiagonals(consumer, root, inferences) &&
            consumer.premises.some(
              ({ claim, evidence }) =>
                claim.kind === 'equal-directed-segments' && evidence.app === ref.app && evidence.output === ref.output,
            ),
        ),
      )
    );
  if (!['position.native-outside', 'incidence.line-in-plane', 'position.plane-directions'].includes(producer.rule)) return false;
  return paragraph.some((consumer) => {
    if (producer.binding.kind === 'incidence.line-in-plane' && consumer.binding.kind === 'position.parallel-planes') {
      const incidence = producer.binding;
      const ref = consumer.premises.find(({ claim }) => claim.kind === 'parallel-plane-directions');
      const direction = ref && inferences.get(ref.evidence.app);
      if (direction) {
        const { first, second } = consumer.binding;
        const firstPair = carrierPair(direction, first, inferences);
        const secondPair = carrierPair(direction, second, inferences);
        const pair = incidence.plane === first ? firstPair : incidence.plane === second ? secondPair : undefined;
        if (firstPair && secondPair && pair?.some((line) => line.every((id) => incidence.line.includes(id)))) return true;
      }
    }
    if (!consumer.premises.some((p) => p.evidence.app === producer.owner)) return false;
    if (producer.rule === 'position.native-outside')
      return consumer.rule === 'position.outside-spanned' || consumer.rule === 'position.division-outside';
    if (producer.rule === 'incidence.line-in-plane')
      return consumer.rule === 'position.skew' || consumer.rule === 'position.parallel-lines';
    return producer.rule === 'position.plane-directions' && consumer.rule === 'position.parallel-planes';
  });
}

/** Read the witnesses in the checked criterion, including the incidence that makes the two carriers distinct. */
export function positionJustification(
  inference: SemanticInference,
  inferences: ReadonlyMap<string, SemanticInference>,
  names: Names,
  paragraph: readonly SemanticInference[],
) {
  const b = inference.binding;
  const { plain, plainPlane } = names;
  const point = (id: string) => plain([id]);
  switch (b.kind) {
    case 'position.concurrent':
      return concurrencyNote(b, names, concurrencyDiagonals(inference, inferences));
    case 'position.prism-base-planes':
      return tr('Плоскости оснований призмы ({{0}}) и ({{1}}) различны и параллельны.', [plainPlane(b.first), plainPlane(b.second)]);
    case 'incidence.line-in-plane': {
      const consumed = paragraph.some(
        (consumer) =>
          consumer.binding.kind === 'position.line-in-parallel-plane' &&
          consumer.premises.some(({ evidence }) => evidence.app === inference.owner),
      );
      if (!consumed) return;
      const ends = b.line.map((point) => {
        const member = inference.premises.find(
          ({ claim }) => claim.kind === 'in-plane' && claim.point === point && claim.plane === b.plane,
        );
        return member && inferences.get(member.evidence.app);
      });
      const divisionEnd = ends.findIndex((end) => end?.binding.kind === 'incidence.affine');
      if (divisionEnd < 0) return;
      const affine = ends[divisionEnd];
      const other = ends[1 - divisionEnd]?.binding;
      if (other?.kind !== 'section.native-face' && other?.kind !== 'section.plane-definition') return;
      const division = affine?.premises.find(({ claim }) => claim.kind === 'division' && claim.point === b.line[divisionEnd])?.claim;
      if (division?.kind !== 'division') return;
      const carrierInPlane = [division.a, division.b].every((vertex) =>
        affine?.premises.some(({ claim }) => claim.kind === 'in-plane' && claim.plane === b.plane && claim.point === vertex),
      );
      if (!carrierInPlane) return;
      return tr('Точка {{0}} лежит на прямой {{1}} в плоскости ({{2}}). Точка {{3}} лежит в той же плоскости, поэтому {{4}} ⊂ ({{2}}).', [
        point(division.point),
        plain([division.a, division.b]),
        plainPlane(b.plane),
        point(b.line[1 - divisionEnd]),
        plain(b.line),
      ]);
    }
    case 'position.line-in-parallel-plane':
      return tr('Прямая в одной из двух параллельных плоскостей параллельна другой.');
    case 'position.native-outside':
      return tr('Вершина {{0}} лежит вне плоскости грани {{1}}.', [point(b.point), plain(b.face)]);
    case 'position.outside-spanned':
      return tr(
        'Точка {{2}} лежит вне ({{0}}), поэтому ({{0}}) и ({{1}}) пересекаются только по прямой {{3}}. Точка {{4}} лежит в ({{0}}) вне {{3}}, значит, {{4}} ∉ ({{1}}).',
        [plainPlane(b.support), plainPlane(b.plane), point(b.apart), plain(b.through), point(b.point)],
      );
    case 'position.division-outside':
      return tr(
        'Так как {{2}} ∈ ({{1}}), а {{4}} ∉ ({{1}}), прямая {{0}} пересекает эту плоскость только в {{2}}. Поэтому {{3}} ∈ {{0}}, {{3}} ≠ {{2}} даёт {{3}} ∉ ({{1}}).',
        [plain([b.a, b.b]), plainPlane(b.plane), point(b.a), point(b.point), point(b.b)],
      );
    case 'position.skew': {
      const separation = inference.premises.find(({ claim }) => claim.kind === 'noncollinear');
      const separationStep = separation && inferences.get(separation.evidence.app);
      const proof = separationStep?.binding;
      if (proof?.kind === 'incidence.replace-collinear' && proof.point === b.intersection) {
        const [vertex, sideVertex, through] = proof.triangle;
        const source = separationStep?.premises.find(({ claim }) => claim.kind === 'noncollinear');
        const side = source && inferences.get(source.evidence.app)?.binding;
        if (
          side?.kind === 'incidence.replace-collinear' &&
          side.point === through &&
          side.triangle[0] === sideVertex &&
          side.triangle[2] === vertex &&
          b.second.includes(vertex) &&
          b.second.includes(through)
        ) {
          const edge = plain([sideVertex, vertex]);
          const conclusion = tr(
            'В треугольнике {{0}} точка {{1}} лежит на {{2}} и отлична от {{3}}, поэтому {{4}} пересекает {{5}} только в {{6}}. Так как {{7}} ∈ {{5}} и {{7}} ≠ {{6}}, {{7}} ∉ {{4}}. {{8}} пересекает ({{9}}) только в {{7}}, а {{4}} лежит в этой плоскости. Параллель к {{4}} через {{7}} тоже лежит в ней, поэтому прямые скрещиваются.',
            [
              plain(side.triangle),
              point(through),
              plain([sideVertex, side.triangle[1]]),
              point(sideVertex),
              plain(b.second),
              edge,
              point(vertex),
              point(b.intersection),
              plain(b.first),
              plainPlane(b.plane),
            ],
          );
          if (fitsNote(conclusion)) return conclusion;
        }
      }
      let apart = '';
      if (proof?.kind === 'incidence.noncollinear-plane')
        apart = tr('{{0}} и {{1}} лежат в ({{2}}), а {{3}} вне неё, поэтому {{4}} не лежит на {{5}}.', [
          point(proof.triangle[0]),
          point(proof.triangle[1]),
          plainPlane(proof.plane),
          point(proof.triangle[2]),
          point(b.intersection),
          plain(b.second),
        ]);
      if (proof?.kind === 'incidence.replace-collinear')
        apart = tr('{{0}} и {{1}} — разные точки прямой {{2}}, а {{3}} лежит вне неё. Поэтому {{4}} ∉ {{5}}.', [
          point(proof.triangle[0]),
          point(proof.point),
          plain([proof.triangle[0], proof.triangle[1]]),
          point(proof.triangle[2]),
          point(b.intersection),
          plain(b.second),
        ]);
      const criterion = tr(
        'Прямая {{0}} пересекает плоскость ({{1}}) в {{2}} вне прямой {{3}}, лежащей в этой плоскости. По признаку скрещивающихся прямых {{0}} и {{3}} скрещиваются.',
        [plain(b.first), plainPlane(b.plane), point(b.intersection), plain(b.second)],
      );
      const explanation = apart ? `${apart} ${criterion}` : criterion;
      return fitsNote(explanation) ? explanation : criterion;
    }
    case 'position.parallel-lines': {
      const witness = b.witness;
      if (witness.kind === 'outside-plane')
        return tr(
          '{{0}} лежит в ({{1}}), а точка {{2}} прямой {{3}} вне этой плоскости. Значит, {{3}} и {{0}} различны и, имея одно направление, параллельны.',
          [plain(b.second), plainPlane(witness.plane), point(witness.point), plain(b.first)],
        );
      const separated = inference.premises.find(({ claim }) => claim.kind === 'noncollinear');
      const proof = separated && inferences.get(separated.evidence.app)?.binding;
      if (proof?.kind === 'incidence.noncollinear-plane')
        return tr('{{0}} и {{1}} лежат в ({{2}}), а {{3}} вне неё. Поэтому {{4}} ∉ {{5}}. Прямые {{6}} и {{5}} различны и параллельны.', [
          point(proof.triangle[0]),
          point(proof.triangle[1]),
          plainPlane(proof.plane),
          point(proof.triangle[2]),
          point(witness.point),
          plain(b.second),
          plain(b.first),
        ]);
      return tr(
        'Точка {{0}} прямой {{1}} не лежит на {{2}}. Поэтому прямые {{1}} и {{2}} различны и, имея одно направление, параллельны.',
        [point(witness.point), plain(b.first), plain(b.second)],
      );
    }
    case 'regular.parallel-chords': {
      const side = ([a, c]: LineRef) => {
        const delta = Math.abs(b.cycle.indexOf(a) - b.cycle.indexOf(c));
        return delta === 1 || delta === 3;
      };
      if (b.cycle.length === 4 && side(b.first) && side(b.second) && !b.first.some((p) => b.second.includes(p)))
        return tr('В квадрате {{0}} противоположные стороны {{1}} и {{2}} параллельны.', [plain(b.cycle), plain(b.first), plain(b.second)]);
      return;
    }
    case 'parallel.transitive':
      return tr('Направления {{0}} и {{1}} оба параллельны {{2}}.', [plain(b.first), plain(b.second), plain(b.via)]);
    case 'section.thales-converse': {
      const d = inference.premises.find(({ claim }) => claim.kind === 'division' && claim.point === b.second[0])?.claim;
      if (d?.kind !== 'division') return;
      const t = d.a === b.apex ? d.t : radSub(RAD_ONE, d.t);
      if (radEq(t, radFromRat(rat(1, 2))) || radSign(t) <= 0 || radSign(radSub(RAD_ONE, t)) <= 0) return;
      return tr('В треугольнике {{0}} имеем {{1}}/{{2}} = {{3}}/{{4}} = {{5}}. По обратной теореме Фалеса {{6}} ∥ {{7}}.', [
        plain([b.first[0], b.apex, b.first[1]]),
        plain([b.apex, b.second[0]]),
        plain([b.apex, b.first[0]]),
        plain([b.apex, b.second[1]]),
        plain([b.apex, b.first[1]]),
        radToPlain(t),
        plain(b.second),
        plain(b.first),
      ]);
    }
    case 'position.plane-directions':
      return tr(
        'Обе плоскости содержат два непараллельных направления {{0}} и {{1}}, поэтому они параллельны или совпадают.',
        b.directions.map(plain),
      );
    case 'position.parallel-planes': {
      const ref = inference.premises.find(({ claim }) => claim.kind === 'parallel-plane-directions');
      const direction = ref && inferences.get(ref.evidence.app);
      if (direction) {
        const first = carrierPair(direction, b.first, inferences),
          second = carrierPair(direction, b.second, inferences);
        if (first && second) {
          const explanation = tr(
            'В первой плоскости пересекаются {{0}} и {{1}}, во второй — соответственно параллельные им {{2}} и {{3}}. Точка {{4}} первой плоскости вне второй. По признаку параллельности плоскостей ({{5}}) ∥ ({{6}}).',
            [
              plain(first[0]),
              plain(first[1]),
              plain(second[0]),
              plain(second[1]),
              point(b.witness),
              plainPlane(b.first),
              plainPlane(b.second),
            ],
          );
          if (fitsNote(explanation)) return explanation;
        }
      }
      return tr('У плоскостей два общих непараллельных направления. Точка {{0}} первой плоскости вне второй, поэтому ({{1}}) ∥ ({{2}}).', [
        point(b.witness),
        plainPlane(b.first),
        plainPlane(b.second),
      ]);
    }
  }
}
