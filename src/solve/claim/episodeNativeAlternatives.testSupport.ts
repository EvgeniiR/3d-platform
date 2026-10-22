/** Fixed original-figure wiring controls for the admitted b=1 grammar; no discovery or alternative-sharing claim. */
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import {
  admitEpisodeGrammar,
  type AdmittedEpisodeGrammar,
  type EpisodeManifest,
  type EpisodePremise,
  type EpisodeProduction,
} from './episodeGrammar.testSupport';
import { EXPLANATION_PROFILE_RULES, type ExplanationProfileRequest } from './explanationProfile';
import { explanationProfileFixture } from './explanationProfile.testSupport';
import { immutable } from './identity';
import type { InferenceSupportRef } from './inferenceExtraction';
import { createInferenceWorkspace, type InferenceWorkspace } from './inferenceWorkspace';
import type { Application, Claim, RuleBinding } from './types';

export interface NativeEpisodeAlternatives {
  readonly kind: 'tetrahedron' | 'box';
  readonly workspace: InferenceWorkspace;
  readonly manifest: EpisodeManifest;
  readonly admission: AdmittedEpisodeGrammar;
  readonly canonical: InferenceSupportRef;
  readonly alternative: InferenceSupportRef;
  /** Original context/goal metadata. A publisher must reconstruct candidate/store from its actual callback proof. */
  readonly request: ExplanationProfileRequest;
  readonly rootClaim: Claim;
}

function append(workspace: InferenceWorkspace, binding: RuleBinding, premises: readonly InferenceSupportRef[] = []): InferenceSupportRef {
  const result = workspace.intern(
    binding,
    premises.map((ref) => ref.node.edge.outputs[ref.output]),
  );
  if (!result) throw Error(`Original native alternative rejected: ${binding.kind}`);
  return immutable({ node: { namespace: workspace.namespace, edge: result.edge, inference: result.edge.id, premises }, output: 0 });
}
function original(mode: 'distance' | 'scalar') {
  const fixture = explanationProfileFixture({ mode, a: 3, b: 4, c: 12 });
  const workspace = createInferenceWorkspace(
    fixture.request.snapshot,
    fixture.request.context,
    EXPLANATION_PROFILE_RULES,
    FIGURE_AUTHORITY,
  );
  const supports = new Map<string, InferenceSupportRef>();
  for (const app of fixture.apps) {
    const premises = app.premises.map((ref) => {
      const producer = supports.get(ref.app);
      if (!producer) throw Error('Original native fixture is not topological');
      return immutable({ node: producer.node, output: ref.output });
    });
    supports.set(app.id, append(workspace, app.binding, premises));
  }
  const select = (predicate: (app: Application) => boolean) => {
    const app = fixture.apps.find(predicate);
    if (!app) throw Error('Missing original native palette producer');
    return supports.get(app.id)!;
  };
  const canonical = immutable({ node: supports.get(fixture.root.id)!.node, output: fixture.request.candidate.root.output });
  const sources = Object.freeze(fixture.apps.filter((app) => app.rule === 'source.admit').map((app) => supports.get(app.id)!));
  return { fixture, workspace, canonical, sources, select };
}
function production(
  id: string,
  workspace: InferenceWorkspace,
  root: InferenceSupportRef,
  premises: readonly EpisodePremise[],
): EpisodeProduction {
  const edge = workspace.edges[root.node.inference];
  return Object.freeze({ id, edge, bundle: edge.conclusions, children: Object.freeze([]), premises: immutable(premises) });
}
function boundary(
  root: InferenceSupportRef,
  resource: InferenceSupportRef,
  index: number,
  sources: readonly InferenceSupportRef[],
): readonly EpisodePremise[] {
  return root.node.premises.map((ref) => {
    if (ref.node === resource.node) return { kind: 'resource', index, output: ref.output };
    const source = sources.findIndex((candidate) => candidate.node === ref.node);
    if (source < 0) throw Error('Unexpected original native source boundary');
    return { kind: 'source', index: source, output: ref.output };
  });
}
function finish(
  kind: NativeEpisodeAlternatives['kind'],
  input: ReturnType<typeof original>,
  alternative: InferenceSupportRef,
  palette: readonly InferenceSupportRef[],
  productions: readonly EpisodeProduction[],
): NativeEpisodeAlternatives {
  const { workspace, canonical, sources, fixture } = input;
  // Every alternative is already interned. Admission forks this final archive; neither consumer may add templates later.
  const manifest: EpisodeManifest = Object.freeze({
    workspace,
    authority: FIGURE_AUTHORITY,
    authorityLabel: 'original-figure',
    rootFact: canonical.node.edge.outputs[canonical.output],
    allowedRootSlots: Object.freeze([canonical.output]),
    sources,
    palette: Object.freeze([...palette]),
    positions: Object.freeze([
      Object.freeze({
        id: kind === 'tetrahedron' ? 'distance' : 'root',
        region: Object.freeze([...canonical.node.edge.outputs]),
        productions: Object.freeze([...productions]),
      }),
    ]),
  });
  const admission = admitEpisodeGrammar(manifest);
  if (admission.status !== 'admitted') throw Error(`Native alternatives grammar rejected: ${JSON.stringify(admission)}`);
  return Object.freeze({
    kind,
    workspace,
    manifest,
    admission,
    canonical,
    alternative,
    request: fixture.request,
    rootClaim: fixture.root.outputs[fixture.request.candidate.root.output],
  });
}

/** Canonical P1..P6 remain fixed; only the full native archive gains the swapped criterion producer. */
export function nativeTetrahedronAlternatives(): NativeEpisodeAlternatives {
  const input = original('distance');
  const { workspace, canonical, select, sources } = input;
  const p1 = select(
    ({ binding: b }) => b.kind === 'incidence.definition' && b.point === 'A' && b.carrier.kind === 'plane' && b.carrier.plane === 'base',
  );
  const p2 = select(({ binding: b }) => b.kind === 'incidence.line-in-plane' && b.line[0] === 'A' && b.line[1] === 'B');
  const p3 = select(({ binding: b }) => b.kind === 'incidence.line-in-plane' && b.line[0] === 'A' && b.line[1] === 'C');
  const p4 = select(({ binding: b }) => b.kind === 'metric.pythagoras-converse' && b.a === 'D' && b.b === 'B');
  const p5 = select(({ binding: b }) => b.kind === 'metric.pythagoras-converse' && b.a === 'D' && b.b === 'C');
  const p6 = select(({ binding: b }) => b.kind === 'perpendicular.two-directions');
  const binding = workspace.edges[p6.node.inference].binding;
  if (binding.kind !== 'perpendicular.two-directions' || p6.node.premises.length !== 6) throw Error('Unexpected native criterion schema');
  const swapped = append(
    workspace,
    { ...binding, first: binding.second, second: binding.first },
    [1, 0, 3, 2, 5, 4].map((i) => p6.node.premises[i]),
  );
  const rootBinding = workspace.edges[canonical.node.inference].binding;
  const alternative = append(workspace, rootBinding, [canonical.node.premises[0], swapped, canonical.node.premises[2]]);
  const premises = canonical.node.premises.map<EpisodePremise>((ref) => {
    if (ref.node === p1.node) return { kind: 'resource', index: 0, output: ref.output };
    if (ref.node === p6.node) return { kind: 'resource', index: 5, output: ref.output };
    const source = sources.findIndex((candidate) => candidate.node === ref.node);
    if (source < 0) throw Error('Unexpected native distance boundary');
    return { kind: 'source', index: source, output: ref.output };
  });
  return finish(
    'tetrahedron',
    input,
    alternative,
    [p1, p2, p3, p4, p5, p6],
    [production('native-distance', workspace, canonical, premises)],
  );
}

/** Both b=1 root productions import the same complete70-output box producer; S0 retains its arity64 stop. */
export function nativeBoxAlternatives(): NativeEpisodeAlternatives {
  const input = original('scalar');
  const { workspace, canonical, select, sources } = input;
  const box = select((app) => app.rule === 'definition.box');
  const incidence = ['A', 'B', 'C'].map((point) =>
    append(workspace, { kind: 'incidence.definition', point, carrier: { kind: 'plane', plane: 'base' } }),
  );
  const ab = append(workspace, { kind: 'incidence.line-in-plane', line: ['A', 'B'], plane: 'base' }, [incidence[0], incidence[1]]);
  const ac = append(workspace, { kind: 'incidence.line-in-plane', line: ['A', 'C'], plane: 'base' }, [incidence[0], incidence[2]]);
  const binding = workspace.edges[canonical.node.inference].binding;
  if (binding.kind !== 'metric.pythagoras' || canonical.node.premises.length !== 3) throw Error('Unexpected native metric schema');
  const alternative = append(workspace, { ...binding, a: binding.b, b: binding.a }, [
    canonical.node.premises[0],
    canonical.node.premises[2],
    canonical.node.premises[1],
  ]);
  return finish(
    'box',
    input,
    alternative,
    [box, ...incidence, ab, ac],
    [
      production('native-pythagoras', workspace, canonical, boundary(canonical, box, 0, sources)),
      production('native-pythagoras-swapped', workspace, alternative, boundary(alternative, box, 0, sources)),
    ],
  );
}
