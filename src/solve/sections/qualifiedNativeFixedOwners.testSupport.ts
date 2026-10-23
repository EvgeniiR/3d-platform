/** One original-source fixture and bounded witness oracle shared by source and combined-kernel controls. */
import { auxiliaryId } from '../claim/identity';
import {
  compileQualifiedDemand,
  QUALIFIED_DEMAND_METRIC,
  type QualifiedDemandGrammar,
  type QualifiedRawPort,
} from '../claim/qualifiedDemand';
import { eraseQualifiedDemandWitness, type QualifiedTypedWitness } from '../claim/qualifiedDemandWitness';
import {
  createNativeBoxProgramSource,
  nativeBoxProgramSourceDescriptorView,
  NATIVE_BOX_PROGRAM_PROFILE,
  type NativeBoxProgramSource,
} from './nativeBoxProgramSource';
import { nativeBoxProgramSourceTask } from './nativeBoxProgramSource.testSupport';
import type { QualifiedNativeFixedOwnerSourceView, QualifiedNativeFixedOwnerSourceRequest } from './qualifiedNativeFixedOwners';

export function fixedOwnerTestBase(): NativeBoxProgramSource {
  const made = createNativeBoxProgramSource({ task: nativeBoxProgramSourceTask(), profile: NATIVE_BOX_PROGRAM_PROFILE });
  if (made.status !== 'ready') throw Error(made.reason);
  return made.source;
}
export function fixedOwnerTestFirstWitness(grammar: QualifiedDemandGrammar): QualifiedTypedWitness | undefined {
  const reached = new Map<string, QualifiedDemandGrammar['transitions'][number]>();
  for (let h = 1; h <= grammar.depth; h++) {
    const pending = new Map<string, QualifiedDemandGrammar['transitions'][number]>();
    for (const edge of grammar.transitions)
      if (!reached.has(edge.output) && !pending.has(edge.output) && edge.dependencies.every((child) => reached.has(child.atom)))
        pending.set(edge.output, edge);
    if (!pending.size) break;
    for (const [id, edge] of pending) reached.set(id, edge);
  }
  if (grammar.roots.some((root) => !reached.has(root))) return undefined;
  const occurrences: { id: string; transition: string; dependencies: string[] }[] = [],
    ids = new Map<string, string>();
  function visit(atom: string): string {
    const previous = ids.get(atom);
    if (previous) return previous;
    const edge = reached.get(atom)!,
      dependencies = edge.dependencies.map((child) => visit(child.atom)),
      id = `typed:${occurrences.length}`;
    occurrences.push({ id, transition: edge.id, dependencies });
    ids.set(atom, id);
    return id;
  }
  return { identity: grammar.identity, roots: grammar.roots.map(visit), occurrences };
}
export function fixedOwnerTestCompilation(view: QualifiedNativeFixedOwnerSourceView, useObject?: string) {
  const result = compileQualifiedDemand({
    label: 'fixed-original-source-test',
    profile: 'pinned-definition-v1',
    metric: QUALIFIED_DEMAND_METRIC,
    context: view.frame,
    facts: [
      ...new Set(
        view.descriptors.flatMap((entry) => [...entry.instance.hypotheses, ...entry.instance.outputs.map((output) => output.fact)]),
      ),
    ],
    rules: view.descriptors.map((entry) => entry.instance),
    resources: view.resources,
    demands: useObject
      ? [{ id: 'use', kind: 'contains', ports: view.use.find((entry) => entry.object === useObject)!.ports, channels: ['math'] }]
      : [],
    explanations: [],
    definitions: view.definitions,
    mandatoryPins: view.mandatoryPins,
    prefix: { context: view.frame, occurrences: view.sealedOccurrences, performed: view.performed },
    goal: { fact: view.goal, demands: useObject ? ['use'] : [] },
    depth: view.depth,
  });
  if (result.status !== 'complete') throw Error(result.reason);
  return result.compilation;
}
export function fixedOwnerTestEndpointDefinition(base: NativeBoxProgramSource) {
  const read = nativeBoxProgramSourceDescriptorView(base);
  if (read.status !== 'ready') throw Error(read.reason);
  const figure = read.view.snapshot.figure;
  if (figure?.kind !== 'box') throw Error('Native source required');
  return { kind: 'midpoint' as const, a: figure.bottom[0], b: figure.bottom[2] };
}
export function fixedOwnerUseRequest(base: NativeBoxProgramSource): Omit<QualifiedNativeFixedOwnerSourceRequest, 'base'> {
  const read = nativeBoxProgramSourceDescriptorView(base);
  if (read.status !== 'ready') throw Error(read.reason);
  const boundary = read.descriptors.find((entry) => entry.binding.kind === 'section.boundary')!;
  if (boundary.binding.kind !== 'section.boundary') throw Error('Boundary required');
  const [a, b, c] = boundary.binding.cycle,
    definition = { kind: 'midpoint' as const, a, b },
    point = auxiliaryId(definition),
    noncollinear = boundary.inputs.findIndex((claim) => claim.kind === 'noncollinear');
  const originalPort = (fact: string): QualifiedRawPort => {
    for (const entry of read.descriptors) {
      const output = entry.instance.outputs.indexOf(fact);
      if (output >= 0) return { instance: entry.instance.id, output };
    }
    throw Error('Original raw port unavailable');
  };
  const ref = (index: number, output = 0): QualifiedRawPort => ({ instance: `fixed-extension:${index}`, output });
  const hypotheses = boundary.instance.hypotheses.map(originalPort);
  hypotheses[noncollinear] = ref(5);
  return {
    constructions: [{ definition }],
    extensions: [
      { binding: { kind: 'incidence.definition', point: a, carrier: { kind: 'line', line: [a, c] } }, hypotheses: [] },
      { binding: { kind: 'incidence.definition', point: c, carrier: { kind: 'line', line: [a, c] } }, hypotheses: [] },
      { binding: { kind: 'section.collinear-directions', first: [a, c], second: [a, c], carrier: [a, c] }, hypotheses: [ref(0), ref(1)] },
      { binding: { kind: 'section.division-scale', division: { point, a, b } }, hypotheses: [{ instance: 'fixed-owner:0', output: 0 }] },
      {
        binding: { kind: 'section.noncollinear-transfer', triangle: [a, point, c], reference: [a, b, c] },
        hypotheses: [originalPort(boundary.instance.hypotheses[noncollinear]), ref(3), ref(2)],
      },
      {
        binding: { kind: 'section.noncollinear-transfer', triangle: [a, b, c], reference: [a, point, c] },
        hypotheses: [ref(4), ref(3), ref(2)],
      },
      { binding: boundary.binding, hypotheses },
    ],
  };
}

export function fixedOwnerTestWitness(view: QualifiedNativeFixedOwnerSourceView, options: { readonly useObject?: string } = {}) {
  const compilation = fixedOwnerTestCompilation(view, options.useObject);
  const typed = fixedOwnerTestFirstWitness(compilation.grammar);
  if (!typed) throw Error('Incomplete fixed-owner fixture witness');
  const erased = eraseQualifiedDemandWitness(compilation, typed);
  if (erased.status !== 'accepted') throw Error(erased.reason);
  return { compilation, typed, witness: erased.witness, analysis: erased.analysis };
}
