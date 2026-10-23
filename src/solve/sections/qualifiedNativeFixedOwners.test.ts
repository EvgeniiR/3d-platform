import { beforeAll, describe, expect, it } from 'vitest';
import { radFromRat } from '../../math/rad';
import { rat } from '../../math/rational';
import { auxiliaryId } from '../claim/identity';
import { eraseQualifiedDemandWitness } from '../claim/qualifiedDemandWitness';
import type { NativeBoxProgramSource } from './nativeBoxProgramSource';
import { nativeProgramRawKey } from './nativeProgramCatalogue';
import {
  createQualifiedNativeFixedOwnerSource,
  qualifiedNativeFixedOwnerSourceView,
  materializeQualifiedNativeFixedOwnerWitness,
  type QualifiedNativeFixedOwnerSourceRequest,
} from './qualifiedNativeFixedOwners';
import {
  fixedOwnerTestBase,
  fixedOwnerTestFirstWitness as firstWitness,
  fixedOwnerTestCompilation as compile,
  fixedOwnerTestEndpointDefinition,
  fixedOwnerUseRequest,
} from './qualifiedNativeFixedOwners.testSupport';

let base: NativeBoxProgramSource;
beforeAll(() => {
  base = fixedOwnerTestBase();
});
const endpointDefinition = () => fixedOwnerTestEndpointDefinition(base);
const originalUseExtensions = () => fixedOwnerUseRequest(base);
function world(request: Omit<QualifiedNativeFixedOwnerSourceRequest, 'base'>) {
  const made = createQualifiedNativeFixedOwnerSource({ base, ...request });
  if (made.status !== 'ready') throw Error(made.reason);
  return made;
}
describe('authenticated fixed original native constructor worlds', () => {
  it('checks exact original owner bundles and leaves a reserved unused constructor uncharged', () => {
    const made = world({ constructions: [{ definition: endpointDefinition() }] }),
      owner = made.view.owners[0],
      entry = made.view.descriptors.find((entry) => entry.instance.id === made.view.mandatoryPins[0].instance)!;
    expect(entry.binding.kind).toBe('construction.midpoint');
    expect(entry.introduces).toEqual([owner.object]);
    expect(entry.outputs).toHaveLength(1);
    expect(entry.outputs[0]).toMatchObject({ kind: 'division', point: owner.object });
    expect(made.view.performed).toHaveLength(0);
    const compilation = compile(made.view),
      wire = firstWitness(compilation.grammar)!;
    const erased = eraseQualifiedDemandWitness(compilation, wire);
    expect(erased.status).toBe('accepted');
    if (erased.status !== 'accepted') return;
    expect(erased.analysis.total.resources).not.toContain(`invoke:${entry.instance.id}`);
    expect(erased.witness.occurrences.every((node) => node.instance !== entry.instance.id)).toBe(true);
  });
  it('treats performed=true as a newly checked action with history price, without a false consumed-goal Use promise', () => {
    const definition = endpointDefinition(),
      made = world({ constructions: [{ definition, performed: true }] }),
      owner = made.view.owners[0],
      compilation = compile(made.view),
      wire = firstWitness(compilation.grammar)!;
    const erased = eraseQualifiedDemandWitness(compilation, wire);
    expect(erased.status).toBe('accepted');
    if (erased.status !== 'accepted') return;
    const resource = `invoke:${made.view.mandatoryPins[0].instance}`;
    expect(erased.analysis.performedPrefix.resources).toContain(resource);
    expect(erased.analysis.finalProof.resources).not.toContain(resource);
    expect(erased.analysis.total.cost).toBe(erased.analysis.finalProof.cost + 1);
    expect(firstWitness(compile(made.view, owner.object).grammar)).toBeUndefined();
    const materialized = materializeQualifiedNativeFixedOwnerWitness(made.source, erased.witness);
    expect(materialized.status, materialized.status !== 'candidate-ready' ? materialized.reason : '').toBe('candidate-ready');
  });
  it('checks real consumed constructor use through original native noncollinearity and boundary rules', () => {
    const made = world(originalUseExtensions()),
      owner = made.view.owners[0],
      compilation = compile(made.view, owner.object),
      wire = firstWitness(compilation.grammar);
    expect(wire).toBeDefined();
    if (!wire) return;
    const erased = eraseQualifiedDemandWitness(compilation, wire);
    expect(erased.status).toBe('accepted');
    if (erased.status !== 'accepted') return;
    expect(erased.analysis.finalProof.resources).toContain(`invoke:${made.view.mandatoryPins[0].instance}`);
    expect(erased.witness.occurrences.filter((node) => node.instance === made.view.mandatoryPins[0].instance)).toHaveLength(1);
    const uses = made.view.definitions.filter((entry) => entry.dependencies.some((dependency) => dependency.object === owner.object));
    expect(uses.length).toBeGreaterThan(1);
    const materialized = materializeQualifiedNativeFixedOwnerWitness(made.source, erased.witness);
    expect(materialized.status, materialized.status !== 'candidate-ready' ? materialized.reason : '').toBe('candidate-ready');
  });
  it('keeps coordinate-equal midpoint and half-division definitions in different worlds', () => {
    const midpoint = endpointDefinition(),
      first = world({ constructions: [{ definition: midpoint }] }),
      second = world({ constructions: [{ definition: { kind: 'division', a: midpoint.a, b: midpoint.b, t: radFromRat(rat(1n, 2n)) } }] });
    expect(first.view.owners[0].object).not.toBe(second.view.owners[0].object);
    expect(first.view.frame.world).not.toBe(second.view.frame.world);
    expect(nativeProgramRawKey(first.view.owners[0].definition)).not.toBe(nativeProgramRawKey(second.view.owners[0].definition));
  });
  it('rejects missing or auxiliary endpoints and caller constructor alternatives before grammar compilation', () => {
    const definition = endpointDefinition(),
      point = auxiliaryId(definition);
    expect(createQualifiedNativeFixedOwnerSource({ base, constructions: [{ definition: { ...definition, b: 'missing' } }] }).status).toBe(
      'unsupported',
    );
    expect(
      createQualifiedNativeFixedOwnerSource({ base, constructions: [{ definition }, { definition: { ...definition, a: point } }] }).status,
    ).toBe('unsupported');
    expect(
      createQualifiedNativeFixedOwnerSource({
        base,
        constructions: [{ definition }],
        extensions: [{ binding: { kind: 'construction.midpoint', point, a: definition.a, b: definition.b }, hypotheses: [] }],
      }).status,
    ).toBe('unsupported');
  });
  it('rejects copied source handles and missing owner tokens, and reports resource cutoffs as incomplete work', () => {
    const made = world(originalUseExtensions()),
      compilation = compile(made.view, made.view.owners[0].object),
      erased = eraseQualifiedDemandWitness(compilation, firstWitness(compilation.grammar)!);
    expect(erased.status).toBe('accepted');
    if (erased.status !== 'accepted') return;
    expect(qualifiedNativeFixedOwnerSourceView({} as typeof made.source)).toMatchObject({
      status: 'unsupported',
      reasonCode: 'binding-changed',
    });
    const missing = {
      ...erased.witness,
      occurrences: erased.witness.occurrences.map((node) => ({
        ...node,
        dependencies: node.dependencies.filter((dependency) => dependency.kind !== 'definition'),
      })),
    };
    expect(materializeQualifiedNativeFixedOwnerWitness(made.source, missing).status).toBe('unsupported');
    expect(createQualifiedNativeFixedOwnerSource({ base, constructions: [] }, { limits: { work: 0 } })).toMatchObject({
      status: 'inconclusive',
      reasonCode: 'budget',
    });
  });
});
