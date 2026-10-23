import { beforeAll, describe, expect, it } from 'vitest';
import { factKey } from '../claim/identity';
import { qualifiedDemandResourceInput } from '../claim/qualifiedDemand';
import { consumedSlots } from '../claim/replay';
import {
  createResourceClosureOracle,
  checkResourceClosureWitness,
  validateResourceClosureProblem,
  RESOURCE_CLOSURE_LIMITS,
  resourceClosureProblemView,
  type ResourceClosureProblem,
  type ResourceClosureWitness,
} from '../claim/resourceClosure';
import {
  createNativeBoxProgramSource,
  NATIVE_BOX_PROGRAM_PROFILE,
  nativeBoxProgramSourceDescriptorView,
  type NativeBoxProgramSource,
} from './nativeBoxProgramSource';
import { nativeProgramRawKey } from './nativeProgramCatalogue';
import { nativeBoxProgramSourceTask } from './nativeBoxProgramSource.testSupport';
import { nativeSectionProgramView } from './nativeSectionProgram';
import { prepareNativeSectionExplorationSource } from './nativeSectionExplorationSource';
import {
  createQualifiedNativeSectionQuery,
  QualifiedNativeSectionFailure,
  qualifiedNativeSectionDomainView,
  sealQualifiedNativeSectionCommitment,
  qualifiedNativeSectionProgramView,
  sealQualifiedNativeSectionPrefix,
  type QualifiedNativeSectionDomain,
} from './qualifiedNativeSection';
import {
  createQualifiedNativeSectionResourceDomain,
  qualifiedNativeSectionResourceDomainView,
  qualifiedNativeSectionResourceDomainStatistics,
  checkQualifiedNativeSectionResourceWitness,
  type QualifiedNativeSectionResourceDomain,
} from './qualifiedNativeSectionResource';

let source: NativeBoxProgramSource,
  qualified: QualifiedNativeSectionDomain,
  domain: QualifiedNativeSectionResourceDomain,
  problem: ResourceClosureProblem,
  witness: ResourceClosureWitness;
function allPaid(problem: ResourceClosureProblem): ResourceClosureWitness {
  const made = createResourceClosureOracle(problem, resourceClosureProblemView(problem).resources);
  if (made.status !== 'running') throw Error(made.reason);
  for (let batch = 0; batch < 128; batch++) {
    const result = made.oracle.advance(65_536);
    if (result.status === 'feasible') return result.witness;
    if (result.status !== 'running') throw Error(result.status === 'infeasible' ? 'Missing checked continuation' : result.reason);
  }
  throw Error('Tiny closure did not settle within its finite work allowance');
}
beforeAll(() => {
  const made = createNativeBoxProgramSource({ task: nativeBoxProgramSourceTask(), profile: NATIVE_BOX_PROGRAM_PROFILE });
  if (made.status !== 'ready') throw Error(made.reason);
  source = made.source;
  const query = createQualifiedNativeSectionQuery({ source, intent: { kind: 'section-area', areaMethod: 'rectangle' } });
  if (query.status !== 'ready') throw Error(query.reason);
  qualified = query.domain;
  const resource = createQualifiedNativeSectionResourceDomain(qualified);
  if (resource.status !== 'ready') throw Error(resource.reason);
  domain = resource.domain;
  problem = qualifiedNativeSectionResourceDomainView(domain).problem;
  witness = allPaid(problem);
});

describe('closed qualified native resource bridge', () => {
  it('carries a genuine all-paid shared closure through typed monitoring and the original native issuer', () => {
    const view = qualifiedNativeSectionResourceDomainView(domain),
      result = checkQualifiedNativeSectionResourceWitness({ domain, witness });
    expect(view).toMatchObject({
      profile: 'shared-unit-full-depth-v1',
      metric: 'shared-unit-work-v1',
      rawMetric: 'captured-ground-rule-count-v1',
    });
    expect(problem.depth).toBe(view.qualified.compilation.grammar.depth);
    expect(result.status).toBe('checked');
    if (result.status !== 'checked') throw Error(result.reason);
    const checked = qualifiedNativeSectionProgramView(result.program),
      native = nativeSectionProgramView(checked.finalProgram);
    expect(native.proof.applications.some((app) => app.rule === 'section.area-rectangle')).toBe(true);
    const inventory = nativeBoxProgramSourceDescriptorView(source);
    if (inventory.status !== 'ready') throw Error(inventory.reason);
    const byId = new Map(native.proof.applications.map((application) => [application.id, application])),
      active = consumedSlots(native.proof),
      originalResources = new Set<string>();
    for (const application of native.proof.applications) {
      const inputs = application.premises.map((reference) => byId.get(reference.app)!.outputs[reference.output]),
        descriptors = inventory.descriptors.filter(
          (descriptor) =>
            descriptor.instance.metadata.rule === application.rule &&
            descriptor.instance.revision === application.revision &&
            nativeProgramRawKey(descriptor.binding) === nativeProgramRawKey(application.binding) &&
            nativeProgramRawKey(descriptor.inputs) === nativeProgramRawKey(inputs) &&
            nativeProgramRawKey(descriptor.outputs) === nativeProgramRawKey(application.outputs),
        );
      expect(descriptors).toHaveLength(1);
      descriptors[0].instance.core.forEach((resource) => originalResources.add(resource));
      for (const output of active.get(application.id) ?? [])
        descriptors[0].instance.ports[output].forEach((resource) => originalResources.add(resource));
    }
    expect(result.analysis.total.resources).toEqual([...originalResources].sort());
    expect(result.analysis.total.resources).toHaveLength(witness.usedResources.length);
    expect(result.analysis.total.cost).toBe(witness.cost);
    expect(qualifiedNativeSectionResourceDomainStatistics(domain).mappingWork).toBeGreaterThan(0);
  });

  it('rejects copied handles and genuine witnesses owned by another exact backend problem', () => {
    expect(() => qualifiedNativeSectionResourceDomainView({} as QualifiedNativeSectionResourceDomain)).toThrow(
      'Unknown qualified resource domain',
    );
    expect(checkQualifiedNativeSectionResourceWitness({ domain, witness: { ...witness } }).status).toBe('unsupported');
    const second = createQualifiedNativeSectionResourceDomain(qualified);
    if (second.status !== 'ready') throw Error(second.reason);
    expect(checkQualifiedNativeSectionResourceWitness({ domain: second.domain, witness }).status).toBe('unsupported');
  });

  it('keeps compact symbol collisions local to the exact issued problem and restores native identities', () => {
    const original = resourceClosureProblemView(problem),
      second = createQualifiedNativeSectionResourceDomain(qualified);
    if (second.status !== 'ready') throw Error(second.reason);
    const secondProblem = qualifiedNativeSectionResourceDomainView(second.domain).problem,
      other = resourceClosureProblemView(secondProblem);
    expect(other.atoms).toEqual(original.atoms);
    expect(other.instances.map((instance) => instance.id)).toEqual(original.instances.map((instance) => instance.id));
    expect(other.resources).toEqual(original.resources);
    expect(other.roots).toEqual(original.roots);
    expect(other.identity).not.toBe(original.identity);
    expect(checkQualifiedNativeSectionResourceWitness({ domain: second.domain, witness }).status).toBe('unsupported');
    const { identity: _identity, resources: _resources, ...copiedInput } = original,
      copied = validateResourceClosureProblem(copiedInput);
    if (copied.status !== 'validated') throw Error(copied.reason);
    expect(copied.problem.identity).toBe(problem.identity);
    expect(checkQualifiedNativeSectionResourceWitness({ domain, witness: allPaid(copied.problem) }).status).toBe('unsupported');
    const grammar = qualifiedNativeSectionDomainView(qualified).compilation.grammar;
    expect(
      checkResourceClosureWitness(problem, {
        ...witness.wire,
        nodes: witness.wire.nodes.map((node, index) => (index ? node : { ...node, instance: grammar.transitions[0].id })),
      }).status,
    ).toBe('unsupported');
    expect(
      checkResourceClosureWitness(problem, {
        ...witness.wire,
        availableResources: [grammar.resources[0].id],
      }).status,
    ).toBe('unsupported');
    const checked = checkQualifiedNativeSectionResourceWitness({ domain: second.domain, witness: allPaid(secondProblem) });
    if (checked.status !== 'checked') throw Error(checked.reason);
    expect(qualifiedNativeSectionProgramView(checked.program).witness.identity).toBe(grammar.identity);
    expect(checked.analysis.total.cost).toBe(witness.cost);
  });

  it('reduces genuine prefix admission bytes while charging conversion and failed transport mapping separately', () => {
    const prepared = prepareNativeSectionExplorationSource(nativeBoxProgramSourceTask().input!);
    if (prepared.status !== 'ready') throw Error(prepared.reason);
    const intent = { kind: 'section-area' as const, areaMethod: 'rectangle' as const },
      query = createQualifiedNativeSectionQuery({ source: prepared.source, intent });
    if (query.status !== 'ready') throw Error(query.reason);
    const initial = createQualifiedNativeSectionResourceDomain(query.domain);
    if (initial.status !== 'ready') throw Error(initial.reason);
    const first = checkQualifiedNativeSectionResourceWitness({
      domain: initial.domain,
      witness: allPaid(qualifiedNativeSectionResourceDomainView(initial.domain).problem),
    });
    if (first.status !== 'checked') throw Error(first.reason);
    const native = qualifiedNativeSectionProgramView(first.program).finalProgram,
      proof = nativeSectionProgramView(native).proof,
      applications = new Map(proof.applications.map((application) => [application.id, application])),
      root = applications.get(proof.root.app)!,
      area = root.premises.find((ref) => applications.get(ref.app)!.outputs[ref.output].kind === 'polygon-area-sq')!,
      boundary = root.premises.find((ref) => applications.get(ref.app)!.outputs[ref.output].kind === 'section-boundary')!,
      definition = proof.applications.find((application) => application.binding.kind === 'section.plane-definition');
    if (!definition) throw Error('The genuine section proof requires its defining-plane producer');
    const prefix = sealQualifiedNativeSectionPrefix({
      source: prepared.source,
      program: native,
      performed: [{ app: definition.id, output: 0, fact: factKey(definition.outputs[0]) }],
    });
    if (prefix.status !== 'sealed') throw Error(prefix.reason);
    const method = sealQualifiedNativeSectionCommitment({
        source: prepared.source,
        program: native,
        selectedOutput: proof.root,
        applications: [area.app, root.id],
      }),
      boundaryChoice = sealQualifiedNativeSectionCommitment({
        source: prepared.source,
        program: native,
        selectedOutput: boundary,
        applications: [boundary.app],
      });
    if (method.status !== 'sealed') throw Error(method.reason);
    if (boundaryChoice.status !== 'sealed') throw Error(boundaryChoice.reason);
    const next = createQualifiedNativeSectionQuery({
      source: prepared.source,
      intent,
      prefix: prefix.prefix,
      commitments: [method.commitment, boundaryChoice.commitment],
    });
    if (next.status !== 'ready') throw Error(next.reason);
    const converted = qualifiedDemandResourceInput(next.view.compilation);
    if (converted.status !== 'complete') throw Error(converted.reason);
    const reference = validateResourceClosureProblem(converted.input),
      compact = createQualifiedNativeSectionResourceDomain(next.domain);
    if (compact.status !== 'ready') throw Error(compact.reason);
    expect(['validated', 'inconclusive']).toContain(reference.status);
    if (reference.status !== 'validated') expect(reference.reason).toBe('closure:bytes');
    expect(compact.statistics.conversionWork).toBe(converted.statistics.work);
    expect(compact.statistics.conversionBytes).toBe(converted.statistics.bytes);
    expect(compact.statistics.admissionBytes).toBeLessThan(reference.stats.bytes / 2);
    expect(compact.statistics.mappingBytes).toBeGreaterThan(0);
    const current = resourceClosureProblemView(qualifiedNativeSectionResourceDomainView(compact.domain).problem);
    expect(current.atoms).toHaveLength(converted.input.atoms.length);
    expect(current.instances).toHaveLength(converted.input.instances.length);
    expect(current.resources).toHaveLength(Object.keys(converted.input.weights).length);
    expect(current.depth).toBe(converted.input.depth);
    expect(current.occurrenceLimit).toBe(converted.input.occurrenceLimit);
    expect(current.instances.map((instance) => instance.hypotheses.length)).toEqual(
      converted.input.instances.map((instance) => instance.hypotheses.length),
    );
    const checked = checkQualifiedNativeSectionResourceWitness({
      domain: compact.domain,
      witness: allPaid(qualifiedNativeSectionResourceDomainView(compact.domain).problem),
    });
    if (checked.status !== 'checked') throw Error(checked.reason);
    expect(checked.analysis.performedPrefix.cost).toBeGreaterThan(0);
    const stopped = createQualifiedNativeSectionResourceDomain(next.domain, { mappingLimits: { work: 2 } });
    expect(stopped.status).toBe('inconclusive');
    expect(stopped.statistics.conversionBytes).toBe(converted.statistics.bytes);
    expect(stopped.statistics.mappingWork).toBe(2);
    expect(stopped.statistics.mappingBytes).toBeGreaterThan(0);
    expect(stopped.statistics.admissionWork).toBe(0);
    const bytesStopped = createQualifiedNativeSectionResourceDomain(next.domain, { mappingLimits: { bytes: 0 } });
    expect(bytesStopped.status).toBe('inconclusive');
    expect(bytesStopped.statistics.mappingWork).toBe(0);
    expect(bytesStopped.statistics.mappingBytes).toBe(0);
    console.info(
      'Qualified native transport admission bytes',
      JSON.stringify({
        referenceStatus: reference.status,
        referenceAdmissionBytes: reference.stats.bytes,
        compactAdmissionBytes: compact.statistics.admissionBytes,
        originalConversionBytes: compact.statistics.conversionBytes,
        transportMappingBytes: compact.statistics.mappingBytes,
      }),
    );
  });

  it('retains mandatory performed roots and full D in a genuine continuation problem', () => {
    const first = checkQualifiedNativeSectionResourceWitness({ domain, witness });
    if (first.status !== 'checked') throw Error(first.reason);
    const native = qualifiedNativeSectionProgramView(first.program).finalProgram,
      sealed = sealQualifiedNativeSectionPrefix({ source, program: native, performed: [nativeSectionProgramView(native).proof.root] });
    if (sealed.status !== 'sealed') throw Error(sealed.reason);
    const next = createQualifiedNativeSectionQuery({
      source,
      prefix: sealed.prefix,
      intent: { kind: 'section-area', areaMethod: 'rectangle' },
    });
    if (next.status !== 'ready') throw Error(next.reason);
    const resource = createQualifiedNativeSectionResourceDomain(next.domain);
    if (resource.status !== 'ready') throw Error(resource.reason);
    const nextProblem = qualifiedNativeSectionResourceDomainView(resource.domain).problem;
    expect(nextProblem.roots.length).toBeGreaterThan(1);
    expect(nextProblem.depth).toBe(problem.depth);
    const result = checkQualifiedNativeSectionResourceWitness({ domain: resource.domain, witness: allPaid(nextProblem) });
    if (result.status !== 'checked') throw Error(result.reason);
    expect(result.analysis.performedPrefix.cost).toBeGreaterThan(0);
    expect(result.analysis.total).toEqual(result.analysis.performedPrefix);
  });

  it('keeps explicit mapping allowances independent of admission while preserving legacy tighter caps', () => {
    const cap: { work: number; bytes: number } = { work: RESOURCE_CLOSURE_LIMITS.work, bytes: RESOURCE_CLOSURE_LIMITS.bytes },
      controls = { problemLimits: { work: 0, bytes: 0 }, mappingLimits: { ...cap } };
    let captured = false;
    const accepted = checkQualifiedNativeSectionResourceWitness(
      { domain, witness },
      {
        ...controls,
        checkpoint: () => {
          if (!captured) {
            captured = true;
            controls.mappingLimits.work = 0;
            controls.mappingLimits.bytes = 0;
          }
        },
      },
    );
    expect(captured).toBe(true);
    expect(accepted.status).toBe('checked');
    const before = qualifiedNativeSectionResourceDomainStatistics(domain),
      stopped = checkQualifiedNativeSectionResourceWitness({ domain, witness }, { mappingLimits: { work: 0 } });
    expect(stopped.status).toBe('inconclusive');
    if (stopped.status === 'checked') throw Error('An exhausted mapping allowance cannot issue a receipt');
    expect(stopped.reason).toBe('Qualified witness mapping allowance');
    expect(stopped.statistics.mappingWork).toBe(before.mappingWork);
    expect(stopped.statistics.mappingBytes).toBe(before.mappingBytes);
    expect(checkQualifiedNativeSectionResourceWitness({ domain, witness }, { mappingLimits: { bytes: 0 } }).status).toBe('inconclusive');
    expect(checkQualifiedNativeSectionResourceWitness({ domain, witness }, { problemLimits: { work: 0 } }).status).toBe('inconclusive');
    for (const mappingLimits of [{ work: -1 }, { bytes: cap.bytes + 1 }, { ...cap, nodes: 0 }])
      expect(checkQualifiedNativeSectionResourceWitness({ domain, witness }, { mappingLimits }).status).toBe('unsupported');
    let invoked = false;
    const accessor = Object.defineProperty({}, 'work', {
      enumerable: true,
      get: () => {
        invoked = true;
        return cap.work;
      },
    });
    expect(checkQualifiedNativeSectionResourceWitness({ domain, witness }, { mappingLimits: accessor }).status).toBe('unsupported');
    expect(invoked).toBe(false);
    expect(createQualifiedNativeSectionResourceDomain(qualified, { problemLimits: { work: 0 }, mappingLimits: cap }).status).toBe(
      'inconclusive',
    );
    expect(createQualifiedNativeSectionResourceDomain(qualified, { conversionLimits: { work: 0 }, mappingLimits: cap }).status).toBe(
      'inconclusive',
    );
  });

  it('captures request handles before callbacks and refuses exhausted or invalid mapping allowances', () => {
    const request = { domain, witness };
    const captured = checkQualifiedNativeSectionResourceWitness(request, {
      checkpoint: () => {
        request.domain = {} as QualifiedNativeSectionResourceDomain;
        request.witness = {} as ResourceClosureWitness;
      },
    });
    expect(captured.status).toBe('checked');
    expect(checkQualifiedNativeSectionResourceWitness({ domain, witness }, { problemLimits: { work: 0 } }).status).toBe('inconclusive');
    expect(checkQualifiedNativeSectionResourceWitness({ domain, witness }, { problemLimits: { work: -1 } }).status).toBe('unsupported');
    expect(createQualifiedNativeSectionResourceDomain(qualified, { sourceLimits: { work: 0 } }).status).toBe('inconclusive');
    expect(createQualifiedNativeSectionResourceDomain(qualified, { sourceLimits: { work: 1 } }).status).toBe('inconclusive');
    expect(createQualifiedNativeSectionResourceDomain(qualified, { checkpoint: () => false }).status).toBe('inconclusive');
    const forged = new QualifiedNativeSectionFailure('inconclusive', 'Untrusted callback error');
    Object.assign(forged, { status: 'checked' });
    const checkpoint = () => {
      throw forged;
    };
    const mappingStart = qualifiedNativeSectionResourceDomainStatistics(domain).mappingWork;
    expect(
      checkQualifiedNativeSectionResourceWitness(
        { domain, witness },
        {
          checkpoint: () => {
            if (qualifiedNativeSectionResourceDomainStatistics(domain).mappingWork > mappingStart) throw forged;
          },
        },
      ).status,
    ).toBe('unsupported');
    expect(
      createQualifiedNativeSectionQuery({ source, intent: { kind: 'section-area', areaMethod: 'rectangle' } }, { checkpoint }).status,
    ).toBe('unsupported');
  });
});
