import { describe, expect, it } from 'vitest';
import type { SectionP0Catalogue, SectionP0Instance } from './sectionP0Bridge.testSupport';
import { checkSectionP0NecessaryBound, type SectionP0NecessaryBound } from './sectionP0FixedWitness.testSupport';

function fixture() {
  const instance = (id: string, hypotheses: string[], outputs: string[], free = false): SectionP0Instance => ({
    id,
    revision: 1,
    binding: id,
    hypotheses,
    outputs,
    core: free ? [] : [id],
    ports: outputs.map(() => []),
    metadata: { rule: free ? 'source.admit' : 'incidence.definition', sourceEdges: [], declarations: [] },
  });
  const catalogue = {
    name: 'captured-native-box-p0-v1',
    instances: [instance('s', [], ['given'], true), instance('a', ['given'], ['middle']), instance('b', ['middle'], ['goal'])],
    roots: ['goal'],
    weights: { a: 1, b: 1 },
    depth_limit: 3,
    occurrence_limit: 3,
    metadata: {
      status: 'compare-only-transport-no-authority',
      language: 'canonical-input-restricted',
      objective: 'captured-ground-rule-count-v1',
      sourceSnapshot: 'tiny',
      context: 'tiny',
      givenConvention: 'authenticated-box-template-edge-dimensions',
      planeDeclarationPrice: 'checked-native-face-notation-zero',
      declarations: [],
      methodQualification: 'original-context-and-external-replay-policy-only',
      rootSemantics: 'one-checked-literal-raw-root',
      optimization: 'not-performed',
    },
  } as const satisfies SectionP0Catalogue;
  const bound: SectionP0NecessaryBound = {
    lowerBound: 2,
    necessityTrace: [
      { requiredRawFact: 'goal', completeProducers: ['b'], forcedInstance: 'b', newRequiredPremises: ['middle'] },
      { requiredRawFact: 'middle', completeProducers: ['a'], forcedInstance: 'a', newRequiredPremises: ['given'] },
    ],
    disjointCuts: [
      { requiredRawFact: 'goal', producers: ['b'], resources: ['b'] },
      { requiredRawFact: 'middle', producers: ['a'], resources: ['a'] },
    ],
  };
  return { catalogue, bound, instance };
}

describe('independent necessary-producer lower certificates', () => {
  it('checks a complete depth-independent lower certificate without closure or optimization', () => {
    const { catalogue, bound } = fixture();
    expect(checkSectionP0NecessaryBound(catalogue, bound)).toMatchObject({ status: 'checked-bound', lowerBound: 2 });
    expect(checkSectionP0NecessaryBound({ ...catalogue, depth_limit: 1 }, bound)).toMatchObject({ status: 'checked-bound', lowerBound: 2 });
  });
  it('refuses omitted alternatives and any free producer in a claimed paid cut', () => {
    const { catalogue, bound, instance } = fixture();
    const alternative: SectionP0Catalogue = { ...catalogue, instances: [...catalogue.instances, instance('free', [], ['goal'], true)] };
    expect(checkSectionP0NecessaryBound(alternative, bound)).toMatchObject({ status: 'unsupported', reason: 'Incomplete producer list' });
    const freeCut: SectionP0NecessaryBound = {
      lowerBound: 1,
      necessityTrace: [],
      disjointCuts: [{ requiredRawFact: 'goal', producers: ['b', 'free'], resources: ['b'] }],
    };
    expect(checkSectionP0NecessaryBound(alternative, freeCut)).toMatchObject({
      status: 'unsupported',
      reason: 'A free producer defeats the cut',
    });
  });
  it('rejects overlap, unproved necessary facts, shared resources and inflated totals', () => {
    const { catalogue, bound } = fixture();
    expect(
      checkSectionP0NecessaryBound(catalogue, { ...bound, disjointCuts: [bound.disjointCuts[0], bound.disjointCuts[0]] }),
    ).toMatchObject({ status: 'unsupported', reason: 'Overlapping additive cuts' });
    expect(checkSectionP0NecessaryBound(catalogue, { ...bound, necessityTrace: [] })).toMatchObject({
      status: 'unsupported',
      reason: 'Cut fact is not necessary',
    });
    const shared: SectionP0Catalogue = {
      ...catalogue,
      instances: catalogue.instances.map((entry) => (entry.id === 'b' ? { ...entry, core: ['a'] } : entry)),
    };
    expect(checkSectionP0NecessaryBound(shared, bound)).toMatchObject({
      status: 'unsupported',
      reason: 'Shared or nonunit instance resource',
    });
    expect(checkSectionP0NecessaryBound(catalogue, { ...bound, lowerBound: 3 })).toMatchObject({
      status: 'unsupported',
      reason: 'Unproved lower-bound total',
    });
  });
});

it('bounds external certificate data and rejects accessors before reading their fields', () => {
  const { catalogue, bound } = fixture();
  let reads = 0;
  const accessor = {
    ...bound,
    get necessityTrace() {
      reads++;
      return bound.necessityTrace;
    },
  };
  expect(checkSectionP0NecessaryBound(catalogue, accessor)).toMatchObject({ status: 'unsupported', reason: 'Raw accessor' });
  expect(reads).toBe(0);
  expect(checkSectionP0NecessaryBound(catalogue, { ...bound, extra: 'x'.repeat(4097) } as SectionP0NecessaryBound)).toMatchObject({
    status: 'unsupported',
    reason: 'Raw transport string limit',
  });
  expect(checkSectionP0NecessaryBound(catalogue, { ...bound, extra: 0 } as SectionP0NecessaryBound)).toMatchObject({
    status: 'unsupported',
    reason: 'Unknown bound certificate field',
  });
});
