import { expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { addPoint } from '../../model/sceneObjects';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { factKey } from '../claim/identity';
import { application, ref } from '../claim/core.testSupport';
import { replay } from '../claim/replay';
import { checkedSectionBoundary } from '../sections/boundary.testSupport';
import { SECTION_AUTHORITY } from './sectionSources';
import { SECTION_RULES } from '../sections/registry';
import { sectionNativeFaces } from './sectionIncidence';
import { cubeMidpointChords } from './cubeMidpointChords';
import type { Claim, Square } from '../claim/types';

it.each(['4', 'sqrt(2)'])('checks cube midpoint chord congruence from original face and division evidence at scale %s', (a) => {
  let scene = templateScene('cube', { a });
  for (const [name, first, second] of [
    ['M', 'A', 'B'],
    ['N', 'B', 'C'],
    ['K', 'C', 'C1'],
  ])
    scene = addPoint(scene, { name, role: 'aux', def: { kind: 'midpoint', a: first, b: second } }).scene;
  const source = checkedSectionBoundary(assembleSolveInput({ scene, taskKind: 'section', slots: { plane: ['M', 'N', 'K'] } }));
  const claims = source.proof.applications.flatMap((app) => app.outputs);
  const boundary = claims.find((claim): claim is Extract<Claim, { kind: 'section-boundary' }> => claim.kind === 'section-boundary')!;
  const binding = { kind: 'section.cube-midpoint-chords' as const, plane: boundary.plane, cycle: boundary.cycle };
  const premises = [
    boundary,
    ...sectionNativeFaces(source.snapshot.figure!).map((cycle) =>
      claims.find((claim) => factKey(claim) === factKey({ kind: 'square', cycle: cycle as Square }))!,
    ),
    ...boundary.cycle.map((point) => claims.find((claim) => claim.kind === 'division' && claim.point === point)!),
  ];
  expect(premises.every(Boolean)).toBe(true);
  const checked = cubeMidpointChords.check(source.snapshot, binding, premises);
  expect(checked).not.toBeNull();
  if (!checked) throw Error('Missing original midpoint-chord lemma');
  expect(checked.outputs).toHaveLength(10);
  expect(checked.outputs.every((claim) => claim.kind === 'equal-length')).toBe(true);
  for (let index = 0; index < premises.length; index++)
    expect(
      cubeMidpointChords.check(
        source.snapshot,
        binding,
        premises.filter((_claim, at) => at !== index),
      ),
    ).toBeNull();
  const evidence = new Map(
    source.proof.applications.flatMap((app) => app.outputs.map((claim, index) => [factKey(claim), ref(app, index)] as const)),
  );
  const lemma = application(
    source.snapshot,
    binding,
    premises.map((claim) => evidence.get(factKey(claim))!),
    checked.outputs,
  );
  const replayed = replay(
    source.snapshot,
    { root: ref(lemma), applications: [...source.proof.applications.map((app) => app.id), lemma.id] },
    { ...source.store, [lemma.id]: lemma },
    SECTION_RULES,
    source.limits,
    SECTION_AUTHORITY,
    {
      context: source.context,
      goalPolicy: { id: 'test.original-cube-chord', accept: (_snapshot, proof) => proof.root.fact === ref(lemma).fact },
    },
  );
  expect(replayed.ok, replayed.ok ? '' : replayed.error).toBe(true);
  const reordered = { ...binding, cycle: [binding.cycle[0], binding.cycle[2], binding.cycle[1], ...binding.cycle.slice(3)] };
  expect(cubeMidpointChords.check(source.snapshot, reordered, premises)).toBeNull();
});
