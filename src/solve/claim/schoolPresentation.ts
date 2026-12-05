import { commonCutIntroductions } from './commonCutIntroductions';
import { tetrahedronEdges } from './sectionTruth';
import { deriveExplanationProfileObligations } from './explanationProfileObligations';
/** School-owned exact scalar continuation. This checks display, never replays mathematics. */
import { radEq, radFromInt, radFromRat, radMul, radSign, radSquare, type Rad } from '../../math/rad';
import { rat } from '../../math/rational';
import { displayName } from '../../math/format';
import { applicationId, applicationShape, canonicalSurfaceTerms, factKey, hasSnapshotIdentity, immutable, stableKey } from './identity';
import { applicationCost } from './policy';
import { renderFingerprint, renderTopologicalOrder } from './renderGraph';
import type { RenderGraph } from './renderGraphTypes';
import { claimPoints, definitionParents } from './truth';
import type { Application, Claim, EvidenceRef, ProofSnapshot, ReplayedProof, RuleId, RuleRegistry } from './types';
import type {
  CheckedSchoolPresentation,
  SchoolDisplayValue,
  SchoolExplanationProfileId,
  SchoolNodeMetadata,
  SchoolPresentation,
  SchoolPresentationMode,
  SchoolPresentationNode,
  SchoolPresentationPayload,
  SchoolScalarDefinition,
  SchoolScalarRecord,
  SchoolScalarReference,
  SchoolScalarSlot,
  SchoolSourceLengthSelector,
} from './schoolPresentationTypes';

const requireThat: (condition: unknown, message: string) => asserts condition = (condition, message) => {
  if (!condition) throw new Error(`School presentation: ${message}`);
};
export const schoolScalarKey = (slot: SchoolScalarSlot): string => stableKey(slot);
export const schoolEvidenceKey = (ref: EvidenceRef): string => stableKey(ref);
const sameLine = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === 2 && b.length === 2 && [...a].sort().join('\0') === [...b].sort().join('\0');
const squared = (claim: Claim): boolean => claim.kind.endsWith('-sq');
const quantity = (claim: Claim): 'scalar' | 'positive-root' | 'surface' =>
  claim.kind === 'solid-surface-area' ? 'surface' : squared(claim) ? 'positive-root' : 'scalar';

/** These existing rules have closed formula/substitution/result phases; no extension of their hypotheses. */
const PHASE_RULES: ReadonlySet<RuleId> = new Set([
  'source.admit',
  'recognition.regular-tetrahedron',
  'area.base-altitude',
  'area.equilateral',
  'area.native-congruent-faces',
  'area.regular-fan',
  'area.triangle-polygon',
  'construction.division',
  'construction.midpoint',
  'definition.box',
  'definition.prism',
  'definition.regular-base',
  'incidence.affine',
  'incidence.definition',
  'incidence.line-in-plane',
  'metric.isosceles-altitude',
  'metric.isosceles-trapezoid-altitude',
  'metric.pythagoras',
  'metric.pythagoras-leg',
  'metric.right-triangle-altitude',
  'metric.equal-segment',
  'metric.division-length',
  'metric.affine-length',
  'metric.division-pair',
  'metric.foot-line-lengths',
  'regular.hexagon-short-chords',
  'regular.side-altitude',
  'regular.chord',
  'regular.central-angle',
  'regular.inscribed-right-angle',
  'area.right-triangle',
  'area.heron',
  'area.edge-scale',
  'area.common-angle',
  'section.area-fan',
  'volume.base-height',
  'solid.tetrahedron-volume',
  'solid.octahedron-volume',
  'perpendicular.plane-direction',
  'pyramid.height-direction',
  'pyramid.stated-height',
  'pyramid.stated-apothem',
  'regular.centre',
  'regular.radius',
  'section.area-rectangle',
  'section.native-face',
  'section.shape',
  'solid.surface-sum',
]);
function claimSlots(ref: EvidenceRef, claim: Claim): SchoolScalarSlot[] {
  if (claim.kind === 'solid-surface-area')
    return claim.terms.flatMap((_, term) => [
      { kind: 'surface-radicand', ref, term },
      { kind: 'surface-coefficient', ref, term },
    ]);
  if (claim.kind === 'angle') return [{ kind: 'claim-scalar', ref, field: 'cosSquared' }];
  if (claim.kind === 'division') return [{ kind: 'claim-scalar', ref, field: 't' }];
  if (claim.kind === 'directed-scale' || claim.kind === 'parallel-triangles') return [{ kind: 'claim-scalar', ref, field: 'scale' }];
  if ('value' in claim && typeof claim.value === 'object' && 'terms' in claim.value) return [{ kind: 'claim-scalar', ref, field: 'value' }];
  return [];
}

function proofStructure(snapshot: ProofSnapshot, proof: ReplayedProof, rules: RuleRegistry) {
  requireThat(hasSnapshotIdentity(snapshot) && proof.snapshot === snapshot.id, 'stale snapshot');
  const owners = new Map(proof.applications.map((app) => [app.id, app]));
  requireThat(owners.size > 0 && owners.size === proof.applications.length, 'missing or repeated application');
  const specs = new Map(rules.map((rule) => [rule.id, rule]));
  requireThat(specs.size === rules.length, 'duplicate rule');
  const resolve = (ref: EvidenceRef): Claim => {
    const app = owners.get(ref.app);
    requireThat(app && Number.isSafeInteger(ref.output) && ref.output >= 0, 'foreign evidence owner or index');
    const claim = app.outputs[ref.output];
    requireThat(claim && factKey(claim) === ref.fact, 'wrong evidence fact');
    return claim;
  };
  resolve(proof.root);
  const required = new Map<string, EvidenceRef>([[schoolEvidenceKey(proof.root), proof.root]]);
  const dependencies = new Map<string, Set<string>>();
  const introductions = new Map<string, string>();
  const uses = new Map<string, readonly string[]>();
  let cost = 0;
  for (const app of owners.values()) {
    const { id: appId, ...record } = app;
    requireThat(
      app.snapshot === snapshot.id && appId === applicationId(record) && app.rule === app.binding.kind && app.revision === 1,
      'stale application identity',
    );
    const spec = specs.get(app.rule);
    requireThat(spec && spec.revision === app.revision, `missing registered rule: ${app.rule}`);
    cost += applicationCost(spec, app, proof.context);
    requireThat(app.introduces.length <= 1, 'one introduction per application');
    for (const point of app.introduces) {
      requireThat(snapshot.points[point]?.origin === 'auxiliary' && !introductions.has(point), 'invalid or repeated introduction');
      introductions.set(point, app.id);
    }
    const claims = [...app.outputs];
    for (const ref of app.premises) {
      claims.push(resolve(ref));
      required.set(schoolEvidenceKey(ref), ref);
    }
    if (app.binding.kind === 'source.admit') {
      const source = snapshot.sources[app.binding.source];
      requireThat(
        source && app.premises.length === 0 && app.outputs.length === 1 && factKey(source.claim) === factKey(app.outputs[0]),
        'source origin mismatch',
      );
    }
    dependencies.set(app.id, new Set(app.premises.map((ref) => ref.app)));
    uses.set(
      app.id,
      [
        ...new Set([
          ...claims.flatMap((claim) => claimPoints(snapshot, claim)),
          ...app.introduces.flatMap((point) => definitionParents(snapshot.points[point].definition)),
        ]),
      ].sort(),
    );
  }
  requireThat(cost === proof.cost, 'replayed cost mismatch');
  const order = renderTopologicalOrder([...owners.keys()], dependencies, (id) => stableKey(applicationShape(owners.get(id)!)));
  requireThat(order, 'cyclic applications');
  const ancestry = new Map<string, Set<string>>();
  const ownerSignatures = new Map<string, string>();
  for (const id of order) {
    const app = owners.get(id)!;
    ownerSignatures.set(
      id,
      renderFingerprint(stableKey([applicationShape(app), app.premises.map((ref) => [ownerSignatures.get(ref.app), ref.output])])),
    );

    const parents = new Set(dependencies.get(id));
    for (const parent of dependencies.get(id)!) for (const ancestor of ancestry.get(parent)!) parents.add(ancestor);
    ancestry.set(id, parents);
    for (const point of uses.get(id)!) {
      requireThat(snapshot.points[point] && proof.points[point], 'missing replayed point');
      if (snapshot.points[point].origin !== 'auxiliary') continue;
      const introducer = introductions.get(point);
      requireThat(introducer && (introducer === id || parents.has(introducer)), 'introduction outside premise ancestry');
    }
  }
  requireThat(
    order.every((id) => id === proof.root.app || ancestry.get(proof.root.app)!.has(id)),
    'unretained application outside root ancestry',
  );
  const semanticOrder = renderTopologicalOrder([...owners.keys()], dependencies, (id) => ownerSignatures.get(id)!);
  requireThat(semanticOrder, 'cyclic semantic order');
  return { owners, resolve, required, dependencies, introductions, uses, order: semanticOrder, ancestry, ownerSignatures };
}

/** An edge selector must match the actual source edge, even when unrelated dimensions are equal. */
function sourceLength(
  snapshot: ProofSnapshot,
  app: Application,
  claim: Claim,
): { selector: SchoolSourceLengthSelector; value: Rad } | null {
  if (app.binding.kind !== 'source.admit' || claim.kind !== 'length-sq' || !snapshot.figure) return null;
  const source = snapshot.sources[app.binding.source];
  if (!source || source.origin.kind !== 'template') return null;
  const f = snapshot.figure,
    edge = claim.segment;
  let selected: { selector: SchoolSourceLengthSelector; value: Rad; clause: string } | undefined;
  if (f.kind === 'six-edge-tetrahedron') {
    const index = tetrahedronEdges(f.vertices).findIndex((pair) => sameLine(edge, pair));
    if (index >= 0)
      selected = {
        selector: { kind: 'tetrahedron-edge', index: index as 0 | 1 | 2 | 3 | 4 | 5 },
        value: f.edges[index],
        clause: 'stated-tetrahedron-edge',
      };
  } else if (f.kind === 'box') {
    for (const cycle of [f.bottom, f.top])
      for (let i = 0; i < 4; i++)
        if (sameLine(edge, [cycle[i], cycle[(i + 1) % 4]])) {
          const axis = i % 2 === 0 ? 0 : 1;
          selected = { selector: { kind: 'box-edge', axis }, value: f.edges[axis], clause: 'stated-box-edge' };
        }
    if (f.bottom.some((p, i) => sameLine(edge, [p, f.top[i]])))
      selected = { selector: { kind: 'box-edge', axis: 2 }, value: f.edges[2], clause: 'stated-box-edge' };
  } else if (f.kind === 'regular-prism' || f.kind === 'regular-pyramid') {
    const cycles = f.kind === 'regular-prism' ? [f.bottom, f.top] : [f.base];
    if (cycles.some((cycle) => cycle.some((p, i) => sameLine(edge, [p, cycle[(i + 1) % cycle.length]]))))
      selected = { selector: { kind: 'regular-side' }, value: f.side, clause: 'stated-side' };
    if (f.kind === 'regular-prism' && f.bottom.some((p, i) => sameLine(edge, [p, f.top[i]])))
      selected = { selector: { kind: 'prism-height' }, value: f.height, clause: 'stated-lateral-edge' };
  } else if (f.kind === 'regular-tetrahedron' && edge[0] !== edge[1] && edge.every((p) => f.vertices.includes(p))) {
    selected = { selector: { kind: 'regular-edge' }, value: f.edge, clause: 'stated-tetrahedron-edge' };
  } else if (
    f.kind === 'regular-octahedron' &&
    (f.equator.some((p, i) => sameLine(edge, [p, f.equator[(i + 1) % 4]])) ||
      f.poles.some((p) => f.equator.some((q) => sameLine(edge, [p, q]))))
  ) {
    selected = { selector: { kind: 'regular-edge' }, value: f.edge, clause: 'stated-octahedron-edge' };
  }
  if (!selected || selected.clause !== source.origin.clause) return null;
  requireThat(
    radSign(selected.value) > 0 && radEq(radSquare(selected.value), claim.value),
    'source length is not the positive root of its admitted square',
  );
  return selected;
}

function scalarValue(snapshot: ProofSnapshot, structure: ReturnType<typeof proofStructure>, slot: SchoolScalarSlot): Rad {
  const claim = structure.resolve(slot.ref);
  if (slot.kind === 'source-length') {
    const source = sourceLength(snapshot, structure.owners.get(slot.ref.app)!, claim);
    requireThat(source && stableKey(source.selector) === stableKey(slot.selector), 'foreign source selector');
    return source.value;
  }
  if (slot.kind === 'surface-radicand' || slot.kind === 'surface-coefficient') {
    requireThat(
      claim.kind === 'solid-surface-area' && Number.isSafeInteger(slot.term) && slot.term >= 0 && slot.term < claim.terms.length,
      'invalid surface term',
    );
    return slot.kind === 'surface-radicand' ? claim.terms[slot.term].radicand : radFromRat(claim.terms[slot.term].coefficient);
  }
  requireThat(slot.kind === 'claim-scalar', 'invalid scalar slot');
  requireThat(
    claimSlots(slot.ref, claim).some((candidate) => schoolScalarKey(candidate) === schoolScalarKey(slot)),
    'inapplicable scalar field',
  );
  switch (slot.field) {
    case 't':
      requireThat(claim.kind === 'division', 'division slot');
      return claim.t;
    case 'scale':
      requireThat(claim.kind === 'directed-scale' || claim.kind === 'parallel-triangles', 'scale slot');
      return claim.scale;
    case 'cosSquared':
      requireThat(claim.kind === 'angle', 'angle slot');
      return claim.value.cosSquared;
    case 'value':
      requireThat('value' in claim && typeof claim.value === 'object' && 'terms' in claim.value, 'value slot');
      return claim.value;
  }
}

/** Preserve the existing school multi-introduction bounds; scalar nodes never enter this count. */
function checkIntroductions(
  snapshot: ProofSnapshot,
  structure: ReturnType<typeof proofStructure>,
  nodes: readonly SchoolPresentationNode[],
  grouped: boolean,
): void {
  const introduced = nodes.flatMap((node) => node.introduces);
  if (!grouped) {
    requireThat(introduced.length <= 1, 'one introduction per ungrouped block');
    return;
  }
  if (introduced.length <= 1 || commonCutIntroductions(snapshot, structure.owners).contains(introduced)) return;
  requireThat(snapshot.section, 'multi-introduction grouping requires a section');
  const corners = new Set(snapshot.section.goalCorners.map((role) => role.point));
  const owners = introduced.map((point) => structure.introductions.get(point)!);
  if (introduced.every((point) => corners.has(point))) {
    requireThat(
      introduced.length <= 3 && owners.every((id, i) => i === 0 || structure.ancestry.get(id)!.has(owners[i - 1])),
      'invalid dependent corner group',
    );
  } else if (introduced.some((point) => corners.has(point))) {
    const ordinary = introduced.filter((point) => !corners.has(point));
    requireThat(
      introduced.length <= 3 &&
        ordinary.length <= 2 &&
        ordinary.every((point) => snapshot.points[point].definition.kind === 'midpoint') &&
        nodes.some((node) => owners.every((owner) => owner === node.owner || structure.ancestry.get(node.owner)!.has(owner))),
      'invalid mixed corner group',
    );
  } else
    requireThat(
      introduced.length <= 2 && introduced.every((point) => snapshot.points[point].definition.kind === 'foot-line'),
      'ordinary group requires at most two projection feet',
    );
}

const checkedGraphs = new WeakMap<CheckedSchoolPresentation, RenderGraph<SchoolPresentationNode>>();

/** Deterministic closed compiler. Mathematical authority is the caller's already replayed proof. */
export function prepareSchoolPresentation(
  snapshotInput: ProofSnapshot,
  proofInput: ReplayedProof,
  rules: RuleRegistry,
  mode: SchoolPresentationMode = 'canonical',
  expandOwners: readonly string[] = [],
  explanationProfile?: SchoolExplanationProfileId,
): CheckedSchoolPresentation {
  requireThat(mode === 'canonical' || mode === 'operands', 'unknown presentation mode');
  const snapshot = immutable(snapshotInput),
    proof = immutable(proofInput);
  const structure = proofStructure(snapshot, proof, rules);
  const explanations =
    explanationProfile !== undefined ? deriveExplanationProfileObligations(snapshot, proof, explanationProfile) : undefined;
  requireThat(!explanations || (mode === 'canonical' && !expandOwners.length), 'profile requires whole canonical applications');
  requireThat(
    new Set(expandOwners).size === expandOwners.length && expandOwners.every((owner) => structure.owners.has(owner)),
    'foreign or repeated expansion owner',
  );
  const requestedExpansion = new Set(expandOwners);
  const nodes: SchoolPresentationNode[] = [],
    metadata = new Map<string, SchoolNodeMetadata>();
  const scalars = new Map<string, SchoolScalarRecord>(),
    symbols = new Map<string, SchoolScalarDefinition>();
  const aliases = new Map<string, SchoolScalarReference>(),
    results = new Map<string, SchoolScalarReference>();
  const coverage = new Map<string, string>(),
    completion = new Map<string, string>(),
    introductions = new Map<string, string>();
  const signatures = new Map<string, string>(),
    dependencies = new Map<string, Set<string>>();
  const reserved = new Set([
    'a',
    'S',
    'V',
    'S0',
    'S_0',
    ...snapshot.reservedNames,
    ...Object.values(snapshot.points).flatMap((p) => [p.name ?? '', p.preferredName ?? '']),
  ]);
  let symbolSerial = 0;
  const symbolName = () => {
    let name: string;
    do {
      name = `q_{${++symbolSerial}}`;
    } while (reserved.has(name) || reserved.has(`q${symbolSerial}`) || reserved.has(displayName(`q${symbolSerial}`)));
    reserved.add(name);
    return name;
  };
  const record = (slot: SchoolScalarSlot): SchoolScalarRecord => {
    const key = schoolScalarKey(slot),
      known = scalars.get(key);
    if (known) return known;
    const value = scalarValue(snapshot, structure, slot);
    const result = immutable({ slot, value, valueKey: stableKey(value), termCount: value.terms.length });
    scalars.set(key, result);
    return result;
  };
  for (const owner of structure.order) {
    const app = structure.owners.get(owner)!;
    const outputRefs = [...structure.required.values()].filter((ref) => ref.app === owner).sort((a, b) => a.output - b.output);
    const inputRefs = app.premises;
    let last: string | undefined;
    let ownerNodeCount = 0;
    const refsOf = (value?: SchoolDisplayValue): readonly SchoolScalarReference[] =>
      !value ? [] : 'values' in value ? value.values : [value.value];
    const append = (
      payload: SchoolPresentationPayload,
      value?: SchoolDisplayValue,
      covers: readonly EvidenceRef[] = [],
      definition?: { slot?: SchoolScalarSlot; prefixEnd?: number; result?: EvidenceRef },
    ): SchoolScalarReference | undefined => {
      const parentIds = last ? [last] : [...structure.dependencies.get(owner)!].map((id) => completion.get(id)!);
      const inputs = refsOf(value);
      for (const ref of inputs) if (ref.kind === 'symbol') parentIds.push(ref.node);
      const deps = [...new Set(parentIds)];
      // Presentation signatures exclude snapshot IDs, allocated symbols and teacher display labels.
      const semanticPayload = (value: unknown, field = ''): unknown => {
        if (typeof value === 'string') {
          if (field === 'app') return structure.ownerSignatures.get(value);
          if (field === 'prefix' || field === 'previous') return signatures.get(value);
          return value;
        }
        if (!value || typeof value !== 'object') return value;
        if (Array.isArray(value)) return value.map((item) => semanticPayload(item));
        return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, semanticPayload(item, key)]));
      };
      const signature = renderFingerprint(
        stableKey([structure.ownerSignatures.get(owner), semanticPayload(payload), deps.map((id) => signatures.get(id))]),
      );
      const id = `school:${owner}:${ownerNodeCount++}:${signature}`;
      requireThat(!metadata.has(id), 'presentation identity collision');
      const node: SchoolPresentationNode = immutable({
        id,
        owner,
        introduces: last ? [] : app.introduces,
        payload,
        ...(explanations ? { explanation: explanations.get(owner)! } : {}),
      });
      const symbol = definition ? symbolName() : undefined;
      if (symbol) symbols.set(symbol, immutable({ node: id, owner, symbol, value: value!, ...definition }));
      for (const ref of covers) {
        const key = schoolEvidenceKey(ref);
        requireThat(!coverage.has(key), 'duplicate output coverage');
        coverage.set(key, id);
      }
      const summands = (ref: SchoolScalarReference): number => (ref.kind === 'literal' ? Math.max(1, record(ref.slot).termCount) : 1);
      const profile: SchoolNodeMetadata['profile'] =
        payload.kind === 'operation'
          ? { kind: 'template', owner, phase: payload.phase }
          : {
              kind: 'scalar',
              physicalRows: 1,
              summands: value?.kind === 'sum' ? inputs.reduce((n, ref) => n + summands(ref), 0) : Math.max(1, ...inputs.map(summands)),
            };
      if (profile.kind === 'scalar') requireThat(profile.summands <= 2, 'scalar row exceeds additive envelope');
      metadata.set(
        id,
        immutable({
          dependencies: deps,
          symbolDefinitions: symbol ? [symbol] : [],
          symbolUses: inputs.flatMap((ref) => (ref.kind === 'symbol' ? [ref.symbol] : [])),
          pointUses: structure.uses.get(owner)!,
          cueOwner: owner,
          covers,
          profile,
          ...(value ? { value } : {}),
        }),
      );
      for (const point of node.introduces) introductions.set(point, id);
      nodes.push(node);
      signatures.set(id, signature);
      dependencies.set(id, new Set(deps));
      last = id;
      return symbol ? { kind: 'symbol', node: id, symbol } : undefined;
    };
    const scalar = (slot: SchoolScalarSlot): SchoolScalarReference => {
      const key = schoolScalarKey(slot),
        known = aliases.get(key);
      if (known) return known;
      const count = record(slot).termCount;
      if (count <= 2) return { kind: 'literal', slot };
      let previous: SchoolScalarReference | undefined;
      for (let end = 2; end <= count; end++) {
        const terms: SchoolScalarReference[] = previous
          ? [previous, { kind: 'term', slot, index: end - 1 }]
          : [
              { kind: 'term', slot, index: 0 },
              { kind: 'term', slot, index: 1 },
            ];
        const prev = previous?.kind === 'symbol' ? previous.node : null;
        previous = append({ kind: 'scalar-prefix', slot, prefixEnd: end, previous: prev }, { kind: 'sum', values: terms }, [], {
          slot,
          prefixEnd: end,
        });
      }
      requireThat(previous?.kind === 'symbol', 'missing scalar prefix');
      const alias = append({ kind: 'scalar-alias', slot, prefix: previous.node }, { kind: 'scalar', value: previous }, [], {
        slot,
        prefixEnd: count,
      })!;
      aliases.set(key, alias);
      return alias;
    };
    const input = (ref: EvidenceRef): SchoolScalarReference => {
      const value = results.get(schoolEvidenceKey(ref));
      requireThat(value && completion.has(ref.app), 'operand used before complete producer');
      return value;
    };
    const allSlots = [...inputRefs, ...outputRefs].flatMap((ref) => claimSlots(ref, structure.resolve(ref)));
    const expand =
      requestedExpansion.has(owner) ||
      allSlots.some((slot) => record(slot).termCount > 2) ||
      outputRefs.some((ref) => {
        const claim = structure.resolve(ref);
        return (
          claim.kind === 'solid-surface-area' && claim.terms.reduce((sum, term) => sum + Math.max(1, term.radicand.terms.length), 0) > 2
        );
      });
    if (!expand) {
      append({ kind: 'operation', phase: 'whole' }, undefined, outputRefs);
      for (const ref of outputRefs)
        if (claimSlots(ref, structure.resolve(ref)).length)
          results.set(schoolEvidenceKey(ref), { kind: 'evidence', ref, quantity: quantity(structure.resolve(ref)) });
    } else {
      requireThat(PHASE_RULES.has(app.rule), `no closed scalar phases for ${app.rule}`);
      append({ kind: 'operation', phase: 'formula' });
      for (let i = 0; i < inputRefs.length; i++)
        if (claimSlots(inputRefs[i], structure.resolve(inputRefs[i])).length)
          append({ kind: 'substitution', premise: i }, { kind: 'scalar', value: input(inputRefs[i]) });
      for (const ref of outputRefs) {
        const claim = structure.resolve(ref),
          slots = claimSlots(ref, claim);
        if (!slots.length) continue;
        let form: Extract<SchoolPresentationPayload, { kind: 'result' }>['form'];
        let value: SchoolDisplayValue;
        const source = mode === 'operands' ? sourceLength(snapshot, app, claim) : null;
        if (source) {
          form = 'source-length';
          value = { kind: 'scalar', value: scalar({ kind: 'source-length', ref, selector: source.selector }) };
        } else if (mode === 'operands' && app.rule === 'section.area-rectangle' && claim.kind === 'polygon-area-sq') {
          const a = structure.resolve(inputRefs[1]),
            b = structure.resolve(inputRefs[2]);
          requireThat(
            a.kind === 'length-sq' &&
              b.kind === 'length-sq' &&
              radSign(a.value) > 0 &&
              radSign(b.value) > 0 &&
              radEq(radMul(a.value, b.value), claim.value),
            'rectangle operand identity',
          );
          form = 'rectangle-product';
          value = { kind: 'product', values: [input(inputRefs[1]), input(inputRefs[2])] };
        } else if (mode === 'operands' && app.binding.kind === 'area.regular-fan' && claim.kind === 'polygon-area-sq') {
          const a = structure.resolve(inputRefs[2]),
            n = app.binding.cycle.length;
          requireThat(
            a.kind === 'triangle-area-sq' && radSign(a.value) > 0 && radEq(radMul(radFromInt(n * n), a.value), claim.value),
            'regular fan operand identity',
          );
          form = 'regular-fan';
          value = { kind: 'multiple', coefficient: rat(n), value: input(inputRefs[2]) };
        } else if (
          mode === 'operands' &&
          (app.rule === 'area.native-congruent-faces' || app.rule === 'area.triangle-polygon') &&
          claim.kind === 'polygon-area-sq'
        ) {
          const a = structure.resolve(inputRefs[0]);
          requireThat(
            (a.kind === 'polygon-area-sq' || a.kind === 'triangle-area-sq') && radEq(a.value, claim.value),
            'area transfer operand identity',
          );
          form = 'area-transfer';
          value = { kind: 'scalar', value: input(inputRefs[0]) };
        } else if (mode === 'operands' && app.rule === 'solid.surface-sum' && claim.kind === 'solid-surface-area') {
          const areas = inputRefs.map((ref) => structure.resolve(ref));
          requireThat(
            areas.every((area) => area.kind === 'polygon-area-sq'),
            'surface face operand',
          );
          const canonical = canonicalSurfaceTerms(areas.map((area) => ({ coefficient: rat(1), radicand: area.value })));
          requireThat(canonical && stableKey(canonical) === stableKey(claim.terms), 'surface operand identity');
          // Group only an actual congruence transfer and its retained representative, never equal numbers.
          const representative = (ref: EvidenceRef): EvidenceRef => {
            const producer = structure.owners.get(ref.app)!;
            return producer.rule === 'area.native-congruent-faces' ? representative(producer.premises[0]) : ref;
          };
          const groups = new Map<string, { ref: EvidenceRef; indices: number[] }>();
          inputRefs.forEach((ref, index) => {
            const origin = representative(ref),
              key = schoolEvidenceKey(origin),
              group = groups.get(key);
            if (group) group.indices.push(index);
            else groups.set(key, { ref: origin, indices: [index] });
          });
          const terms: SchoolScalarReference[] = [];
          for (const group of groups.values()) {
            // The direct face reference retains every transfer's completion ancestry.
            const operand = input(inputRefs[group.indices[0]]);
            terms.push(
              append(
                { kind: 'surface-face-group', ref, premises: group.indices },
                { kind: 'multiple', coefficient: rat(group.indices.length), value: operand },
                [],
                {},
              )!,
            );
          }
          requireThat(terms.length > 0, 'empty surface face partition');
          let sum = terms[0];
          for (let end = 2; end <= terms.length; end++)
            sum = append(
              {
                kind: 'surface-prefix',
                ref,
                basis: 'faces',
                prefixEnd: end,
                previous: end === 2 ? null : sum.kind === 'symbol' ? sum.node : null,
              },
              { kind: 'sum', values: [sum, terms[end - 1]] },
              [],
              { prefixEnd: end },
            )!;
          form = 'surface-faces';
          value = { kind: 'scalar', value: sum };
        } else if (claim.kind === 'solid-surface-area') {
          requireThat(claim.terms.length > 0, 'empty surface sum');
          const terms: SchoolScalarReference[] = [];
          for (let term = 0; term < claim.terms.length; term++) {
            const item = claim.terms[term];
            requireThat(item.coefficient.n > 0n && item.coefficient.d > 0n && radSign(item.radicand) > 0, 'nonpositive surface term');
            record({ kind: 'surface-coefficient', ref, term });
            terms.push(
              append(
                { kind: 'surface-term', ref, term },
                { kind: 'weighted-root', coefficient: item.coefficient, value: scalar({ kind: 'surface-radicand', ref, term }) },
                [],
                {},
              )!,
            );
          }
          let sum = terms[0];
          for (let end = 2; end <= terms.length; end++)
            sum = append(
              {
                kind: 'surface-prefix',
                ref,
                basis: 'canonical',
                prefixEnd: end,
                previous: end === 2 ? null : sum.kind === 'symbol' ? sum.node : null,
              },
              { kind: 'sum', values: [sum, terms[end - 1]] },
              [],
              { prefixEnd: end },
            )!;
          form = 'surface-sum';
          value = { kind: 'scalar', value: sum };
        } else {
          form = squared(claim) ? 'positive-root' : 'scalar';
          if (form === 'positive-root') requireThat(radSign(record(slots[0]).value) >= 0, 'negative squared quantity');
          value = { kind: form, value: scalar(slots[0]) };
        }
        const result = append({ kind: 'result', ref, form }, value, [ref], { result: ref })!;
        results.set(schoolEvidenceKey(ref), result);
      }
      const uncovered = outputRefs.filter((ref) => !coverage.has(schoolEvidenceKey(ref)));
      if (uncovered.length || nodes.at(-1)!.payload.kind !== 'result')
        append({ kind: 'operation', phase: 'completion' }, undefined, uncovered);
    }
    requireThat(last, 'missing owner completion');
    completion.set(owner, last);
  }
  requireThat(coverage.size === structure.required.size, 'incomplete output coverage');
  const checked: CheckedSchoolPresentation = Object.freeze({
    kind: 'checked-school-presentation',
    ...(explanationProfile ? { explanationProfile } : {}),
    snapshot: snapshot.id,
    root: proof.root,
    proof,
    mode,
    expandOwners: Object.freeze([...expandOwners].sort()),
    nodes: Object.freeze(nodes),
    owners: structure.owners,
    metadata,
    scalars,
    symbols,
    aliases,
    results,
    coverage,
    completion,
    introductions,
    signatures,
    rootCompletion: completion.get(proof.root.app)!,
    cost: proof.cost,
  });
  const ancestry = new Map<string, Set<string>>();
  for (const node of nodes) {
    const parents = new Set(dependencies.get(node.id));
    for (const parent of dependencies.get(node.id)!) for (const ancestor of ancestry.get(parent)!) parents.add(ancestor);
    ancestry.set(node.id, parents);
  }
  const graphNodes = new Map(nodes.map((node) => [node.id, node]));
  checkedGraphs.set(checked, {
    applications: graphNodes,
    dependencies,
    signatures: new Map(signatures),
    order: Object.freeze(nodes.map((node) => node.id)),
    introductions: new Map(introductions),
    ancestry,
    cost: proof.cost,
    checkIntroductions: (ids, grouped) => {
      requireThat(new Set(ids).size === ids.length && ids.every((id) => graphNodes.has(id)), 'foreign or repeated presentation node');
      checkIntroductions(
        snapshot,
        structure,
        ids.map((id) => graphNodes.get(id)!),
        grouped,
      );
    },
  });
  return checked;
}

/** Exact own-key comparison also rejects unknown fields whose values happen to be undefined. */
function sameClosed(expected: unknown, supplied: unknown): boolean {
  if (expected === null || typeof expected !== 'object') return expected === supplied;
  if (supplied === null || typeof supplied !== 'object' || Array.isArray(expected) !== Array.isArray(supplied)) return false;
  const a = Object.keys(expected),
    b = Object.keys(supplied);
  return (
    a.length === b.length &&
    a.every(
      (key) =>
        Object.hasOwn(supplied, key) && sameClosed((expected as Record<string, unknown>)[key], (supplied as Record<string, unknown>)[key]),
    )
  );
}
/** Rebuild phases, full ranges, source selectors and completion; submitted metadata carries no authority. */
export function checkSchoolPresentation(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  rules: RuleRegistry,
  presentation: SchoolPresentation,
): CheckedSchoolPresentation {
  const checked = prepareSchoolPresentation(
    snapshot,
    proof,
    rules,
    presentation.mode,
    presentation.expandOwners,
    presentation.explanationProfile,
  );
  requireThat(
    sameClosed(
      {
        ...(checked.explanationProfile ? { explanationProfile: checked.explanationProfile } : {}),
        mode: checked.mode,
        expandOwners: checked.expandOwners,
        nodes: checked.nodes,
      },
      presentation,
    ),
    'invalid owner, phase, coverage, scalar definition or introduction',
  );
  return checked;
}
/** Pure C0 projection; only an actual checker result from this module is accepted. */
export function schoolPresentationGraph(checked: CheckedSchoolPresentation): RenderGraph<SchoolPresentationNode> {
  const graph = checkedGraphs.get(checked);
  requireThat(graph, 'presentation has not been checked');
  return graph;
}
