/** Independent mathematical explanation boundary, before names, language and TeX. */
import { radAbs, radAdd, radDiv, radEq, radFromInt, radMul, radSqrt, radSquare, radSub, RAD_ONE, type Rad } from '../../math/rad';
import { exactCubeRoot } from '../../math/cubeRoot';
import { octahedronDiagonal } from './octahedronDiagonal';
import { rat } from '../../math/rational';
import { definitionParents } from '../definitions/declarations';
import {
  schoolArithmeticExplanation,
  scalarValue,
  type SchoolArithmeticExplanation,
  type SchoolArithmeticExpression,
} from './arithmeticWork';
import { canonicalSurfaceTerms, factKey, immutable, stableKey } from './identity';
import { claimPoints } from './truth';
import { figureFaces } from './sectionTruth';
import { renderTopologicalOrder } from './renderGraph';
import { validateFigureSource } from '../rules/figureSources';
import type { Application, Claim, Cycle, EvidenceRef, LineRef, ProofSnapshot, ReplayedProof, Square } from './types';
import type {
  CheckedSemanticExplanation,
  SemanticAssertion,
  SemanticExplanation,
  SemanticExplanationGap,
  SemanticExplanationNode,
  SemanticInference,
  SemanticReading,
} from './semanticExplanationTypes';

const SEMANTIC_EXPLANATION_CONTRACT = 'semantic-explanation-v1' as const;
const issued = new WeakSet<CheckedSemanticExplanation>();
/** Copied or deserialized data must pass the independent verifier again. */
export function requireCheckedSemanticExplanation(checked: CheckedSemanticExplanation): void {
  requireThat(issued.has(checked), 'explanation has not been independently checked');
}
type Block = { readonly id: string; readonly applications: readonly Application[]; readonly dependsOn: readonly string[] };
const evidenceKey = (ref: EvidenceRef) => stableKey([ref.app, ref.output]);
const same = (a: unknown, b: unknown) => stableKey(a) === stableKey(b);
function requireThat(condition: unknown, message: string): asserts condition {
  if (!condition) throw Error(`Semantic explanation: ${message}`);
}
export const assertionReading = (claim: Claim): SemanticReading =>
  claim.kind === 'angle'
    ? 'cos-squared'
    : claim.kind === 'solid-surface-area'
      ? 'surface-sum'
      : claim.kind.endsWith('-sq')
        ? 'squared'
        : scalarValue(claim)
          ? 'scalar'
          : 'predicate';

/**
 * The frame depends only on the proof, and its application list keys the arithmetic cache: a frame rebuilt for every
 * proposal would recompute the school arithmetic of the whole proof for each candidate paragraph of the packing.
 */
const frames = new WeakMap<ReplayedProof, WeakMap<ProofSnapshot, ReturnType<typeof buildFrame>>>();
function proofFrame(snapshot: ProofSnapshot, proof: ReplayedProof) {
  const bySnapshot = frames.get(proof) ?? new WeakMap<ProofSnapshot, ReturnType<typeof buildFrame>>();
  frames.set(proof, bySnapshot);
  const known = bySnapshot.get(snapshot) ?? buildFrame(snapshot, proof);
  bySnapshot.set(snapshot, known);
  return known;
}

function buildFrame(snapshot: ProofSnapshot, proof: ReplayedProof) {
  requireThat(proof.snapshot === snapshot.id, 'stale proof snapshot');
  const applications = new Map(proof.applications.map((app) => [app.id, app]));
  requireThat(applications.size === proof.applications.length && applications.size > 0, 'duplicate or empty proof applications');
  const ownedCopies = new WeakMap<object, unknown>();
  /** A record shared by every proposal of this frame is copied and frozen once, not for each proposed paragraph. */
  const own = <T extends object>(value: T): T => {
    const known = ownedCopies.get(value) ?? immutable(value);
    ownedCopies.set(value, known);
    return known as T;
  };
  const resolve = (evidence: EvidenceRef): Claim => {
    const claim = applications.get(evidence.app)?.outputs[evidence.output];
    requireThat(
      claim && Number.isSafeInteger(evidence.output) && evidence.output >= 0 && factKey(claim) === evidence.fact,
      'foreign conclusion evidence',
    );
    return own(claim);
  };
  const required = new Map<string, EvidenceRef>([[evidenceKey(proof.root), proof.root]]);
  resolve(proof.root);
  const dependencies = new Map<string, Set<string>>();
  for (const app of proof.applications) {
    requireThat(app.snapshot === snapshot.id, 'foreign application snapshot');
    for (const premise of app.premises) {
      resolve(premise);
      required.set(evidenceKey(premise), premise);
    }
    dependencies.set(app.id, new Set(app.premises.map((premise) => premise.app)));
  }
  const order = renderTopologicalOrder([...applications.keys()], dependencies, (id) => id);
  requireThat(order, 'cyclic mathematical proof');
  const ordered = order.map((id) => applications.get(id)!);
  const conclusions = new Map<string, EvidenceRef[]>();
  for (const ref of required.values()) conclusions.set(ref.app, [...(conclusions.get(ref.app) ?? []), ref]);
  let arithmetic: SchoolArithmeticExplanation | undefined;
  const builts = new Map<string, unknown>();
  return {
    applications,
    resolve,
    required,
    ordered,
    /** Applications already compared with the proof's own record: a block repeats them for every proposal. */
    verified: new WeakSet<object>(),
    /** Owned once, so that the explanations proposed from this frame share its expressions instead of copying them. */
    arithmetic: () => (arithmetic ??= immutable(schoolArithmeticExplanation(snapshot, ordered, proof.root))),
    own,
    builtOf: <T extends object>(app: string, compute: () => T): T => {
      const known = (builts.get(app) as T | undefined) ?? compute();
      builts.set(app, known);
      return known;
    },
    conclusionsOf: (app: string): EvidenceRef[] => (conclusions.get(app) ?? []).map(own).sort((a, b) => a.output - b.output),
  };
}

/** Follow opposite sides of one or two of the source box's rectangular faces. */
function boxEdgePath(first: LineRef, second: LineRef, faces: readonly Cycle[]): readonly LineRef[] | undefined {
  const sameLine = (first: LineRef, second: LineRef) => first.every((id) => second.includes(id));
  const opposite = (edge: LineRef) =>
    faces.flatMap((face) => {
      const at = face.findIndex((id, i) => sameLine(edge, [id, face[(i + 1) % face.length]]));
      return face.length === 4 && at >= 0 ? [[face[(at + 2) % 4], face[(at + 3) % 4]] as LineRef] : [];
    });
  const neighbours = opposite(first);
  if (neighbours.some((edge) => sameLine(edge, second))) return [first, second];
  const middle = neighbours.find((edge) => opposite(edge).some((third) => sameLine(third, second)));
  return middle && [first, middle, second];
}

/** The checked translation between the other two sides of this parallelogram pairs these diagonals. */
function boxFaceDiagonals([a, b, c, d]: Square, faces: readonly Cycle[]): readonly [LineRef, LineRef] | undefined {
  const faceOf = (p: string, q: string) =>
    faces.find((face) => face.length === 4 && face.includes(p) && face[(face.indexOf(p) + 2) % 4] === q);
  const first = faceOf(a, d);
  const second = faceOf(b, c);
  return first && second && first.every((id) => !second.includes(id))
    ? [
        [a, d],
        [b, c],
      ]
    : undefined;
}

function inferenceDefinitions(snapshot: ProofSnapshot, app: Application, claims: readonly Claim[]): SemanticInference['definitions'] {
  const needed = new Set([...app.introduces, ...claims.flatMap((claim) => claimPoints(snapshot, claim))]);
  const established = new Set<string>();
  const addParents = (point: string, active = new Set<string>()) => {
    if (established.has(point)) return;
    requireThat(!active.has(point), 'cyclic point definition');
    const record = snapshot.points[point];
    requireThat(record, 'missing mathematical point definition');
    const next = new Set(active).add(point);
    for (const parent of definitionParents(record.definition)) {
      needed.add(parent);
      addParents(parent, next);
    }
    established.add(point);
  };
  for (const point of [...needed]) addParents(point);
  return [...needed]
    .sort()
    .map((point) => ({ point, origin: snapshot.points[point].origin, definition: snapshot.points[point].definition }));
}

/** A declarative proposal, never a checked certificate or a family completeness claim. */
export function proposeSemanticExplanation(snapshot: ProofSnapshot, proof: ReplayedProof, blocks: readonly Block[]): SemanticExplanation {
  return immutable(proposeUnowned(snapshot, proof, blocks));
}

/**
 * The same proposal without the final copy, for the packing to measure how much a candidate paragraph writes. The records of
 * the applications are owned and shared; only the paragraph wrappers are fresh. It is never stored, checked or published.
 */
export function proposeForBudgeting(snapshot: ProofSnapshot, proof: ReplayedProof, blocks: readonly Block[]): SemanticExplanation {
  return proposeUnowned(snapshot, proof, blocks);
}

function proposeUnowned(snapshot: ProofSnapshot, proof: ReplayedProof, blocks: readonly Block[]): SemanticExplanation {
  const frame = proofFrame(snapshot, proof),
    arithmetic = frame.arithmetic();
  const arithmeticByOwner = new Map(arithmetic.applications.map((app) => [app.owner, app]));
  /** What an application contributes to any paragraph that holds it: independent of the paragraph, so built and frozen once. */
  const built = (app: (typeof proof.applications)[number]) => {
    requireThat(
      frame.applications.get(app.id) && (frame.verified.has(app) || same(frame.applications.get(app.id), app)),
      'foreign block application',
    );
    frame.verified.add(app);
    return frame.builtOf(app.id, () => {
      const assertions: SemanticAssertion[] = [];
      const conclusions = frame.conclusionsOf(app.id);
      const computation = arithmeticByOwner.get(app.id) ?? { owner: app.id, expressions: [], results: [] };
      for (const evidence of conclusions) {
        const claim = frame.resolve(evidence),
          expression = computation.results.find((result) => same(result.evidence, evidence));
        const reading =
          claim.kind === 'angle' && evidenceKey(evidence) === evidenceKey(proof.root)
            ? 'angle'
            : expression?.reading === 'positive-root' && claim.kind.endsWith('-sq')
              ? 'positive-root'
              : assertionReading(claim);
        assertions.push({ evidence, claim, reading, ...(expression ? { expression: expression.expression } : {}) });
      }
      const claims = [...app.premises.map(frame.resolve), ...conclusions.map(frame.resolve)];
      const surface =
        app.binding.kind === 'solid.surface-sum' ? conclusions.find((ref) => frame.resolve(ref).kind === 'solid-surface-area') : undefined;
      const surfaceSum = surface
        ? {
            operands: app.premises.flatMap((evidence) => {
              const claim = frame.resolve(evidence);
              return claim.kind === 'polygon-area-sq' ? [{ evidence, claim }] : [];
            }),
            conclusion: surface,
            terms: (frame.resolve(surface) as Extract<Claim, { kind: 'solid-surface-area' }>).terms,
          }
        : undefined;
      if (surfaceSum) {
        const terms = canonicalSurfaceTerms(surfaceSum.operands.map(({ claim }) => ({ coefficient: rat(1n), radicand: claim.value })));
        requireThat(terms && same(terms, surfaceSum.terms), 'surface sum differs from its original face-area operands');
      }
      // A right angle in an interior square needs its construction named: the two sides need not belong to one face.
      const rightAngleSquare = (() => {
        const b = app.binding;
        if ((b.kind !== 'metric.pythagoras' && b.kind !== 'area.right-triangle') || !snapshot.figure) return undefined;
        const rightVertex = b.kind === 'metric.pythagoras' ? b.at : b.rightVertex;
        const ends = b.kind === 'metric.pythagoras' ? [b.a, b.b] : b.triangle.filter((point) => point !== rightVertex);
        const rightAngle = app.premises.find((ref) => frame.resolve(ref).kind === 'orthogonal-directions');
        const producer = rightAngle && frame.applications.get(rightAngle.app);
        for (const claim of producer?.outputs ?? []) {
          if (claim.kind !== 'square') continue;
          const square = claim.cycle,
            at = square.indexOf(rightVertex);
          if (at < 0 || ![square[(at + 1) % 4], square[(at + 3) % 4]].every((id) => ends.includes(id))) continue;
          if (!figureFaces(snapshot.figure).some((face) => square.every((id) => face.includes(id)))) return square;
        }
      })();
      const principalDiagonal = octahedronDiagonal(snapshot, frame.applications, app, rightAngleSquare);
      const edgePath =
        app.binding.kind === 'parallel.transitive' && snapshot.figure?.kind === 'box'
          ? app.premises
              .flatMap((ref) => {
                const claim = frame.resolve(ref);
                return claim.kind === 'parallel-directions' ? [boxEdgePath(claim.first, claim.second, figureFaces(snapshot.figure!))] : [];
              })
              .find((path) => path !== undefined)
          : undefined;
      const diagonals =
        app.binding.kind === 'section.parallelogram' &&
        snapshot.figure?.kind === 'box' &&
        app.premises.some(
          (ref) => frame.resolve(ref).kind === 'equal-directed-segments' && frame.applications.get(ref.app)?.rule === 'definition.box',
        )
          ? boxFaceDiagonals(app.binding.cycle, figureFaces(snapshot.figure))
          : undefined;
      const pyramidSectionChord = (() => {
        const { binding } = app,
          figure = snapshot.figure;
        if (
          binding.kind !== 'section.boundary' ||
          binding.cycle.length !== 3 ||
          (figure?.kind !== 'regular-pyramid' && figure?.kind !== 'general-pyramid') ||
          !binding.cycle.includes(figure.apex)
        )
          return;
        const base = figure.kind === 'regular-pyramid' ? figure.base : figure.base.cycle;
        const side = binding.faces.findIndex(
          (face) => factKey({ kind: 'convex-polygon', cycle: face }) === factKey({ kind: 'convex-polygon', cycle: base }),
        );
        if (side < 0) return;
        const chord = [binding.cycle[side], binding.cycle[(side + 1) % 3]] as const;
        if (!chord.includes(figure.apex)) return { apex: figure.apex, chord };
      })();
      const inference: SemanticInference = {
        owner: app.id,
        rule: app.rule,
        binding: frame.own(app.binding),
        premises: app.premises.map((evidence, role) => ({
          role,
          evidence: frame.own(evidence),
          claim: frame.resolve(evidence),
          reading: assertionReading(frame.resolve(evidence)),
        })),
        conclusions,
        arithmetic: computation,
        definitions: inferenceDefinitions(snapshot, app, claims),
        ...(app.binding.kind === 'source.admit' || app.binding.kind === 'inverse.volume-source'
          ? { source: { id: app.binding.source, fact: snapshot.sources[app.binding.source] } }
          : {}),
        ...(surfaceSum ? { surfaceSum } : {}),
        ...(pyramidSectionChord ? { pyramidSectionChord } : {}),
        ...(edgePath ? { boxEdgePath: edgePath } : {}),
        ...(diagonals ? { boxFaceDiagonals: diagonals } : {}),
        ...(rightAngleSquare ? { rightAngleSquare } : {}),
        ...(principalDiagonal ? { octahedronDiagonal: principalDiagonal } : {}),
      };
      return frame.own({ assertions, inference });
    });
  };
  const nodes = blocks.map((block): SemanticExplanationNode => {
    const parts = block.applications.map(built);
    const assertions = parts.flatMap((part) => part.assertions);
    const inferences = parts.map((part) => part.inference);
    return {
      id: block.id,
      owners: block.applications.map((app) => app.id),
      dependencies: block.dependsOn,
      introductions: block.applications.flatMap((app) =>
        app.introduces.map((point) => ({
          point,
          owner: app.id,
          definition: snapshot.points[point].definition,
          parents: definitionParents(snapshot.points[point].definition),
        })),
      ),
      assertions,
      inferences,
      compression: { kind: 'inference-chain', support: block.applications.map((app) => app.id) },
    };
  });
  return { contract: SEMANTIC_EXPLANATION_CONTRACT, expressions: arithmetic.expressions, nodes };
}

function checkReading(claim: Claim, reading: SemanticReading): void {
  const numeric = scalarValue(claim);
  if (reading === 'surface-sum') requireThat(claim.kind === 'solid-surface-area', 'surface reading has the wrong mathematical object');
  else if (reading === 'predicate')
    requireThat(!numeric && claim.kind !== 'solid-surface-area', 'quantity asserted as a qualitative predicate');
  else if (reading === 'squared' || reading === 'positive-root')
    requireThat(claim.kind.endsWith('-sq') && numeric, 'quantity reading has the wrong mathematical dimension');
  else if (reading === 'scalar') requireThat(numeric && claim.kind !== 'angle' && !claim.kind.endsWith('-sq'), 'wrong scalar reading');
  else {
    requireThat(claim.kind === 'angle', 'angle reading has the wrong objects');
    if (reading === 'cosine') requireThat(radSqrt(claim.value.cosSquared), 'unsupported exact cosine reading');
    else if (reading === 'sine') requireThat(radSqrt(radSub(RAD_ONE, claim.value.cosSquared)), 'unsupported exact sine reading');
    else if (reading === 'degrees') {
      requireThat(
        [
          [0, 1],
          [1, 4],
          [1, 2],
          [3, 4],
          [1, 1],
        ].some(([n, d]) => radEq(claim.value.cosSquared, radDiv(radFromInt(n), radFromInt(d))!)),
        'unsupported exact degree reading',
      );
    } else requireThat(reading === 'cos-squared' || reading === 'angle', 'unknown quantity reading');
  }
}

function expressionValues(
  snapshot: ProofSnapshot,
  expressions: readonly SchoolArithmeticExpression[],
): ReadonlyMap<number, Rad | undefined> {
  const values = new Map<number, Rad | undefined>();
  for (const expression of expressions) {
    requireThat(Number.isSafeInteger(expression.id) && expression.id >= 0 && !values.has(expression.id), 'duplicate arithmetic expression');
    if (expression.kind === 'quantity') {
      if (expression.source) {
        const figure = validateFigureSource(snapshot),
          source = expression.source;
        requireThat(
          figure?.kind === 'regular-pyramid' && figure.apex === source.apex && same(figure.base, source.cycle),
          'altered intrinsic source quantity',
        );
        const dimension =
          source.kind === 'pyramid-apothem-squared' && figure.mode === 'side-apothem'
            ? figure.apothem
            : source.kind === 'pyramid-height-squared' && figure.mode === 'side-height'
              ? figure.height
              : undefined;
        requireThat(dimension && expression.value && radEq(expression.value, radSquare(dimension)), 'altered intrinsic source value');
      }
      values.set(expression.id, expression.value);
    } else {
      requireThat(expression.kind === 'operation', 'unknown arithmetic expression');
      const unary = ['square', 'root', 'cube-root', 'absolute'].includes(expression.operation);
      requireThat(expression.operands.length === (unary ? 1 : 2), 'wrong arithmetic operand count');
      requireThat(
        expression.operands.every((operand) => values.has(operand)),
        'cyclic or missing arithmetic operand',
      );
      const [a, b] = expression.operands.map((operand) => values.get(operand));
      const result =
        !a || (!unary && !b)
          ? undefined
          : expression.operation === 'add'
            ? radAdd(a, b!)
            : expression.operation === 'subtract'
              ? radSub(a, b!)
              : expression.operation === 'multiply'
                ? radMul(a, b!)
                : expression.operation === 'divide'
                  ? radDiv(a, b!)
                  : expression.operation === 'square'
                    ? radSquare(a)
                    : expression.operation === 'root'
                      ? radSqrt(a)
                      : expression.operation === 'cube-root'
                        ? exactCubeRoot(a)
                        : expression.operation === 'absolute'
                          ? radAbs(a)
                          : undefined;
      requireThat(result !== null, 'undefined arithmetic expression');
      requireThat(
        result === undefined ? expression.value === undefined : expression.value && radEq(result, expression.value),
        'false arithmetic equality',
      );
      values.set(expression.id, result);
    }
  }
  return values;
}

/** Structural violations reject; omissions remain explicit content obligations for common competition. */
export function checkSemanticExplanation(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  supplied: SemanticExplanation,
): CheckedSemanticExplanation {
  requireThat(supplied.contract === SEMANTIC_EXPLANATION_CONTRACT, 'unknown explanation contract');
  requireThat(supplied.nodes.length <= 4096 && supplied.expressions.length <= 32768, 'explanation capacity exceeded');
  const frame = proofFrame(snapshot, proof),
    nodes = new Map(supplied.nodes.map((node) => [node.id, node]));
  requireThat(
    nodes.size === supplied.nodes.length && [...nodes.keys()].every((id) => typeof id === 'string' && id.trim()),
    'duplicate or empty node',
  );
  const ownerNodes = new Map<string, string>(),
    nodeOrder = new Map<string, number>(),
    ancestry = new Map<string, Set<string>>();
  for (const [index, node] of supplied.nodes.entries()) {
    requireThat(node.owners.length && new Set(node.owners).size === node.owners.length, 'empty or repeated mathematical owner');
    for (const owner of node.owners) {
      requireThat(frame.applications.has(owner) && !ownerNodes.has(owner), 'foreign or multiply owned application');
      ownerNodes.set(owner, node.id);
    }
    nodeOrder.set(node.id, index);
  }
  requireThat(ownerNodes.size === frame.applications.size, 'omitted mathematical application');
  for (const node of supplied.nodes) {
    requireThat(new Set(node.dependencies).size === node.dependencies.length, 'repeated paragraph dependency');
    const previous = new Set<string>();
    for (const dependency of node.dependencies) {
      requireThat(nodes.has(dependency) && nodeOrder.get(dependency)! < nodeOrder.get(node.id)!, 'cyclic or late paragraph dependency');
      previous.add(dependency);
      for (const parent of ancestry.get(dependency)!) previous.add(parent);
    }
    ancestry.set(node.id, previous);
    const local = new Set<string>();
    for (const owner of node.owners) {
      const app = frame.applications.get(owner)!;
      for (const premise of app.premises) {
        const producer = ownerNodes.get(premise.app)!;
        requireThat(
          producer === node.id ? local.has(premise.app) : previous.has(producer),
          'mathematical dependency is outside paragraph ancestry',
        );
      }
      local.add(owner);
    }
    const expectedIntroductions = node.owners.flatMap((owner) =>
      frame.applications.get(owner)!.introduces.map((point) => ({
        point,
        owner,
        definition: snapshot.points[point].definition,
        parents: definitionParents(snapshot.points[point].definition),
      })),
    );
    requireThat(same(node.introductions, expectedIntroductions), 'missing, late or altered point introduction');
  }
  const expected = proposeSemanticExplanation(
    snapshot,
    proof,
    supplied.nodes.map((node) => ({
      id: node.id,
      applications: node.owners.map((owner) => frame.applications.get(owner)!),
      dependsOn: node.dependencies,
    })),
  );
  const expectedExpressions = new Map(expected.expressions.map((expression) => [expression.id, expression]));
  const suppliedExpressions = new Map(supplied.expressions.map((expression) => [expression.id, expression]));
  requireThat(suppliedExpressions.size === supplied.expressions.length, 'duplicate arithmetic expression');
  const gaps: SemanticExplanationGap[] = [];
  const gap = (kind: SemanticExplanationGap['kind'], detail: string, node?: string, owner?: string, evidence?: EvidenceRef) =>
    gaps.push({ kind, detail, ...(node ? { node } : {}), ...(owner ? { owner } : {}), ...(evidence ? { evidence } : {}) });
  for (const expression of supplied.expressions)
    requireThat(same(expectedExpressions.get(expression.id), expression), 'altered arithmetic operation, operand or quantity');
  for (const expression of expected.expressions)
    if (!suppliedExpressions.has(expression.id)) gap('expression', `Missing expression ${expression.id}`);
  // Missing nodes are a completeness gap; remaining nodes must still form a valid exact arithmetic DAG.
  if (
    supplied.expressions.every(
      (expression) => expression.kind === 'quantity' || expression.operands.every((operand) => suppliedExpressions.has(operand)),
    )
  )
    expressionValues(snapshot, supplied.expressions);
  let checkedAssertions = 0,
    checkedPremises = 0;
  const requiredAssertions = [...frame.required.values()].length;
  const unsupported = schoolArithmeticExplanation(snapshot, frame.ordered, proof.root).unsupported;
  for (const problem of unsupported)
    if (!proof.applications.some((app) => app.rule === problem)) gap('unsupported', `Unsupported displayed arithmetic for ${problem}`);
  for (const node of supplied.nodes) {
    const canonical = expected.nodes.find((value) => value.id === node.id)!;
    requireThat(
      node.compression?.kind === 'inference-chain' &&
        new Set(node.compression.support).size === node.compression.support.length &&
        node.compression.support.every((owner) => node.owners.includes(owner)),
      'foreign compression support',
    );
    for (const owner of node.owners)
      if (!node.compression.support.includes(owner)) gap('inference', 'Missing compression justification', node.id, owner);
    const asserted = new Set<string>();
    for (const assertion of node.assertions) {
      const claim = frame.resolve(assertion.evidence),
        key = evidenceKey(assertion.evidence);
      requireThat(
        node.owners.includes(assertion.evidence.app) && !asserted.has(key) && same(claim, assertion.claim),
        'altered assertion objects, carrier, direction or value',
      );
      checkReading(claim, assertion.reading);
      asserted.add(key);
      const result = canonical.assertions.find((value) => evidenceKey(value.evidence) === key);
      if (!result)
        gap(
          'unsupported',
          'Additional asserted conclusion has no declared display derivation',
          node.id,
          assertion.evidence.app,
          assertion.evidence,
        );
      if (assertion.expression !== undefined) {
        requireThat(result && assertion.expression === result.expression, 'assertion uses a foreign arithmetic result');
        requireThat(assertion.reading === result.reading, 'arithmetic result has the wrong quantity reading');
      } else if (result?.expression !== undefined)
        gap('arithmetic', 'Missing computed expression', node.id, assertion.evidence.app, assertion.evidence);
      checkedAssertions++;
    }
    for (const assertion of canonical.assertions)
      if (!asserted.has(evidenceKey(assertion.evidence)))
        gap('assertion', 'Missing required proposition or quantity', node.id, assertion.evidence.app, assertion.evidence);
    const inferred = new Set<string>();
    for (const inference of node.inferences) {
      requireThat(node.owners.includes(inference.owner) && !inferred.has(inference.owner), 'foreign or repeated inference');
      inferred.add(inference.owner);
      const original = canonical.inferences.find((value) => value.owner === inference.owner)!;
      requireThat(inference.rule === original.rule && same(inference.binding, original.binding), 'altered theorem roles');
      requireThat(same(inference.surfaceSum, original.surfaceSum), 'altered surface-area operands or formal radical sum');
      requireThat(!inference.boxEdgePath || same(inference.boxEdgePath, original.boxEdgePath), 'altered chain of opposite box edges');
      requireThat(!inference.boxFaceDiagonals || same(inference.boxFaceDiagonals, original.boxFaceDiagonals), 'altered box face diagonals');
      requireThat(
        !inference.pyramidSectionChord || same(inference.pyramidSectionChord, original.pyramidSectionChord),
        'altered pyramid section chord',
      );
      requireThat(!inference.rightAngleSquare || same(inference.rightAngleSquare, original.rightAngleSquare), 'altered right-angle square');
      requireThat(
        !inference.octahedronDiagonal || same(inference.octahedronDiagonal, original.octahedronDiagonal),
        'altered octahedron diagonal or stated equatorial edge',
      );
      requireThat(
        same(inference.source, original.source) && same(inference.definitions, original.definitions),
        'altered source or construction declaration',
      );
      const roles = new Set<number>();
      let previousRole = -1;
      for (const premise of inference.premises) {
        const expectedPremise = original.premises[premise.role];
        requireThat(
          expectedPremise &&
            premise.role > previousRole &&
            !roles.has(premise.role) &&
            same(premise.evidence, expectedPremise.evidence) &&
            same(premise.claim, expectedPremise.claim),
          'altered ordered premise objects or evidence',
        );
        checkReading(premise.claim, premise.reading);
        requireThat(premise.expression === undefined, 'premise expression is outside its declared ordered role');
        roles.add(premise.role);
        previousRole = premise.role;
        checkedPremises++;
      }
      for (const premise of original.premises)
        if (!roles.has(premise.role)) gap('premise', `Missing ordered premise ${premise.role}`, node.id, inference.owner, premise.evidence);
      const conclusions = new Set<string>();
      for (const conclusion of inference.conclusions) {
        requireThat(
          original.conclusions.some((value) => same(value, conclusion)) && !conclusions.has(evidenceKey(conclusion)),
          'foreign or repeated claimed conclusion',
        );
        conclusions.add(evidenceKey(conclusion));
      }
      for (const conclusion of original.conclusions)
        if (!conclusions.has(evidenceKey(conclusion))) gap('assertion', 'Missing claimed conclusion', node.id, inference.owner, conclusion);
      requireThat(inference.arithmetic.owner === inference.owner, 'foreign arithmetic owner');
      requireThat(
        new Set(inference.arithmetic.expressions).size === inference.arithmetic.expressions.length &&
          inference.arithmetic.expressions.every((id) => original.arithmetic.expressions.includes(id)),
        'foreign arithmetic work',
      );
      for (const id of original.arithmetic.expressions)
        if (!inference.arithmetic.expressions.includes(id))
          gap('arithmetic', `Missing consumed expression ${id}`, node.id, inference.owner);
      for (const result of inference.arithmetic.results)
        requireThat(
          original.arithmetic.results.some((value) => same(value, result)),
          'foreign arithmetic equality',
        );
      for (const result of original.arithmetic.results)
        if (!inference.arithmetic.results.some((value) => same(value, result)))
          gap('arithmetic', 'Missing computed quantity equality', node.id, inference.owner, result.evidence);
      requireThat(
        new Set((inference.arithmetic.namedIntermediates ?? []).map(stableKey)).size ===
          (inference.arithmetic.namedIntermediates?.length ?? 0),
        'repeated named arithmetic quantity',
      );
      for (const intermediate of inference.arithmetic.namedIntermediates ?? [])
        requireThat(
          original.arithmetic.namedIntermediates?.some((value) => same(value, intermediate)),
          'altered named arithmetic quantity',
        );
      for (const intermediate of original.arithmetic.namedIntermediates ?? [])
        if (!inference.arithmetic.namedIntermediates?.some((value) => same(value, intermediate)))
          gap('arithmetic', 'Missing named arithmetic quantity', node.id, inference.owner);
      if (unsupported.includes(inference.rule))
        gap('unsupported', `Unsupported displayed arithmetic for ${inference.rule}`, node.id, inference.owner);
    }
    for (const owner of node.owners) if (!inferred.has(owner)) gap('inference', 'Missing mathematical justification', node.id, owner);
  }
  const checked = immutable({
    proposal: supplied,
    nodes: supplied.nodes,
    expressions: supplied.expressions,
    gaps,
    coverage: {
      applications: frame.applications.size,
      requiredAssertions,
      checkedAssertions,
      orderedPremises: proof.applications.reduce((count, app) => count + app.premises.length, 0),
      checkedPremises,
    },
  });
  issued.add(checked);
  return checked;
}
