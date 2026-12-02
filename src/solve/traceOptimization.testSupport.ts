/** Real source discovery and independent replay for trace-continuation regressions. */
import { replay } from './claim/replay';
import { SECTION_AUTHORITY } from './rules/sectionSources';
import { checkedSectionBoundary } from './sections/boundary.testSupport';
import { sectionConstructionGoalPolicy } from './sections/goalPolicy';
import { SECTION_RULES } from './sections/registry';
import { sectionTraceProofCertificate } from './sections/traceCertificate';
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

/** Read the actual checked boundary; this view neither proposes nor executes a theorem program. */
export function checkedTraceBoundary(input: SolveInput) {
  const issued = checkedSectionBoundary({ ...input, method: 'traces' });
  const { snapshot, proof, candidate, store, context, limits } = issued;
  const certificate = sectionTraceProofCertificate(snapshot, proof);
  if (!certificate) throw Error('The checked boundary has no trace certificate');
  const verified = replay(snapshot, candidate, store, SECTION_RULES, limits, SECTION_AUTHORITY, {
    context,
    goalPolicy: sectionConstructionGoalPolicy(snapshot, context),
  });
  const introduced = new Set(proof.applications.flatMap((app) => app.introduces));
  const goalCorners = snapshot.section!.goalCorners.filter(({ point }) => introduced.has(point)).length;
  return {
    snapshot,
    archive: store,
    boundary: store[certificate.boundaryApplication],
    verified,
    cycle: certificate.cycle,
    events: certificate.events.map(({ event }) => event),
    exteriorCount: introduced.size - goalCorners,
  };
}
