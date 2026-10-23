import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { QualifiedConcreteWitness } from '../claim/qualifiedDemandWitness';
import {
  checkJustifiedNativeSectionProgram,
  justifiedNativeSectionProgramView,
  JustifiedNativeSectionFailure,
  type CheckedJustifiedNativeSectionProgram,
  type JustifiedNativeProgramStats,
} from './justifiedNativeSectionProgram';
import { createQualifiedNativeFixedOwnerSource, type QualifiedNativeFixedOwnerSource } from './qualifiedNativeFixedOwners';
import { fixedOwnerTestBase, fixedOwnerUseRequest, fixedOwnerTestWitness } from './qualifiedNativeFixedOwners.testSupport';
import { SECTION_RULES } from './registry';

const foreignSource = {} as QualifiedNativeFixedOwnerSource;
const emptyWire: QualifiedConcreteWitness = { identity: 'untrusted', root: { occurrence: 'missing', output: 0 }, occurrences: [] };

describe('justified native request boundary', () => {
  it('refuses foreign sources and copied-looking program tokens without importing transport authority', () => {
    expect(checkJustifiedNativeSectionProgram({ source: foreignSource, witness: emptyWire })).toMatchObject({
      status: 'unsupported',
      reasonCode: 'binding-changed',
    });
    expect(() => justifiedNativeSectionProgramView({} as CheckedJustifiedNativeSectionProgram)).toThrow('Unknown justified native program');
  });

  it('transports typed observation cutoffs without trusting mutable failure status fields', () => {
    const error = new JustifiedNativeSectionFailure('inconclusive', 'budget', 'Observation stopped');
    const request = new Proxy(
      { source: foreignSource, witness: emptyWire },
      {
        ownKeys() {
          throw error;
        },
      },
    );
    expect(checkJustifiedNativeSectionProgram(request)).toMatchObject({ status: 'inconclusive', reasonCode: 'budget' });
    Object.assign(error, { status: 'checked', reasonCode: 'invented-success' });
    expect(checkJustifiedNativeSectionProgram(request)).toMatchObject({ status: 'unsupported', reasonCode: 'not-admitted' });
    expect(() => justifiedNativeSectionProgramView({} as CheckedJustifiedNativeSectionProgram)).toThrow(JustifiedNativeSectionFailure);
  });

  it('rejects wide request records before collecting per-field descriptors', () => {
    const request = {
      source: foreignSource,
      witness: emptyWire,
      ...Object.fromEntries(Array.from({ length: 1000 }, (_, index) => [`field:${index}`, 0])),
    };
    expect(checkJustifiedNativeSectionProgram(request)).toMatchObject({
      status: 'unsupported',
      reasonCode: 'not-admitted',
      reason: 'Unknown or missing justified request field',
      stats: { work: 0, bytes: 0 },
    });
  });

  it('does not execute request or budget accessors and does not coerce invalid budget values', () => {
    let reads = 0;
    const accessor = { source: foreignSource, witness: emptyWire };
    Object.defineProperty(accessor, 'checkpoint', {
      enumerable: true,
      get() {
        reads++;
        return () => true;
      },
    });
    expect(checkJustifiedNativeSectionProgram(accessor)).toMatchObject({ status: 'unsupported', reasonCode: 'not-admitted' });
    const limits = {};
    Object.defineProperty(limits, 'work', {
      enumerable: true,
      get() {
        reads++;
        return 1;
      },
    });
    expect(checkJustifiedNativeSectionProgram({ source: foreignSource, witness: emptyWire, limits })).toMatchObject({
      status: 'unsupported',
      reasonCode: 'not-admitted',
    });
    expect(reads).toBe(0);
    expect(checkJustifiedNativeSectionProgram({ source: foreignSource, witness: emptyWire, limits: { depth: NaN } })).toMatchObject({
      status: 'unsupported',
      reasonCode: 'not-admitted',
      reason: 'Invalid justified kernel limit',
    });
  });
});

function realFixture() {
  const base = fixedOwnerTestBase();
  const proposal = fixedOwnerUseRequest(base);
  const made = createQualifiedNativeFixedOwnerSource({
    base,
    ...proposal,
    constructions: proposal.constructions.map((item) => ({ ...item, performed: true })),
  });
  if (made.status !== 'ready') throw Error(made.reason);
  const object = made.view.owners[0].object;
  const used = fixedOwnerTestWitness(made.view, { useObject: object });
  const historyOnly = fixedOwnerTestWitness(made.view);
  const result = checkJustifiedNativeSectionProgram({ source: made.source, witness: used.witness });
  if (result.status !== 'checked') throw Error(`${result.reasonCode}: ${result.reason}`);
  return { ...made, object, used, historyOnly, program: result.program, stats: result.stats };
}

function cyclicRawWire(f: ReturnType<typeof realFixture>): QualifiedConcreteWitness {
  const wire = f.used.witness;
  const nodes = new Map(wire.occurrences.map((node) => [node.id, node]));
  const raw = new Map(f.view.descriptors.map((entry) => [entry.instance.id, entry.instance]));
  const fact = (port: { occurrence: string; output: number }) => raw.get(nodes.get(port.occurrence)!.instance)!.outputs[port.output].fact;
  const dependsOn = (id: string, parent: string): boolean => {
    const pending = [id],
      seen = new Set<string>();
    while (pending.length) {
      const current = pending.pop()!;
      if (current === parent) return true;
      if (seen.has(current)) continue;
      seen.add(current);
      pending.push(...nodes.get(current)!.dependencies.map((child) => child.port.occurrence));
    }
    return false;
  };
  for (const node of wire.occurrences)
    for (const [at, dependency] of node.dependencies.entries()) {
      if (dependency.kind !== 'math') continue;
      for (const later of wire.occurrences) {
        if (later.id === node.id || !dependsOn(later.id, node.id)) continue;
        const outputs = raw.get(later.instance)!.outputs;
        const output = outputs.findIndex((value) => value.fact === fact(dependency.port));
        if (output < 0) continue;
        return {
          ...wire,
          occurrences: wire.occurrences.map((value) =>
            value.id === node.id
              ? {
                  ...value,
                  dependencies: value.dependencies.map((child, index) =>
                    index === at ? { ...child, port: { occurrence: later.id, output } } : child,
                  ),
                }
              : value,
          ),
        };
      }
    }
  throw Error('The real repeated-noncollinearity fixture must expose a literal-compatible back edge');
}

describe('original native mathematics over a combined fixed-owner forest', () => {
  let f: ReturnType<typeof realFixture>;
  beforeAll(() => {
    f = realFixture();
  }, 30_000);

  it('checks real consumed midpoint use, original rules and exact work union without claiming method or publication authority', () => {
    const view = justifiedNativeSectionProgramView(f.program);
    expect(view.language).toBe('justified-math-definition-v1');
    expect(view.source).toBe(f.source);
    expect(view.sourceProfile).toBe('qualified-native-fixed-owner-v1');
    expect(view.owners.map((owner) => owner.point)).toEqual([f.object]);
    expect(view.math.applications.some((app) => app.introduces.includes(f.object))).toBe(true);
    expect(view.math.applications.some((app) => app.rule === 'section.noncollinear-transfer')).toBe(true);
    expect(view.usedResources).toEqual(f.used.analysis.total.resources);
    expect(view.height).toBe(f.used.analysis.total.depth);
    expect(view.methodQualification).toBe('not-certified-by-native-kernel');
    expect(view.publication).toBe('not-certified-by-native-kernel');
    expect(view).not.toHaveProperty('proof');
    expect(f.stats.originalChecks).toBe(view.applications.length);
    expect(Object.isFrozen(view.witness)).toBe(true);
    expect(() => justifiedNativeSectionProgramView({ ...f.program })).toThrow('Unknown justified native program');
  });

  it('retains a performed owner as history without pretending it is consumed by the mathematical goal', () => {
    const checked = checkJustifiedNativeSectionProgram({ source: f.source, witness: f.historyOnly.witness });
    if (checked.status !== 'checked') throw Error(checked.reason);
    const view = justifiedNativeSectionProgramView(checked.program);
    const resource = `invoke:${f.view.mandatoryPins[0].instance}`;
    expect(view.math.applications.some((app) => app.introduces.includes(f.object))).toBe(false);
    expect(view.applications.some((app) => app.introduces.includes(f.object))).toBe(true);
    expect(view.performed).toHaveLength(1);
    expect(f.historyOnly.analysis.finalProof.resources).not.toContain(resource);
    expect(f.historyOnly.analysis.performedPrefix.resources).toContain(resource);
    expect(view.usedResources).toEqual(f.historyOnly.analysis.total.resources);
  });

  it('refuses missing, duplicate, wrong-output and unregistered definition or explanation roles', () => {
    const wire = f.used.witness;
    const consumer = wire.occurrences.find((node) => node.dependencies.some((child) => child.kind === 'definition'))!;
    const definition = consumer.dependencies.find((child) => child.kind === 'definition')!;
    const replacements: (typeof consumer.dependencies)[] = [
      consumer.dependencies.filter((child) => child.kind !== 'definition'),
      [...consumer.dependencies, definition],
      consumer.dependencies.map((child) => (child === definition ? { ...child, port: { ...child.port, output: 1 } } : child)),
      consumer.dependencies.map((child) => (child === definition ? { ...child, object: 'foreign-object' } : child)),
      [...consumer.dependencies, { kind: 'explanation', role: 'unregistered', port: definition.port }],
    ];
    for (const dependencies of replacements) {
      const witness = { ...wire, occurrences: wire.occurrences.map((node) => (node === consumer ? { ...node, dependencies } : node)) };
      expect(checkJustifiedNativeSectionProgram({ source: f.source, witness })).toMatchObject({
        status: 'unsupported',
        reasonCode: 'not-admitted',
      });
    }
    const owner = wire.occurrences.find((node) => node.prefix === f.view.owners[0].owner)!;
    const duplicate = { ...wire, occurrences: [...wire.occurrences, { ...owner, id: 'second-owner-occurrence' }] };
    expect(checkJustifiedNativeSectionProgram({ source: f.source, witness: duplicate })).toMatchObject({
      status: 'unsupported',
      reasonCode: 'not-admitted',
    });
  });

  it('rejects literal-compatible combined cycles and changed ordered mathematical roles', () => {
    expect(checkJustifiedNativeSectionProgram({ source: f.source, witness: cyclicRawWire(f) })).toMatchObject({
      status: 'unsupported',
      reasonCode: 'not-admitted',
      reason: 'Cyclic justified occurrence graph',
    });
    const wire = f.used.witness;
    const consumer = wire.occurrences.find((node) => node.dependencies.filter((child) => child.kind === 'math').length >= 2)!;
    const dependencies = [...consumer.dependencies];
    const roles = dependencies.map((child, index) => (child.kind === 'math' ? index : -1)).filter((index) => index >= 0);
    [dependencies[roles[0]], dependencies[roles[1]]] = [dependencies[roles[1]], dependencies[roles[0]]];
    const changed = { ...wire, occurrences: wire.occurrences.map((node) => (node === consumer ? { ...node, dependencies } : node)) };
    expect(checkJustifiedNativeSectionProgram({ source: f.source, witness: changed })).toMatchObject({
      status: 'unsupported',
      reasonCode: 'not-admitted',
    });
  });

  it('reports full-depth and source/native work cutoffs as incomplete, with no negative about a paid family', () => {
    for (const options of [
      { limits: { depth: 1 } },
      { limits: { work: 0 } },
      { limits: { occurrences: 0 } },
      { sourceLimits: { work: 0 } },
    ])
      expect(checkJustifiedNativeSectionProgram({ source: f.source, witness: f.used.witness, ...options })).toMatchObject({
        status: 'inconclusive',
        reasonCode: 'budget',
      });
    expect(checkJustifiedNativeSectionProgram({ source: f.source, witness: f.used.witness, checkpoint: () => false })).toMatchObject({
      status: 'inconclusive',
      reasonCode: 'budget',
    });
  });

  it('captures the exact source, witness and options before caller callbacks and leaves the issued handle durable', () => {
    let changed = false,
      substitutedCallbackCalls = 0;
    const request = {
      source: f.source,
      witness: structuredClone(f.used.witness),
      limits: { depth: 32 },
      checkpoint: (_stats: JustifiedNativeProgramStats): boolean => true,
    };
    request.checkpoint = (stats) => {
      if (stats.originalChecks > 0 && !changed) {
        changed = true;
        request.source = foreignSource;
        request.witness = emptyWire;
        request.limits.depth = 0;
        request.checkpoint = () => {
          substitutedCallbackCalls++;
          return false;
        };
      }
      return true;
    };
    const checked = checkJustifiedNativeSectionProgram(request);
    if (checked.status !== 'checked') throw Error(checked.reason);
    expect(changed).toBe(true);
    expect(substitutedCallbackCalls).toBe(0);
    const view = justifiedNativeSectionProgramView(checked.program);
    expect(view.source).toBe(f.source);
    expect(view.witness).toEqual(f.used.witness);
    expect(() => justifiedNativeSectionProgramView(checked.program, { checkpoint: () => false })).toThrow();
    expect(justifiedNativeSectionProgramView(checked.program)).toBe(view);
  });

  it('rejects replaced original theorem callbacks on issuance and on an existing receipt read', () => {
    const rule = f.view.registry.find((item) => item.id === 'section.noncollinear-transfer')!;
    // The source retains a frozen registry copy; change the actual original callback that its frame authenticates.
    const originalRule = SECTION_RULES.find((item) => item.id === rule.id)!;
    const original = originalRule.check;
    const spy = vi.spyOn(originalRule, 'check').mockImplementation((...args) => original(...args));
    try {
      expect(checkJustifiedNativeSectionProgram({ source: f.source, witness: f.used.witness })).toMatchObject({
        status: 'unsupported',
        reasonCode: 'binding-changed',
      });
      expect(() => justifiedNativeSectionProgramView(f.program)).toThrow();
    } finally {
      spy.mockRestore();
    }
    expect(justifiedNativeSectionProgramView(f.program).source).toBe(f.source);
  });
});
