import { factShape } from './claim/factShape';
import { applicationId, factKey, freezeSnapshot, stableKey } from './claim/identity';
import { replay } from './claim/replay';
import type { Application, Claim, EvidenceRef } from './claim/types';
import { SECTION_AUTHORITY } from './rules/sectionSources';
import { prepareSectionSource } from './sections/prepare';
import { SECTION_RULES } from './sections/registry';
import type { SectionPlanRecipe } from './sections/types';
import { LIBRARY, loadLibraryTask, type LibraryTask } from '../tasks/library';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { planeOfSlot } from './givenPlane';
import { segmentMeetsPlane } from './segmentPlane';
import { traceOnPlane } from './traces';
import type { SolveInput } from './types';
export function reviewedTraceInput(id: string, transform: (task: LibraryTask) => void = () => {}) {
  const task = structuredClone(LIBRARY.find((entry) => entry.id === id)!);
  transform(task);
  const loaded = loadLibraryTask(task);
  if (!loaded.ok) throw Error(loaded.error);
  return {
    task,
    input: {
      ...assembleSolveInput({ scene: loaded.loaded.scene, taskKind: task.kind, slots: loaded.loaded.slots }),
      method: 'traces' as const,
    },
  };
}
export function prismMeetingTrace(input: SolveInput) {
  const given = planeOfSlot(input, 'plane');
  if (typeof given === 'string') throw Error(given);
  const meeting = segmentMeetsPlane(input.slots.from[0].position, input.slots.to[0].position, given.plane);
  if (!meeting.ok) throw Error(meeting.cause);
  const face = ['A', 'C', 'C1', 'A1'].map((id) => input.allPoints!.find((point) => point.id === id)!);
  const trace = traceOnPlane(input, { kind: 'face', points: face }, undefined, [{ at: meeting.point, name: 'L' }]);
  if (!trace.ok) throw Error(trace.error);
  return { trace, meeting: { id: 'trace-L', name: 'L', position: meeting.point } };
}

/** Execute the finite source script, then independently replay only the boundary ancestry. */
export function replayTraceBoundary(
  admitted: Extract<ReturnType<typeof prepareSectionSource>, { status: 'ready' }>,
  recipe: SectionPlanRecipe,
) {
  const snapshot = freezeSnapshot({
    ...admitted.base,
    points: { ...admitted.base.points, ...recipe.auxiliaries },
    planes: recipe.planes,
    section: { ...admitted.base.section!, goalCorners: recipe.goalCorners },
  });
  const facts = new Map<string, { claim: Claim; ref: EvidenceRef }>();
  const patterns = new Map<string, { claim: Claim; ref: EvidenceRef }>();
  const archive: Record<string, Application> = {};
  const done = new Set<string>();
  let progress = true;
  while (progress) {
    progress = false;
    for (const demand of recipe.demands) {
      const key = stableKey(demand.binding);
      if (done.has(key) || !demand.facts.every((pattern) => patterns.has(factShape(pattern)))) continue;
      // Patterns identify the demanded quantity; only checked producer outputs supply its value.
      const selected = demand.facts.map((pattern) => patterns.get(factShape(pattern))!);
      const rule = SECTION_RULES.find((entry) => entry.id === demand.binding.kind)!;
      const checked = rule.check(
        snapshot,
        demand.binding,
        selected.map((entry) => entry.claim),
      );
      if (!checked) throw Error(`The declared ${demand.binding.kind} does not replay`);
      const payload = {
        snapshot: snapshot.id,
        rule: rule.id,
        revision: rule.revision,
        binding: demand.binding,
        premises: selected.map((entry) => entry.ref),
        outputs: checked.outputs,
        introduces: checked.introduces,
      };
      const app = { ...payload, id: applicationId(payload) };
      archive[app.id] = app;
      app.outputs.forEach((claim, output) => {
        const entry = { claim, ref: { app: app.id, output, fact: factKey(claim) } };
        if (!facts.has(factKey(claim))) facts.set(factKey(claim), entry);
        if (!patterns.has(factShape(claim))) patterns.set(factShape(claim), entry);
      });
      done.add(key);
      progress = true;
    }
  }
  const boundary = facts.get(factKey({ kind: 'section-boundary', plane: recipe.question.plane, cycle: recipe.cycle }))!;
  if (!boundary) throw Error('The declared contour is incomplete');
  const ancestors = new Set<string>();
  const visit = (id: string) => {
    if (ancestors.has(id)) return;
    ancestors.add(id);
    archive[id].premises.forEach((ref) => visit(ref.app));
  };
  visit(boundary.ref.app);
  const verified = replay(
    snapshot,
    { root: boundary.ref, applications: [...ancestors] },
    archive,
    SECTION_RULES,
    { auxiliaries: 8, goalCorners: recipe.goalCorners.length },
    SECTION_AUTHORITY,
    {
      context: admitted.context,
      goalPolicy: { id: 'complete-native-face-contour', accept: (_s, proof) => proof.root.fact === boundary.ref.fact },
    },
  );
  return { snapshot, archive, boundary, verified };
}
