import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MeasureScale } from '../../math/dimension';
import { immutable } from '../claim/identity';
import { replay, searchLimits } from '../claim/replay';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { sectionGoalPolicy } from './goalPolicy';
import { SECTION_RULES } from './registry';
import { nativeBoxProgramSourceTask } from './nativeBoxProgramSource.testSupport';
import {
  createNativeBoxProgramSource,
  nativeBoxProgramSourceView,
  nativeBoxProgramSourceDescriptorView,
  materializeNativeBoxProgramOccurrenceWitness,
  nativeBoxProgramSourceStats,
  materializeNativeBoxProgramWitness,
  NATIVE_BOX_PROGRAM_PROFILE,
} from './nativeBoxProgramSource';
import { nativeProgramRawKey, type NativeProgramCatalogue, type NativeProgramWire } from './nativeProgramCatalogue';

/** Independent tiny layer oracle supplies a wire; it grants no native capability. */
function firstWire(catalogue: NativeProgramCatalogue): NativeProgramWire {
  const reached = new Map<string, { instance: string; output: number }>();
  for (let h = 1; h <= catalogue.depth_limit; h++) {
    const pending = new Map<string, { instance: string; output: number }>();
    for (const edge of catalogue.instances)
      if (edge.hypotheses.every((f) => reached.has(f)))
        edge.outputs.forEach((f, output) => {
          if (!reached.has(f) && !pending.has(f)) pending.set(f, { instance: edge.id, output });
        });
    if (!pending.size) break;
    for (const [key, value] of pending) reached.set(key, value);
  }
  const nodes: { instance: string; premises: { node: number; output: number }[] }[] = [],
    ids = new Map<string, number>();
  const build = (raw: string): { node: number; output: number } => {
    const found = reached.get(raw);
    if (!found) throw Error('Tiny declared root not reached');
    let node = ids.get(found.instance);
    if (node === undefined) {
      const edge = catalogue.instances.find((edge) => edge.id === found.instance)!;
      const premises = edge.hypotheses.map(build);
      node = nodes.length;
      nodes.push({ instance: found.instance, premises });
      ids.set(found.instance, node);
    }
    return { node, output: found.output };
  };
  const root = build(catalogue.roots[0]);
  return { nodes, root };
}
afterEach(() => vi.restoreAllMocks());
describe('fresh native box program source', () => {
  it('acquires generic current dimensions and names, then rebuilds through original replay', () => {
    for (const [dimensions, renamed] of [
      [['3', '4', '5'], false],
      [['2', '3', '7'], true],
      [['5', '5', '2'], false],
    ] as const) {
      const task = nativeBoxProgramSourceTask(dimensions, renamed);
      const acquired = createNativeBoxProgramSource({ task, profile: NATIVE_BOX_PROGRAM_PROFILE });
      expect(acquired.status, acquired.status !== 'ready' ? acquired.reason : '').toBe('ready');
      if (acquired.status !== 'ready') return;
      expect(acquired.coverage).toMatchObject({ producers: 'quiescent', rawTuples: 'complete', geometry: 'not-all-geometry' });
      const read = nativeBoxProgramSourceView(acquired.source);
      expect(read.status).toBe('ready');
      if (read.status !== 'ready') return;
      expect(read.view).not.toHaveProperty('workspace');
      const built = materializeNativeBoxProgramWitness(acquired.source, firstWire(read.view.rawCatalogue));
      expect(built.status, built.status !== 'candidate-ready' ? built.reason : '').toBe('candidate-ready');
      if (built.status !== 'candidate-ready') return;
      const checked = replay(
        read.view.snapshot,
        built.candidate,
        built.store,
        SECTION_RULES,
        searchLimits({ applications: 256, depth: 32, auxiliaries: 0 }),
        SECTION_AUTHORITY,
        { context: read.view.context, goalPolicy: sectionGoalPolicy(read.view.snapshot, read.view.context) },
      );
      expect(checked.ok, !checked.ok ? checked.error : '').toBe(true);
      expect(built.stats.checkerCalls).toBeGreaterThan(0);
    }
  });
  it('binds every supported quantity without changing the exact coefficient source or legacy archive policy', () => {
    const contexts = new Set<string>();
    const scales: MeasureScale[] = [
      { kind: 'plain' },
      ...(['mm', 'cm', 'dm', 'm'] as const).map((unit) => ({ kind: 'unit' as const, unit })),
      { kind: 'symbol', symbol: 'a' },
    ];
    let baseline: NativeProgramCatalogue | undefined;
    for (const scale of scales) {
      const task = nativeBoxProgramSourceTask(['2', '3', '7'], true, { scale }),
        made = createNativeBoxProgramSource({ task, profile: NATIVE_BOX_PROGRAM_PROFILE });
      expect(made.status, made.status !== 'ready' ? made.reason : '').toBe('ready');
      if (made.status !== 'ready') return;
      const read = nativeBoxProgramSourceView(made.source);
      expect(read.status).toBe('ready');
      if (read.status !== 'ready') return;
      expect(read.view.quantity.quantity).toEqual(scale);
      expect(read.view.quantity).toMatchObject({ lengthSquaredPower: 2, areaSquaredPower: 4, publicAreaPower: 2 });
      expect(read.view.rawCatalogue.metadata.quantity).toEqual({
        schema: 'native-program-quantity-v1',
        identity: read.view.quantity.identity,
      });
      contexts.add(read.view.rawCatalogue.metadata.context);
      if (baseline) expect(read.view.rawCatalogue.instances).toEqual(baseline.instances);
      else baseline = read.view.rawCatalogue;
      const built = materializeNativeBoxProgramWitness(made.source, firstWire(read.view.rawCatalogue));
      expect(built.status, built.status !== 'candidate-ready' ? built.reason : '').toBe('candidate-ready');
      if (built.status !== 'candidate-ready') return;
      const checked = replay(
        read.view.snapshot,
        built.candidate,
        built.store,
        SECTION_RULES,
        searchLimits({ applications: 256, depth: 32, auxiliaries: 0 }),
        SECTION_AUTHORITY,
        { context: read.view.context, goalPolicy: sectionGoalPolicy(read.view.snapshot, read.view.context) },
      );
      expect(checked.ok, !checked.ok ? checked.error : '').toBe(true);
    }
    expect(contexts.size).toBe(scales.length);
  });

  it('retains exact ordered triples on both native diagonal families', () => {
    for (const plane of [
      ['A', 'C', 'A1'],
      ['C1', 'A1', 'C'],
      ['B', 'D', 'B1'],
      ['D1', 'B1', 'D'],
    ] as const) {
      const task = nativeBoxProgramSourceTask(['2', '3', '7'], true, { plane }),
        made = createNativeBoxProgramSource({ task, profile: NATIVE_BOX_PROGRAM_PROFILE });
      expect(made.status, made.status !== 'ready' ? made.reason : '').toBe('ready');
      if (made.status !== 'ready') return;
      const read = nativeBoxProgramSourceView(made.source);
      expect(read.status).toBe('ready');
      if (read.status !== 'ready') return;
      expect(read.view.task).toBe(task);
      expect(read.view.snapshot.planes[task.question.plane]).toEqual(task.plans[0].snapshot.planes[task.question.plane]);
      const built = materializeNativeBoxProgramWitness(made.source, firstWire(read.view.rawCatalogue));
      expect(built.status, built.status !== 'candidate-ready' ? built.reason : '').toBe('candidate-ready');
    }
  });

  it('retains distinct checked producers whose full conclusion adds no new fact', () => {
    const original = nativeBoxProgramSourceTask(),
      selected = original.plans[0];
    const figure = selected.snapshot.figure;
    if (!figure || figure.kind !== 'box') throw Error('Native box fixture required');
    const binding = {
      kind: 'incidence.definition' as const,
      point: figure.bottom[0],
      carrier: { kind: 'plane' as const, plane: original.question.plane },
    };
    const recipe = {
      ...selected.recipe,
      ruleIds: [...new Set([...selected.recipe.ruleIds, 'incidence.definition' as const])],
      demands: [...selected.recipe.demands, { binding, facts: [] }],
    };
    const task = immutable({ ...original, plans: [{ ...selected, recipe }] });
    const acquired = createNativeBoxProgramSource({ task, profile: NATIVE_BOX_PROGRAM_PROFILE });
    expect(acquired.status, acquired.status !== 'ready' ? acquired.reason : '').toBe('ready');
    if (acquired.status !== 'ready') return;
    const read = nativeBoxProgramSourceView(acquired.source);
    expect(read.status).toBe('ready');
    if (read.status !== 'ready') return;
    const singleton = read.view.rawCatalogue.instances.find(
      (edge) => edge.metadata.rule === 'incidence.definition' && edge.binding === nativeProgramRawKey(binding),
    );
    const bundle = read.view.rawCatalogue.instances.find((edge) => edge.metadata.rule === 'section.plane-definition');
    expect(singleton).toBeDefined();
    expect(bundle).toBeDefined();
    expect(singleton!.outputs.some((output) => bundle!.outputs.includes(output))).toBe(true);
  });

  it('keeps completed source lifetime independent of the issuance checkpoint', () => {
    let live = true;
    const made = createNativeBoxProgramSource({
      task: nativeBoxProgramSourceTask(),
      profile: NATIVE_BOX_PROGRAM_PROFILE,
      checkpoint: () => live,
    });
    expect(made.status, made.status !== 'ready' ? made.reason : '').toBe('ready');
    if (made.status !== 'ready') return;
    live = false;
    const before = nativeBoxProgramSourceStats(made.source);
    expect(Object.isFrozen(before)).toBe(true);
    const read = nativeBoxProgramSourceView(made.source);
    expect(nativeBoxProgramSourceStats(made.source).work).toBeGreaterThan(before.work);
    expect(read.status).toBe('ready');
    expect(nativeBoxProgramSourceView(made.source, { checkpoint: () => false })).toMatchObject({
      status: 'inconclusive',
      reasonCode: 'budget',
    });
    expect(nativeBoxProgramSourceView(made.source).status).toBe('ready');
    expect(nativeBoxProgramSourceView({} as typeof made.source)).toMatchObject({ status: 'unsupported', reasonCode: 'binding-changed' });
  });
  it('exposes cached immutable descriptors with charged observation and post-callback authentication', () => {
    const made = createNativeBoxProgramSource({ task: nativeBoxProgramSourceTask(), profile: NATIVE_BOX_PROGRAM_PROFILE });
    expect(made.status).toBe('ready');
    if (made.status !== 'ready') return;
    expect(nativeBoxProgramSourceDescriptorView(made.source, { limits: { bytes: 0 } })).toMatchObject({
      status: 'inconclusive',
      reasonCode: 'budget',
    });
    const before = nativeBoxProgramSourceStats(made.source);
    let firstCallbacks = 0,
      cachedCallbacks = 0;
    const first = nativeBoxProgramSourceDescriptorView(made.source, { checkpoint: () => (++firstCallbacks, true) }),
      afterFirst = nativeBoxProgramSourceStats(made.source),
      second = nativeBoxProgramSourceDescriptorView(made.source, { checkpoint: () => (++cachedCallbacks, true) }),
      afterSecond = nativeBoxProgramSourceStats(made.source);
    expect(firstCallbacks).toBe(2);
    expect(cachedCallbacks).toBe(1);
    const cachedGuard = afterSecond.guardWork - afterFirst.guardWork;
    expect(cachedGuard).toBeGreaterThan(0);
    expect(afterFirst.guardWork - before.guardWork).toBe(2 * cachedGuard);
    expect(afterSecond.work - afterFirst.work).toBe(cachedGuard);
    expect(afterSecond.bytes).toBe(afterFirst.bytes);
    for (const work of [0, 1, cachedGuard - 1, cachedGuard]) {
      const checked = nativeBoxProgramSourceDescriptorView(made.source, { limits: { work, bytes: 0 }, checkpoint: () => true });
      expect(checked.status).toBe(work < cachedGuard ? 'inconclusive' : 'ready');
    }
    expect(first.status).toBe('ready');
    expect(second.status).toBe('ready');
    if (first.status !== 'ready' || second.status !== 'ready') return;
    expect(second.descriptors).toBe(first.descriptors);
    expect(Object.isFrozen(first.descriptors)).toBe(true);
    for (const entry of first.descriptors) {
      expect(Object.isFrozen(entry)).toBe(true);
      expect(Object.isFrozen(entry.origins)).toBe(true);
      expect(Object.isFrozen(entry.inputs)).toBe(true);
      expect(Object.isFrozen(entry.outputs)).toBe(true);
      expect(Object.isFrozen(entry.binding)).toBe(true);
    }
    const wire = firstWire(first.view.rawCatalogue),
      raw = materializeNativeBoxProgramWitness(made.source, wire),
      occurrences = materializeNativeBoxProgramOccurrenceWitness(made.source, wire);
    expect(raw.status).toBe('candidate-ready');
    expect(occurrences.status).toBe('candidate-ready');
    if (raw.status === 'candidate-ready' && occurrences.status === 'candidate-ready') expect(occurrences.witness).toEqual(raw.witness);
    expect(nativeBoxProgramSourceDescriptorView({} as typeof made.source)).toMatchObject({
      status: 'unsupported',
      reasonCode: 'binding-changed',
    });
    expect(
      nativeBoxProgramSourceDescriptorView(made.source, {
        checkpoint: () => {
          vi.spyOn(
            SECTION_RULES.find((rule) => rule.id === 'definition.box')!,
            'check',
          ).mockImplementation(() => null);
          return true;
        },
      }),
    ).toMatchObject({ status: 'unsupported', reasonCode: 'binding-changed' });
  });

  it('authenticates cached descriptors before and after a rejecting callback without retaining callback authority', () => {
    const made = createNativeBoxProgramSource({ task: nativeBoxProgramSourceTask(), profile: NATIVE_BOX_PROGRAM_PROFILE });
    expect(made.status).toBe('ready');
    if (made.status !== 'ready') return;
    expect(nativeBoxProgramSourceDescriptorView(made.source).status).toBe('ready');
    expect(nativeBoxProgramSourceDescriptorView(made.source, { checkpoint: () => false })).toMatchObject({
      status: 'inconclusive',
      reasonCode: 'budget',
    });
    expect(
      nativeBoxProgramSourceDescriptorView(made.source, {
        checkpoint: () => {
          throw Error('Rejected observation callback');
        },
      }),
    ).toMatchObject({
      status: 'unsupported',
      reason: 'Rejected observation callback',
    });
    expect(nativeBoxProgramSourceDescriptorView(made.source).status).toBe('ready');
    const original = SECTION_RULES.find((rule) => rule.id === 'definition.box')!;
    const changed = vi.spyOn(original, 'check').mockImplementation(() => null);
    let reachedCallback = false;
    expect(nativeBoxProgramSourceDescriptorView(made.source, { checkpoint: () => (reachedCallback = true) })).toMatchObject({
      status: 'unsupported',
      reasonCode: 'binding-changed',
    });
    expect(reachedCallback).toBe(false);
    changed.mockRestore();
    expect(
      nativeBoxProgramSourceDescriptorView(made.source, {
        checkpoint: () => {
          vi.spyOn(original, 'check').mockImplementation(() => null);
          return false;
        },
      }),
    ).toMatchObject({ status: 'unsupported', reasonCode: 'binding-changed' });
  });

  it('retains native drawing metadata and refuses a forged join without treating it as a theorem', () => {
    const task = nativeBoxProgramSourceTask(),
      selected = task.plans[0];
    expect(selected.recipe.traceEvents).toHaveLength(selected.recipe.cycle.length);
    const first = selected.recipe.traceEvents[0];
    for (const change of [{ target: 'foreign' }, { carrier: 'foreign' }, { edge: ['A', 'C'] as const }]) {
      const forged = immutable({
        ...task,
        plans: [
          { ...selected, recipe: { ...selected.recipe, traceEvents: [{ ...first, ...change }, ...selected.recipe.traceEvents.slice(1)] } },
        ],
      });
      expect(createNativeBoxProgramSource({ task: forged, profile: NATIVE_BOX_PROGRAM_PROFILE })).toMatchObject({
        status: 'unsupported',
        reasonCode: 'invalid-source',
      });
    }
  });

  it('distinguishes source cutoffs, unsupported quantities and original checker mutation', () => {
    const task = nativeBoxProgramSourceTask();
    expect(createNativeBoxProgramSource({ task, profile: NATIVE_BOX_PROGRAM_PROFILE, limits: { work: 0 } })).toMatchObject({
      status: 'inconclusive',
      reasonCode: 'budget',
    });
    expect(createNativeBoxProgramSource({ task, profile: NATIVE_BOX_PROGRAM_PROFILE, limits: { demands: 0 } })).toMatchObject({
      status: 'inconclusive',
      reasonCode: 'budget',
      coverage: { producers: 'open' },
    });
    expect(createNativeBoxProgramSource({ task, profile: NATIVE_BOX_PROGRAM_PROFILE, limits: { facts: 1 } })).toMatchObject({
      status: 'inconclusive',
      reasonCode: 'budget',
      coverage: { producers: 'open' },
    });
    expect(createNativeBoxProgramSource({ task, profile: NATIVE_BOX_PROGRAM_PROFILE, limits: { cases: 0 } })).toMatchObject({
      status: 'inconclusive',
      reasonCode: 'budget',
      coverage: { rawTuples: 'open' },
    });
    const scaled = immutable({ ...task, input: { ...task.input!, scale: { kind: 'unit', unit: 'km' } as unknown as MeasureScale } });
    expect(createNativeBoxProgramSource({ task: scaled, profile: NATIVE_BOX_PROGRAM_PROFILE })).toMatchObject({
      status: 'unsupported',
      reasonCode: 'profile-outside',
    });
    vi.spyOn(
      SECTION_RULES.find((rule) => rule.id === 'definition.box')!,
      'check',
    ).mockImplementation(() => null);
    expect(createNativeBoxProgramSource({ task, profile: NATIVE_BOX_PROGRAM_PROFILE })).toMatchObject({
      status: 'unsupported',
      reasonCode: 'binding-changed',
    });
  });
});
