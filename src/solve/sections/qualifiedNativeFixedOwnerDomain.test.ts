import { beforeAll, describe, expect, it } from 'vitest';
import { auxiliaryId } from '../claim/identity';
import { eraseQualifiedDemandWitness } from '../claim/qualifiedDemandWitness';
import { createQualifiedNativeFixedOwnerSource, type QualifiedNativeFixedOwnerSource } from './qualifiedNativeFixedOwners';
import { fixedOwnerTestBase, fixedOwnerUseRequest, fixedOwnerTestFirstWitness } from './qualifiedNativeFixedOwners.testSupport';
import { justifiedNativeSectionProgramView } from './justifiedNativeSectionProgram';
import {
  createQualifiedNativeFixedOwnerDomain,
  checkQualifiedNativeFixedOwnerTypedWitness,
  checkQualifiedNativeFixedOwnerWitness,
  qualifiedNativeFixedOwnerProgramView,
  type QualifiedNativeFixedOwnerDomain,
} from './qualifiedNativeFixedOwnerDomain';

let source: QualifiedNativeFixedOwnerSource, point: string;
beforeAll(() => {
  const base = fixedOwnerTestBase(),
    request = fixedOwnerUseRequest(base);
  point = auxiliaryId(request.constructions[0].definition);
  const result = createQualifiedNativeFixedOwnerSource({
    base,
    ...request,
    constructions: request.constructions.map((item) => ({ ...item, performed: true })),
  });
  if (result.status !== 'ready') throw Error(result.reason);
  source = result.source;
});
function domain(requiredUses: readonly string[] = []) {
  const result = createQualifiedNativeFixedOwnerDomain({ source, qualification: 'area-rectangle', requiredUses });
  if (result.status !== 'ready') throw Error(result.reason);
  return result;
}
function checked(input: ReturnType<typeof domain>) {
  const witness = fixedOwnerTestFirstWitness(input.view.compilation.grammar);
  if (!witness) throw Error('Original fixed-owner method witness unavailable');
  const result = checkQualifiedNativeFixedOwnerTypedWitness({ domain: input.domain, witness });
  if (result.status !== 'checked') throw Error(result.reason);
  return { ...result, view: qualifiedNativeFixedOwnerProgramView(result.program) };
}

describe('source-bound fixed-owner method and actual-use qualification', () => {
  it('checks actual consumed midpoint use through the original combined native kernel', () => {
    const result = checked(domain([point])),
      native = justifiedNativeSectionProgramView(result.view.program);
    expect(result.view.domain.requiredUses).toEqual([point]);
    expect(native.owners).toHaveLength(1);
    expect(native.math.applications.some((app) => app.introduces.includes(point))).toBe(true);
    expect(native.usedResources).toEqual(result.analysis.total.resources);
    expect(native.height).toBe(result.analysis.total.depth);
    expect(result.analysis.performedPrefix.cost).toBe(1);
    expect(result.view.domain).toMatchObject({
      compiledMetric: 'shared-unit-work-v1',
      rawMetric: 'captured-ground-rule-count-v1',
      objectiveScope: 'performed-prefix-union-completion',
      ownership: 'one-exact-fixed-owner-world',
    });
  });

  it('does not confuse a performed owner in history with actual consumed-goal Use', () => {
    const unused = checked(domain()),
      required = domain([point]);
    expect(unused.analysis.performedPrefix.cost).toBe(1);
    expect(justifiedNativeSectionProgramView(unused.view.program).math.applications.some((app) => app.introduces.includes(point))).toBe(
      false,
    );
    expect(
      checkQualifiedNativeFixedOwnerWitness({
        domain: required.domain,
        witness: { ...unused.view.witness, identity: required.view.compilation.table.identity },
      }).status,
    ).toBe('rejected');
  });

  it('checks the actual consumed area method independently of constructor labels', () => {
    const rectangle = domain([point]),
      concrete = checked(rectangle).view.witness,
      fan = createQualifiedNativeFixedOwnerDomain({ source, qualification: 'area-fan', requiredUses: [point] });
    if (fan.status !== 'ready') throw Error(fan.reason);
    expect(fixedOwnerTestFirstWitness(fan.view.compilation.grammar)).toBeUndefined();
    expect(
      checkQualifiedNativeFixedOwnerWitness({ domain: fan.domain, witness: { ...concrete, identity: fan.view.compilation.table.identity } })
        .status,
    ).toBe('rejected');
    expect(() => qualifiedNativeFixedOwnerProgramView({} as never)).toThrow('Unknown checked');
    expect(checkQualifiedNativeFixedOwnerWitness({ domain: {} as QualifiedNativeFixedOwnerDomain, witness: concrete }).status).toBe(
      'unsupported',
    );
  });

  it('captures source/use intent before callbacks and honors cumulative source/native cutoffs', () => {
    const request = { source, qualification: 'area-rectangle' as const, requiredUses: [] as string[] };
    let mutated = false;
    const captured = createQualifiedNativeFixedOwnerDomain(request, {
      checkpoint: () => {
        if (mutated) return;
        mutated = true;
        request.source = {} as QualifiedNativeFixedOwnerSource;
        request.requiredUses.push(point);
      },
    });
    if (captured.status !== 'ready') throw Error(captured.reason);
    expect(captured.view.requiredUses).toEqual([]);
    expect(createQualifiedNativeFixedOwnerDomain({ source, qualification: 'area-rectangle' }, { sourceLimits: { work: 0 } }).status).toBe(
      'inconclusive',
    );
    const original = domain([point]),
      typed = fixedOwnerTestFirstWitness(original.view.compilation.grammar)!;
    const erased = eraseQualifiedDemandWitness(original.view.compilation, typed);
    if (erased.status !== 'accepted') throw Error(erased.reason);
    expect(
      checkQualifiedNativeFixedOwnerWitness({ domain: original.domain, witness: erased.witness }, { nativeLimits: { work: 0 } }).status,
    ).toBe('inconclusive');
    let cancelledNativeObservation = false;
    const cutoff = checkQualifiedNativeFixedOwnerWitness(
      { domain: original.domain, witness: erased.witness },
      {
        checkpoint: (phase) => {
          if (phase !== 'native-observation' || cancelledNativeObservation) return;
          cancelledNativeObservation = true;
          return false;
        },
      },
    );
    expect(cancelledNativeObservation).toBe(true);
    expect(cutoff.status).toBe('inconclusive');
  });
});
