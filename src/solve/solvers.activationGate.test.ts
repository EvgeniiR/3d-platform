import { createExtensibleInferenceWorkspace } from './claim/inferenceWorkspace';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setAppLocale } from '../i18n/locale';
import { LIBRARY } from '../tasks/library';
import { libraryInput, supportedLibraryMethods } from '../tasks/libraryCorpus.testSupport';
import * as preparation from './pointPlane/prepare';
import * as framework from './pointPlane/solve';
import * as coordinate from './coordinate';
import * as lettering from './cueLabels';
import { solve, solveAmong } from './solvers';
import { givenPlane } from './givenPlane';
import { getMethodOptions } from './methods';
import { callsForMethod } from './refusalProbe.testSupport';
import { replay } from './claim/replay';
import { pointPlaneArgument } from './pointPlane/argument';
import { FIGURE_AUTHORITY } from './rules/figureSources';
import { pointPlaneMethodPolicy } from './pointPlane/pointPlaneMethodPolicy';
import type { SearchStats } from './claim/types';
import { answerKey, type SolveInput } from './types';

const activation = vi.hoisted(() => ({ enabled: false, production: false }));
vi.mock('./rules/pointPlaneRegistry', async (original) => {
  const actual = await original<typeof import('./rules/pointPlaneRegistry')>();
  activation.production = actual.POINT_PLANE_ACTIVATION_ENABLED;
  activation.enabled = activation.production;
  return {
    ...actual,
    get POINT_PLANE_ACTIVATION_ENABLED() {
      return activation.enabled;
    },
  };
});

function fixture(id = 'school-pyramid4-centre-face-distance'): SolveInput {
  const task = LIBRARY.find((entry) => entry.id === id)!;
  const input = libraryInput(task).input;
  return { ...input, slots: { ...input.slots }, method: 'synthetic' };
}
const stats: SearchStats = {
  proposals: 0,
  combinations: 0,
  expansions: 0,
  goals: 0,
  applications: 0,
  facts: 0,
  discarded: 0,
  pruned: [],
  caps: [],
};

beforeEach(() => {
  activation.enabled = true;
});
afterEach(() => {
  activation.enabled = activation.production;
  setAppLocale('ru');
  vi.restoreAllMocks();
});

describe('point-plane activation boundary', () => {
  // Mathematical work selects the argument; the number of printed steps is the route's, measured by the optimality gate.
  it.each(['school-prism3-oblique-plane-distance'] as const)(
    'returns independently checked application provenance without applying the coordinate finisher for %s',
    (id) => {
      expect(activation.production).toBe(true);
      const letter = vi.spyOn(lettering, 'letterBuiltPoints');
      const search = vi.spyOn(framework, 'solvePreparedPointPlane');
      const outcome = solve('distance-point-plane', fixture(id));
      expect(outcome.ok).toBe(true);
      if (!outcome.ok) throw new Error(outcome.error);
      expect(outcome.diagnostics?.kind).toBe('semantic-proof');
      if (outcome.diagnostics?.kind !== 'semantic-proof') throw new Error('Expected school proof diagnostics');
      const proof = outcome.diagnostics!.proof;
      expect(proof.context).toEqual({ chapter: 'volumes', method: 'synthetic', allowBeyondSyllabus: false });
      const applications = new Map(proof.applications.map((application) => [application.id, application]));
      const conclusion = applications.get(proof.root.app)!.outputs[proof.root.output];
      expect(conclusion).toMatchObject({ kind: 'distance-sq', point: fixture(id).slots.point[0].id });
      expect(
        Object.values(outcome.diagnostics!.blocks)
          .flat()
          .every((id) => applications.has(id)),
      ).toBe(true);
      const assigned = Object.values(outcome.diagnostics!.blocks).flat();
      expect(new Set(assigned)).toEqual(new Set(applications.keys()));
      expect(assigned).toHaveLength(applications.size);
      expect(Object.keys(outcome.diagnostics!.blocks)).toHaveLength(outcome.solution.steps.length);
      const raw: framework.PointPlaneOutcome = search.mock.results[0].value;
      if (raw.status !== 'proved') throw Error('The public proof must retain its independent certificate');
      expect(proof).toBe(raw.checkedProof);
      const prepared = preparation.preparePointPlane(fixture(id));
      if (prepared.status !== 'ready') throw Error('The source must remain admitted');
      const { rules } = pointPlaneArgument(prepared);
      expect(createExtensibleInferenceWorkspace(prepared.source, proof.context, rules, FIGURE_AUTHORITY).extend(raw.snapshot)).toEqual({
        ok: true,
      });
      const checked = replay(raw.snapshot, raw.proof, raw.applications, rules, undefined, FIGURE_AUTHORITY, {
        context: proof.context,
        goalPolicy: pointPlaneMethodPolicy(raw.snapshot, prepared.question, raw.argumentPlan),
      });
      expect(checked.ok, checked.ok ? undefined : checked.error).toBe(true);
      expect(letter).not.toHaveBeenCalled();
      const coordinate = solve('distance-point-plane', { ...fixture(id), method: 'coordinate' });
      if (!coordinate.ok) throw Error(coordinate.error);
      expect(answerKey(outcome.solution)).toBe(answerKey(coordinate.solution));
    },
  );

  it('refuses without search while activation is disabled', () => {
    activation.enabled = false;
    const prepare = vi.spyOn(preparation, 'preparePointPlane');
    expect(solve('distance-point-plane', fixture()).ok).toBe(false);
    expect(prepare).not.toHaveBeenCalled();
  });

  it.each(['budget', 'pruned', 'closure-exhausted'] as const)(
    'refuses an admitted %s failure without substituting another argument',
    (reason) => {
      const input = fixture();
      const prepare = vi.spyOn(preparation, 'preparePointPlane');
      const search = vi
        .spyOn(framework, 'solvePreparedPointPlane')
        .mockReturnValue({ status: 'not-found', reason, stats, applications: {}, planDiagnostics: [] });
      const outcome = solve('distance-point-plane', input);
      expect(outcome.ok).toBe(false);
      // The refusal also probes the volume method for its advice; the synthetic path is prepared and searched once.
      const preparations = callsForMethod(prepare, 'synthetic');
      expect(preparations).toHaveLength(1);
      const prepared = preparations[0].result;
      expect(prepared.status).toBe('ready');
      const searches = callsForMethod(search, 'synthetic');
      expect(searches).toHaveLength(1);
      expect(searches[0].args[0]).toBe(prepared);
      if (outcome.ok) throw new Error('An exhausted proof search must refuse');
      expect(outcome.error).toContain('полное школьное доказательство');
      expect(outcome.error).not.toContain('Поиск');
      expect(solve('distance-point-plane', { ...input })).toEqual(outcome);
      expect(callsForMethod(prepare, 'synthetic')).toHaveLength(1);
      expect(callsForMethod(search, 'synthetic')).toHaveLength(1);
    },
  );

  it('refuses an unsupported explicit route without substituting a default proof', () => {
    const input = fixture();
    input.route = { kind: 'plane', points: input.slots.plane.map((point) => point.id) };
    const search = vi.spyOn(framework, 'solvePreparedPointPlane');
    const outcome = solve('distance-point-plane', input);
    // Only the probes of the other methods (saved route dropped) may search; the routed synthetic path never does.
    expect(callsForMethod(search, 'synthetic')).toHaveLength(0);
    expect(outcome.ok).toBe(false);
    if (outcome.ok) throw new Error('The saved route must be respected');
    expect(outcome.error).toContain('Сохранённое построение не даёт здесь полного вывода');
  });

  it.each(['synthetic', 'volume'] as const)('does not ignore a saved route for an evident %s answer', (method) => {
    const input = fixture();
    const outcome = solve('distance-point-plane', {
      ...input,
      method,
      slots: { ...input.slots, point: [input.slots.plane[0]] },
      route: { kind: 'plane', points: input.slots.plane.map((point) => point.id) },
    });
    expect(outcome.ok).toBe(false);
    if (outcome.ok) throw new Error('An explicit route must not be ignored');
    expect(outcome.error).toContain('Сохранённое построение не даёт здесь полного вывода');
  });

  it('preserves the proof for an explicit ordinary three-point plane and refuses a mismatched carrier', () => {
    const input = fixture();
    const points = input.slots.plane;
    const plane = givenPlane({ refs: points.map((point) => point.id) }, new Map(points.map((point) => [point.id, point])));
    if (typeof plane === 'string') throw new Error(plane);
    const outcome = solve('distance-point-plane', { ...input, planes: { plane } });
    const ordinary = solve('distance-point-plane', input);
    expect(outcome.ok, outcome.ok ? '' : outcome.error).toBe(true);
    if (!outcome.ok || !ordinary.ok) throw new Error('Equivalent three-point carriers must be admitted');
    expect(answerKey(outcome.solution)).toBe(answerKey(ordinary.solution));
    expect(outcome.diagnostics?.kind).toBe('semantic-proof');
    expect(outcome.diagnostics?.proof).toEqual(ordinary.diagnostics?.proof);
    const mismatched = solve('distance-point-plane', {
      ...input,
      planes: { plane: { ...plane, through: [input.slots.point[0], ...plane.through.slice(1)] } },
    });
    expect(mismatched.ok).toBe(false);
    if (!mismatched.ok) expect(mismatched.error).toContain('Положение используемых точек не согласуется с их построениями');
  });

  it.each(['segment-length', 'triangle-area', 'tetrahedron-volume', 'solid-volume', 'section'] as const)(
    'offers the activated %s family in the method chooser and answers as the coordinate method does',
    (kind) => {
      const task = LIBRARY.find((entry) => entry.kind === kind && supportedLibraryMethods(entry).includes('synthetic'))!;
      expect(task).toBeDefined();
      const input = libraryInput(task).input;
      const geometric = getMethodOptions(kind, input).find((option) => option.method === 'synthetic')!;
      expect(geometric.available, geometric.reason).toBe(true);
      const exact = solve(kind, { ...input, method: 'coordinate' });
      expect(exact.ok).toBe(true);
      const outcome = solve(kind, { ...input, method: 'synthetic' });
      expect(outcome.ok, outcome.ok ? '' : outcome.error).toBe(true);
      if (!exact.ok || !outcome.ok) return;
      expect(answerKey(outcome.solution)).toBe(answerKey(exact.solution));
      expect(outcome.diagnostics?.kind).toBe('semantic-proof');
    },
  );

  it('words an admitted refusal in English without exposing search internals', () => {
    setAppLocale('en');
    vi.spyOn(framework, 'solvePreparedPointPlane').mockReturnValue({
      status: 'not-found',
      reason: 'budget',
      stats,
      applications: {},
      planDiagnostics: [],
    });
    const outcome = solve('distance-point-plane', fixture());
    expect(outcome.ok).toBe(false);
    if (outcome.ok) throw new Error('The bounded proof search must refuse');
    expect(outcome.error).toContain('A complete school proof for the distance');
    expect(outcome.error.split('. ')[0]).not.toMatch(/[А-Яа-яЁё]/);
    expect(outcome.error).not.toMatch(/search|budget|prun/i);
  });

  it('keeps an edited native figure outside the verified source domain', () => {
    const input = fixture();
    const scene = structuredClone(input.scene!);
    const native = scene.points.find((point) => point.role === 'vertex')!;
    native.def = { kind: 'coords', x: '100', y: '0', z: '0' };
    const search = vi.spyOn(framework, 'solvePreparedPointPlane');
    const outcome = solve('distance-point-plane', { ...input, scene });
    expect(outcome.ok).toBe(false);
    if (outcome.ok) throw new Error('An edited source needs an admitted proof');
    expect(outcome.error).toContain('одних координат вершин для него недостаточно');
    expect(search).not.toHaveBeenCalled();
  });

  it('retains the native tetrahedron-height volume refusal within the framework', () => {
    const input = { ...fixture('school-tetrahedron-height'), method: 'volume' as const };
    const outcome = solve('distance-point-plane', input);
    expect(outcome.ok).toBe(false);
    if (outcome.ok) throw new Error('The native tetrahedron height has no admitted volume route');
    expect(outcome.error).toContain('не даёт независимого вычисления');
  });

  it('validates fields and method scope before preparing a semantic proof', () => {
    const prepare = vi.spyOn(preparation, 'preparePointPlane');
    const missing = fixture();
    expect(solve('distance-point-plane', { ...missing, slots: { ...missing.slots, point: [] } }).ok).toBe(false);
    expect(solveAmong('distance-point-plane', { ...fixture(), method: 'traces' }, ['coordinate']).ok).toBe(false);
    expect(prepare).not.toHaveBeenCalled();
  });

  it('answers incidence before any semantic search, including for the volume method', () => {
    const prepare = vi.spyOn(preparation, 'preparePointPlane');
    const input = fixture();
    const outcome = solve('distance-point-plane', { ...input, method: 'volume', slots: { ...input.slots, point: [input.slots.plane[0]] } });
    expect(outcome.ok && outcome.solution.answerTex).toBe('d = 0');
    expect(prepare).not.toHaveBeenCalled();
    expect(outcome).not.toHaveProperty('diagnostics');
  });

  it('leaves the coordinate method outside semantic dispatch', () => {
    const prepare = vi.spyOn(preparation, 'preparePointPlane');
    const exact = vi.spyOn(coordinate, 'solveCoordinate');
    expect(solve('distance-point-plane', { ...fixture(), method: 'coordinate' }).ok).toBe(true);
    expect(prepare).not.toHaveBeenCalled();
    expect(exact).toHaveBeenCalledTimes(1);
  });
});
