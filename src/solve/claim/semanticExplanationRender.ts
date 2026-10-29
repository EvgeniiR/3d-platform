/** Mathematical rows are a projection of checked semantic assertions and exact expression operands. */
import { displayName, escapeName, plainName, radToTex, rootSumValue, rootValue } from '../../math/format';
import { RAD_ONE, radNeg, radSqrt, radSub } from '../../math/rad';
import { formatPlane, readPlaneRef } from '../../model/planeRef';
import { tr } from '../../i18n/messages';
import { schoolGoalTitle, schoolTheoremLabel } from './schoolProofNames';
import { angleFromValue } from '../helpers';
import { sectionKindLabel } from '../templates/sectionShapes';
import { polyhedronKindLabel } from '../../geometry/polyhedronKind';
import { schoolArithmeticQuantityKey, scalarValue } from './arithmeticWork';
import { stableKey } from './identity';
import { requireCheckedSemanticExplanation } from './semanticExplanation';
import type { GraphNamingContext } from './renderGraphTypes';
import type { CheckedSemanticExplanation, SemanticAssertion, SemanticExplanationGap, SemanticReading } from './semanticExplanationTypes';
import type { AngleTarget, Claim, EvidenceRef, LineRef } from './types';

export interface SemanticExplanationFragment {
  readonly lines: readonly string[];
  /** Mathematical predicates that school notation expresses in words. */
  readonly notes: readonly string[];
  readonly uses: readonly string[];
  readonly aliases: readonly { readonly symbol: string; readonly expression: number }[];
  readonly justifications: readonly {
    readonly owner: string;
    readonly premises: readonly EvidenceRef[];
    readonly conclusions: readonly EvidenceRef[];
    readonly text: string;
    readonly basis: string;
    readonly foundational?: true;
    readonly goals: readonly string[];
  }[];
  /** An unsupported display never obtains completeness from its inference owner. */
  readonly obligations: readonly SemanticExplanationGap[];
}

interface DisplayQuantity {
  readonly symbol: string;
  readonly value: string;
}
class UnsupportedDisplay extends Error {}
/** These elementary definitions and incidence axioms share one explicit paragraph justification. */
const foundational = new Set([
  'incidence.definition',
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
  const node = checked.nodes.find((entry) => entry.id === nodeId);
  if (!node) throw Error('Semantic explanation renderer: unknown checked paragraph');
  const evidenceKey = (evidence: EvidenceRef) => stableKey([evidence.app, evidence.output]);
  const angles = new Map<string, string>();
  for (const assertion of checked.nodes.flatMap((entry) => entry.assertions))
    if (assertion.claim.kind === 'angle')
      angles.set(
        evidenceKey(assertion.evidence),
        rootEvidence && evidenceKey(assertion.evidence) === evidenceKey(rootEvidence) ? '\\varphi' : `\\theta_{${angles.size + 1}}`,
      );
  const expressions = new Map(checked.expressions.map((expression) => [expression.id, expression]));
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
  const lines: string[] = [],
    notes: string[] = [],
    uses = new Set<string>(),
    obligations: SemanticExplanationGap[] = [],
    justifications: SemanticExplanationFragment['justifications'][number][] = [],
    aliases: SemanticExplanationFragment['aliases'][number][] = [];
  const add = (row: string) => {
    if (!lines.includes(row)) lines.push(row);
  };
  const incidenceRows = new Map<
    string,
    { readonly index: number; readonly members: string[]; readonly carrier: string; readonly relation: string }
  >();
  const commonComputations = new Map<string, { readonly index: number; readonly symbols: string[]; readonly tail: string }>();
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
      return formatPlane(definition, { point: (id) => plain([id]), line: (a, b) => plain([a, b]), plane: plain }, 'field');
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
  const reserved = new Set(reservedSymbols.flatMap((name) => [plainName(name), displayName(name), escapeName(name)]));
  const inferences = new Map(checked.nodes.flatMap((entry) => entry.inferences).map((inference) => [inference.owner, inference]));
  const inradii = new Map<string, string>();
  let radiusSerial = 0;
  const allocateRadius = () => {
    let symbol: string;
    do symbol = radiusSerial++ === 0 ? '\\rho' : `\\rho_{${radiusSerial - 1}}`;
    while (
      reserved.has(symbol) ||
      reserved.has(symbol === '\\rho' ? 'ρ' : `ρ${radiusSerial - 1}`) ||
      reserved.has(symbol === '\\rho' ? 'rho' : `rho${radiusSerial - 1}`)
    );
    return symbol;
  };
  for (const inference of inferences.values()) {
    const binding = inference.binding;
    const radius =
      binding.kind === 'regular.radius' && binding.sideMidpoint
        ? [binding.centre, binding.sideMidpoint]
        : binding.kind === 'square.midpoint-radius'
          ? [binding.centre, binding.midpoint]
          : undefined;
    if (!radius) continue;
    const key = stableKey(radius.sort());
    if (inradii.has(key)) continue;
    inradii.set(key, allocateRadius());
  }
  const quantity = (assertion: SemanticAssertion, reading = assertion.reading): DisplayQuantity => {
    const c = assertion.claim,
      names = pointNames(activeNaming),
      { line, plane, polygon } = names;
    if (c.kind === 'solid-surface-area' && reading === 'surface-sum')
      return { symbol: `S_{${polygon(c.vertices)}}`, value: rootSumValue(c.terms).tex };
    const raw = scalarValue(c);
    if (!raw) throw new UnsupportedDisplay('The assertion has no supported scalar quantity');
    let symbol: string, radiusSymbol: string | undefined;
    switch (c.kind) {
      case 'length-sq':
        symbol = line(c.segment);
        radiusSymbol = inradii.get(stableKey([...c.segment].sort()));
        if (radiusSymbol) {
          if (node.assertions.some((entry) => evidenceKey(entry.evidence) === evidenceKey(assertion.evidence)))
            add(`${radiusSymbol}^{2}=\\left(${symbol}\\right)^2`);
          symbol = radiusSymbol;
        }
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
        const theta = angles.get(evidenceKey(assertion.evidence));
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
    if (reading === 'squared') return { symbol: radiusSymbol ? `${radiusSymbol}^{2}` : `\\left(${symbol}\\right)^2`, value: radToTex(raw) };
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
      case 'equal-length':
        add(`${line(c.first)}=${line(c.second)}`);
        return;
      case 'unequal-length':
        add(`${line(c.first)}\\ne ${line(c.second)}`);
        return;
      case 'length-less':
        add(`${line(c.first)}<${line(c.second)}`);
        return;
      case 'noncollinear':
        add(`${tex(c.triangle[2])}\\notin ${line([c.triangle[0], c.triangle[1]])}`);
        return;
      case 'foot-line':
        add(`${tex(c.foot)}\\in ${line(c.line)}`);
        add(`${line([c.point, c.foot])}\\perp ${line(c.line)}`);
        return;
      case 'foot-plane':
        add(`${tex(c.foot)}\\in ${plane(c.plane)}`);
        add(`${line([c.point, c.foot])}\\perp ${plane(c.plane)}`);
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
      case 'regular-polygon':
        add(`${polygon(c.cycle)}\\text{ — ${sectionKindLabel('regular-polygon')}}`);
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
  }
  const atom = (tex: string): ExpressionView => ({ tex, precedence: 4, summands: 1 });
  const aliasNames = new Map<number, string>();
  let aliasSerial = 0;
  for (const entry of checked.expressions) {
    let name: string;
    do name = `q${++aliasSerial}`;
    while (reserved.has(name) || reserved.has(displayName(name)) || reserved.has(escapeName(name)));
    aliasNames.set(entry.id, escapeName(name));
  }
  const namedAliases = new Set<number>();
  for (const inference of inferences.values())
    for (const intermediate of inference.arithmetic.namedIntermediates ?? []) {
      if (namedAliases.has(intermediate.expression)) continue;
      aliasNames.set(intermediate.expression, `${allocateRadius()}^{2}`);
      namedAliases.add(intermediate.expression);
    }
  const apothemSymbols = new Map<string, { tex: string; plain: string }>();
  for (const entry of checked.expressions)
    if (entry.kind === 'quantity' && entry.source) {
      const key = stableKey(entry.source);
      if (apothemSymbols.has(key)) continue;
      let serial = 0,
        plain: string;
      do plain = serial++ === 0 ? 'ℓ' : `ℓ${serial - 1}`;
      while (reserved.has(plain) || reserved.has(displayName(plain)) || reserved.has(serial === 1 ? '\\ell' : `\\ell_{${serial - 1}}`));
      apothemSymbols.set(key, { tex: serial === 1 ? '\\ell' : `\\ell_{${serial - 1}}`, plain: displayName(plain) });
    }
  const retainedAliases = new Set<number>();
  const expressionView = (id: number, mode: 'symbol' | 'substitution', expanding?: number, active = new Set<number>()): ExpressionView => {
    const node = expressions.get(id);
    if (!node || active.has(id)) throw new UnsupportedDisplay('The scalar expression is unavailable or cyclic');
    if (retainedAliases.has(id) && expanding !== id) {
      if (mode === 'symbol') return atom(aliasNames.get(id)!);
      if (!node.value) throw new UnsupportedDisplay('The scalar abbreviation has no supported exact value');
      return atom(radToTex(node.value));
    }
    if (node.kind === 'quantity') {
      if (node.source) {
        const symbol = apothemSymbols.get(stableKey(node.source))!;
        const names = pointNames(activeNaming);
        for (const point of [node.source.apex, ...node.source.cycle]) names.tex(point);
        notes.push(tr('{{0}} — апофема исходной пирамиды.', [symbol.plain]));
        if (!node.value) throw new UnsupportedDisplay('The original apothem has no exact squared value');
        add(`${symbol.tex}^{2}=${radToTex(node.value)}`);
        return atom(mode === 'symbol' ? `${symbol.tex}^{2}` : radToTex(node.value));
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
        const formatted = quantity(assertion, reading);
        return atom(mode === 'symbol' ? formatted.symbol : formatted.value);
      }
      const candidates = quantities.get(node.quantity);
      if (candidates?.size === 1) {
        const claim = candidates.values().next().value!;
        const formatted = quantity(claim.assertion, claim.reading);
        return atom(mode === 'symbol' ? formatted.symbol : formatted.value);
      }
      if (candidates && candidates.size > 1) throw new UnsupportedDisplay('The scalar operand requires its concrete producer');
      if (node.quantity.startsWith('constant:') && node.value) return atom(radToTex(node.value));
      throw new UnsupportedDisplay('The scalar operand has no displayed semantic quantity');
    }
    active.add(id);
    const operands = node.operands.map((operand) => expressionView(operand, mode, expanding, active));
    active.delete(id);
    const [a, b] = operands;
    const group = (value: ExpressionView, precedence: number, equal = false) =>
      value.precedence < precedence ||
      (equal && value.precedence === precedence) ||
      value.tex.startsWith('-') ||
      (precedence === 3 && value.tex.includes('^'))
        ? `\\left(${value.tex}\\right)`
        : value.tex;
    const binary = (tex: string, precedence: number): ExpressionView => ({ tex, precedence, summands: a.summands + b.summands - 1 });
    switch (node.operation) {
      case 'add':
        return { tex: `${a.tex}+${b.tex}`, precedence: 1, summands: a.summands + b.summands };
      case 'subtract':
        return { tex: `${a.tex}-${group(b, 1, true)}`, precedence: 1, summands: a.summands + b.summands };
      case 'multiply':
        return binary(`${group(a, 2)}\\cdot ${group(b, 2)}`, 2);
      case 'divide':
        return binary(`${group(a, 2, true)}:${group(b, 2, true)}`, 2);
      case 'square':
        return { tex: `${group(a, 3, true)}^2`, precedence: 3, summands: a.summands };
      case 'root':
        return { tex: `\\sqrt{${a.tex}}`, precedence: 3, summands: a.summands };
      case 'cube-root':
        return { tex: `\\sqrt[3]{${a.tex}}`, precedence: 3, summands: a.summands };
      case 'absolute':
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
  const lowerExpression = (root: number): void => {
    for (;;) {
      const view = expressionView(root, 'symbol', root);
      if (view.summands <= 2 && visibleLength(view.tex) <= 65) return;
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
      const symbol = aliasNames.get(selected.id)!;
      add(`${symbol}=${expressionView(selected.id, 'symbol', selected.id).tex}`);
      const substitution = expressionView(selected.id, 'substitution', selected.id).tex;
      add(`${symbol}=${substitution}=${radToTex(entry.value)}`);
      retainedAliases.add(selected.id);
      aliases.push({ symbol, expression: selected.id });
    }
  };
  const expression = (id: number, mode: 'symbol' | 'substitution'): string => expressionView(id, mode).tex;
  for (const owner of node.owners) {
    activeNaming = grouped ? naming.forApplication(owner) : naming;
    // Visiting the introduction is required even when a compressed conclusion does not name it again.
    for (const introduction of node.introductions.filter((entry) => entry.owner === owner)) {
      uses.add(introduction.point);
      activeNaming.point(introduction.point);
    }
    for (const intermediate of inferences.get(owner)?.arithmetic.namedIntermediates ?? []) {
      const value = expressions.get(intermediate.expression)?.value;
      if (!value) throw new UnsupportedDisplay('The named intermediate has no exact value');
      lowerExpression(intermediate.expression);
      const symbol = aliasNames.get(intermediate.expression)!;
      const parts = [
        symbol,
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
        .filter((assertion): assertion is SemanticAssertion => !!assertion);
      const goals = conclusions.map((assertion) => conciseGoal(assertion.claim, names));
      const basis = schoolTheoremLabel(inference.binding.kind) ?? (inference.source ? tr('По условию') : undefined);
      if (basis && goals.length && goals.every((goal): goal is string => !!goal))
        justifications.push({
          owner,
          premises: inference.premises.map((premise) => premise.evidence),
          conclusions: inference.conclusions,
          basis,
          ...(foundational.has(inference.binding.kind) ? { foundational: true as const } : {}),
          goals: [...new Set(goals)],
          text: `${basis}: ${[...new Set(goals)].join('; ')}.`,
        });
      else if (inference.conclusions.length)
        obligations.push({
          kind: 'unsupported',
          node: nodeId,
          owner,
          detail: 'The theorem justification has no supported mathematical wording',
        });
    }
    for (const assertion of node.assertions.filter((entry) => entry.evidence.app === owner)) {
      try {
        if (assertion.reading === 'predicate') predicate(assertion);
        else {
          if (assertion.claim.kind === 'angle') {
            const target = pointNames(activeNaming).angle(assertion.claim.target);
            add(`${angles.get(evidenceKey(assertion.evidence))}=${target}`);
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
              value: term.count === 1 ? term.value : `${term.count}\\cdot ${term.value}`,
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
          const equality = [formatted.symbol];
          if (assertion.expression !== undefined) {
            lowerExpression(assertion.expression);
            const symbolic = expression(assertion.expression, 'symbol');
            if (symbolic !== formatted.symbol) equality.push(symbolic);
            const substituted = expression(assertion.expression, 'substitution');
            if (substituted !== formatted.value && substituted !== symbolic) equality.push(substituted);
          }
          equality.push(formatted.value);
          const commonKey =
            assertion.expression !== undefined && assertion.claim.kind === 'length-sq'
              ? stableKey([assertion.expression, assertion.reading, assertion.claim.kind])
              : undefined;
          const common = commonKey && commonComputations.get(commonKey);
          if (common && common.symbols.length < 3) {
            if (!common.symbols.includes(formatted.symbol)) common.symbols.push(formatted.symbol);
            lines[common.index] = `${common.symbols.join('=')}=${common.tail}`;
          } else {
            const vectorEquality =
              assertion.claim.kind === 'directed-scale'
                ? `${pointNames(activeNaming).vector(assertion.claim.first)}=${formatted.value}\\cdot ${pointNames(activeNaming).vector(assertion.claim.second)},\\quad `
                : '';
            const row = vectorEquality + equality.join('='),
              existing = lines.indexOf(row),
              index = existing < 0 ? lines.length : existing;
            add(row);
            if (commonKey) commonComputations.set(commonKey, { index, symbols: [formatted.symbol], tail: equality.slice(1).join('=') });
          }
          if (assertion.reading === 'angle' && assertion.claim.kind === 'angle') {
            const magnitude = rootValue(assertion.claim.value.cosSquared);
            const cosine =
              assertion.claim.value.cosSign < 0
                ? { exact: magnitude.exact && radNeg(magnitude.exact), tex: `-${magnitude.tex}`, approx: -magnitude.approx }
                : magnitude;
            const symbol = angles.get(evidenceKey(assertion.evidence))!;
            add(`\\cos${symbol}=${cosine.tex}`);
            add(`${symbol}=${angleFromValue('arccos', cosine).tex}`);
          }
        }
      } catch (error) {
        if (!(error instanceof UnsupportedDisplay)) throw error;
        obligations.push({ kind: 'unsupported', node: nodeId, evidence: assertion.evidence, detail: error.message });
      }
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
  for (let index = lines.length - 1; index >= 0; index--) if (!lines[index]) lines.splice(index, 1);
  if (!lines.length && notes.length && uses.size) add(`\\{${[...uses].map((id) => escapeName(naming.point(id).name)).join(',')}\\}`);
  return { lines, notes: [...new Set(notes)], uses: [...uses], obligations, justifications, aliases };
}
