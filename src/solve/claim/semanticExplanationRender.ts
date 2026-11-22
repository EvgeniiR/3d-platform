import { trihedralCutEdges } from './trihedralCorner';
/** Mathematical rows are a projection of checked semantic assertions and exact expression operands. */
import { displayName, escapeName, plainName, radToPlain, radToTex, rootSumValue, rootValue } from '../../math/format';
import { RAD_ONE, radAdd, radEq, radFromRat, radIsZero, radNeg, radSign, radSqrt, radSub } from '../../math/rad';
import { rat } from '../../math/rational';
import { formatPlane, readPlaneRef } from '../../model/planeRef';
import { tr } from '../../i18n/messages';
import {
  sectionKindLabel,
  regularPolygonLabel,
  schoolGoalTitle,
  schoolIntroduction,
  schoolRuleWeight,
  schoolTheoremLabel,
} from './schoolProofNames';
import { angleFromValue, conversionLines } from '../helpers';
import { polyhedronKindLabel } from '../../geometry/polyhedronKind';
import { schoolArithmeticQuantityKey, scalarValue } from './arithmeticWork';
import { canonicalLine, factKey, planeId, stableKey } from './identity';
import { requireCheckedSemanticExplanation } from './semanticExplanation';
import type { GraphNamingContext } from './renderGraphTypes';
import type {
  CheckedSemanticExplanation,
  SemanticAssertion,
  SemanticExplanationGap,
  SemanticExplanationNode,
  SemanticInference,
  SemanticReading,
} from './semanticExplanationTypes';
import type { AngleTarget, Claim, EvidenceRef, LineRef, PointDefinition, RuleId } from './types';
import { STEP_ROW_LIMIT, physicalRows } from './stepRows';

export interface SemanticExplanationFragment {
  readonly lines: readonly string[];
  /** Mathematical predicates that school notation expresses in words. */
  readonly notes: readonly string[];
  /** Checked geometric reductions read before their arithmetic, retained by note budgeting. */
  readonly reductions?: readonly string[];
  readonly uses: readonly string[];
  readonly aliases: readonly { readonly symbol: string; readonly expression: number }[];
  readonly justifications: readonly {
    readonly owner: string;
    readonly premises: readonly EvidenceRef[];
    readonly conclusions: readonly EvidenceRef[];
    readonly text: string;
    readonly basis: string;
    /** Applicability of this checked theorem instance in the named figure. */
    readonly explanation?: string;
    readonly foundational?: true;
    readonly goals: readonly string[];
    /** The goals that are statements of a relation, and those that name a quantity; the note words them differently. */
    readonly facts: readonly string[];
    readonly quantities: readonly string[];
    /** Every conclusion is bookkeeping the board does not print as a row, so the note does not narrate it either. */
    readonly bookkeeping: boolean;
  }[];
  /** Sentences that announce each auxiliary point the paragraph introduces. */
  readonly introductions: readonly string[];
  /** The construction claims behind `introductions`, for a title when the step proves nothing else. */
  readonly introducedClaims: readonly Claim[];
  /** The points the introductions announce, in the order of `introducedClaims`. */
  readonly introducedPoints: readonly string[];
  /** The definitions of those points: what each one is, in the order of `introducedPoints`. */
  readonly introducedDefinitions: readonly PointDefinition[];
  /** An unsupported display never obtains completeness from its inference owner. */
  readonly obligations: readonly SemanticExplanationGap[];
}

interface DisplayQuantity {
  readonly symbol: string;
  readonly value: string;
}
class UnsupportedDisplay extends Error {}
const isMidlineInference = (inference: SemanticInference): boolean =>
  inference.binding.kind === 'section.thales-converse' &&
  inference.premises.filter(
    (premise) => premise.claim.kind === 'division' && radEq(premise.claim.t, radFromRat(rat(1, 2))),
  ).length === 2;

/** These elementary definitions and incidence axioms share one explicit paragraph justification. */
const foundational = new Set([
  'incidence.definition',
  'incidence.noncollinear',
  'incidence.affine',
  'incidence.line-in-plane',
  'incidence.point-on-contained-line',
  'incidence.replace-carrier',
  'incidence.replace-collinear',
  'section.collinear-directions',
  'parallel.on-line',
  'section.direction-contained',
  'section.native-face',
  'section.plane-definition',
  'section.noncollinear',
  'definition.box',
  'definition.regular-base',
  'section.division-scale',
  'construction.midpoint',
  'construction.division',
  'construction.line-intersection',
  'construction.parallel-line-intersection',
]);

/** The point a construction claim puts on the board, for the kinds a construction title can announce. */
function introducedPoint(claim: Claim): string | undefined {
  switch (claim.kind) {
    case 'foot-line':
    case 'foot-plane':
      return claim.foot;
    case 'line-position':
      return claim.value === 'intersecting' ? claim.point : undefined;
    case 'division':
    case 'on-line':
    case 'in-plane':
    case 'polygon-centre':
    case 'parallelogram-centre':
    case 'triangle-centroid':
      return claim.point;
    default:
      return undefined;
  }
}

/** Rules whose conclusions are the statement itself or a definition: a given, a construction, a body's definition. */
const statedRule = (rule: string) =>
  rule === 'source.admit' || rule === 'inverse.volume-source' || rule.startsWith('definition.') || rule.startsWith('construction.');

/**
 * Whether the board leaves this conclusion out of the rows of its paragraph. A given, a definition and a construction
 * state their scalar values in the problem or the construction; incidence, definition and construction facts are not
 * lines a teacher writes (a side fact is a phrase of the step that uses it). A derived scalar and the root are always
 * printed. The assertion stays in the checked paragraph: only its row is omitted.
 */
function isBookkeepingAssertion(
  assertion: SemanticAssertion,
  inference: Pick<SemanticInference, 'rule' | 'binding'> | undefined,
  root?: EvidenceRef,
): boolean {
  if (!inference) return false;
  if (root && stableKey([assertion.evidence.app, assertion.evidence.output]) === stableKey([root.app, root.output])) return false;
  if (statedRule(inference.rule)) return true;
  // Reading the area of one triangle as a polygon preserves both its vertices and its displayed value.
  if (
    assertion.claim.kind === 'polygon-area-sq' &&
    (inference.binding.kind === 'area.triangle-polygon' ||
      (inference.binding.kind === 'section.area-fan' && inference.binding.triangles.length === 1))
  )
    return true;
  // A point put on a plane by a parallel line is a theorem's conclusion, not a routine incidence: a linear angle rests on it.
  if (inference.rule === 'incidence.parallel-carrier') return false;
  return assertion.reading === 'predicate' && (foundational.has(inference.rule) || schoolRuleWeight(inference.rule as RuleId) === 0);
}

/** The assertions of a paragraph a reader sees as rows, before the fallback for a paragraph made only of bookkeeping. */
export function mainAssertions(node: SemanticExplanationNode, root?: EvidenceRef): readonly SemanticAssertion[] {
  const rules = new Map(node.inferences.map((inference) => [inference.owner, inference]));
  return node.assertions.filter((assertion) => !isBookkeepingAssertion(assertion, rules.get(assertion.evidence.app), root));
}

/** A qualitative conclusion exposes its relational witnesses, including the parallel direction that gives a zero angle. */
function supportingAssertionPlan(
  checked: Pick<CheckedSemanticExplanation, 'nodes'>,
  root?: EvidenceRef,
): ReadonlyMap<string, ReadonlySet<string>> {
  const key = (ref: EvidenceRef) => stableKey([ref.app, ref.output]);
  const rootKey = root ? key(root) : '';
  const plan = new Map<string, ReadonlySet<string>>();
  const rootAssertion = root && checked.nodes.flatMap((entry) => entry.assertions).find((entry) => key(entry.evidence) === rootKey);
  const rootInference =
    rootAssertion?.claim.kind === 'angle' && rootAssertion.claim.target.kind === 'line-plane'
      ? checked.nodes.flatMap((node) => node.inferences).find((inference) => inference.owner === rootAssertion.evidence.app)
      : undefined;
  if (rootInference?.rule === 'angle.line-plane-parallel') {
    const direction = rootInference.premises.find(
      ({ claim }) => claim.kind === 'parallel-directions' || claim.kind === 'equal-directed-segments',
    );
    if (direction) {
      const source = checked.nodes.find((node) =>
        node.inferences.some(({ owner, rule }) => owner === direction.evidence.app && rule === 'parallel.midpoint-transfer'),
      );
      if (source) plan.set(source.id, new Set([key(direction.evidence)]));
    }
  }
  if (rootAssertion?.reading === 'predicate') {
    const inferences = new Map(checked.nodes.flatMap((entry) => entry.inferences).map((entry) => [entry.owner, entry]));
    const meaningful = new Set<Claim['kind']>([
      'parallel-directions',
      'orthogonal-directions',
      'line-in-plane',
      'line-perp-plane',
      'line-plane-parallel',
      'equal-length',
      'equal-directed-segments',
    ]);
    // Nodes are checked in presentation order; one traversal assigns each hidden relationship to its first consumer.
    const visited = new Set<string>();
    for (const node of checked.nodes) {
      const selected = new Set<string>();
      const visit = (assertion: SemanticAssertion) => {
        const id = key(assertion.evidence);
        if (visited.has(id)) return;
        visited.add(id);
        const producer = inferences.get(assertion.evidence.app);
        if (!isBookkeepingAssertion(assertion, producer, root)) return;
        if (meaningful.has(assertion.claim.kind)) selected.add(id);
        for (const premise of producer?.premises ?? []) visit(premise);
      };
      const visibleOwners = new Set(
        node.assertions
          .filter((entry) => !isBookkeepingAssertion(entry, inferences.get(entry.evidence.app), root))
          .map((entry) => entry.evidence.app),
      );
      for (const inference of node.inferences)
        if (visibleOwners.has(inference.owner)) for (const premise of inference.premises) visit(premise);
      plan.set(node.id, selected);
    }
  }
  return plan;
}

/** Render one checked mathematical paragraph; locale and allocated names do not alter its semantics. */
export function renderSemanticExplanationNode(
  checked: CheckedSemanticExplanation,
  nodeId: string,
  naming: GraphNamingContext,
  grouped = false,
  rootEvidence?: EvidenceRef,
  reservedSymbols: readonly string[] = [],
): SemanticExplanationFragment {
  requireCheckedSemanticExplanation(checked);
  return budgetSemanticNode(checked, nodeId, naming, grouped, rootEvidence, reservedSymbols);
}

/**
 * The same rows for a paragraph of a proposal that has not been checked yet. Packing asks only how much a candidate
 * paragraph writes; nothing it returns is published, and the packed partition is then checked and rendered by
 * `renderSemanticExplanationNode`.
 */
export function budgetSemanticNode(
  checked: Pick<CheckedSemanticExplanation, 'nodes' | 'expressions'>,
  nodeId: string,
  naming: GraphNamingContext,
  grouped = false,
  rootEvidence?: EvidenceRef,
  reservedSymbols: readonly string[] = [],
): SemanticExplanationFragment {
  const node = checked.nodes.find((entry) => entry.id === nodeId);
  // A paragraph made only of bookkeeping prints it: a step is never an empty board.
  const showBookkeeping = !!node && mainAssertions(node, rootEvidence).length === 0;
  return renderNodeRows(checked, nodeId, naming, grouped, rootEvidence, reservedSymbols, showBookkeeping).fragment;
}

/** What every paragraph of one checked explanation shares: read from the whole, not from the paragraph being rendered. */
interface WholeExplanation {
  readonly supporting: ReadonlyMap<string, ReadonlySet<string>>;
  readonly angles: ReadonlyMap<string, string>;
  readonly angleTargets: ReadonlyMap<string, AngleTarget>;
  readonly sameAngle: ReadonlyMap<string, string>;
  readonly expressions: ReadonlyMap<number, CheckedSemanticExplanation['expressions'][number]>;
  readonly knownMagnitude: (id: number) => boolean;
  readonly byEvidence: ReadonlyMap<string, SemanticAssertion>;
  readonly quantities: ReadonlyMap<string, ReadonlyMap<string, { assertion: SemanticAssertion; reading: SemanticReading }>>;
}
const wholes = new WeakMap<object, Map<string, WholeExplanation>>();
/** The packing renders many paragraphs of one proposal, in both locales: the whole is read once per proposal and root. */
function wholeOf(
  checked: Pick<CheckedSemanticExplanation, 'nodes' | 'expressions'>,
  rootEvidence: EvidenceRef | undefined,
): WholeExplanation {
  const byRoot = wholes.get(checked) ?? new Map<string, WholeExplanation>();
  wholes.set(checked, byRoot);
  const rootKey = rootEvidence ? stableKey([rootEvidence.app, rootEvidence.output]) : '';
  const known = byRoot.get(rootKey) ?? readWhole(checked, rootEvidence);
  byRoot.set(rootKey, known);
  return known;
}
function readWhole(
  checked: Pick<CheckedSemanticExplanation, 'nodes' | 'expressions'>,
  rootEvidence: EvidenceRef | undefined,
): WholeExplanation {
  const evidenceKey = (evidence: EvidenceRef) => stableKey([evidence.app, evidence.output]);
  const supporting = supportingAssertionPlan(checked, rootEvidence);
  /** The angles the paragraphs speak of: the root one is φ, any other is named by its own points (cos ∠AMC), never by a letter. */
  const angles = new Map<string, string>();
  const angleTargets = new Map<string, AngleTarget>();
  // A dihedral angle read off its linear angle, or off another point of its half-plane, is that angle: it has no symbol or rows
  // of its own, and the angle it equals stands for it.
  const sameAngle = new Map<string, string>();
  for (const inference of checked.nodes.flatMap((entry) => entry.inferences)) {
    const kind = inference.binding.kind;
    if (kind !== 'angle.linear-dihedral' && kind !== 'angle.dihedral-half-plane' && kind !== 'angle.planes') continue;
    const premise = inference.premises.find((entry) => entry.claim.kind === 'angle');
    // The angle between planes is the acute one: it is the dihedral angle only where that is not obtuse.
    if (kind === 'angle.planes' && !(premise?.claim.kind === 'angle' && premise.claim.value.cosSign >= 0)) continue;
    if (premise && inference.conclusions.length === 1) sameAngle.set(evidenceKey(inference.conclusions[0]), evidenceKey(premise.evidence));
  }
  const baseAngle = (key: string): string => (sameAngle.has(key) ? baseAngle(sameAngle.get(key)!) : key);
  const isRootAngle = (evidence: EvidenceRef) => !!rootEvidence && evidenceKey(evidence) === evidenceKey(rootEvidence);
  const angleAssertions = checked.nodes.flatMap((entry) => entry.assertions).filter((assertion) => assertion.claim.kind === 'angle');
  for (const assertion of angleAssertions)
    if (!sameAngle.has(evidenceKey(assertion.evidence)) || isRootAngle(assertion.evidence)) {
      angles.set(evidenceKey(assertion.evidence), isRootAngle(assertion.evidence) ? '\\varphi' : '');
      if (assertion.claim.kind === 'angle' && !isRootAngle(assertion.evidence))
        angleTargets.set(evidenceKey(assertion.evidence), assertion.claim.target);
    }
  for (const assertion of angleAssertions) {
    const key = evidenceKey(assertion.evidence);
    if (!angles.has(key) && angles.has(baseAngle(key))) {
      angles.set(key, angles.get(baseAngle(key))!);
      const target = angleTargets.get(baseAngle(key));
      if (target) angleTargets.set(key, target);
    }
  }
  const expressions = new Map(checked.expressions.map((expression) => [expression.id, expression]));
  const knownMagnitude = (id: number): boolean => {
    const expression = expressions.get(id);
    return expression?.kind === 'operation' && expression.operation === 'absolute' && expression.value !== undefined;
  };
  const claims = checked.nodes.flatMap((entry) => [...entry.assertions, ...entry.inferences.flatMap((inference) => inference.premises)]);
  const byEvidence = new Map(claims.map((assertion) => [evidenceKey(assertion.evidence), assertion]));
  const quantities = new Map<string, Map<string, { assertion: SemanticAssertion; reading: SemanticReading }>>();
  const remember = (key: string, assertion: SemanticAssertion, reading: SemanticReading) => {
    const entries = quantities.get(key) ?? new Map();
    entries.set(evidenceKey(assertion.evidence), { assertion, reading });
    quantities.set(key, entries);
  };
  for (const assertion of claims) {
    if (!scalarValue(assertion.claim)) continue;
    remember(
      schoolArithmeticQuantityKey(assertion.claim),
      assertion,
      assertion.claim.kind === 'angle' ? 'cos-squared' : assertion.claim.kind.endsWith('-sq') ? 'squared' : 'scalar',
    );
    if (assertion.claim.kind.endsWith('-sq'))
      remember(stableKey(['given-value', schoolArithmeticQuantityKey(assertion.claim)]), assertion, 'positive-root');
  }
  return { supporting, angles, angleTargets, sameAngle, expressions, knownMagnitude, byEvidence, quantities };
}

function renderNodeRows(
  checked: Pick<CheckedSemanticExplanation, 'nodes' | 'expressions'>,
  nodeId: string,
  naming: GraphNamingContext,
  grouped: boolean,
  rootEvidence: EvidenceRef | undefined,
  reservedSymbols: readonly string[],
  showBookkeeping: boolean,
): { readonly fragment: SemanticExplanationFragment; readonly lines: readonly string[]; readonly omitted: boolean } {
  const node = checked.nodes.find((entry) => entry.id === nodeId);
  if (!node) throw Error('Semantic explanation renderer: unknown checked paragraph');
  const evidenceKey = (evidence: EvidenceRef) => stableKey([evidence.app, evidence.output]);
  const { angles, angleTargets, sameAngle, expressions, knownMagnitude, byEvidence, quantities } = wholeOf(checked, rootEvidence);
  const supporting = wholeOf(checked, rootEvidence).supporting.get(node.id) ?? new Set<string>();
  const isRootAngle = (evidence: EvidenceRef) => !!rootEvidence && evidenceKey(evidence) === evidenceKey(rootEvidence);
  const baseAngle = (key: string): string => (sameAngle.has(key) ? baseAngle(sameAngle.get(key)!) : key);
  const positiveLengthFactors = new Set(
    node.inferences.flatMap((inference) =>
      inference.binding.kind === 'section.scale-length' ? inference.arithmetic.expressions.filter(knownMagnitude) : [],
    ),
  );
  /** Whether a paragraph this one depends on already states an assertion over the same expression: its derivation is printed there. */
  const derivedEarlier = (expression: number): boolean => {
    const byId = new Map(checked.nodes.map((entry) => [entry.id, entry]));
    const seen = new Set<string>();
    const walk = (id: string): boolean => {
      for (const dependency of byId.get(id)?.dependencies ?? []) {
        if (seen.has(dependency)) continue;
        seen.add(dependency);
        if (byId.get(dependency)?.assertions.some((entry) => entry.expression === expression) || walk(dependency)) return true;
      }
      return false;
    };
    return walk(nodeId);
  };
  const lines: string[] = [],
    notes: string[] = [],
    reductions: string[] = [],
    uses = new Set<string>(),
    obligations: SemanticExplanationGap[] = [],
    justifications: SemanticExplanationFragment['justifications'][number][] = [],
    aliases: SemanticExplanationFragment['aliases'][number][] = [];
  // A paragraph that only reads one angle off another has no row but the angle: it states it, since a step is never an empty board.
  const aliasOnly =
    node.assertions.length > 0 &&
    node.assertions.every(
      (entry) => entry.claim.kind === 'angle' && sameAngle.has(evidenceKey(entry.evidence)) && !isRootAngle(entry.evidence),
    );
  // In a construction-only paragraph the nonparallel guard alone does not tell the reader which line to draw.
  const showParallelConstruction =
    node.introductions.length === 1 &&
    node.introductions[0].definition.kind === 'parallel-intersection' &&
    mainAssertions(node, rootEvidence).every((assertion) => assertion.claim.kind === 'not-parallel-directions');
  let omitted = false;
  const add = (row: string) => {
    if (!lines.includes(row)) lines.push(row);
  };
  const incidenceRows = new Map<
    string,
    { readonly index: number; readonly members: string[]; readonly carrier: string; readonly relation: string }
  >();
  /** The rows a chain wider than a row continues on, keyed by the chain in one row. */
  const splittable = new Map<string, readonly string[]>();
  const equalAreas = new Map<string, { readonly index: number; readonly symbols: string[] }>();
  const equalLengths: { readonly index: number; readonly symbols: string[] }[] = [];
  const commonComputations = new Map<
    string,
    { readonly index: number; readonly symbols: string[]; readonly tail: string; readonly roots: string[]; readonly rootValue?: string }
  >();
  const incidence = (key: string, member: string, relation: string, carrier: string) => {
    let row = incidenceRows.get(key);
    if (!row) {
      row = { index: lines.length, members: [], carrier, relation };
      incidenceRows.set(key, row);
      lines.push('');
    }
    if (!row.members.includes(member)) row.members.push(member);
    lines[row.index] = `${row.members.join(',')}${row.relation} ${row.carrier}`;
  };
  const pointNames = (context: GraphNamingContext) => {
    const tex = (id: string) => {
      uses.add(id);
      return escapeName(context.point(id).name);
    };
    const plain = (ids: readonly string[]) =>
      ids
        .map((id) => {
          uses.add(id);
          return displayName(context.point(id).name);
        })
        .join('');
    const line = (ids: LineRef) => ids.map(tex).join('');
    const plane = (id: string) => {
      const definition = readPlaneRef(context.planeRef(id));
      if (typeof definition === 'string') throw new UnsupportedDisplay('The plane has no supported mathematical name');
      return formatPlane(definition, { point: tex, line: (a, b) => line([a, b]), plane: (ids) => ids.map(tex).join('') }, 'field');
    };
    const plainPlane = (id: string) => {
      const definition = readPlaneRef(context.planeRef(id));
      if (typeof definition === 'string') throw new UnsupportedDisplay('The plane has no supported mathematical name');
      return formatPlane(definition, { point: (id) => plain([id]), line: (a, b) => plain([a, b]), plane: plain }, 'bare');
    };
    const polygon = (ids: readonly string[]) => ids.map(tex).join('');
    const vector = (ids: LineRef) => `\\overrightarrow{${line(ids)}}`;
    const angle = (target: AngleTarget): string => {
      switch (target.kind) {
        case 'rays':
          return `\\angle ${tex(target.first)}${tex(target.at)}${tex(target.second)}`;
        case 'lines':
          return `\\angle(${line(target.first)},${line(target.second)})`;
        case 'line-plane':
          return `\\angle(${line(target.line)},${plane(target.plane)})`;
        case 'planes':
          return `\\angle(${plane(target.first)},${plane(target.second)})`;
        case 'dihedral':
          return `\\angle(${polygon([target.first, ...target.edge])},${polygon([...target.edge, target.second])})`;
      }
    };
    return { tex, plain, line, plane, plainPlane, polygon, vector, angle };
  };
  /** The theorem's name; the length of a median is its own formula, not the general cevian one. */
  const theoremBasis = (inference: SemanticInference): string | undefined => {
    if (
      inference.binding.kind === 'metric.affine-length' &&
      inference.premises.some((premise) => premise.claim.kind === 'division' && radEq(premise.claim.t, radFromRat(rat(1, 2))))
    )
      return tr('по формуле длины медианы');
    // A section that is one triangle is not a partition: its area is the area of that triangle.
    if (inference.binding.kind === 'section.area-fan' && inference.binding.triangles.length === 1)
      return schoolTheoremLabel('area.triangle-polygon');
    return schoolTheoremLabel(inference.binding.kind);
  };
  const applicability = (inference: SemanticInference, names: ReturnType<typeof pointNames>): string | undefined => {
    const b = inference.binding;
    const line = (value: LineRef) => names.plain(value);
    if (b.kind === 'centre.parallelogram-diagonals')
      return tr('{{0}} — центр параллелограмма {{1}}, поэтому делит обе его диагонали пополам.', [
        names.plain([b.centre]),
        names.plain(b.cycle),
      ]);
    if (b.kind === 'parallel.midpoint-transfer') {
      const equality = inference.premises.find(({ claim }) => claim.kind === 'equal-directed-segments');
      if (equality?.claim.kind === 'equal-directed-segments') {
        const source = inferences.get(equality.evidence.app)?.rule;
        const pair = [line(equality.claim.first), line(equality.claim.second)];
        const basis =
          source === 'definition.box' || source === 'definition.prism'
            ? tr('Рёбра {{0}} и {{1}} равны и направлены в одну сторону.', pair)
            : tr('Векторы {{0}} и {{1}} равны.', pair);
        const image = tr('Перенос из {{0}} в {{1}} переводит отрезок {{2}} в {{3}}, а его середину {{4}} — в {{5}}.', [
          names.plain([b.a]),
          names.plain([b.p]),
          line([b.a, b.b]),
          line([b.p, b.q]),
          names.plain([b.h]),
          names.plain([b.m]),
        ]);
        return `${basis} ${image}`;
      }
    }
    if (b.kind === 'angle.line-plane-parallel') {
      const plane = names.plainPlane(b.plane);
      return inference.premises.length === 1
        ? tr('Прямая {{0}} лежит в плоскости ({{1}}), поэтому угол между ними равен 0°.', [line(b.line), plane])
        : tr('Прямая {{0}} лежит в плоскости ({{1}}), а {{2}} имеет то же направление. Поэтому угол равен 0°.', [
            line(b.parallel),
            plane,
            line(b.line),
          ]);
    }
    if (b.kind === 'pyramid.face-apothem') {
      const radius = inference.arithmetic.namedIntermediates?.[0];
      if (radius?.role === 'base-inradius-squared') {
        const altitude = line([b.apex, b.midpoint]);
        const triangle = tr(
          'Медиана {{0}} к {{1}} в равнобедренной грани — её высота (апофема пирамиды). Проекция {{0}} на основание — радиус {{2}} вписанной окружности. Он и высота пирамиды — катеты, а {{0}} — гипотенуза.',
          [altitude, line(b.side), radiusNames.get(radius.expression)!],
        );
        const inradius =
          radius.cycle.length === 3
            ? tr('В равностороннем основании этот радиус равен трети высоты.')
            : radius.cycle.length === 4
              ? tr('В квадрате этот радиус равен половине стороны.')
              : tr('В правильном шестиугольнике это высота одного из шести равносторонних треугольников.');
        return `${triangle} ${inradius}`;
      }
    }
    if (b.kind === 'area.square-face-diagonals')
      return tr(
        'Стороны треугольника {{0}} — диагонали трёх квадратов с общей длиной стороны {{1}}. По теореме Пифагора квадрат каждой диагонали равен удвоенному квадрату стороны. Значит, {{0}} равносторонний.',
        [names.plain(b.reference), line([b.apex, b.reference[0]])],
      );
    if ((b.kind === 'section.area-homothety' || b.kind === 'area.triangle-homothety') && b.first.length === 3) {
      const division = inference.premises
        .map(({ claim }) => claim)
        .find((claim) => claim.kind === 'division' && claim.point === b.first[0]);
      if (division?.kind === 'division') {
        const scale = division.a === b.apex ? division.t : radSub(RAD_ONE, division.t);
        const ratios = b.first.map((point, at) => `${line([b.apex, point])}/${line([b.apex, b.second[at]])}`).join(' = ');
        const centre = names.plain([b.apex]);
        const equality =
          radSign(scale) > 0
            ? tr('На лучах из {{0}} выполнено {{1}} = {{2}}.', [centre, ratios, radToPlain(scale)])
            : tr('Соответствующие вершины лежат на противоположных лучах из {{0}}, а {{1}} = {{2}}.', [
                centre,
                ratios,
                radToPlain(radNeg(scale)),
              ]);
        return `${equality} ${tr(
          'Гомотетия с центром {{0}} переводит треугольник {{1}} в {{2}}, поэтому площадь {{2}} равна площади {{1}}, умноженной на квадрат этого отношения.',
          [centre, names.plain(b.second), names.plain(b.first)],
        )}`;
      }
    }
    if (b.kind === 'position.endpoint-identification') {
      const share = inference.premises.map(({ claim }) => claim).find((claim) => claim.kind === 'division');
      if (share?.kind === 'division')
        return tr('Точка {{0}} совпадает с {{1}}, так как {{2}} : {{3}} = {{4}}.', [
          names.plain([b.point]), names.plain([b.endpoint]), line([share.a, share.point]), line([share.a, share.b]), radIsZero(share.t) ? '0' : '1',
        ]);
    }
    if (b.kind === 'metric.congruent-right-triangles') {
      // The legs the board does not print (a given edge) are what makes the triangles equal: the paragraph states that.
      const [[o, a, c], [p, u, v]] = [b.first, b.second];
      const hidden = (leg: LineRef): boolean => {
        const premise = inference.premises.find(
          ({ claim }) => claim.kind === 'length-sq' && stableKey(canonicalLine(claim.segment)) === stableKey(canonicalLine(leg)),
        );
        const producer = premise && inferences.get(premise.evidence.app);
        return !!producer && statedRule(producer.rule);
      };
      const equalLegs = (
        [
          [[o, a], [p, u]],
          [[o, c], [p, v]],
        ] as const
      )
        .filter(([x, y]) => stableKey(canonicalLine(x)) !== stableKey(canonicalLine(y)) && (hidden(x) || hidden(y)))
        .map(([x, y]) => `${line(x)} = ${line(y)}`);
      if (equalLegs.length)
        return `${tr('Катеты {{0}} равны по условию.', [equalLegs.join(', ')])} ${tr(
          'Прямоугольные треугольники равны по двум катетам, поэтому {{0}} = {{1}}.',
          [line([a, c]), line([u, v])],
        )}`;
    }
    if (b.kind === 'section.parallelogram-bimedian')
      return tr('Диагонали параллелограмма {{0}} делятся пополам в точке {{1}}. Центральная симметрия с центром {{1}} переводит сторону {{2}} в {{3}}, а её середину {{4}} — в {{5}}. Поэтому точки {{4}}, {{1}}, {{5}} лежат на одной прямой и {{1}} — середина {{4}}{{5}}.', [
        names.plain(b.cycle), names.plain([b.centre]), line([b.cycle[0], b.cycle[1]]), line([b.cycle[2], b.cycle[3]]),
        names.plain([b.first]), names.plain([b.second]),
      ]);
    if (b.kind === 'angle.dihedral-half-plane')
      return inference.premises.flatMap(({ claim }) => claim.kind === 'in-plane' ? [
        tr('Точка {{0}} принадлежит плоскости ({{1}}) и лежит по ту же сторону от {{2}}, что и {{3}}.', [
          names.plain([claim.point]), names.plainPlane(claim.plane), line(b.edge),
          names.plain([claim.plane === planeId([b.edge[0], b.edge[1], b.firstSame]) ? b.firstSame : b.secondSame]),
        ]),
      ] : []).join(' ');
    if (
      b.kind === 'section.kind-goal' &&
      b.value === 'regular-polygon' &&
      inference.premises.some((premise) => premise.claim.kind === 'regular-polygon')
    )
      return tr('Все стороны равны и все углы равны: многоугольник правильный.');
    if (b.kind === 'section.kind-goal' && b.value === 'polygon') {
      const sides = inference.premises.map((premise) => premise.claim).filter((claim) => claim.kind === 'length-sq');
      for (let at = 0; at < sides.length; at++)
        for (const other of sides.slice(at + 1))
          if (!radEq(sides[at].value, other.value))
            return `${line(sides[at].segment)} ≠ ${line(other.segment)}. ${tr('Неравные стороны исключают правильный многоугольник.')}`;
    }
    // The foot of a perpendicular is placed by the cosine rule, and only then does Pythagoras give the height.
    if (
      b.kind === 'metric.foot-line-lengths' &&
      inference.conclusions.some((ref) => byEvidence.get(evidenceKey(ref))?.claim.kind === 'length-sq')
    )
      return tr('Отношение {{0}}/{{1}} = ({{2}}² + {{1}}² − {{3}}²)/(2·{{1}}²) по теореме косинусов; {{4}}² = {{2}}² − {{0}}² по теореме Пифагора.', [
        line([b.a, b.foot]),
        line([b.a, b.b]),
        line([b.point, b.a]),
        line([b.point, b.b]),
        line([b.point, b.foot]),
      ]);
    if (isMidlineInference(inference))
      return tr('Отрезок, соединяющий середины двух сторон треугольника, параллелен третьей стороне и равен её половине.');
    if (b.kind === 'section.rhombus-diagonals')
      return tr(
        'Диагонали ромба делятся пополам. В равнобедренном треугольнике медиана к основанию является высотой, поэтому диагонали ромба перпендикулярны.',
      );
    if (b.kind === 'section.area-parallelogram')
      return tr(
        'Теорема косинусов в треугольнике из двух сторон и диагонали даёт косинус угла. Площадь параллелограмма равна произведению сторон на синус угла; используем sin²θ=1−cos²θ.',
      );
    if (b.kind === 'section.diagonal-midpoints') {
      const first: LineRef = [b.cycle[0], b.cycle[2]],
        second: LineRef = [b.cycle[1], b.cycle[3]];
      const midpoint = inference.premises.find(({ claim }) => claim.kind === 'division')?.claim;
      if (midpoint?.kind === 'division')
        return tr(
          'Диагонали параллелограмма {{0}} делят друг друга пополам. Точка {{1}} — середина {{2}}, значит, она же середина {{3}}.',
          [names.plain(b.cycle), names.plain([b.point]), line([midpoint.a, midpoint.b]), line(first.includes(midpoint.a) ? second : first)],
        );
      return tr('Диагонали {{0}} и {{1}} параллелограмма {{2}} пересекаются в точке {{3}} и делят друг друга пополам.', [
        line(first),
        line(second),
        names.plain(b.cycle),
        names.plain([b.point]),
      ]);
    }
    if (b.kind === 'section.parallel-edge-cuts' || b.kind === 'section.area-three-similar-cuts') {
      const share = inference.premises.map(({ claim }) => claim).find((c) => c.kind === 'division' && c.point === b.cycle[0]);
      if (share?.kind === 'division') {
        const t = share.a === b.reference[0] ? share.t : radSub(RAD_ONE, share.t);
        const reference = names.plain(b.reference);
        if (b.kind === 'section.parallel-edge-cuts')
          return tr(
            'Каждая хорда параллельна диагонали грани по обратной теореме Фалеса. Соответствующие диагонали противоположных граней параллельны. Поэтому хорды имеют направления сторон {{0}}, две из которых задают секущую плоскость через {{1}}.',
            [reference, names.plain([b.cycle[0]])],
          );
        return tr(
          'Продлим рёбра из {{0}} через вершины треугольника {{1}} до секущей плоскости. По теореме Фалеса каждое продолжение равно {{2}} длины ребра. Большой треугольник подобен {{1}} с коэффициентом {{3}}, три отсечённых — с коэффициентом {{2}}. Вычитаем их площади, учитывая квадрат каждого коэффициента.',
          [names.plain([b.apex]), reference, radToPlain(t), radToPlain(radAdd(RAD_ONE, t))],
        );
      }
    }
    if (b.kind === 'section.cube-midpoint-chords')
      return tr(
        'Стороны {{0}} — половины диагоналей равных квадратных граней куба. Каждая малая диагональ соединяет середины двух рёбер куба; симметрии куба переводят такие пары рёбер друг в друга, поэтому все малые диагонали равны.',
        [names.plain(b.cycle)],
      );
    if (
      b.kind === 'section.kind-goal' &&
      b.value === 'regular-polygon' &&
      inference.premises.filter((premise) => premise.claim.kind === 'equal-length').length >= 2 * (b.cycle.length - 1)
    )
      return b.cycle.length === 6
        ? tr(
            'Стороны {{0}} равны между собой, и его малые диагонали равны между собой. Треугольники из двух соседних сторон и малой диагонали равны по трём сторонам, поэтому все углы равны: (6 − 2)·180°/6 = 120°. Значит, {{0}} — правильный шестиугольник.',
            [names.plain(b.cycle)],
          )
        : tr(
            'Стороны {{0}} равны между собой, и его малые диагонали равны между собой. Треугольники из двух соседних сторон и малой диагонали равны по трём сторонам, поэтому все углы равны. Следовательно, многоугольник {{0}} правильный.',
            [names.plain(b.cycle)],
          );
    if (b.kind === 'area.regular-hexagon')
      return tr(
        'Правильный шестиугольник {{0}} разбивается на шесть равносторонних треугольников со стороной {{1}}. Складываем их площади.',
        [names.plain(b.cycle), line([b.cycle[0], b.cycle[1]])],
      );
    if (b.kind === 'section.parallel-chord-intercept') {
      const [a, z, c, d] = b.cycle;
      return tr(
        'Так как {{0}} ∥ {{1}} и {{2}} ∥ {{3}}, направленные отрезки {{4}} и {{5}} равны. Складываем направленные отрезки вдоль {{0}} и получаем указанную долю.',
        [
          line([a, z]),
          line([d, c]),
          line([b.through, b.point]),
          line([b.reference, c]),
          line([b.reference, b.point]),
          line([c, b.through]),
        ],
      );
    }
    if (b.kind === 'section.parallel-membership')
      return tr('{{0}} ∈ ({{1}}), {{2}} ∥ {{3}}, причём направление {{3}} лежит в этой плоскости. Поэтому {{2}} ⊂ ({{1}}).', [
        names.plain([b.through]),
        names.plainPlane(b.plane),
        line([b.through, b.point]),
        line(b.direction),
      ]);
    if (b.kind === 'section.boundary') {
      const cycle = names.plain(b.cycle);
      if (inference.premises.some((p) => inferences.get(p.evidence.app)?.rule === 'section.parallel-edge-cuts'))
        return tr('Замкнутая ломаная {{0}} на гранях выпуклого многогранника ограничивает всё сечение.', [cycle]);
      return b.cycle.length <= 6
        ? tr('Отрезки {{0}} лежат в гранях и в секущей плоскости. Они образуют замкнутый контур {{1}}, поэтому многоугольник {{1}} — всё сечение выпуклого многогранника.', [
            b.cycle.map((point, at) => line([point, b.cycle[(at + 1) % b.cycle.length]])).join(', '),
            cycle,
          ])
        : tr(
            'Все стороны контура {{0}} лежат на гранях и в секущей плоскости; замкнутость контура и выпуклость многогранника подтверждают, что найдено всё сечение.',
            [cycle],
          );
    }
    if (b.kind === 'section.area-rectangle') {
      const sides = inference.premises.map((premise) => premise.claim).filter((claim) => claim.kind === 'length-sq');
      if (sides.length === 2)
        return tr('Площадь прямоугольника {{0}} равна произведению соседних сторон {{1}} и {{2}}.', [
          names.plain(b.cycle),
          line(sides[0].segment),
          line(sides[1].segment),
        ]);
    }
    if (b.kind === 'perpendicular.plane-direction')
      return tr('{{0}} ⟂ ({{1}}), а {{2}} лежит в ({{1}}), поэтому {{0}} ⟂ {{2}}.', [
        line(b.normal),
        names.plainPlane(b.plane),
        line(b.line),
      ]);
    if (b.kind === 'section.parallelogram') {
      const equal = inference.premises
        .map((premise) => premise.claim)
        .find((claim) => claim.kind === 'equal-directed-segments' || (claim.kind === 'directed-scale' && radEq(claim.scale, RAD_ONE)));
      if (equal && (equal.kind === 'equal-directed-segments' || equal.kind === 'directed-scale'))
        return tr('{{0}} и {{1}} равны и параллельны, поэтому {{2}} — параллелограмм.', [
          line(equal.first),
          line(equal.second),
          names.plain(b.cycle),
        ]);
    }
    if (b.kind === 'section.shape' && b.property === 'rectangle') {
      const premises = inference.premises.map((premise) => premise.claim);
      const right = premises.find((claim) => claim.kind === 'orthogonal-directions');
      if (right?.kind === 'orthogonal-directions' && premises.some((claim) => claim.kind === 'shape' && claim.property === 'parallelogram'))
        return tr('В параллелограмме {{0}} стороны {{1}} и {{2}} перпендикулярны, поэтому {{0}} — прямоугольник.', [
          names.plain(b.cycle),
          line(right.first),
          line(right.second),
        ]);
    }
    if (b.kind === 'regular.side-altitude' && b.cycle.length === 6 && b.side.includes(b.foot)) {
      const offset = (b.cycle.indexOf(b.vertex) - b.cycle.indexOf(b.foot) + 6) % 6;
      if (offset === 2 || offset === 4)
        return tr('Малая диагональ {{0}} правильного шестиугольника {{1}} в √3 раза больше его стороны {{2}}.', [
          line([b.vertex, b.foot]),
          names.plain(b.cycle),
          line(b.side),
        ]);
    }
    return undefined;
  };
  const conciseGoal = (claim: Claim, names: ReturnType<typeof pointNames>): string | undefined => {
    const line = (value: LineRef) => names.plain(value),
      plane = (id: string) => `(${names.plainPlane(id)})`;
    switch (claim.kind) {
      case 'length-sq':
        return line(claim.segment);
      case 'in-plane':
        return `${names.plain([claim.point])} ∈ ${plane(claim.plane)}`;
      case 'not-in-plane':
        return `${names.plain([claim.point])} ∉ ${plane(claim.plane)}`;
      case 'on-line':
        return `${names.plain([claim.point])} ∈ ${line(claim.line)}`;
      case 'line-in-plane':
        return `${line(claim.line)} ⊂ ${plane(claim.plane)}`;
      case 'line-perp-plane':
        return `${line(claim.line)} ⟂ ${plane(claim.plane)}`;
      case 'direction-in-plane':
        return `→${line(claim.line)} ∥ ${plane(claim.plane)}`;
      case 'parallel-directions':
        return `→${line(claim.first)} ∥ →${line(claim.second)}`;
      case 'orthogonal-directions':
        return `${line(claim.first)} ⟂ ${line(claim.second)}`;
      case 'line-plane-parallel':
        return `${line(claim.line)} ∥ ${plane(claim.plane)}`;
      default:
        return schoolGoalTitle(claim, { points: names.plain, plane: names.plainPlane });
    }
  };
  let activeNaming = naming;
  const angleSymbol = (key: string): string | undefined => {
    const target = angleTargets.get(key);
    return target ? pointNames(activeNaming).angle(target) : angles.get(key);
  };
  const reserved = new Set(reservedSymbols.flatMap((name) => [plainName(name), displayName(name), escapeName(name)]));
  const inferences = new Map(checked.nodes.flatMap((entry) => entry.inferences).map((inference) => [inference.owner, inference]));
  // The vector statement defines the midline; keep k whenever another scalar formula still reads it.
  const unusedMidlineAlias = (assertion: SemanticAssertion): boolean => {
    if (rootEvidence && evidenceKey(assertion.evidence) === evidenceKey(rootEvidence)) return false;
    const producer = inferences.get(assertion.evidence.app);
    if (!producer || !isMidlineInference(producer)) return false;
    let consumed = false;
    for (const inference of inferences.values())
      if (inference.premises.some((premise) => evidenceKey(premise.evidence) === evidenceKey(assertion.evidence))) {
        consumed = true;
        if (inference.binding.kind !== 'section.scale-length' || !inference.arithmetic.expressions.some(knownMagnitude)) return false;
      }
    return consumed;
  };
  let radiusSerial = 0;
  const allocateRadius = () => {
    let symbol: string;
    do symbol = radiusSerial++ === 0 ? '\\rho' : `\\rho_{${radiusSerial - 1}}`;
    while (
      reserved.has(symbol) ||
      reserved.has(symbol === '\\rho' ? 'ρ' : `ρ${radiusSerial - 1}`) ||
      reserved.has(symbol === '\\rho' ? 'rho' : `rho${radiusSerial - 1}`)
    );
    return { tex: symbol, plain: displayName(radiusSerial === 1 ? 'ρ' : `ρ${radiusSerial - 1}`) };
  };
  const quantity = (assertion: SemanticAssertion, reading = assertion.reading): DisplayQuantity => {
    const c = assertion.claim,
      names = pointNames(activeNaming),
      { line, plane, polygon } = names;
    if (c.kind === 'solid-surface-area' && reading === 'surface-sum')
      return { symbol: `S_{${polygon(c.vertices)}}`, value: rootSumValue(c.terms).tex };
    const raw = scalarValue(c);
    if (!raw) throw new UnsupportedDisplay('The assertion has no supported scalar quantity');
    let symbol: string;
    switch (c.kind) {
      case 'length-sq':
        symbol = line(c.segment);
        break;
      case 'triangle-area-sq':
        symbol = `S_{${polygon(c.triangle)}}`;
        break;
      case 'polygon-area-sq':
      case 'section-area-sq':
        symbol = `S_{${polygon(c.cycle)}}`;
        break;
      case 'tetra-volume-sq':
        symbol = `V_{${polygon(c.tetra)}}`;
        break;
      case 'solid-volume-sq':
      case 'polyhedron-volume-sq':
        symbol = `V_{${polygon(c.vertices)}}`;
        break;
      case 'distance-sq':
        symbol = `d(${names.tex(c.point)},${plane(c.plane)})`;
        break;
      case 'distance-to-line-sq':
        symbol = `d(${names.tex(c.point)},${line(c.line)})`;
        break;
      case 'distance-between-lines-sq':
        symbol = `d(${line(c.first)},${line(c.second)})`;
        break;
      case 'length-ratio-sq':
        symbol = `\\dfrac{${line(c.numerator)}}{${line(c.denominator)}}`;
        break;
      case 'volume-ratio':
        symbol = `\\dfrac{V_{${polygon(c.numerator)}}}{V_{${polygon(c.denominator)}}}`;
        break;
      case 'division':
        symbol = `\\dfrac{\\overline{${line([c.a, c.point])}}}{\\overline{${line([c.a, c.b])}}}`;
        break;
      case 'directed-scale':
        symbol = `k_{${line(c.first)},${line(c.second)}}`;
        break;
      case 'parallel-triangles':
        symbol = `k_{${polygon(c.first)},${polygon(c.second)}}`;
        break;
      case 'angle': {
        const theta = angleSymbol(evidenceKey(assertion.evidence));
        if (!theta) throw new UnsupportedDisplay('The angle has no checked display identity');
        if (reading === 'cos-squared' || reading === 'angle') return { symbol: `\\cos^2${theta}`, value: radToTex(c.value.cosSquared) };
        if (reading === 'cosine') {
          const value = rootValue(c.value.cosSquared);
          return { symbol: `\\cos${theta}`, value: c.value.cosSign < 0 ? `-${value.tex}` : value.tex };
        }
        if (reading === 'sine') return { symbol: `\\sin${theta}`, value: rootValue(radSub(RAD_ONE, c.value.cosSquared)).tex };
        if (reading === 'degrees') {
          const cosine = radSqrt(c.value.cosSquared),
            signed = cosine && (c.value.cosSign < 0 ? radNeg(cosine) : cosine);
          const expected = new Map([
            ['0:1', 90],
            ['0:0', 90],
            ['1:1', 0],
            ['1:-1', 180],
            ['\\dfrac{1}{4}:1', 60],
            ['\\dfrac{1}{4}:-1', 120],
            ['\\dfrac{1}{2}:1', 45],
            ['\\dfrac{1}{2}:-1', 135],
            ['\\dfrac{3}{4}:1', 30],
            ['\\dfrac{3}{4}:-1', 150],
          ]).get(`${radToTex(c.value.cosSquared)}:${c.value.cosSign}`);
          if (expected === undefined || !signed) throw new UnsupportedDisplay('The angle has no exact degree reading');
          return { symbol: theta, value: `${expected}^\\circ` };
        }
        throw new UnsupportedDisplay('The angle reading is not supported');
      }
      default:
        throw new UnsupportedDisplay('The scalar quantity has no supported mathematical notation');
    }
    if (reading === 'positive-root') return { symbol, value: rootValue(raw).tex };
    if (reading === 'squared') return { symbol: `\\left(${symbol}\\right)^2`, value: radToTex(raw) };
    if (reading === 'scalar') return { symbol, value: radToTex(raw) };
    throw new UnsupportedDisplay('The quantity reading is not supported');
  };
  const predicate = (assertion: SemanticAssertion): void => {
    const c = assertion.claim,
      names = pointNames(activeNaming),
      { tex, line, plane, polygon, vector } = names;
    switch (c.kind) {
      case 'in-plane':
        incidence(stableKey(['in-plane', c.plane]), tex(c.point), '\\in', plane(c.plane));
        return;
      case 'not-in-plane':
        incidence(stableKey(['not-in-plane', c.plane]), tex(c.point), '\\notin', plane(c.plane));
        return;
      case 'on-line':
        incidence(stableKey(['on-line', [...c.line].sort()]), tex(c.point), '\\in', line(c.line));
        return;
      case 'line-in-plane':
        incidence(stableKey(['line-in-plane', c.plane]), line(c.line), '\\subset', plane(c.plane));
        return;
      case 'direction-in-plane':
        if (
          inferences
            .get(assertion.evidence.app)
            ?.premises.some(
              (premise) =>
                premise.claim.kind === 'line-in-plane' &&
                premise.claim.plane === c.plane &&
                stableKey([...premise.claim.line].sort()) === stableKey([...c.line].sort()),
            )
        ) {
          incidence(stableKey(['line-in-plane', c.plane]), line(c.line), '\\subset', plane(c.plane));
          return;
        }
        add(`${vector(c.line)}\\parallel ${plane(c.plane)}`);
        return;
      case 'parallel-directions':
        if (
          node.inferences.some(
            (inference) =>
              inference.owner === assertion.evidence.app &&
              (inference.binding.kind === 'parallel.on-line' || inference.binding.kind === 'section.collinear-directions'),
          )
        ) {
          // The original rule proves a direction by two checked points on one carrier, including coincident lines.
          const binding = node.inferences.find((inference) => inference.owner === assertion.evidence.app)!.binding;
          const carrier = binding.kind === 'section.collinear-directions' ? binding.carrier : c.second;
          for (const point of [...c.first, ...c.second])
            incidence(stableKey(['on-line', [...carrier].sort()]), tex(point), '\\in', line(carrier));
          return;
        }
        add(`${vector(c.first)}\\parallel ${vector(c.second)}`);
        return;
      case 'orthogonal-directions':
        add(`${line(c.first)}\\perp ${line(c.second)}`);
        return;
      case 'not-parallel-directions':
        add(`${vector(c.first)}\\nparallel ${vector(c.second)}`);
        return;
      case 'not-orthogonal-directions':
        add(`${line(c.first)}\\not\\perp ${line(c.second)}`);
        return;
      case 'line-perp-plane':
        add(`${line(c.line)}\\perp ${plane(c.plane)}`);
        return;
      case 'line-plane-parallel':
        add(`${line(c.line)}\\parallel ${plane(c.plane)}`);
        return;
      case 'planes-perpendicular':
        add(`${plane(c.first)}\\perp ${plane(c.second)}`);
        return;
      case 'planes-parallel':
      case 'parallel-plane-directions':
        add(`${plane(c.first)}\\parallel ${plane(c.second)}`);
        return;
      case 'equal-directed-segments':
        add(`${vector(c.first)}=${vector(c.second)}`);
        return;
      case 'directed-scale':
        add(`${vector(c.first)}=${radToTex(c.scale)}\\cdot ${vector(c.second)}`);
        return;
      case 'equal-length': {
        const first = line(canonicalLine(c.first)),
          second = line(canonicalLine(c.second));
        if (first === second) {
          add(`${first}=${second}`);
          return;
        }
        const group = equalLengths.find((group) => group.symbols.includes(first) || group.symbols.includes(second));
        const symbols = [...new Set([...(group?.symbols ?? []), first, second])];
        const row = symbols.join('=');
        if (group && visibleLength(row) <= ROW_WIDTH) {
          group.symbols.splice(0, group.symbols.length, ...symbols);
          lines[group.index] = row;
        } else {
          const row = `${first}=${second}`,
            index = lines.indexOf(row);
          equalLengths.push({ index: index < 0 ? lines.length : index, symbols: [first, second] });
          add(row);
        }
        return;
      }
      case 'unequal-length':
        add(`${line(c.first)}\\ne ${line(c.second)}`);
        return;
      case 'length-less':
        add(`${line(c.first)}<${line(c.second)}`);
        return;
      case 'noncollinear':
        add(`${tex(c.triangle[2])}\\notin ${line([c.triangle[0], c.triangle[1]])}`);
        return;
      // The foot of a perpendicular lies on the line or the plane and the segment to it is perpendicular to it; the perpendicular
      // alone was already stated by the step that proved it.
      case 'foot-line':
        add(`${tex(c.foot)}\\in ${line(c.line)},\\quad ${line([c.point, c.foot])}\\perp ${line(c.line)}`);
        return;
      case 'foot-plane':
        add(`${tex(c.foot)}\\in ${plane(c.plane)},\\quad ${line([c.point, c.foot])}\\perp ${plane(c.plane)}`);
        return;
      case 'equal-plane-distances':
        add(`d(${tex(c.first)},${plane(c.plane)})=d(${tex(c.second)},${plane(c.plane)})`);
        return;
      case 'line-position':
        if (c.value === 'parallel') add(`${line(c.first)}\\parallel ${line(c.second)}`);
        else if (c.value === 'coincident') add(`${line(c.first)}=${line(c.second)}`);
        else if (c.value === 'intersecting') add(`${line(c.first)}\\cap ${line(c.second)}=${tex(c.point)}`);
        else add(`${line(c.first)}\\cap ${line(c.second)}=\\varnothing,\\quad ${line(c.first)}\\nparallel ${line(c.second)}`);
        return;
      case 'segments-concurrent':
        add(`${c.segments.map(line).join('\\cap ')}=${tex(c.point)}`);
        return;
      case 'shape':
        add(`${polygon(c.cycle)}\\text{ — ${sectionKindLabel(c.property, c.cycle.length)}}`);
        return;
      case 'square':
        add(`${polygon(c.cycle)}\\text{ — ${sectionKindLabel('square', c.cycle.length)}}`);
        return;
      case 'regular-polygon':
        add(`${polygon(c.cycle)}\\text{ — ${regularPolygonLabel(c.cycle.length)}}`);
        return;
      case 'polygon-centre':
      case 'parallelogram-centre':
        add(`${tex(c.point)}\\text{ — ${tr('центр')} }${polygon(c.cycle)}`);
        return;
      case 'section-boundary':
        add(`${polygon(c.cycle)}\\subset ${plane(c.plane)}`);
        break;
      case 'section-kind':
        add(`${polygon(c.cycle)}\\text{ — ${sectionKindLabel(c.value, c.cycle.length)}}`);
        return;
      case 'polyhedron-kind':
        add(
          `\\{${c.vertices.map(tex).join(',')}\\}\\text{ — ${polyhedronKindLabel({
            code: c.value,
            vertices: c.vertices.length,
            faces: 0,
            n: 0,
            base: [],
            top: [],
            apex: null,
          })}}`,
        );
        return;
      case 'polygon-partition':
        add(`${polygon(c.cycle)}=${c.parts.map((part) => polygon(part)).join('\\cup ')}`);
        break;
    }
    const text = schoolGoalTitle(c, { points: names.plain, plane: names.plainPlane });
    if (!text) throw new UnsupportedDisplay('The predicate has no supported mathematical wording');
    notes.push(text);
  };
  interface ExpressionView {
    readonly tex: string;
    readonly precedence: number;
    readonly summands: number;
    /** The signed terms of a sum or difference, so that a long one wraps between its terms instead of being abbreviated. */
    readonly terms?: readonly { readonly tex: string; readonly summands: number }[];
    /** The constant 0 or 1 that the expression is made of: it writes nothing in a product, a quotient or a sum. */
    readonly neutral?: '0' | '1';
    /** A number with a coefficient such as 2\sqrt{3}: a product, so a power of it needs brackets. */
    readonly coefficient?: true;
    /** The letter whose square this is (a² for the squared length AB): its square is a⁴, not (a²)². */
    readonly letterSquare?: string;
    /** Written with the colon: a product that follows it needs it bracketed, or a:b·c reads as a:(b·c). */
    readonly colon?: true;
  }
  const termsOf = (view: ExpressionView) => view.terms ?? [{ tex: view.tex, summands: view.summands }];
  const atom = (tex: string): ExpressionView => ({ tex, precedence: 4, summands: 1 });
  /** A printed value substituted for a quantity keeps the shape it was written in: 12+8\sqrt{2} is a sum, whatever it is the value of. */
  const valueView = (tex: string): ExpressionView => {
    let depth = 0,
      signs = 0,
      coefficient = false;
    for (const [at, char] of [...tex].entries()) {
      if ('{('.includes(char)) depth++;
      else if ('})'.includes(char)) depth--;
      else if (depth === 0 && at > 0 && '+-'.includes(char)) signs++;
      else if (depth === 0 && at > 0 && char === '\\' && /[0-9}]/.test(tex[at - 1]) && !tex.startsWith('\\left', at)) coefficient = true;
    }
    if (signs > 0) return { tex, precedence: 1, summands: signs + 1 };
    return coefficient ? { ...atom(tex), coefficient: true } : atom(tex);
  };
  /** The value as an operand of an operation of this precedence: bracketed when it binds more loosely. */
  const group = (value: ExpressionView, precedence: number, equal = false) =>
    value.precedence < precedence ||
    (equal && value.precedence === precedence) ||
    value.tex.startsWith('-') ||
    (precedence === 3 && (value.coefficient || value.tex.includes('^') || value.tex.startsWith('\\dfrac')))
      ? `\\left(${value.tex}\\right)`
      : value.tex;
  /** The divisor of a quotient: a number with a coefficient (2\sqrt{3}) is bracketed, or a:2\sqrt{3} reads as (a:2)\sqrt{3}. */
  const divisor = (value: ExpressionView) => (value.coefficient ? `\\left(${value.tex}\\right)` : group(value, 2, true));
  const aliasNames = new Map<number, string>();
  // An abbreviation is a letter of the lesson, not a serial number: u, v, w, z, then u₁, v₁, … (t and q stay the parameter of a point on a line).
  const ALIAS_LETTERS = ['u', 'v', 'w', 'z'];
  let aliasSerial = 0;
  // The position of a foot on its line is abbreviated by the ratio it is: the division of the line at the foot, not a letter.
  const footRatioName = (id: number): string | undefined => {
    const entry = expressions.get(id);
    if (entry?.kind !== 'operation' || entry.operation !== 'divide') return undefined;
    for (const inference of node.inferences) {
      const binding = inference.binding;
      if (binding.kind !== 'metric.foot-line-lengths') continue;
      const reachable = new Set<number>();
      const visit = (at: number) => {
        const next = expressions.get(at);
        if (!next || reachable.has(at)) return;
        reachable.add(at);
        if (next.kind === 'operation') next.operands.forEach(visit);
      };
      inference.arithmetic.results.forEach((result) => visit(result.expression));
      if (!reachable.has(id)) continue;
      const { line } = pointNames(activeNaming);
      return `\\dfrac{\\overline{${line([binding.a, binding.foot])}}}{\\overline{${line([binding.a, binding.b])}}}`;
    }
    return undefined;
  };
  const aliasName = (id: number): string => {
    const known = aliasNames.get(id);
    if (known) return known;
    const stated = footRatioName(id);
    if (stated) {
      aliasNames.set(id, stated);
      return stated;
    }
    let name: string;
    do {
      const letter = ALIAS_LETTERS[aliasSerial % ALIAS_LETTERS.length],
        round = Math.floor(aliasSerial++ / ALIAS_LETTERS.length);
      name = round === 0 ? letter : `${letter}${round}`;
    } while (reserved.has(name) || reserved.has(displayName(name)) || reserved.has(escapeName(name)));
    aliasNames.set(id, escapeName(name));
    return aliasNames.get(id)!;
  };
  const radiusNames = new Map<number, string>();
  for (const inference of inferences.values())
    for (const intermediate of inference.arithmetic.namedIntermediates ?? []) {
      if (aliasNames.has(intermediate.expression)) continue;
      if (intermediate.role === 'diagonal-squared') continue;
      if (intermediate.role === 'edge-share') {
        let at = 0;
        while (reserved.has(at ? `t${at}` : 't')) at++;
        reserved.add(at ? `t${at}` : 't');
        aliasNames.set(intermediate.expression, at ? `t_{${at}}` : 't');
        continue;
      }
      const radius = allocateRadius();
      aliasNames.set(intermediate.expression, `${radius.tex}^{2}`);
      radiusNames.set(intermediate.expression, radius.plain);
    }
  const dimensionSymbols = new Map<string, { tex: string; plain: string }>();
  for (const entry of checked.expressions)
    if (entry.kind === 'quantity' && entry.source) {
      const key = stableKey(entry.source);
      if (dimensionSymbols.has(key)) continue;
      const height = entry.source.kind === 'pyramid-height-squared',
        letter = height ? 'h' : 'ℓ',
        texLetter = height ? 'h' : '\\ell';
      let serial = 0,
        plain: string,
        tex: string;
      do {
        plain = serial ? `${letter}${serial}` : letter;
        tex = serial ? `${texLetter}_{${serial}}` : texLetter;
        serial++;
      } while (reserved.has(plain) || reserved.has(displayName(plain)) || reserved.has(tex));
      dimensionSymbols.set(key, { tex, plain: displayName(plain) });
    }
  /**
   * The letters of the lengths and ratios a long formula is written in: the sides a, b, c of the Heron and median formulas, the
   * ratios m, n of the Menelaus one. They are defined in a row before the formula and apply to it alone.
   */
  const usedLetters = new Set<string>();
  let activeLetters: ReadonlyMap<string, { readonly letter: string; readonly square: boolean }> | undefined;
  const leafView = (formatted: DisplayQuantity, mode: 'symbol' | 'substitution'): ExpressionView => {
    if (mode !== 'symbol') return valueView(formatted.value);
    const named = activeLetters?.get(formatted.symbol);
    if (!named) return atom(formatted.symbol);
    return named.square ? { ...atom(`${named.letter}^{2}`), letterSquare: named.letter } : atom(named.letter);
  };
  const retainedAliases = new Set<number>();
  const statedCosines = new Set<string>();
  const expressionView = (id: number, mode: 'symbol' | 'substitution', expanding?: number, active = new Set<number>()): ExpressionView => {
    const node = expressions.get(id);
    if (!node || active.has(id)) throw new UnsupportedDisplay('The scalar expression is unavailable or cyclic');
    if (retainedAliases.has(id) && expanding !== id) {
      if (mode === 'symbol') return atom(aliasName(id));
      if (!node.value) throw new UnsupportedDisplay('The scalar abbreviation has no supported exact value');
      return valueView(radToTex(node.value));
    }
    if (node.kind === 'quantity') {
      if (node.source) {
        const symbol = dimensionSymbols.get(stableKey(node.source))!;
        const names = pointNames(activeNaming);
        for (const point of [node.source.apex, ...node.source.cycle]) names.tex(point);
        notes.push(
          node.source.kind === 'pyramid-height-squared'
            ? tr('Высоту пирамиды обозначим {{0}}.', [symbol.plain])
            : tr('{{0}} — апофема исходной пирамиды.', [symbol.plain]),
        );
        if (!node.value) throw new UnsupportedDisplay('The original dimension has no exact squared value');
        add(
          node.source.kind === 'pyramid-height-squared'
            ? `${symbol.tex}=${rootValue(node.value).tex}`
            : `${symbol.tex}^{2}=${radToTex(node.value)}`,
        );
        return mode === 'symbol' ? atom(`${symbol.tex}^{2}`) : valueView(radToTex(node.value));
      }
      if (node.evidence) {
        const assertion = byEvidence.get(evidenceKey(node.evidence));
        if (!assertion || stableKey(assertion.evidence) !== stableKey(node.evidence))
          throw new UnsupportedDisplay('The scalar operand has no displayed concrete producer');
        const reading =
          node.reading === 'positive-root'
            ? 'positive-root'
            : assertion.claim.kind === 'angle'
              ? 'cos-squared'
              : assertion.claim.kind.endsWith('-sq')
                ? 'squared'
                : 'scalar';
        return leafView(quantity(assertion, reading), mode);
      }
      const candidates = quantities.get(node.quantity);
      if (candidates?.size === 1) {
        const claim = candidates.values().next().value!;
        return leafView(quantity(claim.assertion, claim.reading), mode);
      }
      if (candidates && candidates.size > 1) throw new UnsupportedDisplay('The scalar operand requires its concrete producer');
      if (node.quantity.startsWith('constant:') && node.value) {
        const tex = radToTex(node.value);
        return tex === '0' || tex === '1' ? { ...atom(tex), neutral: tex } : valueView(tex);
      }
      // A tabulated sine of an inscribed angle (the sine rule of a regular polygon's transversal) is written sin 60° (sin(−30°) when directed), its value √3/2.
      const sine = /^\["sine",(-?)(\d+)\]$/.exec(node.quantity);
      if (sine && node.value)
        return mode === 'symbol'
          ? atom(sine[1] ? `\\sin\\left(-${sine[2]}^\\circ\\right)` : `\\sin ${sine[2]}^\\circ`)
          : valueView(radToTex(node.value));
      throw new UnsupportedDisplay('The scalar operand has no displayed semantic quantity');
    }
    // The positive root of a measured square is that measure itself, written as AB or S, not as the root of its square.
    if (node.operation === 'root' && !retainedAliases.has(node.operands[0])) {
      const operand = expressions.get(node.operands[0]);
      const assertion =
        operand?.kind === 'quantity' && operand.evidence && !operand.source ? byEvidence.get(evidenceKey(operand.evidence)) : undefined;
      if (
        assertion &&
        stableKey(assertion.evidence) === stableKey(operand!.kind === 'quantity' ? operand!.evidence : null) &&
        assertion.claim.kind.endsWith('-sq')
      ) {
        return leafView(quantity(assertion, 'positive-root'), mode);
      }
    }
    // The positive root of the squared cosine of an acute angle is its cosine, written cos θ.
    const cosineOfRoot = (rootId: number, positive: boolean): { symbol: string; value: string } | undefined => {
      const root = expressions.get(rootId);
      if (root?.kind !== 'operation' || root.operation !== 'root' || retainedAliases.has(root.operands[0])) return undefined;
      const operand = expressions.get(root.operands[0]);
      const stated =
        operand?.kind === 'quantity' && operand.evidence && !operand.source ? byEvidence.get(evidenceKey(operand.evidence)) : undefined;
      return stated?.claim.kind === 'angle' &&
        (positive ? stated.claim.value.cosSign > 0 : stated.claim.value.cosSign < 0) &&
        angles.has(evidenceKey(stated.evidence))
        ? quantity(stated, 'cosine')
        : undefined;
    };
    if (node.operation === 'root') {
      const cosine = cosineOfRoot(id, true);
      if (cosine) return mode === 'symbol' ? atom(cosine.symbol) : valueView(cosine.value);
    }
    // The root of the squared cosine of an obtuse angle, taken with the sign −1, is the signed cosine itself: cos θ = −√2/2.
    if (node.operation === 'multiply') {
      const isMinusOne = (operandId: number): boolean => {
        const constant = expressions.get(operandId);
        return (
          constant?.kind === 'quantity' &&
          constant.quantity.startsWith('constant:') &&
          !!constant.value &&
          radToTex(constant.value) === '-1'
        );
      };
      const [first, second] = node.operands;
      const rootId = isMinusOne(second) ? first : isMinusOne(first) ? second : undefined;
      const cosine = rootId === undefined ? undefined : cosineOfRoot(rootId, false);
      if (cosine) {
        // The signed value is stated once, before the first formula that reads it.
        if (!statedCosines.has(cosine.symbol)) {
          statedCosines.add(cosine.symbol);
          add(`${cosine.symbol}=${cosine.value}`);
        }
        return mode === 'symbol' ? atom(cosine.symbol) : valueView(cosine.value);
      }
    }
    active.add(id);
    const operands = node.operands.map((operand) => expressionView(operand, mode, expanding, active));
    active.delete(id);
    const [a, b] = operands;
    // A neutral constant writes nothing: 1·x, x:1, x + 0 and x − 0 are x, and 0 − x is −x.
    const neutral = (operation: string): ExpressionView | undefined => {
      if (operation === 'multiply') return a.neutral === '1' ? b : b.neutral === '1' ? a : undefined;
      if (operation === 'divide') return b.neutral === '1' ? a : undefined;
      if (operation === 'add') return a.neutral === '0' ? b : b.neutral === '0' ? a : undefined;
      if (operation === 'subtract') return b.neutral === '0' ? a : undefined;
      return undefined;
    };
    const unchanged = neutral(node.operation);
    if (unchanged) return unchanged;
    if (node.operation === 'subtract' && a.neutral === '0') {
      if (b.summands === 1 && b.tex.startsWith('-')) return { ...atom(b.tex.slice(1)), precedence: b.precedence };
      return { tex: `-${b.precedence < 2 ? `\\left(${b.tex}\\right)` : b.tex}`, precedence: 1, summands: b.summands };
    }
    const binary = (tex: string, precedence: number): ExpressionView => ({ tex, precedence, summands: a.summands + b.summands - 1 });
    switch (node.operation) {
      case 'add':
        return {
          tex: `${a.tex}+${b.tex}`,
          precedence: 1,
          summands: a.summands + b.summands,
          terms: [...termsOf(a), ...termsOf(b).map((term, at) => (at === 0 ? { ...term, tex: `+${term.tex}` } : term))],
        };
      case 'subtract': {
        const subtrahend = group(b, 1, true);
        return {
          tex: `${a.tex}-${subtrahend}`,
          precedence: 1,
          summands: a.summands + b.summands,
          terms: [...termsOf(a), { tex: `-${subtrahend}`, summands: b.summands }],
        };
      }
      case 'multiply':
        return binary(`${a.colon ? `\\left(${a.tex}\\right)` : group(a, 2)}\\cdot ${group(b, 2)}`, 2);
      case 'divide':
        // A sum over a product is a stacked fraction: it reads as one term, not as the sum it contains. A fraction never stands inside
        // another: a numerator or a divisor that has one is written with the colon.
        if (
          a.summands >= 2 &&
          a.summands <= (activeLetters ? 6 : 4) &&
          b.summands <= 2 &&
          (a.precedence === 1 || a.precedence === 3) &&
          !a.tex.includes('\\dfrac') &&
          !b.tex.includes('\\dfrac')
        )
          return { tex: `\\dfrac{${a.tex}}{${b.tex}}`, precedence: 2, summands: 2 };
        return { ...binary(`${group(a, 2, true)}:${divisor(b)}`, 2), colon: true };
      case 'square':
        if (a.letterSquare) return { tex: `${a.letterSquare}^{4}`, precedence: 3, summands: 1 };
        return { tex: `${group(a, 3, true)}^2`, precedence: 3, summands: a.summands };
      case 'root':
        return { tex: `\\sqrt{${a.tex}}`, precedence: 3, summands: a.summands };
      case 'cube-root':
        return { tex: `\\sqrt[3]{${a.tex}}`, precedence: 3, summands: a.summands };
      case 'absolute':
        // The original signed operand is still checked and priced; a length uses its known positive magnitude.
        if (positiveLengthFactors.has(id) && node.value) return valueView(radToTex(node.value));
        return { tex: `\\left|${a.tex}\\right|`, precedence: 3, summands: a.summands };
    }
  };
  const visibleLength = (tex: string) => tex.replace(/\\(?:left|right|dfrac|frac|overline|overrightarrow|sqrt|cdot)/g, '').length;
  const descendants = (root: number): number[] => {
    const found = new Set<number>();
    const visit = (id: number) => {
      const node = expressions.get(id);
      if (!node || node.kind !== 'operation') return;
      for (const child of node.operands) {
        if (found.has(child)) continue;
        found.add(child);
        if (!retainedAliases.has(child)) visit(child);
      }
    };
    visit(root);
    return [...found];
  };
  /** The terms of a long sum laid out in rows of at most two summands, or undefined when a term alone is too long. */
  const wrapRows = (view: ExpressionView): string[] | undefined => {
    const terms = view.terms;
    if (!terms || terms.length < 2) return undefined;
    const rows: { text: string; summands: number }[] = [];
    for (const term of terms) {
      if (term.summands > 3 || visibleLength(term.tex) > 72) return undefined;
      const row = rows.at(-1);
      if (row && row.summands + term.summands <= 2 && visibleLength(row.text + term.tex) <= 48) {
        row.text += term.tex;
        row.summands += term.summands;
      } else rows.push({ text: term.tex, summands: term.summands });
    }
    return rows.map((row) => row.text);
  };
  /** The widest row of the board in characters; a longer chain of equalities continues on the next row. */
  const ROW_WIDTH = 72;
  // In letters the formula must fit a row; its substitution of numbers may run longer, since its fractions are read as one piece each.
  // A short sum of up to four terms stays on one row; a longer one is wrapped between its terms.
  const wide = (view: ExpressionView, substituted = false) =>
    activeLetters
      ? view.summands > 6 || visibleLength(view.tex) > (substituted ? 100 : 60)
      : view.summands > 4 || (view.summands > 2 && visibleLength(view.tex) > 40) || visibleLength(view.tex) > 65;
  const wrappable = (root: number): boolean => {
    for (const mode of ['symbol', 'substitution'] as const) if (!wrapRows(expressionView(root, mode, root))) return false;
    return true;
  };
  /** A long sum divided by a whole number is written as the equality of the multiplied side (Heron: 16·S² = …). */
  const lifted = (root: number): { readonly numerator: number; readonly divisor: string; readonly total: string } | undefined => {
    const entry = expressions.get(root);
    if (!entry || entry.kind !== 'operation' || entry.operation !== 'divide' || retainedAliases.has(root)) return undefined;
    const numerator = expressions.get(entry.operands[0]),
      divisor = expressions.get(entry.operands[1]);
    if (!numerator?.value || numerator.kind !== 'operation' || retainedAliases.has(numerator.id)) return undefined;
    if (divisor?.kind !== 'quantity' || !divisor.quantity.startsWith('constant:') || !divisor.value) return undefined;
    const factor = radToTex(divisor.value);
    return /^\d+$/.test(factor) ? { numerator: numerator.id, divisor: factor, total: radToTex(numerator.value) } : undefined;
  };
  const liftable = (root: number): boolean => {
    const lift = lifted(root);
    return !!lift && wrappable(lift.numerator);
  };
  /** Whether the expression, written in the active letters, is a row of its own (or Heron's 16·S² over a divisor, its numerator is). */
  const fitsInLetters = (root: number): boolean => {
    if (!wide(expressionView(root, 'symbol')) && !wide(expressionView(root, 'substitution'), true)) return true;
    const lift = lifted(root);
    if (!lift) return false;
    const numerals = expressionView(lift.numerator, 'substitution');
    return !wide(expressionView(lift.numerator, 'symbol')) && (!wide(numerals, true) || !!wrapRows(numerals));
  };
  const aligned = (lhs: string, rows: readonly string[], tail = '') =>
    `\\begin{aligned}${lhs}&=${rows.join('\\\\&\\quad')}${tail}\\end{aligned}`;
  /** The measured quantity an expression leaf stands for, with the reading its operand is printed in. */
  const leafAssertion = (leaf: Extract<CheckedSemanticExplanation['expressions'][number], { kind: 'quantity' }>) => {
    if (leaf.source) return undefined;
    if (leaf.evidence) {
      const assertion = byEvidence.get(evidenceKey(leaf.evidence));
      if (!assertion || stableKey(assertion.evidence) !== stableKey(leaf.evidence)) return undefined;
      const reading: SemanticReading =
        leaf.reading === 'positive-root'
          ? 'positive-root'
          : assertion.claim.kind === 'angle'
            ? 'cos-squared'
            : assertion.claim.kind.endsWith('-sq')
              ? 'squared'
              : 'scalar';
      return { assertion, reading };
    }
    const candidates = quantities.get(leaf.quantity);
    return candidates?.size === 1 ? candidates.values().next().value : undefined;
  };
  /**
   * A formula too long for a row is written in letters: the squared lengths it is made of are a², b², c² and the ratios m, n.
   * Returns the letters and the row that defines them, or undefined when a leaf has no letter or the formula has too many.
   */
  const letterize = (root: number): { readonly letters: NonNullable<typeof activeLetters>; readonly definition: string } | undefined => {
    // A length is one letter whether the formula squares it or takes its root: a² and a stand for the same segment.
    const lengths = new Map<string, { assertion: SemanticAssertion; variants: Map<string, boolean> }>(),
      ratios = new Map<string, { assertion: SemanticAssertion; formatted: DisplayQuantity }>();
    try {
      for (const id of [root, ...descendants(root)]) {
        const leaf = expressions.get(id);
        if (leaf?.kind !== 'quantity' || leaf.quantity.startsWith('constant:')) continue;
        const found = leafAssertion(leaf);
        if (!found) return undefined;
        const formatted = quantity(found.assertion, found.reading);
        if (found.assertion.claim.kind === 'length-sq' && (found.reading === 'squared' || found.reading === 'positive-root')) {
          const base = quantity(found.assertion, 'positive-root').symbol,
            entry = lengths.get(base) ?? { assertion: found.assertion, variants: new Map<string, boolean>() };
          entry.variants.set(formatted.symbol, found.reading === 'squared');
          lengths.set(base, entry);
        } else if (found.assertion.claim.kind === 'division' && found.reading === 'scalar')
          ratios.set(formatted.symbol, { assertion: found.assertion, formatted });
        else return undefined;
      }
    } catch (error) {
      if (error instanceof UnsupportedDisplay) return undefined;
      throw error;
    }
    if (lengths.size + ratios.size < 2 || lengths.size > 4 || ratios.size > 3) return undefined;
    const taken = (letter: string) => reserved.has(letter) || reserved.has(displayName(letter)) || reserved.has(escapeName(letter));
    // The sides are a, b, c, … unless a dimension of the figure already carries them; then x, y, z, w. A letter is not
    // reused within one paragraph, so each definition row stays true for the rows after it.
    const pick = (pools: readonly (readonly string[])[], count: number): string[] | undefined => {
      for (const fresh of [true, false])
        for (const pool of pools) {
          const free = pool.filter((letter) => !taken(letter) && (!fresh || !usedLetters.has(letter)));
          if (free.length >= count) return free.slice(0, count);
        }
      return undefined;
    };
    const lengthLetters = pick(
        [
          ['a', 'b', 'c', 'd', 'e', 'f'],
          ['x', 'y', 'z', 'w'],
        ],
        lengths.size,
      ),
      ratioLetters = pick(
        [
          ['m', 'n', 'k'],
          ['p', 'r', 's'],
        ],
        ratios.size,
      );
    if (!lengthLetters || !ratioLetters) return undefined;
    for (const letter of [...lengthLetters, ...ratioLetters]) usedLetters.add(letter);
    const letters = new Map<string, { readonly letter: string; readonly square: boolean }>(),
      definitions: string[] = [];
    [...lengths].forEach(([base, { variants }], at) => {
      for (const [symbol, square] of variants) letters.set(symbol, { letter: lengthLetters[at], square });
      definitions.push(`${lengthLetters[at]}=${base}`);
    });
    [...ratios].forEach(([symbol, { formatted }], at) => {
      letters.set(symbol, { letter: ratioLetters[at], square: false });
      definitions.push(`${ratioLetters[at]}=${formatted.symbol}=${formatted.value}`);
    });
    return { letters, definition: definitions.join(',\\ ') };
  };
  const lowerExpression = (root: number): void => {
    for (;;) {
      const view = expressionView(root, 'symbol', root);
      if (!wide(view)) return;
      if (activeLetters && fitsInLetters(root)) return;
      // A sum of products reads as one formula wrapped between its terms; an abbreviation is the last resort.
      if (liftable(root) || wrappable(root)) return;
      const candidates = descendants(root)
        .flatMap((id) => {
          const entry = expressions.get(id)!;
          if (entry.kind !== 'operation' || retainedAliases.has(id)) return [];
          const body = expressionView(id, 'symbol', id);
          if (body.summands < 2 && visibleLength(body.tex) < 20) return [];
          const priority = entry.operation === 'divide' ? 0 : entry.operation === 'root' ? 1 : 2;
          return [{ id, priority, size: visibleLength(body.tex) }];
        })
        .sort((a, b) => a.priority - b.priority || b.size - a.size || a.id - b.id);
      const selected = candidates[0];
      if (!selected) {
        if (view.summands > 2) throw new UnsupportedDisplay('The expression needs an unsupported additive abbreviation');
        return;
      }
      const entry = expressions.get(selected.id)!;
      if (!entry.value) throw new UnsupportedDisplay('The scalar abbreviation has no supported exact value');
      lowerExpression(selected.id);
      const symbol = aliasName(selected.id);
      const body = expressionView(selected.id, 'symbol', selected.id),
        substitution = expressionView(selected.id, 'substitution', selected.id),
        // A sum that fits a row is written on one; only a longer one is laid out in rows.
        fits =
          visibleLength(`${symbol}=${body.tex}`) <= ROW_WIDTH &&
          visibleLength(`${symbol}=${substitution.tex}=${radToTex(entry.value)}`) <= ROW_WIDTH,
        rows = !fits && (wide(body) || wide(substitution)) ? [wrapRows(body), wrapRows(substitution)] : [];
      if (rows[0] && rows[1]) {
        add(aligned(symbol, rows[0]));
        add(aligned(symbol, rows[1], `=${radToTex(entry.value)}`));
      } else {
        add(`${symbol}=${body.tex}`);
        add(`${symbol}=${substitution.tex}=${radToTex(entry.value)}`);
      }
      retainedAliases.add(selected.id);
      aliases.push({ symbol, expression: selected.id });
    }
  };
  const expression = (id: number, mode: 'symbol' | 'substitution'): string => expressionView(id, mode).tex;
  /**
   * The expression of a measured square read as the measure itself, where it only multiplies and divides: the square of an
   * area that is a product of squares is the product of the measures, S = S₁ · AO : AE, not S² = S₁² · (AO : AE)².
   * A sum or a difference stays squared (Pythagoras), so it has no such reading.
   */
  const measureView = (id: number, mode: 'symbol' | 'substitution'): ExpressionView | undefined => {
    const entry = expressions.get(id);
    if (!entry || retainedAliases.has(id)) return undefined;
    if (entry.kind === 'quantity') {
      if (entry.source || !entry.value) return undefined;
      if (entry.evidence) {
        const stated = byEvidence.get(evidenceKey(entry.evidence));
        if (!stated || stableKey(stated.evidence) !== stableKey(entry.evidence) || !stated.claim.kind.endsWith('-sq')) return undefined;
        const measure = quantity(stated, 'positive-root');
        return mode === 'symbol' ? atom(measure.symbol) : valueView(measure.value);
      }
      const candidates = quantities.get(entry.quantity);
      if (candidates?.size === 1) {
        const claim = candidates.values().next().value!;
        if (!claim.assertion.claim.kind.endsWith('-sq')) return undefined;
        const measure = quantity(claim.assertion, 'positive-root');
        return mode === 'symbol' ? atom(measure.symbol) : valueView(measure.value);
      }
      if (!entry.quantity.startsWith('constant:')) return undefined;
      const root = radSqrt(entry.value);
      return root ? valueView(radToTex(root)) : undefined;
    }
    if (entry.operation === 'square') {
      const base = expressions.get(entry.operands[0]);
      return base?.value && radSign(base.value) >= 0 ? expressionView(entry.operands[0], mode) : undefined;
    }
    if (entry.operation !== 'multiply' && entry.operation !== 'divide') return undefined;
    const [a, b] = entry.operands.map((operand) => measureView(operand, mode));
    if (!a || !b) return undefined;
    return entry.operation === 'multiply'
      ? { tex: `${group(a, 2)}\\cdot ${group(b, 2)}`, precedence: 2, summands: a.summands + b.summands - 1 }
      : { tex: `${group(a, 2, true)}:${divisor(b)}`, precedence: 2, summands: a.summands + b.summands - 1 };
  };
  /**
   * The non-negative root of an expression, read as the measure it is: cos² of an acute angle is the square of the cosine, so
   * its row is cos ∠OHS = HO : √(SO² + HO²), the ratio a teacher writes, not cos² ∠OHS = HO² : (SO² + HO²). A product and a
   * quotient of non-negative parts are the product and the quotient of their roots; a sum or a difference stays under the root.
   */
  const rootView = (id: number, mode: 'symbol' | 'substitution'): ExpressionView | undefined => {
    const entry = expressions.get(id);
    if (!entry || retainedAliases.has(id) || !entry.value || radSign(entry.value) < 0) return undefined;
    if (entry.kind === 'quantity') {
      if (entry.source) return undefined;
      const stated = entry.evidence
        ? byEvidence.get(evidenceKey(entry.evidence))
        : (() => {
            const candidates = quantities.get(entry.quantity);
            return candidates?.size === 1 ? candidates.values().next().value!.assertion : undefined;
          })();
      if (stated) {
        if (entry.evidence && stableKey(stated.evidence) !== stableKey(entry.evidence)) return undefined;
        const claim = stated.claim;
        if (claim.kind.endsWith('-sq')) {
          const measure = quantity(stated, 'positive-root');
          return mode === 'symbol' ? atom(measure.symbol) : valueView(measure.value);
        }
        if (claim.kind === 'angle' && claim.value.cosSign > 0) {
          const cosine = quantity(stated, 'cosine');
          return mode === 'symbol' ? atom(cosine.symbol) : valueView(cosine.value);
        }
        return undefined;
      }
      if (!entry.quantity.startsWith('constant:')) return undefined;
      const root = radSqrt(entry.value);
      return root ? valueView(radToTex(root)) : undefined;
    }
    const operands = entry.operands.map((operand) => expressions.get(operand));
    if (entry.operation === 'square') {
      const base = operands[0];
      return base?.value && radSign(base.value) >= 0 ? expressionView(entry.operands[0], mode) : undefined;
    }
    if (
      (entry.operation === 'multiply' || entry.operation === 'divide') &&
      operands.every((operand) => operand?.value && radSign(operand.value) >= 0)
    ) {
      const [a, b] = entry.operands.map((operand) => rootView(operand, mode));
      if (a && b)
        return entry.operation === 'multiply'
          ? { tex: `${group(a, 2)}\\cdot ${group(b, 2)}`, precedence: 2, summands: a.summands + b.summands - 1 }
          : { tex: `${group(a, 2, true)}:${divisor(b)}`, precedence: 2, summands: a.summands + b.summands - 1 };
    }
    const whole = expressionView(id, mode);
    return { tex: `\\sqrt{${whole.tex}}`, precedence: 3, summands: 1 };
  };
  /** The angle itself, after its cosine: φ = arccos(…), preceded by the signed cosine where the sign decides the angle. */
  const angleConclusion = (assertion: SemanticAssertion): void => {
    if (assertion.reading === 'angle' && assertion.claim.kind === 'angle') {
      const magnitude = rootValue(assertion.claim.value.cosSquared);
      const cosine =
        assertion.claim.value.cosSign < 0
          ? { exact: magnitude.exact && radNeg(magnitude.exact), tex: `-${magnitude.tex}`, approx: -magnitude.approx }
          : magnitude;
      const symbol = angleSymbol(evidenceKey(assertion.evidence))!;
      // The sign is written only where it decides the angle (an obtuse one); an acute angle follows from its cosine directly.
      if (assertion.claim.value.cosSign < 0) add(`\\cos${symbol}=${cosine.tex}`);
      // The answer is written with the function that is simplest for its value; an angle found by its cosine reaches it here.
      else if (isRootAngle(assertion.evidence)) {
        const conversions = conversionLines('arccos', cosine);
        for (const line of conversions) add(line);
        // An answer written with the cosine states it, also after a square that an obtuse linear angle left unsigned.
        const squared = lines.findIndex((row) => row.startsWith(`\\cos^2${symbol}=`));
        if (!conversions.length && squared >= 0) lines[squared] += `,\\ \\cos${symbol}=${cosine.tex}`;
      }
      add(`${symbol}=${angleFromValue('arccos', cosine).tex}`);
    }
  };
  // The answer rows of a measured square: the quantity is stated once, as a teacher writes it, not as a square and its root.
  const isRootSquare = (assertion: SemanticAssertion) =>
    !!rootEvidence &&
    evidenceKey(assertion.evidence) === evidenceKey(rootEvidence) &&
    assertion.reading === 'squared' &&
    assertion.claim.kind.endsWith('-sq');
  const rootDisplay = (assertion: SemanticAssertion): DisplayQuantity | undefined => {
    try {
      return quantity(assertion, 'positive-root');
    } catch (error) {
      if (error instanceof UnsupportedDisplay) return undefined;
      throw error;
    }
  };
  /** A ratio of lengths is the quotient of the two printed lengths: KL/AB = 2/6 = 1/3. */
  const lengthRatioRow = (assertion: SemanticAssertion): string | undefined => {
    const entry = assertion.expression === undefined ? undefined : expressions.get(assertion.expression);
    if (assertion.claim.kind !== 'length-ratio-sq' || entry?.kind !== 'operation' || entry.operation !== 'divide') return undefined;
    const lengths = entry.operands.map((id) => {
      const operand = expressions.get(id);
      const stated =
        operand?.kind === 'quantity' && operand.evidence && !operand.source ? byEvidence.get(evidenceKey(operand.evidence)) : undefined;
      return stated?.claim.kind === 'length-sq' ? rootDisplay(stated) : undefined;
    });
    const root = rootDisplay(assertion);
    if (!root || lengths.length !== 2 || !lengths[0] || !lengths[1]) return undefined;
    return [...new Set([root.symbol, `\\dfrac{${lengths[0].value}}{${lengths[1].value}}`, root.value])].join('=');
  };
  const displayedOwners = new Set<string>();
  for (const owner of node.owners) {
    activeNaming = grouped ? naming.forApplication(owner) : naming;
    // Visiting the introduction is required even when a compressed conclusion does not name it again.
    for (const introduction of node.introductions.filter((entry) => entry.owner === owner)) {
      uses.add(introduction.point);
      activeNaming.point(introduction.point);
    }
    const metric = inferences.get(owner)?.binding;
    if (metric?.kind === 'angle.right-ratio' || metric?.kind === 'angle.right-tangent') {
      const reduction = node.inferences.find((entry) => {
        const b = entry.binding;
        if (b.kind !== 'angle.linear-dihedral' && b.kind !== 'angle.dihedral-realization') return false;
        const at = b.kind === 'angle.linear-dihedral' ? b.firstFoot : b.at;
        const first = b.kind === 'angle.linear-dihedral' ? b.first : b.firstRay;
        const second = b.kind === 'angle.linear-dihedral' ? b.second : b.secondRay;
        return (
          at === metric.at &&
          b.firstFoot === at &&
          b.secondFoot === at &&
          ((first === metric.a && second === metric.b) || (first === metric.b && second === metric.a)) &&
          entry.premises
            .filter((premise) => premise.claim.kind !== 'angle')
            .every((premise) => !node.owners.includes(premise.evidence.app) || displayedOwners.has(premise.evidence.app))
        );
      });
      if (reduction) {
        const names = pointNames(activeNaming);
        add(`\\theta=\\angle ${names.tex(metric.a)}${names.tex(metric.at)}${names.tex(metric.b)}`);
        reductions.push(
          tr(
            'Оба луча лежат в соответствующих гранях и перпендикулярны общему ребру. Поэтому угол между ними — линейный угол искомого двугранного угла.',
          ),
        );
      }
    }
    displayedOwners.add(owner);
    for (const intermediate of inferences.get(owner)?.arithmetic.namedIntermediates ?? []) {
      const value = expressions.get(intermediate.expression)?.value;
      if (!value) throw new UnsupportedDisplay('The named intermediate has no exact value');
      if (intermediate.role === 'diagonal-squared')
        aliasNames.set(intermediate.expression, `\\left(${pointNames(activeNaming).line(intermediate.segment)}\\right)^2`);
      lowerExpression(intermediate.expression);
      const symbol = aliasNames.get(intermediate.expression)!;
      const parts = [
        symbol,
        ...(intermediate.role === 'edge-share'
          ? [
              `\\dfrac{\\overline{${pointNames(activeNaming).line([intermediate.edge[0], intermediate.point])}}}{\\overline{${pointNames(activeNaming).line(intermediate.edge)}}}`,
            ]
          : []),
        expressionView(intermediate.expression, 'symbol', intermediate.expression).tex,
        expressionView(intermediate.expression, 'substitution', intermediate.expression).tex,
        radToTex(value),
      ];
      add([...new Set(parts)].join('='));
      retainedAliases.add(intermediate.expression);
      aliases.push({ symbol, expression: intermediate.expression });
    }
    for (const inference of node.inferences.filter((entry) => entry.owner === owner)) {
      const names = pointNames(activeNaming);
      const conclusions = inference.conclusions
        .map((ref) => byEvidence.get(evidenceKey(ref)))
        .filter((assertion): assertion is SemanticAssertion => !!assertion)
        .filter(
          (assertion, _, all) =>
            !all.some((entry) => supporting.has(evidenceKey(entry.evidence))) ||
            !isBookkeepingAssertion(assertion, inference, rootEvidence) ||
            supporting.has(evidenceKey(assertion.evidence)),
        );
      const goals = conclusions.map((assertion) => conciseGoal(assertion.claim, names));
      const basis = theoremBasis(inference) ?? (inference.source ? tr('по условию') : undefined);
      if (basis && goals.length && goals.every((goal): goal is string => !!goal)) {
        const ofKind = (quantity: boolean) => [
          ...new Set(
            goals.filter(
              (_, at) =>
                (!!scalarValue(conclusions[at].claim) && !(conclusions[at].claim.kind === 'division' && goals[at]?.includes('—'))) ===
                quantity,
            ) as string[],
          ),
        ];
        const transferCycle = inference.binding.kind === 'section.area-goal' ? inference.binding.cycle : undefined;
        const sameCarrierArea =
          transferCycle &&
          node.assertions.some(
            (assertion) =>
              assertion.claim.kind === 'polygon-area-sq' &&
              assertion.evidence.app !== owner &&
              factKey({ kind: 'convex-polygon', cycle: assertion.claim.cycle }) ===
                factKey({ kind: 'convex-polygon', cycle: transferCycle }),
          );
        justifications.push({
          owner,
          premises: inference.premises.map((premise) => premise.evidence),
          conclusions: inference.conclusions,
          basis,
          explanation: applicability(inference, names),
          ...(foundational.has(inference.binding.kind) && !conclusions.some((assertion) => supporting.has(evidenceKey(assertion.evidence)))
            ? { foundational: true as const }
            : {}),
          goals: [...new Set(goals)],
          facts: ofKind(false),
          quantities: ofKind(true),
          bookkeeping:
            !!sameCarrierArea ||
            conclusions.every(
              (assertion) => !supporting.has(evidenceKey(assertion.evidence)) && isBookkeepingAssertion(assertion, inference, rootEvidence),
            ),
          text: `${basis}: ${[...new Set(goals)].join('; ')}.`,
        });
      } else if (conclusions.length)
        obligations.push({
          kind: 'unsupported',
          node: nodeId,
          owner,
          detail: 'The theorem justification has no supported mathematical wording',
        });
    }
    const ruleOf = new Map(node.inferences.map((inference) => [inference.owner, inference]));
    for (const stated of node.assertions.filter((entry) => entry.evidence.app === owner)) {
      // An area derived in an earlier paragraph is not derived again where a later claim (the section equal to its triangle) carries it.
      const assertion =
        stated.expression !== undefined &&
        /^(triangle-area|polygon-area|section-area)-sq$/.test(stated.claim.kind) &&
        derivedEarlier(stated.expression)
          ? { ...stated, expression: undefined }
          : stated;
      // Draw both defining relations in the step that constructs the intersection. Its headline already names the new point.
      const constructedParallel =
        showParallelConstruction &&
        ruleOf.get(owner)?.rule === 'construction.parallel-intersection' &&
        (assertion.claim.kind === 'on-line' || assertion.claim.kind === 'parallel-directions');
      if (
        !showBookkeeping &&
        !constructedParallel &&
        !supporting.has(evidenceKey(assertion.evidence)) &&
        isBookkeepingAssertion(assertion, ruleOf.get(owner), rootEvidence)
      ) {
        omitted = true;
        continue;
      }
      activeLetters = undefined;
      if (assertion.claim.kind === 'angle' && sameAngle.has(evidenceKey(assertion.evidence)) && !isRootAngle(assertion.evidence) && !aliasOnly)
        continue;
      if (assertion.claim.kind === 'directed-scale' && unusedMidlineAlias(assertion)) {
        predicate(assertion);
        continue;
      }
      if (isRootSquare(assertion)) {
        const root = rootDisplay(assertion);
        const stated = root && lines.some((row) => row.startsWith(`${root.symbol}=`) && row.endsWith(`=${root.value}`));
        const ratio = stated ? undefined : lengthRatioRow(assertion);
        if (stated || ratio) {
          if (ratio) add(ratio);
          continue;
        }
      }
      try {
        if (assertion.reading === 'predicate') predicate(assertion);
        else {
          if (assertion.claim.kind === 'angle') {
            const names = pointNames(activeNaming);
            const base = baseAngle(evidenceKey(assertion.evidence)),
              linear = base === evidenceKey(assertion.evidence) ? undefined : byEvidence.get(base);
            // The dihedral angle is its linear angle: φ = ∠(CAB, ABS) = ∠OHS.
            const equal = linear?.claim.kind === 'angle' ? `=${names.angle(linear.claim.target)}` : '';
            // Only the angle of the question is given a letter; any other is written by its points where it is used.
            const definition = isRootAngle(assertion.evidence) ? `\\varphi=${names.angle(assertion.claim.target)}${equal}` : undefined;
            if (
              ruleOf.get(owner)?.rule === 'angle.line-plane-parallel' &&
              (assertion.expression === undefined || expressions.get(assertion.expression)?.kind === 'quantity')
            ) {
              const degrees = quantity(assertion, 'degrees');
              add(`${definition ?? degrees.symbol}=${degrees.value}`);
              continue;
            }
            if (definition) add(definition);
          }
          // Perpendicular lines give their right angle directly.
          if (
            assertion.claim.kind === 'angle' &&
            radIsZero(assertion.claim.value.cosSquared) &&
            (assertion.expression === undefined || expressions.get(assertion.expression)?.kind === 'quantity')
          ) {
            const degrees = quantity(assertion, 'degrees');
            add(`${degrees.symbol}=${degrees.value}`);
            continue;
          }
          // An acute angle is stated by its cosine, not by the square of it: cos ∠OHS = HO : √(SO² + HO²) = √2/2.
          if (
            assertion.claim.kind === 'angle' &&
            assertion.claim.value.cosSign > 0 &&
            assertion.expression !== undefined &&
            (assertion.reading === 'cos-squared' || assertion.reading === 'angle')
          ) {
            const cosine = quantity(assertion, 'cosine'),
              symbolic = rootView(assertion.expression, 'symbol'),
              substituted = rootView(assertion.expression, 'substitution');
            if (symbolic && substituted) {
              const equality = [cosine.symbol, symbolic.tex, substituted.tex, cosine.value];
              for (let at = equality.length - 1; at > 0; at--) if (equality[at] === equality[at - 1]) equality.splice(at, 1);
              add(equality.join('='));
              angleConclusion(assertion);
              continue;
            }
          }
          const formatted = quantity(assertion);
          if (assertion.reading === 'surface-sum') {
            const sum = node.inferences.find((inference) => inference.owner === owner)?.surfaceSum;
            if (!sum || evidenceKey(sum.conclusion) !== evidenceKey(assertion.evidence))
              throw new UnsupportedDisplay('The surface sum has no original exterior-face operands');
            const groups = new Map<string, { symbol: string; value: string; count: number }>();
            for (const operand of sum.operands) {
              const key = stableKey(operand.claim.value),
                previous = groups.get(key);
              if (previous) previous.count++;
              else
                groups.set(key, {
                  symbol: `S_{${pointNames(activeNaming).polygon(operand.claim.cycle)}}`,
                  value: rootValue(operand.claim.value).tex,
                  count: 1,
                });
            }
            let serial = 0;
            let terms = [...groups.values()].map((term) => ({
              symbol: term.count === 1 ? term.symbol : `${term.count}\\cdot ${term.symbol}`,
              value: term.count === 1 ? term.value : `${term.count}\\cdot ${group(valueView(term.value), 2)}`,
            }));
            while (terms.length > 2) {
              const [first, second, ...rest] = terms;
              let alias: string;
              do alias = `s_{${++serial}}`;
              while (reserved.has(alias));
              add(`${alias}=${first.symbol}+${second.symbol}=${first.value}+${second.value}`);
              terms = [{ symbol: alias, value: alias }, ...rest];
            }
            add(`${formatted.symbol}=${terms.map((term) => term.symbol).join('+')}`);
            add(`${formatted.symbol}=${terms.map((term) => term.value).join('+')}`);
          }
          // An area or a volume found from other measures is written as the measure: S = S₁ · AO : AE, not S² = S₁² · (AO : AE)².
          if (
            assertion.expression !== undefined &&
            /^(triangle-area|polygon-area|section-area|tetra-volume|solid-volume|polyhedron-volume)-sq$/.test(assertion.claim.kind)
          ) {
            const measure = rootDisplay(assertion),
              symbolic = measureView(assertion.expression, 'symbol'),
              substituted = measureView(assertion.expression, 'substitution');
            if (measure && symbolic && substituted && !wide(symbolic) && !wide(substituted, true)) {
              const tail = [...new Set([symbolic.tex, substituted.tex, measure.value])].filter((term) => term !== measure.symbol).join('=');
              const row = `${measure.symbol}=${tail}`;
              if (visibleLength(row) <= 100) {
                // Equal areas (the faces of a prism) share a row as long as it fits: S₁ = S₂ = S₃ = S = 6.
                const same = equalAreas.get(tail);
                if (same && visibleLength(`${[...same.symbols, measure.symbol].join('=')}=${tail}`) <= ROW_WIDTH) {
                  if (!same.symbols.includes(measure.symbol)) same.symbols.push(measure.symbol);
                  lines[same.index] = `${same.symbols.join('=')}=${tail}`;
                } else {
                  equalAreas.set(tail, { index: lines.includes(row) ? lines.indexOf(row) : lines.length, symbols: [measure.symbol] });
                  add(row);
                }
                continue;
              }
            }
          }
          // A long sum is wrapped between its terms and a long sum over a whole number is multiplied out; neither is abbreviated.
          let written = false,
            rootStated = false;
          if (assertion.expression !== undefined) {
            // A formula too long for a row is written in letters (a, b, c; m, n) defined in a row before it.
            if (wide(expressionView(assertion.expression, 'symbol')) || wide(expressionView(assertion.expression, 'substitution'), true)) {
              const offered = letterize(assertion.expression);
              if (offered) {
                activeLetters = offered.letters;
                if (fitsInLetters(assertion.expression)) add(offered.definition);
                else activeLetters = undefined;
              }
            }
            lowerExpression(assertion.expression);
            const symbolic = expressionView(assertion.expression, 'symbol'),
              substituted = expressionView(assertion.expression, 'substitution');
            const lift = lifted(assertion.expression);
            // Heron in letters: 16·S² = 2a²b² + 2b²c² + 2a²c² − a⁴ − b⁴ − c⁴, then the same in numbers, then S² itself.
            const liftedViews =
              activeLetters && lift && wide(symbolic)
                ? ([expressionView(lift.numerator, 'symbol'), expressionView(lift.numerator, 'substitution')] as const)
                : undefined;
            if (liftedViews && lift) {
              const lhs = `${lift.divisor}\\cdot ${formatted.symbol}`;
              add(`${lhs}=${liftedViews[0].tex}`);
              const rows = wide(liftedViews[1], true) ? wrapRows(liftedViews[1]) : undefined;
              add(rows ? aligned(lhs, rows, `=${lift.total}`) : `${lhs}=${liftedViews[1].tex}=${lift.total}`);
              add(`${formatted.symbol}=${group(valueView(lift.total), 2, true)}:${lift.divisor}=${formatted.value}`);
              written = true;
            } else if (wide(symbolic) || wide(substituted, true)) {
              if (lift && wrappable(lift.numerator)) {
                const lhs = `${lift.divisor}\\cdot ${formatted.symbol}`;
                add(aligned(lhs, wrapRows(expressionView(lift.numerator, 'symbol'))!));
                add(aligned(lhs, wrapRows(expressionView(lift.numerator, 'substitution'))!, `=${lift.total}`));
                add(`${formatted.symbol}=${group(valueView(lift.total), 2, true)}:${lift.divisor}=${formatted.value}`);
                written = true;
              } else if (wrapRows(symbolic) && wrapRows(substituted)) {
                add(aligned(formatted.symbol, wrapRows(symbolic)!));
                add(aligned(formatted.symbol, wrapRows(substituted)!, `=${formatted.value}`));
                written = true;
              }
            }
          }
          if (!written) {
            const equality = [formatted.symbol];
            if (assertion.expression !== undefined) {
              const symbolic = expression(assertion.expression, 'symbol');
              if (symbolic !== formatted.symbol) equality.push(symbolic);
              const substituted = expression(assertion.expression, 'substitution');
              if (substituted !== formatted.value && substituted !== symbolic) equality.push(substituted);
            }
            equality.push(formatted.value);
            for (let at = equality.length - 1; at > 0; at--) if (equality[at] === equality[at - 1]) equality.splice(at, 1);
            // A chain of squares that ends in a rational square is the chain of the measures: d = OH = 12/5, not d² = OH² = 144/25.
            const root = isRootSquare(assertion) ? rootDisplay(assertion) : undefined;
            const measures = equality.slice(1, -1).map((term) => /^\\left\((.*)\\right\)\^2$/.exec(term)?.[1]);
            if (root && !root.value.includes('\\sqrt') && equality.length > 2 && measures.every(Boolean)) {
              equality.splice(0, equality.length, root.symbol, ...(measures as string[]), root.value);
              for (let at = equality.length - 1; at > 0; at--) if (equality[at] === equality[at - 1]) equality.splice(at, 1);
              rootStated = true;
            }
            const commonKey =
              assertion.expression !== undefined && assertion.claim.kind === 'length-sq'
                ? stableKey([assertion.expression, assertion.reading, assertion.claim.kind])
                : undefined;
            const common = commonKey && commonComputations.get(commonKey);
            // A length found as a square is stated as a length in the same row: AC² = 16 + 16 = 32, AC = 4√2.
            const lengthRoot =
              !rootStated && assertion.claim.kind === 'length-sq' && assertion.reading === 'squared' && !isRootSquare(assertion)
                ? rootDisplay(assertion)
                : undefined;
            const commonRow = (symbols: readonly string[], tail: string, roots: readonly string[], rootValue?: string) =>
              `${symbols.join('=')}=${tail}${rootValue ? `,\\quad ${roots.join('=')}=${rootValue}` : ''}`;
            if (common && common.symbols.length < 3) {
              if (!common.symbols.includes(formatted.symbol)) common.symbols.push(formatted.symbol);
              if (lengthRoot && !common.roots.includes(lengthRoot.symbol)) common.roots.push(lengthRoot.symbol);
              lines[common.index] = commonRow(common.symbols, common.tail, common.roots, common.rootValue);
            } else {
              const vectorEquality =
                assertion.claim.kind === 'directed-scale'
                  ? `${pointNames(activeNaming).vector(assertion.claim.first)}=${formatted.value}\\cdot ${pointNames(activeNaming).vector(assertion.claim.second)},\\quad `
                  : '';
              const suffix = lengthRoot ? `,\\quad ${lengthRoot.symbol}=${lengthRoot.value}` : '';
              const row = vectorEquality + equality.join('=') + suffix,
                existing = lines.indexOf(row),
                index = existing < 0 ? lines.length : existing;
              // A chain wider than a row continues on the next: the formula on its own, then the computation of its value.
              // It stays one row when the step would otherwise pass the rows a step may print.
              const split = !vectorEquality && equality.length >= 3 && visibleLength(row) > ROW_WIDTH;
              if (split) {
                const rest = [equality[0], ...equality.slice(2)];
                const tail =
                  visibleLength(rest.join('=') + suffix) > ROW_WIDTH && rest.length >= 3
                    ? [`${rest[0]}=${rest[1]}`, `${rest[0]}=${rest.slice(2).join('=')}${suffix}`]
                    : [rest.join('=') + suffix];
                splittable.set(row, [`${equality[0]}=${equality[1]}`, ...tail]);
              }
              add(row);
              if (commonKey)
                commonComputations.set(commonKey, {
                  index,
                  symbols: [formatted.symbol],
                  tail: equality.slice(1).join('='),
                  roots: lengthRoot ? [lengthRoot.symbol] : [],
                  ...(lengthRoot ? { rootValue: lengthRoot.value } : {}),
                });
            }
          }
          if (isRootSquare(assertion) && !rootStated) {
            // The answer is the quantity, not its square.
            // A root that is a whole or fractional number is stated as that number; a radical keeps its square-root step.
            const root = rootDisplay(assertion);
            if (root)
              add(
                root.value.includes('\\sqrt')
                  ? [...new Set([root.symbol, `\\sqrt{${formatted.value}}`, root.value])].join('=')
                  : `${root.symbol}=${root.value}`,
              );
          }
          angleConclusion(assertion);
        }
      } catch (error) {
        if (!(error instanceof UnsupportedDisplay)) throw error;
        obligations.push({ kind: 'unsupported', node: nodeId, evidence: assertion.evidence, detail: error.message });
      }
    }
  }
  // A packed paragraph may not own its hidden premise producer. Its checked relational witness still
  // belongs on the board where the theorem first consumes it, rather than disappearing at that boundary.
  activeNaming = naming;
  const externalStart = lines.length;
  for (const assertion of byEvidence.values()) {
    if (!supporting.has(evidenceKey(assertion.evidence)) || node.owners.includes(assertion.evidence.app)) continue;
    try {
      predicate(assertion);
      const goal = conciseGoal(assertion.claim, pointNames(activeNaming));
      if (goal) notes.push(goal);
    } catch (error) {
      if (!(error instanceof UnsupportedDisplay)) throw error;
      obligations.push({ kind: 'unsupported', node: nodeId, evidence: assertion.evidence, detail: error.message });
    }
  }
  const singleMemberships = new Map<string, { readonly index: number; readonly carriers: string[] }>();
  for (const row of incidenceRows.values()) {
    if (row.relation !== '\\in' || row.members.length !== 1) continue;
    const member = row.members[0],
      previous = singleMemberships.get(member);
    if (!previous) singleMemberships.set(member, { index: row.index, carriers: [row.carrier] });
    else {
      if (!previous.carriers.includes(row.carrier)) previous.carriers.push(row.carrier);
      lines[previous.index] = `${member}\\in ${previous.carriers.join('\\cap ')}`;
      lines[row.index] = '';
    }
  }
  if (lines.length > externalStart) lines.unshift(...lines.splice(externalStart));
  for (let index = lines.length - 1; index >= 0; index--) if (!lines[index]) lines.splice(index, 1);
  let printed = physicalRows(lines);
  for (let index = 0; index < lines.length; index++) {
    const parts = splittable.get(lines[index]);
    if (!parts || printed + parts.length - 1 > STEP_ROW_LIMIT) continue;
    printed += parts.length - 1;
    lines.splice(index, 1, ...parts);
    index += parts.length - 1;
  }
  if (!lines.length && notes.length && uses.size) add(`\\{${[...uses].map((id) => escapeName(naming.point(id).name)).join(',')}\\}`);
  // Each auxiliary point is announced in words where the paragraph defines it.
  const announcements: string[] = [],
    introducedClaims: Claim[] = [],
    introducedPoints: string[] = [],
    introducedDefinitions: PointDefinition[] = [];
  const goalNames = {
    points: (ids: readonly string[]) => pointNames(naming).plain(ids),
    plane: (id: string) => {
      try {
        return `(${pointNames(naming).plainPlane(id)})`;
      } catch (error) {
        if (error instanceof UnsupportedDisplay) return undefined;
        throw error;
      }
    },
  };
  // A segment from a vertex to the midpoint of the opposite side is a median where the figure proves the triangle.
  const triangles = new Set<string>();
  for (const claim of checked.nodes.flatMap((entry) => [
    ...entry.assertions.map((assertion) => assertion.claim),
    ...entry.inferences.flatMap((inference) => inference.premises.map((premise) => premise.claim)),
  ])) {
    const corners =
      claim.kind === 'noncollinear' && 'triangle' in claim
        ? claim.triangle
        : (claim.kind === 'regular-polygon' || claim.kind === 'convex-polygon') && claim.cycle.length === 3
          ? claim.cycle
          : claim.kind === 'triangle-centroid'
            ? claim.triangle
            : undefined;
    if (corners) triangles.add([...corners].sort().join('\0'));
  }
  const medianOf = (claim: Claim, owner: string): readonly [string, string, string] | undefined => {
    if (claim.kind !== 'division') return undefined;
    const end = inferences.get(owner)?.definitions.find((entry) => entry.point === claim.b)?.definition;
    if (end?.kind !== 'midpoint' || claim.a === end.a || claim.a === end.b) return undefined;
    return triangles.has([claim.a, end.a, end.b].sort().join('\0')) ? [claim.a, end.a, end.b] : undefined;
  };
  for (const introduction of node.introductions) {
    const conclusions = (inferences.get(introduction.owner)?.conclusions ?? []).map((ref) => byEvidence.get(evidenceKey(ref))?.claim);
    // The point's definition says what it is; a translated point has no claim of its own kind, and the translation is its meaning.
    const claim =
      conclusions.find((candidate) => !!candidate && introducedPoint(candidate) === introduction.point) ??
      (introduction.definition.kind === 'translation' ? conclusions.find((candidate) => !!candidate) : undefined);
    if (claim) {
      announcements.push(
        schoolIntroduction(claim, introduction.point, goalNames, introduction.definition, medianOf(claim, introduction.owner)),
      );
      introducedClaims.push(claim);
      introducedPoints.push(introduction.point);
      introducedDefinitions.push(introduction.definition);
    }
  }
  if (introducedClaims.length > 1 && introducedClaims.every((c) => c.kind === 'division')) {
    const construction = [...inferences.values()].find(
      ({ binding }) => binding.kind === 'section.parallel-edge-cuts' && introducedPoints.every((point) => binding.cycle.includes(point)),
    );
    const cut = construction?.binding;
    if (construction && cut?.kind === 'section.parallel-edge-cuts') {
      const names = pointNames(naming);
      const edges = trihedralCutEdges(cut);
      const ratio = (a: string, point: string, b: string) =>
        `\\dfrac{\\overline{${names.line([a, point])}}}{\\overline{${names.line([a, b])}}}`;
      const marks = introducedClaims
        .map((division) => {
          const at = cut.cycle.indexOf(division.point);
          const edge = edges[at];
          const share = division.a === edge[0] ? division.t : radSub(RAD_ONE, division.t);
          const written = `${ratio(division.a, division.point, division.b)}=${radToTex(division.t)}`;
          return { point: division.point, at, edge, share, written };
        })
        .sort((a, b) => a.at - b.at);
      if (marks.every((mark) => radEq(mark.share, marks[0].share))) {
        const anchor = construction.premises
          .map(({ claim }) => claim)
          .find((claim) => claim.kind === 'division' && claim.point === cut.cycle[0]);
        const ratioFromReference = [
          names.plain([cut.reference[0], cut.cycle[0]]),
          names.plain([cut.reference[0], cut.opposite[0]]),
          radToPlain(marks[0].share),
        ];
        const share =
          anchor?.kind === 'division' && anchor.b === cut.reference[0]
            ? tr('Поскольку {{3}}/{{4}} = {{5}}, доля от другого конца {{0}}/{{1}} = {{2}}.', [
                ...ratioFromReference,
                names.plain([anchor.a, anchor.point]),
                names.plain([anchor.a, anchor.b]),
                radToPlain(anchor.t),
              ])
            : tr('Берём долю {{0}}/{{1}} = {{2}}.', ratioFromReference);
        announcements.splice(
          0,
          announcements.length,
          share,
          tr('На рёбрах {{0}} отметим соответственно {{1}}, откладывая эту долю от первого конца каждого ребра.', [
            marks.map((mark) => names.plain(mark.edge)).join(', '),
            marks.map((mark) => names.plain([mark.point])).join(', '),
          ]),
        );
        // Pair the two certified ratios measured from the same vertex, in contour order.
        // Other assertions, including midpoint and reversed-share calculations, keep their own rows.
        const originals = marks.map((mark) => lines.indexOf(mark.written));
        if (originals.every((at) => at >= 0)) {
          const paired = new Map<string, string[]>();
          for (const mark of marks) {
            const [a, b] = mark.edge;
            const ratios = paired.get(a) ?? [];
            ratios.push(ratio(a, mark.point, b));
            paired.set(a, ratios);
          }
          for (const at of [...originals].sort((a, b) => b - a)) lines.splice(at, 1);
          lines.splice(Math.min(...originals), 0, ...[...paired.values()].map((terms) => [...terms, radToTex(marks[0].share)].join('=')));
        }
      }
    }
  }
  return {
    fragment: {
      lines,
      notes: [...new Set(notes)],
      uses: [...uses],
      obligations,
      justifications,
      aliases,
      introductions: announcements,
      reductions: [...new Set(reductions)],
      introducedClaims,
      introducedPoints,
      introducedDefinitions,
    },
    lines,
    omitted,
  };
}
