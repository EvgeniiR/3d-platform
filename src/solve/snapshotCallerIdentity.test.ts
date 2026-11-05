import { deserialize, serialize } from 'node:v8';
import { afterEach, expect, it, vi } from 'vitest';
import { addPoint } from '../model/sceneObjects';
import { templateScene } from '../test/scenes';
import { findLibraryTask, loadLibraryTask } from '../tasks/library';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { freezeSnapshot, hasSnapshotIdentity, immutable, isImmutableData, stableKey } from './claim/identity';
import { resolvePoint } from './claim/truth';
import type { ProofSnapshot } from './claim/types';
import { prepareHomotheticDiagonalDivision } from './homotheticDiagonalDivision';
import { prepareParallelPlaneDivision } from './parallelPlaneDivision';
import { ConstructionProgram } from './planning/constructionProgram';
import { SECTION_AUTHORITY } from './rules/sectionSources';
import { planeOfSlot } from './givenPlane';
import { segmentMeetsPlane } from './segmentPlane';
import { prepareTraceContinuation } from './traceSchoolContinuation';
import { traceOnPlane } from './traces';

afterEach(() => vi.restoreAllMocks());

function divisionInput(homothetic: boolean) {
  let scene = templateScene('box', { a: '2/3', b: '7/3', c: '5/2' });
  const edges = homothetic
    ? [
        ['A', 'B'],
        ['A', 'D'],
        ['A', 'A1'],
      ]
    : [
        ['A', 'A1'],
        ['B', 'B1'],
        ['C', 'C1'],
      ];
  for (const [at, [a, b]] of edges.entries())
    scene = addPoint(scene, {
      name: ['K', 'L', 'M'][at],
      role: 'aux',
      def: { kind: 'on-line', a, b, t: homothetic ? '1/2' : '1/3' },
    }).scene;
  return {
    ...assembleSolveInput({
      scene,
      taskKind: 'segment-plane-ratio',
      slots: { from: ['A'], to: [homothetic ? 'C' : 'C1'], plane: ['K', 'L', 'M'] },
    }),
    method: 'synthetic' as const,
    chapter: 'parallelism' as const,
  };
}
function parallel() {
  const prepared = prepareParallelPlaneDivision('segment-plane-ratio', divisionInput(false));
  if (!prepared) throw Error('Missing parallel plane fixture');
  return prepared;
}
function homothetic() {
  const prepared = prepareHomotheticDiagonalDivision('segment-plane-ratio', divisionInput(true));
  if (!prepared) throw Error('Missing homothetic diagonal fixture');
  return prepared;
}
function retainedTrace() {
  const task = findLibraryTask('supplement1-box-plane-cm-b1d')!,
    loaded = loadLibraryTask(task);
  if (!loaded.ok) throw Error(loaded.error);
  const input = {
    ...assembleSolveInput({ scene: loaded.loaded.scene, taskKind: task.kind, slots: loaded.loaded.slots }),
    method: 'traces' as const,
  };
  const field = planeOfSlot(input, 'plane');
  if (typeof field === 'string') throw Error(field);
  const meeting = segmentMeetsPlane(input.slots.from[0].position, input.slots.to[0].position, field.plane);
  if (!meeting.ok) throw Error(meeting.cause);
  const face = ['B', 'B1', 'C1', 'C'].map((id) => input.allPoints!.find((p) => p.id === id)!);
  const trace = traceOnPlane(input, { kind: 'face', points: face }, undefined, [{ at: meeting.point, name: 'K' }]);
  if (!trace.ok) throw Error(trace.error);
  const prepared = prepareTraceContinuation('segment-plane-length', input, trace, { id: 'trace-K', name: 'K', position: meeting.point });
  if (prepared.status !== 'ready') throw Error(prepared.reason);
  return prepared;
}
const fixtures = [
  ['parallel plane division', parallel],
  ['homothetic diagonal division', homothetic],
  ['retained trace continuation', retainedTrace],
] as const;

it.each(fixtures)('keeps %s content-addressed across lossless decoding and ownership admission', (_name, prepare) => {
  const prepared = prepare(),
    snapshot = prepared.snapshot;
  const decoded = deserialize(serialize(snapshot)) as ProofSnapshot;
  expect(decoded).not.toBe(snapshot);
  expect(isImmutableData(decoded)).toBe(false);
  expect(hasSnapshotIdentity(decoded)).toBe(true);
  const owned = immutable(decoded);
  expect(owned).not.toBe(snapshot);
  expect(isImmutableData(owned)).toBe(true);
  expect(hasSnapshotIdentity(owned)).toBe(true);
  const { id: _oldId, ...content } = decoded;
  expect(freezeSnapshot(content).id).toBe(snapshot.id);
  expect(SECTION_AUTHORITY.validate(owned)).toBe(true);
  expect(stableKey(owned)).toBe(stableKey(snapshot));
  expect(Object.keys(snapshot.points).some((id) => snapshot.points[id].origin === 'auxiliary')).toBe(true);
  for (const id of Object.keys(snapshot.points)) expect(resolvePoint(owned, id)).toEqual(resolvePoint(snapshot, id));
  expect(hasSnapshotIdentity(immutable({ ...decoded, id: 'snapshot:forged' }))).toBe(false);
});

it.each(fixtures)('derives %s identity from the final payload rather than the inherited planning ID', (_name, prepare) => {
  const baseline = prepare();
  const original = Object.getOwnPropertyDescriptor(ConstructionProgram.prototype, 'snapshot')!.get!;
  let reads = 0;
  const getter = vi.spyOn(ConstructionProgram.prototype, 'snapshot', 'get').mockImplementation(function (this: ConstructionProgram) {
    reads++;
    return { ...original.call(this), id: 'snapshot:unrelated-planning-view' } as ProofSnapshot;
  });
  let changed: ReturnType<typeof prepare>;
  try {
    changed = prepare();
  } finally {
    getter.mockRestore();
  }
  expect(reads).toBeGreaterThan(0);
  expect(changed.snapshot.id).toBe(baseline.snapshot.id);
  expect(stableKey(changed)).toBe(stableKey(baseline));
});
