import { describe, expect, it } from 'vitest';
import { immutable } from '../claim/identity';
import type { Claim, RuleBinding } from '../claim/types';
import {
  materializeNativeProgramWire,
  createNativeProgramPayloadInterner,
  nativeProgramRawKey,
  NATIVE_PROGRAM_MATERIALIZE_LIMITS,
  type NativeProgramCatalogue,
  type NativeProgramCase,
  type NativeProgramSourceRecords,
  type NativeProgramWire,
} from './nativeProgramCatalogue';

describe('plain native program literal transport', () => {
  it('preserves literal optional presence, signed zero and ordered roles', () => {
    expect(nativeProgramRawKey({ a: undefined })).not.toBe(nativeProgramRawKey({}));
    expect(nativeProgramRawKey(-0)).not.toBe(nativeProgramRawKey(0));
    expect(nativeProgramRawKey(['A', 'B'])).not.toBe(nativeProgramRawKey(['B', 'A']));
  });
  it('opts bounded native integers into the same literal codec without weakening JSON wires', () => {
    const transport = { reserve: (_bytes: number) => {}, maxArray: 4, maxFields: 4, maxString: 32 };
    expect(() => nativeProgramRawKey(1n, () => {}, transport)).toThrow('requires encoded integers');
    const native = { ...transport, allowNativeBigInt: true as const };
    for (const integer of [0n, 1n, -1n, 1n << 64n, -(1n << 255n)]) {
      expect(nativeProgramRawKey(integer, () => {}, native)).toBe(nativeProgramRawKey(integer));
      expect(nativeProgramRawKey(integer, () => {}, native)).not.toBe(nativeProgramRawKey(String(integer)));
    }
    let reserved = 0;
    expect(() =>
      nativeProgramRawKey(1n << 1024n, () => {}, {
        ...native,
        reserve: (bytes) => {
          reserved += bytes;
          if (reserved > 100) throw Error('bounded native bytes');
        },
      }),
    ).toThrow('bounded native bytes');
    for (const boundary of [(1n << 65536n) - 1n, -((1n << 65536n) - 1n)])
      expect(nativeProgramRawKey(boundary, () => {}, native)).toBe(nativeProgramRawKey(boundary));
    expect(() => nativeProgramRawKey(1n << 65536n, () => {}, native)).toThrow('Native integer resource envelope');
    expect(() => nativeProgramRawKey(-(1n << 65536n), () => {}, native)).toThrow('Native integer resource envelope');
    try {
      nativeProgramRawKey(1n << 65536n, () => {}, native);
    } catch (error) {
      expect(error).toMatchObject({ status: 'inconclusive' });
    }
  });

  it('refuses accessors before evaluating them and charges before long transport serialization', () => {
    let reads = 0;
    const input = Object.defineProperty({}, 'x', {
      enumerable: true,
      get() {
        reads++;
        return 1;
      },
    });
    expect(() => nativeProgramRawKey(input)).toThrow('Raw accessor');
    expect(reads).toBe(0);
    expect(() => nativeProgramRawKey('x'.repeat(100), () => {}, { reserve: () => {}, maxArray: 4, maxFields: 4, maxString: 8 })).toThrow();
  });
});

/** Plain structural fixtures deliberately grant no source or theorem authority. */
function occurrenceFixture(identicalSources = false) {
  const p: Claim = { kind: 'in-plane', point: 'A', plane: 'P' },
    q: Claim = { kind: 'in-plane', point: 'B', plane: 'P' },
    unused: Claim = { kind: 'in-plane', point: 'C', plane: 'P' },
    goal: Claim = { kind: 'in-plane', point: 'D', plane: 'P' };
  const entry = (
    id: string,
    binding: RuleBinding,
    inputs: Claim[],
    outputs: Claim[],
    core: string[],
    ports: string[][],
  ): NativeProgramCase => ({
    edge: 0,
    origins: [0],
    binding,
    inputs,
    outputs,
    instance: {
      id,
      revision: 1,
      binding: nativeProgramRawKey(binding),
      hypotheses: inputs.map((value) => nativeProgramRawKey(value)),
      outputs: outputs.map((value) => nativeProgramRawKey(value)),
      core,
      ports,
      metadata: { rule: binding.kind, sourceEdges: [0], declarations: [] },
    },
  });
  const a = entry('a', { kind: 'source.admit', source: 'a' }, [], [p], [], [[]]),
    b = entry('b', { kind: 'source.admit', source: 'b' }, [], [p], [], [[]]),
    step = entry(
      'step',
      { kind: 'incidence.definition', point: 'B', carrier: { kind: 'plane', plane: 'P' } },
      [p],
      [q, unused],
      ['step-core'],
      [['used-port'], ['unused-port']],
    ),
    end = entry('end', { kind: 'incidence.line-in-plane', line: ['A', 'B'], plane: 'P' }, [q, q], [goal], ['end-core'], [[]]);
  const cases = [a, b, step, end],
    frame = { source: { snapshot: { id: 'plain-fixture' } } as NativeProgramSourceRecords, cases },
    catalogue: NativeProgramCatalogue = {
      name: 'captured-native-box-p0-v1',
      instances: cases.map((item) => item.instance),
      roots: [nativeProgramRawKey(goal)],
      weights: { 'step-core': 1, 'end-core': 1, 'used-port': 1, 'unused-port': 1 },
      depth_limit: 3,
      occurrence_limit: 5,
      metadata: {
        status: 'compare-only-transport-no-authority',
        language: 'canonical-input-restricted',
        objective: 'captured-ground-rule-count-v1',
        sourceSnapshot: 'plain-fixture',
        context: 'plain-fixture',
        givenConvention: 'authenticated-box-template-edge-dimensions',
        planeDeclarationPrice: 'checked-native-face-notation-zero',
        declarations: [],
        methodQualification: 'original-context-and-external-replay-policy-only',
        rootSemantics: 'one-checked-literal-raw-root',
        optimization: 'not-performed',
      },
    },
    wire: NativeProgramWire = {
      nodes: [
        { instance: 'a', premises: [], activeOutputs: [0] },
        { instance: identicalSources ? 'a' : 'b', premises: [], activeOutputs: [0] },
        { instance: 'step', premises: [{ node: 0, output: 0 }], activeOutputs: [0] },
        { instance: 'step', premises: [{ node: 1, output: 0 }], activeOutputs: [0] },
        {
          instance: 'end',
          premises: [
            { node: 2, output: 0 },
            { node: 3, output: 0 },
          ],
          activeOutputs: [0],
        },
      ],
      root: { node: 4, output: 0 },
    };
  const build = (candidate = wire, domain = catalogue) =>
    materializeNativeProgramWire(frame, domain, candidate, NATIVE_PROGRAM_MATERIALIZE_LIMITS, () => {}, 'qualified-occurrences-v1');
  return { frame, catalogue, wire, build };
}

describe('shared untrusted native payload interner', () => {
  it('retains full introductions and detached immutable payloads without granting proof authority', () => {
    const builder = createNativeProgramPayloadInterner(() => {}),
      payload = {
        snapshot: 'plain-fixture',
        rule: 'construction.midpoint' as const,
        revision: 1 as const,
        binding: { kind: 'construction.midpoint' as const, point: 'M', a: 'A', b: 'B' },
        premises: [],
        outputs: [{ kind: 'in-plane' as const, point: 'M', plane: 'P' }],
        introduces: ['M'],
      };
    expect(() => builder.intern(payload)).toThrow('Owned immutable native payload required');
    const first = builder.intern(immutable(payload)),
      same = builder.intern(immutable({ ...payload, introduces: ['M'] }));
    expect(same.reused).toBe(true);
    expect(same.application).toBe(first.application);
    const retained = builder.applications();
    expect(Object.isFrozen(retained)).toBe(true);
    expect(builder.applications()).toBe(retained);
    payload.introduces.push('foreign');
    payload.binding.point = 'foreign';
    expect(first.application.introduces).toEqual(['M']);
    expect(first.application.binding).toMatchObject({ point: 'M' });
    expect(Object.isFrozen(first.application.introduces)).toBe(true);
    expect(first.application).not.toHaveProperty('proof');
  });
});

describe('explicit native occurrence payloads', () => {
  it('keeps distinct premise witnesses and prices the raw core and actual active ports once', () => {
    const { frame, catalogue, wire, build } = occurrenceFixture();
    expect(() => materializeNativeProgramWire(frame, catalogue, wire, NATIVE_PROGRAM_MATERIALIZE_LIMITS, () => {})).toThrow(
      'Duplicate or invalid P0 instance',
    );
    const result = build();
    expect(result.candidate.applications).toHaveLength(5);
    expect(result.height).toBe(3);
    expect(result.ruleCount).toBe(3);
    const steps = Object.values(result.store).filter((app) => app.rule === 'incidence.definition');
    expect(steps).toHaveLength(2);
    expect(steps[0].premises[0].app).not.toBe(steps[1].premises[0].app);
    expect(steps.every((app) => app.outputs.length === 2)).toBe(true);
  });
  it('interns identical native payloads only after retaining every occurrence role and active slot', () => {
    const { wire, build } = occurrenceFixture(true);
    const result = build();
    expect(result.candidate.applications).toHaveLength(3);
    expect(new Set(result.candidate.applications).size).toBe(3);
    expect(result.height).toBe(3);
    expect(result.ruleCount).toBe(3);
    expect(() => build({ ...wire, nodes: wire.nodes.map((row, index) => (index === 3 ? { ...row, activeOutputs: [] } : row)) })).toThrow(
      'Changed active output slots',
    );
    expect(() =>
      build({
        ...wire,
        nodes: wire.nodes.map((row, index) =>
          index === 4
            ? {
                ...row,
                premises: [
                  { node: 2, output: 0 },
                  { node: 2, output: 0 },
                ],
              }
            : row,
        ),
      }),
    ).toThrow('Unreachable P0 application');
  });
  it('unions different active ports of identical interned payload occurrences', () => {
    const { frame, catalogue, wire } = occurrenceFixture(true),
      step = frame.cases[2],
      end = frame.cases[3],
      changedEnd = { ...end, inputs: [...step.outputs], instance: { ...end.instance, hypotheses: [...step.instance.outputs] } },
      cases = [...frame.cases.slice(0, 3), changedEnd],
      changedWire = {
        ...wire,
        nodes: wire.nodes.map((row, index) =>
          index === 3
            ? { ...row, activeOutputs: [1] }
            : index === 4
              ? {
                  ...row,
                  premises: [
                    { node: 2, output: 0 },
                    { node: 3, output: 1 },
                  ],
                }
              : row,
        ),
      };
    const result = materializeNativeProgramWire(
      { ...frame, cases },
      { ...catalogue, instances: cases.map((entry) => entry.instance) },
      changedWire,
      NATIVE_PROGRAM_MATERIALIZE_LIMITS,
      () => {},
      'qualified-occurrences-v1',
    );
    expect(result.candidate.applications).toHaveLength(3);
    expect(result.height).toBe(3);
    expect(result.ruleCount).toBe(4);
    const root = result.store[result.candidate.root.app];
    expect(root.premises[0].app).toBe(root.premises[1].app);
    expect(root.premises.map((ref) => ref.output)).toEqual([0, 1]);
  });

  it('retains the exact e-d-e occurrence chain and its actual height', () => {
    const { frame, catalogue } = occurrenceFixture(),
      source = frame.cases[0],
      originalE = frame.cases[2],
      originalD = frame.cases[3],
      e = { ...originalE, instance: { ...originalE.instance, ports: [[], []] } },
      d = {
        ...originalD,
        inputs: [e.outputs[0]],
        outputs: [...source.outputs],
        instance: { ...originalD.instance, hypotheses: [e.instance.outputs[0]], outputs: [...source.instance.outputs] },
      },
      cases = [source, e, d],
      domain = {
        ...catalogue,
        instances: cases.map((entry) => entry.instance),
        roots: [e.instance.outputs[0]],
        depth_limit: 4,
        weights: { 'step-core': 1, 'end-core': 1 },
      },
      wire: NativeProgramWire = {
        nodes: [
          { instance: source.instance.id, premises: [], activeOutputs: [0] },
          { instance: e.instance.id, premises: [{ node: 0, output: 0 }], activeOutputs: [0] },
          { instance: d.instance.id, premises: [{ node: 1, output: 0 }], activeOutputs: [0] },
          { instance: e.instance.id, premises: [{ node: 2, output: 0 }], activeOutputs: [0] },
        ],
        root: { node: 3, output: 0 },
      };
    const build = (depth: number) =>
      materializeNativeProgramWire(
        { ...frame, cases },
        { ...domain, depth_limit: depth },
        wire,
        NATIVE_PROGRAM_MATERIALIZE_LIMITS,
        () => {},
        'qualified-occurrences-v1',
      );
    const result = build(4);
    expect(result.height).toBe(4);
    expect(result.ruleCount).toBe(2);
    expect(result.candidate.applications).toHaveLength(4);
    const repeated = Object.values(result.store).filter((app) => app.rule === e.instance.metadata.rule);
    expect(repeated).toHaveLength(2);
    expect(repeated[0].id).not.toBe(repeated[1].id);
    expect(repeated[0].premises[0].app).not.toBe(repeated[1].premises[0].app);
    expect(() => build(3)).toThrow('exceeds declared depth');
    expect(() => materializeNativeProgramWire({ ...frame, cases }, domain, wire, NATIVE_PROGRAM_MATERIALIZE_LIMITS, () => {})).toThrow(
      'Duplicate or invalid P0 instance',
    );
  });

  it('preserves depth, ordered raw roles and full-payload collision checks in occurrence mode', () => {
    const { frame, catalogue, wire, build } = occurrenceFixture();
    expect(() => build(wire, { ...catalogue, depth_limit: 2 })).toThrow('exceeds declared depth');
    expect(() =>
      build({
        ...wire,
        nodes: wire.nodes.map((row, index) =>
          index === 4
            ? {
                ...row,
                premises: [
                  { node: 0, output: 0 },
                  { node: 3, output: 0 },
                ],
              }
            : row,
        ),
      }),
    ).toThrow('Substituted raw premise');
    const collision = { ...frame.cases[1], binding: { ...frame.cases[0].binding, extra: undefined } as unknown as RuleBinding };
    collision.instance = { ...collision.instance, binding: nativeProgramRawKey(collision.binding) };
    expect(() =>
      materializeNativeProgramWire(
        { ...frame, cases: [frame.cases[0], collision, ...frame.cases.slice(2)] },
        catalogue,
        wire,
        NATIVE_PROGRAM_MATERIALIZE_LIMITS,
        () => {},
        'qualified-occurrences-v1',
      ),
    ).toThrow('Native application identity collision');
  });
});
