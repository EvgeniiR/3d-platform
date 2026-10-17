import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setAppLocale } from '../i18n/locale';
import { LIBRARY } from '../tasks/library';
import { libraryInput } from '../tasks/libraryCorpus.testSupport';
import * as preparation from './pointPlane/prepare';
import * as framework from './pointPlane/solve';
import * as school from './school';
import * as coordinate from './coordinate';
import * as lettering from './cueLabels';
import * as schoolFinish from './schoolFinish';
import { solve, solveAmong } from './solvers';
import type { SearchStats } from './claim/types';
import type { SolveInput } from './types';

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

function fixture(id = 'school-pyramid4-far-vertex-face-distance'): SolveInput {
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
  // Cost and printed blocks of the cheapest checked proof; the oblique prism pays for Heron's area at its price above the altitude route.
  it.each([
    ['school-pyramid4-far-vertex-face-distance', 16, 5, false],
    ['school-prism3-oblique-plane-distance', 20, 6, true],
  ] as const)(
    'returns independently checked application provenance without running either legacy finisher for %s',
    (id, cost, blocks, byVolume) => {
      expect(activation.production).toBe(true);
      const legacy = vi.spyOn(school, 'solveSchool');
      const schoolSteps = vi.spyOn(schoolFinish, 'finishSchoolSteps');
      const letter = vi.spyOn(lettering, 'letterBuiltPoints');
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
      // Pedagogical cost selects the reviewed argument for a geometric request: the dearer volume one only where it is cheaper.
      expect(proof.cost).toBe(cost);
      expect(Object.keys(outcome.diagnostics!.blocks)).toHaveLength(blocks);
      expect(proof.applications.some((application) => application.rule === 'distance.from-volume')).toBe(byVolume);
      expect(legacy).not.toHaveBeenCalled();
      expect(schoolSteps).not.toHaveBeenCalled();
      expect(letter).not.toHaveBeenCalled();
    },
  );

  it('keeps production on the legacy path while activation is disabled', () => {
    activation.enabled = false;
    const prepare = vi.spyOn(preparation, 'preparePointPlane');
    const legacy = vi.spyOn(school, 'solveSchool');
    expect(solve('distance-point-plane', fixture()).ok).toBe(true);
    expect(prepare).not.toHaveBeenCalled();
    expect(legacy).toHaveBeenCalledTimes(1);
  });

  it.each(['budget', 'pruned', 'closure-exhausted'] as const)('does not retry an admitted %s failure through legacy', (reason) => {
    const input = fixture();
    const prepare = vi.spyOn(preparation, 'preparePointPlane');
    const search = vi
      .spyOn(framework, 'solvePreparedPointPlane')
      .mockReturnValue({ status: 'not-found', reason, stats, applications: {}, planDiagnostics: [] });
    const legacy = vi.spyOn(school, 'solveSchool');
    const outcome = solve('distance-point-plane', input);
    expect(outcome.ok).toBe(false);
    expect(prepare).toHaveBeenCalledTimes(1);
    const prepared = prepare.mock.results[0].value;
    expect(prepared.status).toBe('ready');
    expect(search.mock.calls[0][0]).toBe(prepared);
    expect(legacy).not.toHaveBeenCalled();
    if (outcome.ok) throw new Error('An exhausted proof search must refuse');
    expect(outcome.error).toContain('полное школьное доказательство');
    expect(outcome.error).not.toContain('Поиск');
    expect(solve('distance-point-plane', { ...input })).toEqual(outcome);
    expect(prepare).toHaveBeenCalledTimes(1);
    expect(search).toHaveBeenCalledTimes(1);
  });

  it('keeps an unsupported explicit route on the unchanged legacy path', () => {
    const input = fixture();
    input.route = { kind: 'plane', points: input.slots.plane.map((point) => point.id) };
    const search = vi.spyOn(framework, 'solvePreparedPointPlane');
    const legacy = vi.spyOn(school, 'solveSchool');
    solve('distance-point-plane', input);
    expect(search).not.toHaveBeenCalled();
    expect(legacy).toHaveBeenCalledTimes(1);
    expect(legacy.mock.calls[0][1].route).toBe(input.route);
  });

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
    expect(outcome.error).toContain('A complete school proof of the distance');
    expect(outcome.error.split('. ')[0]).not.toMatch(/[А-Яа-яЁё]/);
    expect(outcome.error).not.toMatch(/search|budget|prun/i);
  });

  it('keeps an edited native figure outside the verified source domain', () => {
    const input = fixture();
    const scene = structuredClone(input.scene!);
    const native = scene.points.find((point) => point.role === 'vertex')!;
    native.def = { kind: 'coords', x: '100', y: '0', z: '0' };
    const search = vi.spyOn(framework, 'solvePreparedPointPlane');
    const legacy = vi.spyOn(school, 'solveSchool').mockReturnValue({ ok: false, error: 'Legacy refusal fixture' });
    expect(solve('distance-point-plane', { ...input, scene })).toEqual({ ok: false, error: 'Legacy refusal fixture' });
    expect(search).not.toHaveBeenCalled();
    expect(legacy).toHaveBeenCalledTimes(1);
    expect(legacy.mock.calls[0][1].scene).toBe(scene);
  });

  it('retains the native tetrahedron-height volume refusal within the framework', () => {
    const input = { ...fixture('school-tetrahedron-height'), method: 'volume' as const };
    const legacy = vi.spyOn(school, 'solveSchool');
    const outcome = solve('distance-point-plane', input);
    expect(outcome.ok).toBe(false);
    expect(legacy).not.toHaveBeenCalled();
    if (outcome.ok) throw new Error('The native tetrahedron height has no admitted volume route');
    expect(outcome.error).toContain('независимости');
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
