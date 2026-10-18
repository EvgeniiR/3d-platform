import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setAppLocale } from '../i18n/locale';
import { SYMBOL_SCALE } from '../math/dimension';
import { radIsZero } from '../math/rad';
import { v3int, vDot, vEq, vSub } from '../math/vec3';
import { templateScene } from '../test/scenes';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { taskFieldAccent } from '../tasks/statement';
import { claimRefusal } from './claims';
import * as search from './claim/search';
import type { SearchStats } from './claim/types';
import * as coordinate from './coordinate';
import * as lettering from './cueLabels';
import { getMethodOptions } from './methods';
import * as preparation from './perpendicular/prepare';
import { PERPENDICULAR_RULES } from './perpendicular/registry';
import { referenceCertificate } from './perpendicular/reference.testSupport';
import * as family from './perpendicular/solve';
import { renderPerpendicularSolution } from './perpendicular/templates';
import { requestedPerpendicular } from './perpendicular/types';
import { perpendicularOutcome, supportsPerpendicular } from './perpendicularPublic';
import { solve, solveAmong } from './solvers';
import { getTaskSpec, type PerpendicularTaskKind, type SolveInput, type TaskKind } from './types';

const activation = vi.hoisted(() => ({ enabled: false, production: false }));
vi.mock('./perpendicularPublic', async (original) => {
  const actual = await original<typeof import('./perpendicularPublic')>();
  activation.production = actual.PERPENDICULAR_ACTIVATION_ENABLED;
  return {
    ...actual,
    perpendicularOutcome: (kind: TaskKind, input: SolveInput) => actual.perpendicularOutcome(kind, input, activation.enabled),
  };
});
const kinds: readonly PerpendicularTaskKind[] = [
  'prove-lines-perpendicular',
  'prove-line-plane-perpendicular',
  'prove-planes-perpendicular',
];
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
function input(kind: PerpendicularTaskKind): SolveInput {
  const slots: Record<string, string[]> =
    kind === 'prove-lines-perpendicular'
      ? { l1: ['A', 'B'], l2: ['A', 'A1'] }
      : kind === 'prove-line-plane-perpendicular'
        ? { line: ['A', 'A1'], plane: ['A', 'B', 'C'] }
        : { plane1: ['A', 'B', 'B1'], plane2: ['A', 'B', 'C'] };
  return {
    ...assembleSolveInput({ scene: templateScene('box', { a: '6', b: '8', c: '10' }), slots, taskKind: kind }),
    method: 'synthetic',
  };
}
beforeEach(() => {
  activation.enabled = true;
  vi.spyOn(search, 'search').mockImplementation(() => {
    throw Error('Public seam tests must not run proof search');
  });
});
afterEach(() => {
  setAppLocale('ru');
  activation.enabled = activation.production;
  vi.restoreAllMocks();
});
function spies() {
  return {
    prepare: vi.spyOn(preparation, 'preparePerpendicular'),
    family: vi.spyOn(family, 'solvePreparedPerpendicular'),
    coordinate: vi.spyOn(coordinate, 'solveCoordinate'),
  };
}

/** Explicit reference certificates are independently replayed and rendered without search. */
function checkedPublic(kind: PerpendicularTaskKind, source: SolveInput): Extract<family.PerpendicularOutcome, { status: 'proved' }> {
  const task = preparation.preparePerpendicular(kind, source);
  if (task.status !== 'ready') throw Error(task.reason);
  const { snapshot, recipe } = task.plans[0],
    graph = referenceCertificate(task, task.plans[0]);
  const rendered = renderPerpendicularSolution(snapshot, graph.proof, PERPENDICULAR_RULES, task.question);
  const root = graph.proof.applications.find((app) => app.id === graph.proof.root.app)!.outputs[graph.proof.root.output];
  const value = requestedPerpendicular(task.question, root);
  if (!value) throw Error('Wrong requested root');
  return {
    ...graph,
    status: 'proved',
    finish: 'semantic-proof',
    snapshot,
    proof: graph.proof,
    renderPlan: rendered.plan,
    rendered: rendered.rendered,
    solution: rendered.solution,
    planId: recipe.id,
    value,
    attempts: [],
    stats,
    search: 'bounded',
    proofBlocks: rendered.plan.blocks.length,
    visibleSteps: rendered.solution.steps.length,
  };
}

describe('perpendicularity public admission and method scope', () => {
  it('is active in production, and a closed gate never calls family preparation or legacy solvers', () => {
    expect(activation.production).toBe(true);
    activation.enabled = false;
    const s = spies();
    for (const kind of kinds) {
      const result = solve(kind, input(kind));
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toContain('пока недоступны');
    }
    expect(s.prepare).not.toHaveBeenCalled();
    expect(s.family).not.toHaveBeenCalled();
    expect(s.coordinate).not.toHaveBeenCalled();
  });

  it.each(kinds)('refuses every unsupported method for %s before preparation, without a coordinate cast', (kind) => {
    const s = spies();
    for (const method of ['coordinate', 'volume', 'traces', undefined] as const) {
      const result = solveAmong(kind, { ...input(kind), method }, []);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error.length).toBeGreaterThan(40);
    }
    expect(s.prepare).not.toHaveBeenCalled();
    expect(s.family).not.toHaveBeenCalled();
    expect(s.coordinate).not.toHaveBeenCalled();
  });

  it('uses family admission as the support predicate, retaining invalid and outside results', () => {
    const s = spies();
    const source = input(kinds[0]);
    expect(supportsPerpendicular(kinds[0], source)).toBe(true);
    s.prepare.mockReturnValue({ status: 'outside-framework', reason: 'closure' });
    expect(supportsPerpendicular(kinds[0], source)).toBe(false);
    expect(perpendicularOutcome(kinds[0], source)?.ok).toBe(false);
    s.prepare.mockReturnValue({ status: 'invalid-input', reason: 'point-mismatch' });
    expect(supportsPerpendicular(kinds[0], source)).toBe(false);
    expect(perpendicularOutcome(kinds[0], source)?.ok).toBe(false);
    expect(s.family).not.toHaveBeenCalled();
  });

  it('explains the actual missing source, point relation or plane definition in both languages', () => {
    const s = spies();
    for (const reason of ['source-mode', 'closure', 'plane-form', 'configuration'] as const) {
      s.prepare.mockReturnValue({ status: 'outside-framework', reason });
      for (const locale of ['ru', 'en'] as const) {
        setAppLocale(locale);
        const outcome = perpendicularOutcome(kinds[0], input(kinds[0]));
        expect(outcome?.ok).toBe(false);
        if (outcome?.ok || !outcome) throw Error('Expected a mathematical refusal');
        expect(outcome.error.length).toBeGreaterThan(80);
        if (locale === 'en') expect(outcome.error).not.toMatch(/[А-Яа-яЁё]/);
        if (reason === 'source-mode') expect(outcome.error).toContain(locale === 'en' ? 'given properties' : 'заданные свойства');
        if (reason === 'plane-form') expect(outcome.error).toContain(locale === 'en' ? 'parallelism' : 'параллельностью');
        if (reason === 'closure') expect(outcome.error).toContain(locale === 'en' ? 'point' : 'точек');
      }
    }
    expect(s.family).not.toHaveBeenCalled();
    expect(s.coordinate).not.toHaveBeenCalled();
  });

  it('preserves all native parallel plane forms and refuses them without fabricating three points', () => {
    const s = spies();
    const forms = [
      { refs: ['A', 'B', 'A1', 'D1'], form: 'parallel-line' },
      { refs: ['A', 'A1', 'B1', 'A1', 'D1'], form: 'parallel-lines' },
      { refs: ['A', 'A1', 'B1', 'C1'], form: 'parallel-plane' },
    ] as const;
    for (const plane of forms) {
      const source = input('prove-line-plane-perpendicular');
      const assembled = {
        ...assembleSolveInput({
          scene: source.scene!,
          taskKind: 'prove-line-plane-perpendicular',
          slots: { line: ['A', 'A1'], plane: { refs: [...plane.refs], form: plane.form } },
        }),
        method: 'synthetic' as const,
      };
      expect(assembled.planes?.plane).toMatchObject({ form: plane.form });
      expect(assembled.slots.plane).toHaveLength(plane.form === 'parallel-line' ? 2 : 1);
      expect(supportsPerpendicular('prove-line-plane-perpendicular', assembled)).toBe(false);
      expect(solve('prove-line-plane-perpendicular', assembled).ok).toBe(false);
      expect(assembled.planes?.plane).toMatchObject({ form: plane.form });
    }
    expect(s.family).not.toHaveBeenCalled();
    expect(s.coordinate).not.toHaveBeenCalled();
  });

  it.each(['budget', 'pruned', 'closure-exhausted'] as const)('owns an admitted %s failure without fallback', (reason) => {
    const s = spies();
    s.family.mockReturnValue({ status: 'not-found', reason, attempts: [], stats });
    for (const kind of kinds) {
      const result = solve(kind, input(kind));
      expect(result.ok).toBe(false);
      // This injected outcome omits its attempt records; it must remain explicitly unknown.
      expect(result.search).toMatchObject({
        family: 'perpendicular',
        status: 'unavailable',
        outcome: 'not-found',
        reason: 'attempts-not-retained',
      });
    }
    expect(s.family).toHaveBeenCalledTimes(3);
    expect(s.coordinate).not.toHaveBeenCalled();
  });

  it.each(kinds)('finishes %s once with checked root, block ownership and truthful field accents', (kind) => {
    const source = input(kind);
    const certificate = checkedPublic(kind, source);
    const s = spies();
    s.family.mockReturnValue(certificate);
    const letter = vi.spyOn(lettering, 'letterBuiltPoints');
    const result = solve(kind, { ...source, scale: SYMBOL_SCALE });
    if (!result.ok) throw Error(result.error);
    expect(result.diagnostics?.proof).toBe(certificate.proof);
    expect(result.diagnostics?.blocks).toBe(certificate.rendered.diagnostics);
    expect(result.solution.answerTex).toBe(certificate.solution.answerTex);
    expect(result.solution.steps.map((step) => step.id)).toEqual(certificate.solution.steps.map((step) => step.id));
    expect(result.solution.method).toBe('synthetic');
    const cues = [...result.solution.steps.flatMap((step) => step.cues), ...result.solution.cues];
    for (const field of getTaskSpec(kind).slots) {
      const chosen = source.slots[field.key],
        accent = taskFieldAccent(kind, field.key);
      expect(
        cues.some(
          (cue) =>
            cue.color === accent &&
            (field.plane
              ? cue.kind === 'plane' && chosen.every((point) => radIsZero(vDot(cue.plane.normal, vSub(point.position, cue.plane.point))))
              : cue.kind === 'segment' && [cue.from, cue.to].every((point) => chosen.some((chosen) => vEq(point, chosen.position)))),
        ),
        field.key,
      ).toBe(true);
    }
    expect(s.family).toHaveBeenCalledExactlyOnceWith(expect.anything(), { rules: PERPENDICULAR_RULES });
    expect(letter).not.toHaveBeenCalled();
    expect(s.coordinate).not.toHaveBeenCalled();
  });

  it('keeps replay and render errors terminal and gives every unavailable method an explanation', () => {
    const certificate = checkedPublic(kinds[0], input(kinds[0]));
    const s = spies();
    for (const outcome of [
      { status: 'invalid-input', reason: 'replay', attempts: [], stats },
      { ...certificate, status: 'render-error', reason: 'presentation', error: 'Fixture render failure' },
      { status: 'outside-framework', reason: 'method' },
    ] satisfies family.PerpendicularOutcome[]) {
      s.family.mockReturnValue(outcome);
      expect(solve(kinds[0], input(kinds[0])).ok).toBe(false);
    }
    activation.enabled = false;
    const options = getMethodOptions(kinds[0], input(kinds[0]));
    expect(options).toHaveLength(4);
    for (const option of options) {
      expect(option.available).toBe(false);
      expect(option.reason?.length).toBeGreaterThan(30);
      expect(option.reason).not.toContain('\uE000');
    }
    expect(s.coordinate).not.toHaveBeenCalled();
  });

  it('blocks incomplete, degenerate and false claims before the family for all methods', () => {
    const s = spies();
    for (const kind of kinds) {
      const source = input(kind);
      const first = Object.keys(source.slots)[0];
      for (const method of ['synthetic', 'coordinate', 'volume', 'traces'] as const) {
        expect(solve(kind, { ...source, method, slots: { ...source.slots, [first]: [] } }).ok).toBe(false);
        expect(
          solve(kind, { ...source, method, slots: { ...source.slots, [first]: source.slots[first].map(() => source.slots[first][0]) } }).ok,
        ).toBe(false);
      }
    }
    expect(s.prepare).not.toHaveBeenCalled();
    expect(s.family).not.toHaveBeenCalled();
  });
});

describe('exact common perpendicularity claim gate', () => {
  it('sweeps line directions independently of intersection, translations and endpoint order', () => {
    for (let x = -3; x <= 3; x++)
      for (let y = -3; y <= 3; y++)
        for (let z = -2; z <= 2; z++) {
          if (!x && !y && !z) continue;
          for (const offset of [0, 4])
            for (const reverse of [false, true]) {
              const first = [
                { id: 'A', name: 'A', position: v3int(0, 0, 0) },
                { id: 'B', name: 'B', position: v3int(1, 0, 0) },
              ];
              const second = [
                { id: 'C', name: 'C', position: v3int(0, 0, offset) },
                { id: 'D', name: 'D', position: v3int(x, y, offset + z) },
              ];
              expect(
                claimRefusal('prove-lines-perpendicular', { slots: { l1: first, l2: reverse ? [...second].reverse() : second } }) === null,
              ).toBe(x === 0);
            }
        }
  });

  it('sweeps line–plane and plane–plane normal criteria and both plane orientations', () => {
    const pt = (id: string, x: number, y: number, z: number) => ({ id, name: id, position: v3int(x, y, z) });
    const line = [pt('L', 0, 0, 0), pt('M', 0, 0, 1)];
    const base = [pt('A', 0, 0, 0), pt('B', 1, 0, 0), pt('C', 0, 1, 0)];
    for (let x = -2; x <= 2; x++)
      for (let y = -2; y <= 2; y++)
        for (let z = -2; z <= 2; z++) {
          if (!x && !y && !z) continue;
          const xy = x * x + y * y;
          const plane = xy
            ? [pt('P', 0, 0, 3), pt('Q', -y, x, 3), pt('R', -z * x, -z * y, 3 + xy)]
            : [pt('P', 0, 0, 3), pt('Q', 1, 0, 3), pt('R', 0, 1, 3)];
          for (const selected of [plane, [...plane].reverse()]) {
            expect(claimRefusal('prove-line-plane-perpendicular', { slots: { line, plane: selected } }) === null).toBe(x === 0 && y === 0);
            expect(claimRefusal('prove-planes-perpendicular', { slots: { plane1: base, plane2: selected } }) === null).toBe(z === 0);
          }
        }
  });

  it.each(kinds)('rejects a false %s claim under every method before dispatch', (kind) => {
    const source = input(kind);
    const byId = new Map(source.allPoints!.map((point) => [point.id, point]));
    const pts = (...ids: string[]) => ids.map((id) => byId.get(id)!);
    const slots: SolveInput['slots'] =
      kind === 'prove-lines-perpendicular'
        ? { l1: pts('A', 'C'), l2: pts('B', 'D') }
        : kind === 'prove-line-plane-perpendicular'
          ? { line: pts('A', 'B'), plane: pts('A', 'B', 'C') }
          : { plane1: pts('A', 'B', 'C'), plane2: pts('A1', 'B1', 'C1') };
    const s = spies();
    for (const method of ['synthetic', 'coordinate', 'volume', 'traces'] as const) {
      const result = solve(kind, { ...source, slots, method });
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toContain('Утверждение неверно');
    }
    expect(s.prepare).not.toHaveBeenCalled();
    expect(s.family).not.toHaveBeenCalled();
  });
});
