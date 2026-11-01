import { application, ref } from '../claim/core.testSupport';
import { applicationId, factKey, freezeSnapshot, immutable } from '../claim/identity';
import { replay } from '../claim/replay';
import { freezeConstructorCatalogue } from '../planning/constructorCatalogue';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { sectionGoalPolicy } from './goalPolicy';
import { applicationCost } from '../claim/policy';
import { sameLine } from './retainedTraceTeachingCore';
import { SECTION_RULES } from './registry';
import type { Application, EvidenceRef, LineRef, RuleBinding } from '../claim/types';
/** Detached observational projections only: these records never grant a replay or admission handle. */
import data from './fixtures/nativeBoxSectionObservations.json' with { type: 'json' };
import type { ProofSnapshot, ReplayedProof, RenderedProof } from '../claim/types';
import structuralData from './fixtures/nativeBoxSectionStructuralObservation.json' with { type: 'json' };
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { canonicalFaces } from '../solveInputFaces';
import { prepareSectionSource, type PreparedSectionTask } from './prepare';
import type { SectionPlanRecipe } from './types';
import type { Solution } from '../types';

export function originalSectionObservation(arm: 'graph' | 'native', locale: 'ru' | 'en') {
  const fixture = JSON.parse(JSON.stringify(data), (_key, value: unknown) => {
    if (value && typeof value === 'object' && Object.keys(value).length === 1 && '$bigint' in value) {
      const tagged = value as { readonly $bigint: unknown };
      if (typeof tagged.$bigint !== 'string' || !/^-?[0-9]+$/.test(tagged.$bigint)) throw Error('Invalid observational integer');
      return BigInt(tagged.$bigint);
    }
    return value;
  }) as unknown as {
    snapshot: ProofSnapshot;
    arms: Record<
      'graph' | 'native',
      {
        proof: ReplayedProof;
        publications: Record<
          'ru' | 'en',
          {
            solution: Pick<Solution, 'steps' | 'answerTex'>;
            rendered: Pick<RenderedProof, 'names' | 'diagnostics'>;
          }
        >;
      }
    >;
  };
  return { snapshot: fixture.snapshot, proof: fixture.arms[arm].proof, ...fixture.arms[arm].publications[locale], locale };
}

/** A tiny direct-check worksheet, not a search or a revived original certificate. */
export function originalCongruenceWorksheet() {
  const graph = originalSectionObservation('graph', 'ru');
  const native = originalSectionObservation('native', 'ru');
  const lowerMetric = native.proof.applications.find((app) => app.rule === 'metric.pythagoras')!;
  const apps = new Map<string, Application>();
  for (const app of graph.proof.applications) if (app.rule === 'definition.box' || app.rule === 'source.admit') apps.set(app.id, app);
  for (const app of native.proof.applications)
    if (app.rule === 'source.admit' && lowerMetric.premises.some((reference) => reference.app === app.id)) apps.set(app.id, app);
  const box = [...apps.values()].find((app) => app.rule === 'definition.box')!;
  apps.set(lowerMetric.id, lowerMetric);
  const source = (segment: LineRef) => {
    const found = [...apps.values()].find(
      (app) => app.rule === 'source.admit' && app.outputs[0].kind === 'length-sq' && sameLine(app.outputs[0].segment, segment),
    );
    if (!found) throw Error('Missing worksheet source');
    return ref(found);
  };
  const right = (a: string, at: string, b: string) => {
    const target = factKey({ kind: 'orthogonal-directions', first: [at, a], second: [at, b] });
    const slot = box.outputs.findIndex((claim) => factKey(claim) === target);
    if (slot < 0) throw Error('Missing worksheet right angle');
    return ref(box, slot);
  };
  const apply = (binding: RuleBinding, premises: readonly EvidenceRef[]) => {
    const rule = SECTION_RULES.find((rule) => rule.id === binding.kind)!;
    const checked = rule.check(
      graph.snapshot,
      binding,
      premises.map((reference) => apps.get(reference.app)!.outputs[reference.output]),
    );
    if (!checked) throw Error('Worksheet theorem rejected: ' + binding.kind);
    const app = application(graph.snapshot, binding, premises, checked.outputs, checked.introduces);
    apps.set(app.id, app);
    return app;
  };
  const congruence = apply({ kind: 'metric.congruent-right-triangles', first: ['B', 'A', 'C'], second: ['B1', 'A1', 'C1'] }, [
    right('A', 'B', 'C'),
    right('A1', 'B1', 'C1'),
    source(['A', 'B']),
    source(['B', 'C']),
    source(['A1', 'B1']),
    source(['B1', 'C1']),
  ]);
  const transferred = apply({ kind: 'metric.equal-segment', first: ['A', 'C'], second: ['A1', 'C1'] }, [ref(congruence), ref(lowerMetric)]);
  const rewritten = new Map<string, Application>([
    [graph.proof.applications.find((app) => app.rule === 'metric.pythagoras')!.id, transferred],
  ]);
  for (const original of graph.proof.applications) {
    if (apps.has(original.id) || rewritten.has(original.id)) continue;
    const premises = original.premises.map((reference) => {
      const producer = rewritten.get(reference.app);
      return producer ? ref(producer, reference.output) : reference;
    });
    const app = apply(original.binding, premises);
    rewritten.set(original.id, app);
  }
  const proof: ReplayedProof = {
    context: graph.proof.context,
    snapshot: graph.snapshot.id,
    root: ref(rewritten.get(graph.proof.root.app)!),
    applications: [...apps.values()],
    points: graph.proof.points,
    cost: [...apps.values()].reduce(
      (sum, app) =>
        sum +
        applicationCost(
          SECTION_RULES.find((rule) => rule.id === app.rule)!,
          app,
          graph.proof.context,
        ),
      0,
    ),
  };
  return { snapshot: graph.snapshot, proof };
}

/** A compact projection of the saved seven-plane observation; this function never replays it. */
export function structuralSectionObservation() {
  return JSON.parse(JSON.stringify(structuralData), (_key, value: unknown) => {
    if (value && typeof value === 'object' && Object.keys(value).length === 1 && '$bigint' in value) {
      const integer = (value as { $bigint: unknown }).$bigint;
      if (typeof integer !== 'string' || !/^-?[0-9]+$/.test(integer)) throw Error('Invalid observational integer');
      return BigInt(integer);
    }
    return value;
  }) as unknown as {
    snapshot: ProofSnapshot;
    proof: ReplayedProof;
    ordinaryRu: Solution;
    declaredRecipe: SectionPlanRecipe;
    parents: Readonly<Record<string, string>>;
  };
}

/**
 * A newly declared source-only test frame, not the recovered historical PreparedSectionTask. The saved snapshot and
 * proof predate the lifecycle and initial selection of an admission, so both are re-derived on the snapshot that the
 * admission of today builds: every saved application is checked again by its rule on that source.
 */
export function structuralSectionTask(): { task: PreparedSectionTask; proof: ReplayedProof } {
  const fixture = structuralSectionObservation();
  const question = fixture.snapshot.admission!.question!;
  if (question.kind !== 'section') throw Error('Missing observational section request');
  const input = canonicalFaces({
    ...assembleSolveInput({ scene: fixture.snapshot.admission!.scene, taskKind: 'section', slots: { plane: [...question.plane.refs] } }),
    method: 'synthetic',
    scale: { kind: 'plain' },
  });
  const admitted = prepareSectionSource(input, 'section');
  if (admitted.status !== 'ready') throw Error('Current test source is not admitted');
  const constructors = freezeConstructorCatalogue(admitted.base, {}, []);
  if (!constructors.ok) throw Error(constructors.reason);
  const { id: _id, ...base } = admitted.base;
  const recipe: SectionPlanRecipe = { ...fixture.declaredRecipe, question: admitted.question };
  const snapshot = freezeSnapshot({ ...base, planes: { ...recipe.planes, ...base.planes }, constructors: constructors.catalogue });
  const originals = new Map(fixture.proof.applications.map((app) => [app.id, app]));
  const rewritten = new Map<string, Application>();
  const rebuild = (id: string): Application => {
    const known = rewritten.get(id);
    if (known) return known;
    const app = originals.get(id)!;
    const supports = app.premises.map((reference) => rebuild(reference.app));
    const premises = supports.map((support, i) => ref(support, app.premises[i].output));
    const rule = SECTION_RULES.find((candidate) => candidate.id === app.rule)!;
    const checked = rule.check(
      snapshot,
      app.binding,
      supports.map((support, i) => support.outputs[app.premises[i].output]),
    );
    if (!checked) throw Error(`Current source refused the saved application of ${app.rule}`);
    const rebuilt = application(snapshot, app.binding, premises, checked.outputs, checked.introduces);
    rewritten.set(id, rebuilt);
    return rebuilt;
  };
  for (const app of fixture.proof.applications) rebuild(app.id);
  const limits = { auxiliaries: 0, goalCorners: 0 };
  const replayed = replay(
    snapshot,
    { root: ref(rewritten.get(fixture.proof.root.app)!, fixture.proof.root.output), applications: [...rewritten.values()].map((app) => app.id) },
    Object.fromEntries([...rewritten.values()].map((app) => [app.id, app])),
    SECTION_RULES,
    limits,
    SECTION_AUTHORITY,
    { context: admitted.context, goalPolicy: sectionGoalPolicy(snapshot, admitted.context) },
  );
  if (!replayed.ok) throw Error(replayed.error);
  const task: PreparedSectionTask = immutable({
    status: 'ready',
    input,
    question: admitted.question,
    context: admitted.context,
    capability: admitted.capability,
    plans: [{ recipe, snapshot, limits }],
  });
  return { task, proof: replayed.proof };
}

/** Reidentify all descendants so a negative tests a changed bundle, rather than a stale hash. */
export function reidentifySectionProof(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  change: (app: Application) => Application,
  slot: (app: Application, output: number) => number = (_app, output) => output,
): ReplayedProof {
  const originals = new Map(proof.applications.map((app) => [app.id, app]));
  const rewritten = new Map<string, Application>();
  const rewriteRef = (reference: EvidenceRef): EvidenceRef => {
    const app = visit(reference.app);
    const output = slot(originals.get(reference.app)!, reference.output);
    return { app: app.id, output, fact: factKey(app.outputs[output]) };
  };
  const visit = (id: string): Application => {
    const previous = rewritten.get(id);
    if (previous) return previous;
    const original = originals.get(id)!;
    const changed = change({ ...original, snapshot: snapshot.id, premises: original.premises.map(rewriteRef) });
    const { id: _id, ...body } = changed;
    const app = { ...body, id: applicationId(body) };
    rewritten.set(id, app);
    return app;
  };
  const root = rewriteRef(proof.root);
  proof.applications.forEach((app) => visit(app.id));
  return { ...proof, snapshot: snapshot.id, root, applications: proof.applications.map((app) => rewritten.get(app.id)!) };
}
