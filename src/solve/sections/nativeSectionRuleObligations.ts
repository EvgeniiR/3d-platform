/** Observational school obligations. This module checks structure; it never issues proof authority. */
import { plainName } from '../../math/format';
import { radAsRat, radEq, radSign, radSqrt } from '../../math/rad';
import { applicationId, factKey, hasSnapshotIdentity, stableKey } from '../claim/identity';
import { applicationCost } from '../claim/policy';
import { claimPoints, resolvePoint } from '../claim/truth';
import { vEq } from '../../math/vec3';
import { renderFingerprint, renderTopologicalOrder } from '../claim/renderGraph';
import type { Application, Claim, EvidenceRef, LineRef, ProofSnapshot, ReplayedProof, Triple } from '../claim/types';
import type { NativeSectionPublicationMeter } from './nativeSectionPublicationBudget';
import { SECTION_RULES } from './registry';
import { nativeConstructedRuleSupport } from './nativeConstructedRuleRender';
import { checkNativeSectionRuleSourceContext, type NativeSectionRuleSourceContext } from './nativeSectionRuleSource';

export const NATIVE_SECTION_RULE_PROFILE = 'native-section-active-ports-v1' as const;

export const NATIVE_SECTION_RULE_SCHEMAS = Object.freeze([
  'source.admit',
  'definition.box',
  'incidence.definition',
  'incidence.line-in-plane',
  'incidence.noncollinear-plane',
  'metric.pythagoras',
  'metric.pythagoras-leg',
  'metric.congruent-right-triangles',
  'metric.equal-segment',
  'perpendicular.plane-direction',
  'position.native-outside',
  'section.plane-definition',
  'section.native-face',
  'section.direction-contained',
  'section.parallel-membership',
  'section.parallelogram',
  'section.shape',
  'section.boundary',
  'area.right-triangle',
  'area.heron',
  'section.polygon-partition',
  'section.area-fan',
  'section.area-partition',
  'section.area-rectangle',
  'section.area-goal',
] as const);
type NativeSectionRuleSchema = (typeof NATIVE_SECTION_RULE_SCHEMAS)[number];
const NATIVE_CONSTRUCTED_SECTION_RULE_SCHEMAS = Object.freeze([
  ...NATIVE_SECTION_RULE_SCHEMAS,
  'construction.midpoint',
  'incidence.affine',
  'section.noncollinear',
  'section.direction-transfer',
  'section.thales-converse',
  'parallel.midpoint-transfer',
  'position.division-outside',
  'section.diagonal-midpoints',
  'section.parallelogram-bimedian',
  'section.division-solve',
  'area.triangle-homothety',
  'section.area-interior-fan',
  'metric.division-length',
  'metric.affine-length',
  'parallel.on-line',
  'parallel.perpendicular-transfer',
  'section.scale-length',
] as const);

export class NativeSectionPublicationError extends Error {
  constructor(
    readonly kind: 'invalid' | 'unsupported-schema' | 'incomplete',
    message: string,
    readonly rule?: string,
  ) {
    super('Native section publication: ' + message);
  }
}
const requireStructure: (condition: unknown, message: string) => asserts condition = (condition, message) => {
  if (!condition) throw new NativeSectionPublicationError('invalid', message);
};
const unsupported: (condition: unknown, message: string, rule?: string) => asserts condition = (condition, message, rule) => {
  if (!condition) throw new NativeSectionPublicationError('unsupported-schema', message, rule);
};
export const sectionEvidenceKey = (ref: EvidenceRef) => stableKey(ref);
export const sectionOutputRef = (app: Application, output: number): EvidenceRef => ({
  app: app.id,
  output,
  fact: factKey(app.outputs[output]),
});
const sameLine = (a: LineRef, b: LineRef) => stableKey([...a].sort()) === stableKey([...b].sort());

interface NativeSectionDimension {
  readonly owner: string;
  readonly source: string;
  readonly axis: Extract<Claim, { kind: 'length-sq' }>;
  readonly edge: EvidenceRef;
  readonly equality?: EvidenceRef;
}
export interface NativeSectionRuleObligations {
  readonly snapshot: ProofSnapshot;
  readonly proof: ReplayedProof;
  readonly archive: ReadonlyMap<string, Application>;
  readonly order: readonly string[];
  readonly signatures: ReadonlyMap<string, string>;
  readonly dependencies: ReadonlyMap<string, ReadonlySet<string>>;
  readonly required: readonly EvidenceRef[];
  readonly extra: readonly EvidenceRef[];
  readonly active: ReadonlyMap<string, readonly EvidenceRef[]>;
  readonly dimensions: ReadonlyMap<string, NativeSectionDimension>;
  readonly explanatory: ReadonlyMap<string, readonly EvidenceRef[]>;
  readonly sourceContext?: NativeSectionRuleSourceContext;
  readonly sourceConsequences: ReadonlyMap<string, Triple>;
  readonly orderedPremiseRoles: number;
  output(ref: EvidenceRef): Claim;
}

const OUTPUTS: Readonly<Record<NativeSectionRuleSchema, readonly Claim['kind'][]>> = {
  'source.admit': ['length-sq'],
  'definition.box': ['equal-directed-segments', 'parallel-directions', 'orthogonal-directions', 'in-plane', 'line-perp-plane', 'square'],
  'incidence.definition': ['in-plane'],
  'incidence.line-in-plane': ['line-in-plane'],
  'incidence.noncollinear-plane': ['noncollinear'],
  'metric.pythagoras': ['length-sq'],
  'metric.pythagoras-leg': ['length-sq'],
  'metric.congruent-right-triangles': ['equal-length'],
  'metric.equal-segment': ['length-sq'],
  'perpendicular.plane-direction': ['orthogonal-directions'],
  'position.native-outside': ['not-in-plane'],
  'section.plane-definition': ['in-plane'],
  'section.native-face': ['in-plane', 'convex-polygon'],
  'section.direction-contained': ['direction-in-plane'],
  'section.parallel-membership': ['in-plane', 'line-in-plane'],
  'section.parallelogram': ['convex-polygon', 'shape', 'equal-directed-segments', 'parallel-directions'],
  'section.shape': ['shape'],
  'section.boundary': ['section-boundary', 'convex-polygon'],
  'area.right-triangle': ['triangle-area-sq'],
  'area.heron': ['triangle-area-sq'],
  'section.polygon-partition': ['polygon-partition', 'convex-polygon'],
  'section.area-fan': ['polygon-area-sq'],
  'section.area-partition': ['polygon-area-sq'],
  'section.area-rectangle': ['polygon-area-sq'],
  'section.area-goal': ['section-area-sq'],
};

/** The domain is a rule/port language, not an inventory of complete proof compositions. */
export function inspectNativeSectionRules(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  meter?: NativeSectionPublicationMeter,
  extraExplanations: readonly EvidenceRef[] = [],
  sourceContext?: NativeSectionRuleSourceContext,
): NativeSectionRuleObligations {
  requireStructure(hasSnapshotIdentity(snapshot) && proof.snapshot === snapshot.id, 'foreign proof snapshot');
  unsupported(
    snapshot.figure?.kind === 'box' && snapshot.figure.mode === 'edges' && snapshot.section?.kind === 'section',
    'the first rule language requires an edge-given native box section',
  );
  unsupported(proof.context.method === 'synthetic' && !proof.context.allowBeyondSyllabus, 'outside the admitted synthetic proof context');
  const figure = snapshot.figure;
  const native = [...figure.bottom, ...figure.top];
  const constructed = sourceContext && checkNativeSectionRuleSourceContext(snapshot, proof, sourceContext);
  const available = constructed?.available ?? native;
  const original = constructed?.original ?? native;
  unsupported(
    constructed ||
      (Object.keys(snapshot.points).length === native.length &&
        native.every((id) => snapshot.points[id]?.origin === 'given' && snapshot.points[id].definition.kind === 'fixed') &&
        snapshot.section.goalCorners.length === 0),
    'constructed points need an explicit introduction language',
  );
  const names = original.map((id) => plainName(snapshot.points[id].name ?? ''));
  unsupported(
    new Set(names).size === original.length && names.every((name) => /^[A-Z][0-9]?$/.test(name)),
    'outside the admitted point notation',
  );
  unsupported(
    Object.values(snapshot.planes).every((plane) => 'triple' in plane),
    'parallel-defined planes need a separate port schema',
  );
  unsupported(
    new Set(Object.values(snapshot.planes).map((plane) => ('triple' in plane ? stableKey(plane.displayOrder ?? plane.triple) : '')))
      .size === Object.keys(snapshot.planes).length,
    'ambiguous printed plane notation',
  );
  for (const plane of Object.values(snapshot.planes)) {
    if (!('triple' in plane)) continue;
    requireStructure(
      plane.triple.every((point) => original.includes(point)) &&
        (plane.displayOrder === undefined || stableKey([...plane.displayOrder].sort()) === stableKey([...plane.triple].sort())),
      'foreign plane points or display order',
    );
  }
  requireStructure(Object.keys(proof.points).length === available.length, 'foreign replayed point inventory');
  for (const id of available) {
    const actual = resolvePoint(snapshot, id);
    requireStructure(actual && proof.points[id] && vEq(actual, proof.points[id]), 'foreign replayed native point');
  }
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  requireStructure(archive.size > 0 && archive.size === proof.applications.length, 'empty or repeated applications');
  const output = (reference: EvidenceRef): Claim => {
    const claim = archive.get(reference.app)?.outputs[reference.output];
    requireStructure(
      Number.isSafeInteger(reference.output) && reference.output >= 0 && claim && factKey(claim) === reference.fact,
      'foreign output reference',
    );
    return claim;
  };
  const required = new Map<string, EvidenceRef>([[sectionEvidenceKey(proof.root), proof.root]]);
  const dependencies = new Map<string, Set<string>>();
  for (const app of archive.values()) {
    meter?.add('applications', 1);
    meter?.add('orderedRoles', app.premises.length);
    const { id: _id, ...body } = app;
    requireStructure(app.snapshot === snapshot.id && applicationId(body) === app.id, 'changed application identity');
    unsupported(constructed || app.introduces.length === 0, 'an introduced point has no first-use schema', app.rule);
    unsupported(
      (constructed ? NATIVE_CONSTRUCTED_SECTION_RULE_SCHEMAS : NATIVE_SECTION_RULE_SCHEMAS).includes(app.rule as NativeSectionRuleSchema),
      'no school rule schema for ' + app.rule,
      app.rule,
    );
    const rule = SECTION_RULES.find((rule) => rule.id === app.rule)!;
    requireStructure(rule && app.rule === app.binding.kind && app.revision === rule.revision, 'foreign rule or revision');
    const inputs = app.premises.map(output);
    meter?.add('ruleChecks', 1);
    const checked = rule.check(snapshot, app.binding, inputs);
    requireStructure(
      checked && stableKey(checked.outputs) === stableKey(app.outputs) && stableKey(checked.introduces) === stableKey(app.introduces),
      'changed complete ' + app.rule + ' bundle or ordered premise roles',
    );
    const extension = constructed ? nativeConstructedRuleSupport(snapshot, app, inputs) : null;
    unsupported(extension?.status !== 'unsupported', extension?.status === 'unsupported' ? extension.reason : '', app.rule);
    const fullKinds = extension?.status === 'supported' ? extension.fullOutputKinds : OUTPUTS[app.rule as NativeSectionRuleSchema];
    unsupported(
      fullKinds && app.outputs.every((claim) => fullKinds.includes(claim.kind)),
      'an output variant has no school port schema',
      app.rule,
    );
    if (app.binding.kind === 'parallel.midpoint-transfer')
      requireStructure(
        archive.get(app.premises[0]?.app)?.rule === 'definition.box',
        'midpoint transfer lacks its native equality producer',
      );
    if (app.introduces.length) requireStructure(constructed && app.binding.kind === 'construction.midpoint', 'foreign introduction rule');
    for (const claim of [...inputs, ...app.outputs]) {
      if (claim.kind === 'division') unsupported(radAsRat(claim.t) !== null, 'only rational directed shares are admitted', app.rule);
      if (claim.kind === 'directed-scale' || claim.kind === 'parallel-triangles')
        unsupported(
          radAsRat(claim.scale) !== null && radSign(claim.scale) !== 0,
          'only nonzero rational directed scales are admitted',
          app.rule,
        );
    }
    if (app.binding.kind === 'source.admit' && extension?.status !== 'supported')
      unsupported(
        app.outputs.length === 1 && app.outputs[0].kind === 'length-sq' && radSign(app.outputs[0].value) > 0,
        'only positive source edge lengths are admitted',
        app.rule,
      );
    if (app.binding.kind === 'incidence.definition' && extension?.status !== 'supported')
      unsupported(app.binding.carrier.kind === 'plane', 'line-source incidence is outside the first schema', app.rule);
    if (app.binding.kind === 'section.shape')
      unsupported(app.binding.property === 'rectangle', 'this shape property has no admitted school schema', app.rule);
    if (app.binding.kind === 'section.parallelogram')
      unsupported(
        stableKey(inputs.map((claim) => claim.kind)) === stableKey(['equal-directed-segments']) ||
          stableKey(inputs.map((claim) => claim.kind)) === stableKey(['convex-polygon', 'parallel-directions', 'parallel-directions']),
        'the directed-scale parallelogram variant is outside this schema',
        app.rule,
      );
    for (const claim of [...inputs, ...app.outputs])
      requireStructure(
        claimPoints(snapshot, claim).every((point) => available.includes(point) && proof.points[point]),
        'foreign claim object',
      );
    for (const premise of app.premises) required.set(sectionEvidenceKey(premise), premise);
    dependencies.set(app.id, new Set(app.premises.map((ref) => ref.app)));
  }
  const root = output(proof.root);
  requireStructure(
    root.kind === 'section-area-sq' && root.plane === snapshot.section.plane && archive.get(proof.root.app)!.rule === 'section.area-goal',
    'foreign section area goal',
  );
  const connected = new Set<string>();
  const visit = (id: string) => {
    if (connected.has(id)) return;
    connected.add(id);
    dependencies.get(id)!.forEach(visit);
  };
  visit(proof.root.app);
  requireStructure(connected.size === archive.size, 'disconnected proof application');
  const signatures = new Map<string, string>();
  const rawOrder = renderTopologicalOrder([...archive.keys()], dependencies, (id) => id);
  requireStructure(rawOrder, 'cyclic premise graph');
  for (const id of rawOrder) {
    const app = archive.get(id)!;
    signatures.set(
      id,
      renderFingerprint(stableKey([app.rule, app.revision, app.binding, app.premises.map((ref) => [signatures.get(ref.app), ref.output])])),
    );
  }
  const order = renderTopologicalOrder([...archive.keys()], dependencies, (id) => signatures.get(id)!)!;
  const cost = proof.applications.reduce(
    (sum, app) =>
      sum +
      applicationCost(
        SECTION_RULES.find((rule) => rule.id === app.rule)!,
        app,
        proof.context,
      ),
    0,
  );
  requireStructure(cost === proof.cost, 'foreign mathematical cost');

  const extra = new Map<string, EvidenceRef>();
  const dimensions = new Map<string, NativeSectionDimension>();
  const explanatory = new Map<string, EvidenceRef[]>();
  const sourceConsequences = new Map<string, Triple>();
  const axes: readonly LineRef[] = [
    [figure.bottom[0], figure.bottom[1]],
    [figure.bottom[0], figure.bottom[3]],
    [figure.bottom[0], figure.top[0]],
  ];
  for (const app of archive.values()) {
    if (app.rule !== 'source.admit' || app.outputs[0]?.kind !== 'length-sq') continue;
    const length = app.outputs[0];
    requireStructure(length.kind === 'length-sq', 'source edge kind');
    const matches = axes.flatMap<{ source: string; axis: Extract<Claim, { kind: 'length-sq' }>; equality?: EvidenceRef }>((axis) => {
      const source = Object.entries(snapshot.sources).find(
        ([, source]) => source.claim.kind === 'length-sq' && sameLine(source.claim.segment, axis),
      );
      if (!source || source[1].claim.kind !== 'length-sq' || !radEq(source[1].claim.value, length.value)) return [];
      if (sameLine(axis, length.segment)) return [{ source: source[0], axis: source[1].claim }];
      const equalities = proof.applications.flatMap((owner) =>
        owner.rule === 'definition.box'
          ? owner.outputs.flatMap((claim, slot) =>
              claim.kind === 'equal-directed-segments' &&
              ((sameLine(claim.first, axis) && sameLine(claim.second, length.segment)) ||
                (sameLine(claim.second, axis) && sameLine(claim.first, length.segment)))
                ? [sectionOutputRef(owner, slot)]
                : [],
            )
          : [],
      );
      return equalities.map((equality) => ({
        source: source[0],
        axis: source[1].claim as Extract<Claim, { kind: 'length-sq' }>,
        equality,
      }));
    });
    unsupported(matches.length > 0, 'a non-axis admitted edge needs its retained box equality to an original dimension', app.rule);
    const selected = matches[0];
    dimensions.set(app.id, { owner: app.id, edge: sectionOutputRef(app, 0), ...selected });
    if ('equality' in selected && selected.equality) {
      if (!required.has(sectionEvidenceKey(selected.equality))) extra.set(sectionEvidenceKey(selected.equality), selected.equality);
      // A source transfer is a displayed definition dependency, not new paid mathematical work.
      dependencies.get(app.id)!.add(selected.equality.app);
    }
  }
  for (const app of archive.values()) {
    if (app.binding.kind !== 'section.parallelogram' || output(app.premises[0]).kind !== 'equal-directed-segments') continue;
    const cycle = app.binding.cycle;
    const witness = order
      .flatMap((id) => {
        const producer = archive.get(id)!;
        return producer.outputs.flatMap((claim, slot) =>
          claim.kind === 'noncollinear' && new Set(claim.triangle).size === 3 && claim.triangle.every((point) => cycle.includes(point))
            ? [sectionOutputRef(producer, slot)]
            : [],
        );
      })
      .find((reference) => {
        const pending = [reference.app],
          seen = new Set<string>();
        while (pending.length) {
          const id = pending.pop()!;
          if (id === app.id) return false;
          if (seen.has(id)) continue;
          seen.add(id);
          pending.push(...dependencies.get(id)!);
        }
        return true;
      });
    if (witness) {
      explanatory.set(app.id, [witness]);
      if (!required.has(sectionEvidenceKey(witness))) extra.set(sectionEvidenceKey(witness), witness);
      dependencies.get(app.id)!.add(witness.app);
    } else {
      unsupported(
        constructed && new Set(cycle).size === 4 && cycle.every((point) => native.includes(point)),
        'an equality-arm parallelogram needs independent retained noncollinearity',
        app.rule,
      );
      sourceConsequences.set(app.id, [cycle[0], cycle[1], cycle[2]]);
    }
  }
  if (constructed)
    for (const app of archive.values())
      if (app.binding.kind === 'parallel.midpoint-transfer') {
        const b = app.binding;
        requireStructure(
          new Set([b.a, b.b, b.p, b.q]).size === 4 && [b.a, b.b, b.p, b.q].every((point) => native.includes(point)),
          'foreign native midpoint-transfer corners',
        );
        sourceConsequences.set(app.id, [b.a, b.b, b.p]);
      }
  const displayOrder = renderTopologicalOrder(order, dependencies, (id) => signatures.get(id)!);
  requireStructure(displayOrder, 'cyclic source-dimension display dependency');
  for (const reference of extraExplanations) {
    output(reference);
    if (!required.has(sectionEvidenceKey(reference))) extra.set(sectionEvidenceKey(reference), reference);
  }
  const active = new Map<string, EvidenceRef[]>();
  for (const reference of [...required.values(), ...extra.values()]) {
    const refs = active.get(reference.app) ?? [];
    refs.push(reference);
    active.set(reference.app, refs);
  }
  for (const refs of active.values()) {
    meter?.add('activeOutputs', refs.length);
    refs.sort((a, b) => a.output - b.output);
    for (const reference of refs) {
      const owner = archive.get(reference.app)!;
      const extension = constructed && nativeConstructedRuleSupport(snapshot, owner, owner.premises.map(output));
      const claim = output(reference);
      if (extension && extension.status === 'supported')
        unsupported(
          extension.activeOutputKinds.includes(claim.kind),
          'an active output variant has no constructed school port schema',
          owner.rule,
        );
      unsupported(claim.kind !== 'square', 'an active square port needs its own school schema', archive.get(reference.app)!.rule);
      if ('value' in claim && typeof claim.value === 'object' && 'terms' in claim.value)
        unsupported(
          radAsRat(claim.value) !== null && radSign(claim.value) > 0 && radSqrt(claim.value) !== null,
          'the first school scalar ports require positive rational squares',
          archive.get(reference.app)!.rule,
        );
    }
  }
  return {
    snapshot,
    proof,
    archive,
    order: displayOrder,
    signatures,
    dependencies,
    required: [...required.values()],
    extra: [...extra.values()],
    active,
    dimensions,
    explanatory,
    sourceContext: constructed?.context,
    sourceConsequences,
    orderedPremiseRoles: proof.applications.reduce((n, app) => n + app.premises.length, 0),
    output,
  };
}
