import { describe, expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { METRIC_RULES } from '../rules/metricRegistry';
import { SECTION_RULES } from '../sections/registry';
import { application, q, ref } from './core.testSupport';
import { factKey, freezeSnapshot, immutable } from './identity';
import { createInferenceWorkspace } from './inferenceWorkspace';
import { createExactExtractionCursor, extractInference, extractionStats, type InferenceSupportRef } from './inferenceExtraction';
import { PILOT_PROOF_CONTEXT as context } from './policy';
import {
  createReplaySession,
  replay,
  replayFragmentProgram,
  replayAcyclicProgram,
  replayAncestorProgram,
  replayOrdinaryAcyclicProgram,
} from './replay';
import type { Application, ApplicationStore, Candidate, Claim, EvidenceRef, LineRef, ProofSnapshot, RuleBinding } from './types';

const registry = [...new Map([...METRIC_RULES, ...SECTION_RULES].map((rule) => [rule.id, rule])).values()];
const division = (a: string, b: string): Claim => ({ kind: 'division', point: 'H', a, b, t: q('1/2') });
const on = (point: string, line: LineRef): Claim => ({ kind: 'on-line', point, line });
const orthogonal = (first: LineRef, second: LineRef): Claim => ({ kind: 'orthogonal-directions', first, second });
const length = (a: string, b: string, value: string): Claim => ({ kind: 'length-sq', segment: [a, b], value: q(value) });
const target = length('B', 'H', '18');
const options = {
  context,
  goalPolicy: {
    id: 'cube-authored-foot-length',
    accept: (_snapshot: ProofSnapshot, proof: { root: EvidenceRef; applications: readonly Application[] }) =>
      proof.applications.find((app) => app.id === proof.root.app)?.outputs[proof.root.output] !== undefined &&
      proof.root.fact === factKey(target),
  },
};

/** The same original rules used by ordinary school search; this fixture isolates certificate admission. */
function cubeFoot() {
  const scene = templateScene('cube', { a: '6' });
  scene.points.push({ id: 'H', name: 'H', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'C' } });
  const snapshot = createFigureSnapshot(scene, ['A', 'B', 'C', 'D', 'H'], {}, {})!;
  const applications: Application[] = [];
  const get = (claim: Claim): EvidenceRef => {
    for (const app of applications) {
      const output = app.outputs.findIndex((known) => factKey(known) === factKey(claim));
      if (output >= 0) return ref(app, output);
    }
    throw Error(`Missing checked support: ${factKey(claim)}`);
  };
  const add = (binding: RuleBinding, premises: readonly Claim[] = []) => {
    const rule = registry.find((rule) => rule.id === binding.kind)!;
    const checked = rule.check(snapshot, binding, premises);
    if (!checked) throw Error(`Original checker refused ${binding.kind}`);
    const app = application(snapshot, binding, premises.map(get), checked.outputs, checked.introduces);
    applications.push(app);
    return app;
  };
  for (const source of Object.keys(snapshot.sources)) add({ kind: 'source.admit', source });
  const square: Claim = { kind: 'square', cycle: ['A', 'B', 'C', 'D'] };
  add({ kind: 'definition.box', source: 'figure' });
  add({ kind: 'section.diagonal-midpoints', cycle: ['A', 'B', 'C', 'D'], point: 'H' }, [square, division('A', 'C')]);
  for (const line of [
    ['A', 'C'],
    ['B', 'D'],
  ] as const) {
    for (const point of line) add({ kind: 'incidence.definition', point, carrier: { kind: 'line', line } });
    add({ kind: 'incidence.affine', point: 'H', carrier: { kind: 'line', line } }, [
      division(line[0], line[1]),
      ...line.map((p) => on(p, line)),
    ]);
  }
  add({ kind: 'square.diagonal-directions', square: ['A', 'B', 'C', 'D'] }, [square]);
  const parallel: Claim = { kind: 'parallel-directions', first: ['B', 'H'], second: ['B', 'D'] };
  add(
    { kind: 'section.collinear-directions', first: ['B', 'H'], second: ['B', 'D'], carrier: ['B', 'D'] },
    ['B', 'H', 'D'].map((p) => on(p, ['B', 'D'])),
  );
  add({ kind: 'parallel.perpendicular-transfer', first: ['B', 'D'], second: ['B', 'H'], normal: ['A', 'C'] }, [
    parallel,
    orthogonal(['B', 'D'], ['A', 'C']),
  ]);
  add({ kind: 'projection.foot-line', point: 'B', line: ['A', 'C'], foot: 'H' }, [on('H', ['A', 'C']), orthogonal(['B', 'H'], ['A', 'C'])]);
  if (!applications.some((app) => app.outputs.some((claim) => factKey(claim) === factKey(length('B', 'C', '36')))))
    add({ kind: 'metric.equal-segment', first: ['A', 'D'], second: ['B', 'C'] }, [
      { kind: 'equal-directed-segments', first: ['A', 'D'], second: ['B', 'C'] },
      length('A', 'D', '36'),
    ]);
  add({ kind: 'metric.pythagoras', at: 'B', a: 'A', b: 'C' }, [
    orthogonal(['A', 'B'], ['B', 'C']),
    length('A', 'B', '36'),
    length('B', 'C', '36'),
  ]);
  const root = add({ kind: 'metric.foot-line-lengths', point: 'B', a: 'A', b: 'C', foot: 'H' }, [
    { kind: 'foot-line', point: 'B', line: ['A', 'C'], foot: 'H' },
    length('A', 'C', '72'),
    length('A', 'B', '36'),
    length('B', 'C', '36'),
  ]);
  const store = Object.fromEntries(applications.map((app) => [app.id, app]));
  const used = new Set<string>();
  function visit(id: string) {
    if (used.has(id)) return;
    used.add(id);
    store[id].premises.forEach((premise) => visit(premise.app));
  }
  visit(root.id);
  const candidate: Candidate = { root: get(target), applications: [...used] };
  return { snapshot, root, candidate, store, applications: applications.filter((app) => used.has(app.id)) };
}

function replaceRoot(fixture: ReturnType<typeof cubeFoot>, root: Application, output: number) {
  return {
    candidate: {
      root: ref(root, output),
      applications: fixture.candidate.applications.map((id) => (id === fixture.root.id ? root.id : id)),
    },
    store: { ...fixture.store, [root.id]: root },
  };
}
function rebind(snapshot: ProofSnapshot, fixture: ReturnType<typeof cubeFoot>) {
  const store: Record<string, Application> = {};
  const changed = new Map<string, Application>();
  for (const old of fixture.applications) {
    const app = application(
      snapshot,
      old.binding,
      old.premises.map((premise) => ({ ...premise, app: changed.get(premise.app)!.id })),
      old.outputs,
      old.introduces,
    );
    changed.set(old.id, app);
    store[app.id] = app;
  }
  return {
    store,
    candidate: { root: { ...fixture.candidate.root, app: changed.get(fixture.candidate.root.app)!.id }, applications: Object.keys(store) },
  };
}

describe('ordinary acyclic programs retain original checker and source authority', () => {
  it('accepts a new altitude with its repeated full division cooutput without widening the ancestor language', () => {
    const fixture = cubeFoot();
    const { snapshot, root, candidate, store, applications } = fixture;
    expect(root.outputs).toEqual([division('A', 'C'), target]);
    expect(applications.slice(0, -1).some((app) => app.outputs.some((claim) => factKey(claim) === factKey(division('A', 'C'))))).toBe(true);
    expect(applications.slice(0, -1).some((app) => app.outputs.some((claim) => factKey(claim) === factKey(target)))).toBe(false);
    expect(replay(snapshot, candidate, store, registry, {}, FIGURE_AUTHORITY, options).ok).toBe(true);
    expect(createReplaySession(snapshot, registry, {}, FIGURE_AUTHORITY, context)(candidate, store).ok).toBe(true);
    expect(
      createReplaySession(snapshot, registry, {}, FIGURE_AUTHORITY, context, true, true, 'full-cooutput-ancestor-v1')(candidate, store),
    ).toMatchObject({ ok: false, error: 'Conclusion depends on itself' });
    expect(
      replayFragmentProgram(snapshot, [candidate.root], candidate.applications, store, registry, {}, FIGURE_AUTHORITY, context).ok,
    ).toBe(true);
    expect(replayAncestorProgram(snapshot, candidate, store, registry, {}, FIGURE_AUTHORITY, options)).toMatchObject({
      ok: false,
      error: 'Conclusion depends on itself',
    });
    expect(replayAcyclicProgram(snapshot, candidate, store, registry, {}, FIGURE_AUTHORITY, options).ok).toBe(true);
    expect(replayOrdinaryAcyclicProgram(snapshot, candidate, store, registry, {}, FIGURE_AUTHORITY, options).ok).toBe(true);

    const workspace = createInferenceWorkspace(snapshot, context, registry, FIGURE_AUTHORITY);
    for (const app of applications) {
      const premises = app.premises.map((premise) => workspace.fact(premise.fact)!);
      expect(premises.every((fact) => fact !== undefined)).toBe(true);
      expect(workspace.intern(app.binding, premises)).not.toBeNull();
    }
    const fact = workspace.fact(factKey(target))!;
    const extract = (language?: 'acyclic-simple-inference-v1') =>
      [
        ...extractInference(workspace, [fact], {
          language,
          depth: 24,
          queueLimit: 1024,
          stats: extractionStats(),
          spend: () => true,
        }),
      ].filter((ref): ref is InferenceSupportRef => !!ref);
    expect(extract()).toEqual([]);
    const supports = extract('acyclic-simple-inference-v1');
    expect(supports.length).toBeGreaterThan(0);
    for (const support of supports) {
      const concrete = workspace.materialize(support);
      const checked = replayOrdinaryAcyclicProgram(snapshot, concrete.candidate, concrete.store, registry, {}, FIGURE_AUTHORITY, options);
      expect(checked.ok).toBe(true);
      expect(concrete.store[concrete.candidate.root.app].outputs).toEqual(root.outputs);
      expect(concrete.candidate.root.output).toBe(1);
    }
    // The finite exact cursor retains its narrower declared arity language.
    const originalExact = createExactExtractionCursor({ graph: workspace, roots: [{ fact }], depth: 24 });
    let originalCompletion = originalExact.completion();
    while (originalCompletion.status === 'running') originalCompletion = originalExact.advance(1000).completion;
    expect(originalCompletion).toMatchObject({ status: 'unsupported', reason: 'Invalid owned template or outside arity envelope' });

    // This structural graph isolates ancestor exclusion inside that arity envelope;
    // its prefix is not offered to replay as a new geometric source premise.
    const edges = immutable([
      { id: 0, premises: [], outputs: [0], estimate: 0 },
      { id: 1, premises: [0], outputs: [1, 2, 3, 4], estimate: 0 },
      { id: 2, premises: [1, 2, 3, 4], outputs: [0, 5], estimate: 0 },
    ]);
    const graph = { namespace: immutable({}), edges, producers: () => [] };
    const cursor = createExactExtractionCursor({ graph, roots: [{ fact: 5 }], depth: 4 });
    let completion = cursor.completion();
    while (completion.status === 'running') {
      const step = cursor.advance(1000);
      expect(step.support).toBeUndefined();
      completion = step.completion;
    }
    expect(completion.status, JSON.stringify(completion)).toBe('exhausted');
    expect(completion.stats.cycles).toBeGreaterThan(0);
  });

  it('rejects forged ordered outputs, ports, source definitions and actual application cycles', () => {
    const fixture = cubeFoot();
    const { snapshot, root } = fixture;
    const check = (candidate: Candidate, store: ApplicationStore, source = snapshot) =>
      replayOrdinaryAcyclicProgram(source, candidate, store, registry, {}, FIGURE_AUTHORITY, options);
    const swapped = replaceRoot(fixture, application(snapshot, root.binding, root.premises, [...root.outputs].reverse()), 0);
    expect(check(swapped.candidate, swapped.store)).toMatchObject({ ok: false, error: 'Rule hypotheses or outputs do not replay' });
    const reordered = replaceRoot(
      fixture,
      application(snapshot, root.binding, [root.premises[0], root.premises[2], root.premises[1], root.premises[3]], root.outputs),
      1,
    );
    expect(check(reordered.candidate, reordered.store).ok).toBe(false);
    const substituted = { ...fixture.candidate, root: { ...fixture.candidate.root, output: 0 } };
    expect(check(substituted, fixture.store)).toMatchObject({ ok: false, error: 'Substituted evidence fact' });
    const wrongGoal = { ...fixture.candidate, root: ref(root, 0) };
    expect(check(wrongGoal, fixture.store).ok).toBe(false);
    const cyclic = { ...root, premises: [ref(root, 1), ...root.premises.slice(1)] };
    expect(check(fixture.candidate, { ...fixture.store, [root.id]: cyclic })).toMatchObject({
      ok: false,
      error: 'Circular application evidence',
    });
    for (const changed of [
      freezeSnapshot({
        ...snapshot,
        points: { ...snapshot.points, H: { ...snapshot.points.H, definition: { kind: 'midpoint', a: 'A', b: 'C' } } },
      }),
      freezeSnapshot({
        ...snapshot,
        sources: { ...snapshot.sources, forged: { claim: target, origin: { kind: 'template', clause: 'forged-given' } } },
      }),
    ]) {
      const forged = rebind(changed, fixture);
      expect(check(forged.candidate, forged.store, changed)).toMatchObject({ ok: false, error: 'Unverified given authority' });
    }
  });
});
