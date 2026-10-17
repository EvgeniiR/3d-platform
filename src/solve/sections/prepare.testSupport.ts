/** Admission-only finite inventories. These fixtures deliberately contain no theorem demands or accepted proofs. */
import { templateScene } from '../../test/scenes';
import { addPoint } from '../../model/sceneObjects';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { auxiliaryId, freezeSnapshot, planeId, semanticPlaneId } from '../claim/identity';
import type { LineRef, PointDefinition, PointRecord, ProofSnapshot, SnapshotInput, Triple } from '../claim/types';
import { planeOfSlot, planeRecordOf } from '../givenPlane';
import { createFigureSnapshot } from '../rules/figureSources';
import { sectionNativeFaces } from '../rules/sectionIncidence';
import { sectionCapability, sectionPlaneRecord } from '../rules/sectionSources';
import type { SolveInput } from '../types';
import type { SectionPlanner, SectionTraceEvent } from './types';

export function sectionInput(family: 'cube' | 'pyramid' = 'cube', t = '1/3', size = '6'): SolveInput {
  let scene = templateScene(family, family === 'cube' ? { a: size } : { n: '4', a: size, h: size });
  const added = addPoint(scene, {
    name: family === 'cube' ? 'K' : 'M',
    role: 'aux',
    def: family === 'cube' ? { kind: 'on-line', a: 'A', b: 'A1', t } : { kind: 'midpoint', a: 'S', b: 'B' },
  });
  scene = added.scene;
  return assembleSolveInput({
    scene,
    taskKind: 'section',
    slots: {
      target: ['figure'],
      plane:
        family === 'cube'
          ? { form: 'parallel-plane', refs: ['K', 'A1', 'B', 'C1'] }
          : { form: 'parallel-line', refs: ['M', 'C', 'B', 'D'] },
    },
  });
}
export function rebuild(snapshot: ProofSnapshot, changes: Partial<SnapshotInput> = {}): ProofSnapshot {
  const { id: _id, ...data } = snapshot;
  return freezeSnapshot({ ...data, ...changes });
}
export function sectionBase(input = sectionInput()): ProofSnapshot {
  const given = planeOfSlot(input, 'plane');
  if (typeof given === 'string') throw new Error(given);
  const ref = planeRecordOf(given),
    record = sectionPlaneRecord(ref)!;
  const plane = semanticPlaneId(record);
  const base = createFigureSnapshot(input.scene!, [...new Set(ref.refs)].sort(), { [plane]: record }, {})!;
  return rebuild(base, {
    admission: { ...base.admission!, question: { kind: 'section', plane: ref } },
    section: { kind: 'section', plane, goalCorners: [] },
  });
}
export const inventoryFixture: SectionPlanner = ({ base, question }) => {
  const cap = sectionCapability(base);
  if (!cap || (cap.family !== 'cube-parallel-triangle' && cap.family !== 'pyramid-midpoint-diagonal')) return [];
  const auxiliaries: Record<string, PointRecord & { origin: 'auxiliary' }> = {};
  function add(definition: PointDefinition): string {
    const id = auxiliaryId(definition);
    auxiliaries[id] = { origin: 'auxiliary', definition };
    return id;
  }
  if (cap.family === 'cube-parallel-triangle') {
    const { A, B, C, A1, C1, D1, K } = cap.roles;
    const P = add({ kind: 'parallel-intersection', through: K, direction: [A1, B], carrier: [A, B] });
    const Q = add({ kind: 'parallel-intersection', through: P, direction: [A, C], carrier: [B, C] });
    const R = add({ kind: 'parallel-intersection', through: Q, direction: [B, C1], carrier: [C, C1] });
    const U = add({ kind: 'parallel-intersection', through: R, direction: [A1, B], carrier: [D1, C1] });
    const V = add({ kind: 'parallel-intersection', through: U, direction: [A, C], carrier: [A1, D1] });
    return [
      {
        id: 'admission-fixture.cube',
        question,
        cycle: [K, P, Q, R, U, V],
        auxiliaries,
        goalCorners: [
          { point: P, edge: [A, B] },
          { point: Q, edge: [B, C] },
          { point: R, edge: [C, C1] },
          { point: U, edge: [D1, C1] },
          { point: V, edge: [A1, D1] },
        ],
        planes: {},
        ruleIds: [],
        demands: [],
        traceEvents: [],
      },
    ];
  }
  const { A, B, C, D, S, M } = cap.roles;
  const N = add({ kind: 'parallel-intersection', through: M, direction: [B, D], carrier: [S, D] });
  add({ kind: 'midpoint', a: A, b: C });
  const T = add({ kind: 'midpoint', a: M, b: N });
  add({ kind: 'midpoint', a: S, b: A });
  const P = add({ kind: 'line-intersection', first: [C, T], second: [S, A] });
  return [
    {
      id: 'admission-fixture.pyramid',
      question,
      cycle: [P, M, C, N],
      auxiliaries,
      goalCorners: [
        { point: N, edge: [S, D] },
        { point: P, edge: [S, A] },
      ],
      planes: {},
      ruleIds: [],
      demands: [],
      traceEvents: [],
    },
  ];
};
export function sectionSnapshot(family: 'cube' | 'pyramid' = 'cube'): ProofSnapshot {
  const input = sectionInput(family),
    base = sectionBase(input);
  const [recipe] = inventoryFixture({
    base,
    context: { chapter: 'perpendicularity', method: 'synthetic', allowBeyondSyllabus: false },
    question: base.section!,
  });
  const figure = createFigureSnapshot(input.scene!, base.admission!.selected, base.planes, recipe.auxiliaries)!;
  return rebuild(figure, { admission: base.admission, section: { ...base.section!, goalCorners: recipe.goalCorners } });
}

/** Admission inventory only: semantic meet definitions, without theorem demands or derived shares. */
export const homotheticInventoryFixture: SectionPlanner = ({ base, question }) => {
  const cap = sectionCapability(base);
  if (cap?.family !== 'homothetic-section') return [];
  const auxiliaries: Record<string, PointRecord & { origin: 'auxiliary' }> = {};
  const cycle = cap.rays.map((r) => r.given);
  const n = cycle.length,
    start = cycle.findIndex((p) => p !== null);
  for (let step = 1; step < n; step++) {
    const i = (start + step) % n,
      prev = (i + n - 1) % n;
    if (cycle[i]) continue;
    const definition: PointDefinition = {
      kind: 'parallel-intersection',
      through: cycle[prev]!,
      direction: [cap.reference[prev], cap.reference[i]],
      carrier: cap.rays[i].edge,
    };
    const id = auxiliaryId(definition);
    auxiliaries[id] = { origin: 'auxiliary', definition };
    cycle[i] = id;
  }
  const complete = cycle as string[];
  const native = sectionNativeFaces(base.figure!);
  const onFace = (edge: LineRef, face: readonly string[]) => edge.every((p) => face.includes(p));
  const faces = complete.map((_p, i) => native.find((f) => onFace(cap.rays[i].edge, f) && onFace(cap.rays[(i + 1) % n].edge, f))!);
  const planes = Object.fromEntries(
    faces.map((f) => [planeId(f.slice(0, 3) as unknown as Triple), { triple: f.slice(0, 3) as unknown as Triple }]),
  );
  const traceEvents: SectionTraceEvent[] = [];
  for (let step = 0; step < n; step++) {
    const i = (start + step) % n,
      j = (i + 1) % n;
    const carrier = planeId(faces[i].slice(0, 3) as unknown as Triple);
    traceEvents.push(
      cap.rays[j].given
        ? { kind: 'join', carrier, through: [complete[i], complete[j]], target: complete[j], edge: cap.rays[j].edge }
        : {
            kind: 'parallel',
            carrier,
            through: complete[i],
            along: [cap.reference[i], cap.reference[j]],
            target: complete[j],
            edge: cap.rays[j].edge,
          },
    );
  }
  return [
    {
      id: 'homothetic-admission-only',
      question,
      cycle: complete,
      goalCorners: cap.rays.flatMap((r, i) => (r.given ? [] : [{ point: complete[i], edge: r.edge }])),
      auxiliaries,
      planes,
      traceEvents,
      demands: [],
      ruleIds: [],
    },
  ];
};
