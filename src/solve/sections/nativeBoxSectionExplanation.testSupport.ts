import { application, ref } from '../claim/core.testSupport';
import { factKey } from '../claim/identity';
import { applicationCost } from '../claim/policy';
import { sameLine } from './retainedTraceTeachingCore';
import { SECTION_RULES } from './registry';
import type { Application, EvidenceRef, LineRef, RuleBinding } from '../claim/types';
/** Detached observational projections only: these records never grant a replay or admission handle. */
import data from './fixtures/nativeBoxSectionObservations.json' with { type: 'json' };
import type { ProofSnapshot, ReplayedProof, RenderedProof } from '../claim/types';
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
