import { afterEach, expect, it, vi } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { parseExact } from '../../math/parse';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { templateScene } from '../../test/scenes';
import { applicationId, factKey, freezeSnapshot, planeId } from '../claim/identity';
import { replay } from '../claim/replay';
import { buildRenderPlan } from '../claim/render';
import { auditSemanticPublication, renderSemanticProof } from '../claim/semanticPublication';
import type { Claim, ProofSnapshot } from '../claim/types';
import { reconstructArgument } from '../argumentSelection/reconstruct';
import { createArgumentOperation } from '../argumentSelection/operation';
import { mathematicalSourceFingerprint, prepareArgumentOwners } from '../argumentSelection/source';
import { ARGUMENT_PROFILE } from '../argumentSelection/types';
import * as discovery from '../planning/incrementalSearch';
import { fragmentFixture } from '../templates/dihedralRealization.testSupport';
import { createFigureSnapshot } from './figureSources';
import { incrementalAngleRoots } from './incrementalAngles';
import { angleDihedralHalfPlane } from './linearAngle';
import { sourceAdmit } from './pilotSources';

afterEach(() => {
  setAppLocale('ru');
  vi.restoreAllMocks();
});

it('independently replays and explains the retained half-plane carrier port in both languages', () => {
  const carrier = planeId(['A', 'B', 'D']);
  const snapshot = createFigureSnapshot(
    templateScene('cube', { a: '3' }),
    [],
    {
      [carrier]: { triple: ['A', 'B', 'D'] },
    },
    {},
  )!;
  const inputs: Claim[] = [
    {
      kind: 'angle',
      target: { kind: 'dihedral', edge: ['A', 'B'], first: 'D', second: 'C1' },
      value: { cosSquared: parseExact('1/2'), cosSign: 1 },
    },
    { kind: 'in-plane', point: 'C', plane: carrier },
  ];
  const f = fragmentFixture(
    snapshot,
    inputs,
    { kind: 'angle.dihedral-half-plane', edge: ['A', 'B'], first: 'C', second: 'C1', firstSame: 'D', secondSame: 'C1' },
    angleDihedralHalfPlane,
  );
  expect(f.root.revision).toBe(2);
  expect(f.root.premises).toHaveLength(2);
  for (const change of [
    { revision: 2, premises: f.root.premises.slice(0, 1) },
    { revision: 2, premises: f.root.premises.map((ref, at) => (at === 1 ? { ...ref, fact: 'forged-membership' } : ref)) },
    { revision: 1, premises: f.root.premises },
  ]) {
    const { id: _oldId, ...header } = f.root;
    const payload = { ...header, ...change },
      corrupt = { ...payload, id: applicationId(payload) };
    const parents = f.proof.applications.filter((app) => change.premises.some((ref) => ref.app === app.id));
    const apps = [...parents, corrupt];
    const checked = replay(
      f.snapshot,
      {
        root: { app: corrupt.id, output: 0, fact: factKey(corrupt.outputs[0]) },
        applications: apps.map((app) => app.id),
      },
      Object.fromEntries(apps.map((app) => [app.id, app])),
      f.rules,
      {},
      { validate: () => true },
      { context: f.proof.context },
    );
    expect(checked.ok).toBe(false);
  }
  for (const locale of ['ru', 'en'] as const) {
    setAppLocale(locale);
    const rendered = renderSemanticProof(
      f.snapshot,
      f.proof,
      buildRenderPlan(f.snapshot, f.proof, [sourceAdmit, angleDihedralHalfPlane]),
    ).rendered;
    expect(auditSemanticPublication(f.snapshot, f.proof, rendered, rendered.steps)?.gaps).toEqual([]);
    const note = rendered.steps.map((step) => step.note).join(' ');
    expect(note).toContain(locale === 'ru' ? 'принадлежит плоскости' : 'belongs to plane');
    expect(note).toContain(locale === 'ru' ? 'по ту же сторону' : 'on the same side');
  }
});

it('explicitly refuses historical half-plane selections without reconstructing missing mathematical evidence', () => {
  const input = {
    ...assembleSolveInput({
      scene: templateScene('cube', { a: '3' }),
      taskKind: 'dihedral-edge',
      slots: { edge: ['A', 'B'], p1: ['C'], p2: ['C1'] },
    }),
    method: 'synthetic' as const,
  };
  const owner = prepareArgumentOwners('dihedral-edge', input, createArgumentOperation())[0];
  expect(owner).toBeDefined();
  const intent = {
    profile: ARGUMENT_PROFILE,
    kind: 'dihedral-edge',
    context: owner.context,
    route: null,
    sourceFingerprint: mathematicalSourceFingerprint(owner.snapshot, owner.context, owner.goal),
    owner: owner.descriptor,
    nodes: [
      {
        rule: 'angle.dihedral-half-plane',
        revision: 1,
        binding: { kind: 'angle.dihedral-half-plane', edge: ['A', 'B'], first: 'C', second: 'C1', firstSame: 'D', secondSame: 'C1' },
        premises: [],
        outputs: [owner.goal],
        introduces: [],
      },
    ],
    root: { producer: 0, output: 0 },
    goal: owner.goal,
  };
  const search = vi.spyOn(discovery, 'createIncrementalSearch').mockImplementation(() => {
    throw Error('No rediscovery');
  });
  const restored = reconstructArgument('dihedral-edge', input, intent, createArgumentOperation());
  expect(restored).toMatchObject({ status: 'unsupported', reason: 'half-plane-membership-required' });
  expect(search).not.toHaveBeenCalled();
});

it('opens the original carrier membership as a proposer obligation rather than certifying it from the snapshot', () => {
  const base = planeId(['A', 'B', 'D']);
  let snapshot: ProofSnapshot = createFigureSnapshot(
    templateScene('cube', { a: '3' }),
    [],
    {
      [base]: { triple: ['A', 'B', 'D'] },
    },
    {},
    'definition-arena-v1',
  )!;
  let work = 0;
  const cursor = incrementalAngleRoots({
    goal: { kind: 'angle', target: { kind: 'dihedral', edge: ['A', 'B'], first: 'D', second: 'C1' } },
    snapshot: () => snapshot,
    points: () => Object.keys(snapshot.points),
    spend: () => ++work < 1024,
  });
  let event = cursor.next();
  while (!event.done) {
    if (event.value.kind === 'row' && event.value.obligation.binding.kind === 'angle.dihedral-half-plane') {
      const obligation = event.value.obligation,
        binding = obligation.binding;
      expect(binding).toMatchObject({ first: 'D', firstSame: 'C' });
      expect(obligation.premises).toEqual([
        { kind: 'angle', target: { kind: 'dihedral', edge: ['A', 'B'], first: 'C', second: 'C1' } },
        { kind: 'in-plane', point: 'D', plane: planeId(['A', 'B', 'C']) },
      ]);
      expect(snapshot.planes[planeId(['A', 'B', 'C'])]).toBeDefined();
      return;
    }
    if (event.value.kind === 'acquire' && event.value.request.kind === 'plane') {
      const triple = event.value.request.triple,
        id = planeId(triple);
      snapshot = freezeSnapshot({ ...snapshot, planes: { ...snapshot.planes, [id]: { triple } } });
      event = cursor.next(id);
    } else event = cursor.next(null);
  }
  throw Error('Expected the original half-plane replacement obligation');
});
