/** Untrusted row addresses are checked against the final text and independently derived proof obligations. */
import { displayName } from '../../math/format';
import { stableKey } from '../claim/identity';
import type { EvidenceRef } from '../claim/types';
import { fitsNote, type SolutionStep } from '../types';
import type { SectionArtifactInput } from './sectionPublicationTypes';
import { sectionEvidenceKey, type NativeSectionRuleObligations } from './nativeSectionRuleObligations';

const requireTrace: (condition: unknown, message: string) => asserts condition = (condition, message) => {
  if (!condition) throw Error('Native section row trace: ' + message);
};
interface NativeSectionReadFragment {
  readonly step: SolutionStep;
  readonly stage: string;
  readonly owner: string;
  readonly role: string;
  readonly rank: number;
  readonly expected?: EvidenceRef;
}
export interface NativeSectionReadTrace {
  readonly byOwner: ReadonlyMap<string, readonly NativeSectionReadFragment[]>;
  readonly byId: ReadonlyMap<string, NativeSectionReadFragment>;
  readonly completion: ReadonlyMap<string, { readonly stage: string; readonly rank: number }>;
  readonly stageAncestors: ReadonlyMap<string, ReadonlySet<string>>;
  precedes(reference: EvidenceRef, fragment: NativeSectionReadFragment): boolean;
}

export function readNativeSectionRuleTrace(
  input: SectionArtifactInput,
  obligations: NativeSectionRuleObligations,
  boundary?: { readonly external: ReadonlySet<string>; readonly root: EvidenceRef },
): NativeSectionReadTrace {
  const { solution, rendered, proof, rulePlan } = input;
  requireTrace(rulePlan?.kind === 'native-section-rule-plan' && rulePlan.cost === proof.cost, 'missing or changed actual display plan');
  requireTrace(rulePlan.blocks.length === solution.steps.length, 'a display block is missing or added');
  const stageAncestors = new Map<string, Set<string>>();
  const byOwner = new Map<string, NativeSectionReadFragment[]>();
  const byId = new Map<string, NativeSectionReadFragment>();
  const completion = new Map<string, { stage: string; rank: number }>();
  const selected = new Set(obligations.order);
  const root = boundary?.root ?? proof.root;
  for (const [at, stage] of solution.steps.entries()) {
    input.meter?.checkpoint();
    const block = rulePlan.blocks[at];
    requireTrace(
      stage.lines.length > 0 && stage.lines.reduce((sum, line) => sum + (line.match(/\\\\/g)?.length ?? 0) + 1, 0) <= 9,
      'physical row limit',
    );
    requireTrace(typeof stage.note === 'string' && fitsNote(stage.note), 'missing or over-budget reason');
    requireTrace(stage.id === block.id && !stageAncestors.has(stage.id), 'changed, repeated or reordered stage');
    requireTrace(stableKey(stage.dependsOn ?? []) === stableKey(block.dependsOn), 'contradictory display dependencies');
    const ancestors = new Set<string>();
    for (const parent of stage.dependsOn ?? []) {
      requireTrace(stageAncestors.has(parent), 'a stage precedes its dependency');
      ancestors.add(parent);
      stageAncestors.get(parent)!.forEach((id) => ancestors.add(id));
    }
    stageAncestors.set(stage.id, ancestors);
    requireTrace(block.applications.length > 0, 'an empty fragment block');
    requireTrace(stableKey(stage.lines) === stableKey(block.applications.flatMap((node) => node.lines)), 'lossy or changed row partition');
    const reasons = [...new Set(block.applications.map((node) => node.note))];
    const joined = reasons.map((note, i) => (i + 1 < reasons.length && !/[.!?…]$/.test(note) ? note + '.' : note)).join(' ');
    requireTrace(stage.note === joined, 'changed original theorem reasons or their order');
    requireTrace(new Set(block.applications.map((node) => node.owner)).size <= 3, 'too many theorem owners in one stage');
    const introduced: string[] = [];
    for (const node of block.applications) {
      input.meter?.checkpoint();
      requireTrace(
        node.lines.every((line) => line.length > 0 && line.length <= 2048),
        'empty or oversized formula',
      );
      requireTrace(!byId.has(node.id) && node.lines.length > 0, 'missing or repeated fragment');
      const app = obligations.archive.get(node.owner);
      requireTrace(app && selected.has(app.id), 'a row has a phantom theorem owner');
      const own = byOwner.get(app.id) ?? [];
      requireTrace(stableKey(node.introduces) === stableKey(own.length ? [] : app.introduces), 'changed introduction owner or first use');
      introduced.push(...node.introduces);
      let expected: EvidenceRef | undefined;
      const role = /^(premise|output|explanation)-(\d+)$/.exec(node.role);
      if (role) {
        const index = Number(role[2]);
        requireTrace(Number.isSafeInteger(index) && String(index) === role[2], 'invalid port address');
        expected =
          role[1] === 'premise'
            ? app.premises[index]
            : role[1] === 'explanation'
              ? obligations.explanatory.get(app.id)?.[index]
              : obligations.active.get(app.id)?.find((ref) => ref.output === index);
        requireTrace(expected, 'a row imports an absent or inactive port');
      } else if (node.role === 'original-dimension' || node.role === 'edge-transfer') {
        const dimension = obligations.dimensions.get(app.id);
        requireTrace(dimension && (node.role !== 'edge-transfer' || dimension.equality), 'a row imports an absent source dimension');
      } else if (node.role === 'source-noncollinear') {
        requireTrace(obligations.sourceConsequences.has(app.id), 'a row invents a native-vertex consequence');
      } else if (/^face-chord-\d+$/.test(node.role)) {
        requireTrace(
          app.binding.kind === 'section.boundary' && Number(node.role.slice(11)) < app.binding.cycle.length,
          'a row imports an absent face chord',
        );
      } else requireTrace(/^formula-\d+$/.test(node.role), 'unknown row role');
      const fragment: NativeSectionReadFragment = {
        stage: stage.id,
        owner: app.id,
        role: node.role,
        rank: byId.size,
        expected,
        step: { ...stage, id: node.id, lines: [...node.lines], note: node.note },
      };
      own.push(fragment);
      byOwner.set(app.id, own);
      byId.set(node.id, fragment);
      completion.set(app.id, { stage: stage.id, rank: fragment.rank });
    }
    const labels = introduced.map((id) => displayName(rendered.names[id]));
    requireTrace(
      stableKey(stage.defines ? [stage.defines] : (stage.definedPoints ?? [])) === stableKey(labels),
      'a stage hides or invents a constructed point definition',
    );
  }
  requireTrace(
    byOwner.size === selected.size && [...selected].every((id) => byOwner.has(id)),
    'an application has no complete row ownership',
  );
  requireTrace(byId.has(rulePlan.rootCompletion) && byId.get(rulePlan.rootCompletion)!.owner === root.app, 'foreign root completion');
  requireTrace(completion.get(root.app)!.rank === byId.get(rulePlan.rootCompletion)!.rank, 'the root completes before its last row');
  const stageOwners = new Map<string, string[]>();
  for (const [owner, completed] of completion) {
    const owners = stageOwners.get(completed.stage) ?? [];
    owners.push(owner);
    stageOwners.set(completed.stage, owners);
  }
  for (const stage of solution.steps) {
    input.meter?.checkpoint();
    const owners = (stageOwners.get(stage.id) ?? []).sort((a, b) => completion.get(a)!.rank - completion.get(b)!.rank);
    requireTrace(stableKey(rendered.diagnostics[stage.id]) === stableKey(owners), 'missing, duplicated or phantom application completion');
  }
  requireTrace(Object.keys(rendered.diagnostics).length === solution.steps.length, 'foreign diagnostic stage');
  const precedes = (reference: EvidenceRef, fragment: NativeSectionReadFragment) => {
    const producer = completion.get(reference.app);
    if (!selected.has(reference.app)) return boundary?.external.has(sectionEvidenceKey(reference)) === true;
    return (
      !!producer &&
      producer.rank < fragment.rank &&
      (producer.stage === fragment.stage || stageAncestors.get(fragment.stage)!.has(producer.stage))
    );
  };
  for (const fragments of byOwner.values())
    for (const [at, fragment] of fragments.entries()) {
      if (at)
        requireTrace(
          fragments[at - 1].stage === fragment.stage || stageAncestors.get(fragment.stage)!.has(fragments[at - 1].stage),
          'an owner continuation loses its predecessor',
        );
      if (fragment.expected && !fragment.role.startsWith('output-'))
        requireTrace(precedes(fragment.expected, fragment), 'a consumed role precedes its actual producer completion');
    }
  return { byOwner, byId, completion, stageAncestors, precedes };
}
