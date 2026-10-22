/** Finite selected-body adapter: original source authority, typed recipe and independent replay. */
import { boxCentreFrame } from '../rules/faceCentreBodies';
import { planeId } from '../claim/identity';
import { vEq } from '../../math/vec3';
import { auxiliaryId, applicationId, factKey, immutable, stableKey } from '../claim/identity';
import { proofContext } from '../claim/policy';
import { replay } from '../claim/replay';
import { resolvePoint } from '../claim/truth';
import type { Application, EvidenceRef, ProofSnapshot, RuleBinding, RuleRegistry } from '../claim/types';
import { requestedPartBody } from '../parts/authority';
import { checkedFigureSource, createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { sourceAdmit } from '../rules/pilotSources';
import { constructionMidpoint } from '../rules/pilotSquarePyramid';
import type { SolveInput } from '../types';
import { CLASSIFICATION_RULES, cubeCentreBody } from './rules';
import { renderClassification } from './templates';

export interface ClassificationTarget {
  readonly kind: 'polyhedron-kind';
  readonly body: string;
  readonly vertices: readonly string[];
}
export const CLASSIFICATION_REGISTRY: RuleRegistry = [sourceAdmit, constructionMidpoint, boxCentreFrame, ...CLASSIFICATION_RULES];
export function prepareClassification(input: SolveInput) {
  const fail = (reason: string) => ({ status: 'outside-framework' as const, reason });
  if (input.method !== 'synthetic' || input.route) return fail('method');
  if (!input.scene || input.surfaceError || Object.keys(input.unresolved ?? {}).length || Object.values(input.slots).some((p) => p.length))
    return fail('definitions');
  const scene = structuredClone(input.scene),
    figure = checkedFigureSource(scene),
    id = input.targetSlots?.body ?? input.targets?.['polyhedron-kind'];
  if (!figure || !id || id === 'figure') return fail('target');
  const body = requestedPartBody(scene, id, figure);
  if (!body || body.vertices.length !== 6) return fail('target');
  const native = figure.kind === 'box' ? [...figure.bottom, ...figure.top] : [];
  const selected = [...native, ...body.vertices],
    initial = createFigureSnapshot(scene, selected, {}, {});
  const configuration = initial && cubeCentreBody(initial, body.vertices);
  if (!initial || !configuration) return fail('configuration');
  const definition = { kind: 'midpoint' as const, a: configuration.poles[0], b: configuration.poles[1] },
    centre = auxiliaryId(definition);
  const refs = configuration.equator.slice(0, 3) as unknown as import('../claim/types').Triple,
    plane = planeId(refs);
  const snapshot = createFigureSnapshot(
    scene,
    selected,
    { [plane]: { triple: refs } },
    { [centre]: { origin: 'auxiliary', definition, preferredName: 'O' } },
  );
  if (!snapshot) return fail('definitions');
  if (
    input.allPoints &&
    (new Set(input.allPoints.map((p) => p.id)).size !== input.allPoints.length ||
      Object.entries(snapshot.points).some(
        ([id, p]) => p.origin === 'given' && !input.allPoints!.some((q) => q.id === id && vEq(q.position, resolvePoint(snapshot, id)!)),
      ))
  )
    return fail('point-mismatch');
  if (
    input.polyhedra &&
    (input.polyhedra.filter((p) => p.id === id).length !== 1 ||
      !input.polyhedra.some((p) => p.id === id && !p.error && stableKey([...p.refs].sort()) === stableKey(body.vertices)))
  )
    return fail('definitions');
  return immutable({
    status: 'ready' as const,
    snapshot,
    configuration: { ...configuration, centre, plane },
    target: { kind: 'polyhedron-kind' as const, body: id, vertices: body.vertices },
    context: proofContext({
      ...(input.curriculum ? { curriculum: input.curriculum } : {}),
      chapter: input.chapter ?? 'polyhedra',
      method: 'synthetic',
      allowBeyondSyllabus: false,
    }),
  });
}
export function classificationAuthority(target: ClassificationTarget) {
  const frozen = immutable(target);
  return {
    validate(snapshot: ProofSnapshot) {
      if (!FIGURE_AUTHORITY.validate(snapshot) || !snapshot.admission || frozen.kind !== 'polyhedron-kind') return false;
      const body = requestedPartBody(snapshot.admission.scene, frozen.body, snapshot.figure);
      return !!body && stableKey(body.vertices) === stableKey(frozen.vertices) && !!cubeCentreBody(snapshot, body.vertices);
    },
  };
}
export function solveClassification(input: SolveInput) {
  const prepared = prepareClassification(input);
  if (prepared.status !== 'ready') return prepared;
  const { snapshot, configuration: b, target, context } = prepared,
    apps: Application[] = [],
    evidence = new Map<string, EvidenceRef>();
  const sourceBindings: RuleBinding[] = Object.entries(snapshot.sources)
    .filter(
      ([, source]) =>
        (source.claim.kind === 'parallelogram-centre' || source.claim.kind === 'division') && target.vertices.includes(source.claim.point),
    )
    .map(([source]) => ({ kind: 'source.admit', source }));
  const bindings: RuleBinding[] = [
    ...sourceBindings,
    { kind: 'construction.midpoint', point: b.centre, a: b.poles[0], b: b.poles[1] },
    { kind: 'structure.box-centre-frame', ...b },
    ...CLASSIFICATION_RULES.map((rule) => ({ kind: rule.id, ...b }) as RuleBinding),
  ];
  let operations = 0;
  for (const binding of bindings) {
    const rule = CLASSIFICATION_REGISTRY.find((r) => r.id === binding.kind)!;
    const facts = apps.flatMap((a) => a.outputs).map((claim) => ({ key: factKey(claim), claim }));
    const proposal = [...rule.propose({ snapshot, facts, requestedBindings: [binding], spend: () => ++operations <= 2048 })].find(
      (p) => stableKey(p.binding) === stableKey(binding),
    );
    if (!proposal) return { status: 'invalid-input' as const, reason: 'recipe' };
    const premises = proposal.premises.map((key) => evidence.get(key)!);
    if (premises.some((p) => !p)) return { status: 'invalid-input' as const, reason: 'premises' };
    const claims = proposal.premises.map((key) => facts.find((f) => f.key === key)!.claim),
      checked = rule.check(snapshot, binding, claims);
    if (!checked) return { status: 'invalid-input' as const, reason: `rule:${binding.kind}` };
    const payload = { snapshot: snapshot.id, rule: rule.id, revision: 1 as const, binding, premises, ...checked };
    const app = immutable({ ...payload, id: applicationId(payload) });
    apps.push(app);
    app.outputs.forEach((claim, output) => evidence.set(factKey(claim), { app: app.id, output, fact: factKey(claim) }));
  }
  const last = apps.at(-1)!,
    root = { app: last.id, output: 0, fact: factKey(last.outputs[0]) },
    candidate = immutable({ root, applications: apps.map((a) => a.id) }),
    store = immutable(Object.fromEntries(apps.map((a) => [a.id, a])));
  const checked = replay(snapshot, candidate, store, CLASSIFICATION_REGISTRY, { auxiliaries: 1 }, classificationAuthority(target), {
    context,
    goalPolicy: {
      id: `classification:${stableKey(target)}`,
      accept(s, p) {
        const c = p.applications.find((a) => a.id === p.root.app)?.outputs[p.root.output];
        return (
          s.id === snapshot.id &&
          p.snapshot === snapshot.id &&
          !!c &&
          c.kind === 'polyhedron-kind' &&
          c.value === 'regular-octahedron' &&
          stableKey([...c.vertices].sort()) === stableKey(target.vertices)
        );
      },
    },
  });
  if (!checked.ok) return { status: 'invalid-input' as const, reason: checked.error };
  try {
    const rendered = renderClassification(snapshot, checked.proof, CLASSIFICATION_REGISTRY, b, target);
    return { status: 'proved' as const, snapshot, target, candidate, store, proof: checked.proof, ...rendered };
  } catch (error) {
    return { status: 'render-error' as const, reason: String(error) };
  }
}
