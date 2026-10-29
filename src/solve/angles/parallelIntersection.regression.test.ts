/** Original source → bounded search → independent replay → bilingual/public presentation.
 * The five-step engineering ceiling and held-out assignments precede recipe tuning. */
import { afterEach, describe, expect, it } from 'vitest';
import { renderToString } from 'katex';
import { setAppLocale } from '../../i18n/locale';
import { SYMBOL_SCALE } from '../../math/dimension';
import { parseExact } from '../../math/parse';
import { radAdd, radDiv, radEq, radMul } from '../../math/rad';
import { DEEP, localesFor } from '../../test/deep.testSupport';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { replay } from '../claim/replay';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { solve } from '../solvers';
import { prepareAngle } from './prepare';
import { ANGLE_RULES } from './registry';
import { solvePreparedAngle } from './solve';
import { angleMethodPolicy } from './methodPolicy';
import { renderAngleSolution } from './templates';
import { checkedBoxNormalWitness } from './boxDihedralPresentation';
import type { Scene } from '../../model/types';
import type { Triple } from '../claim/types';
import { createExtensibleInferenceWorkspace } from '../claim/inferenceWorkspace';
import { ordinarySourceChecks } from '../claim/ordinaryFamily';

/** The default tier renders the first use in both languages and each later one in one, alternating (`localesFor`); `DEEP=1` renders both everywhere. */
let localeTurn = 0;

const CEILING = 5;
function input(scene: Scene, first: Triple, second: Triple) {
  return {
    ...assembleSolveInput({ scene, taskKind: 'angle-planes', slots: { plane1: [...first], plane2: [...second] } }),
    method: 'synthetic' as const,
  };
}
afterEach(() => setAppLocale('ru'));

describe('native box parallel intersection angle source acceptance', () => {
  it.each([
    { dimensions: ['4', '4', '4'], expected: '\\varphi = 45^\\circ', membership: 'calibration' },
    { dimensions: ['3', '4', '5'], expected: '\\varphi = \\operatorname{arctg}\\left(\\dfrac{5}{4}\\right)', membership: 'calibration' },
  ])('accepts $dimensions ($membership)', ({ dimensions, expected }) => {
    const source = input(
      templateScene('box', { a: dimensions[0], b: dimensions[1], c: dimensions[2] }),
      ['A', 'B', 'C'],
      ['A1', 'B1', 'D'],
    );
    const prepared = prepareAngle('angle-planes', source);
    expect(prepared.status).toBe('ready');
    if (prepared.status !== 'ready') throw Error(prepared.reason);
    const outcome = solvePreparedAngle(prepared, { rules: ANGLE_RULES });
    expect(outcome.status, String('error' in outcome ? outcome.error : 'reason' in outcome ? outcome.reason : '')).toBe('proved');
    if (outcome.status !== 'proved') return;
    expect(outcome.planId).toBe('dihedral.native-box-parallel-intersection');
    expect(outcome.planId).toBe('dihedral.native-box-parallel-intersection');
    const attempt = outcome.attempts.find((a) => a.id === outcome.planId)!;
    if (attempt.found.status !== 'proved') throw Error('Missing candidate');
    const checked = replay(
      outcome.snapshot,
      attempt.found.candidate,
      attempt.found.store,
      ANGLE_RULES,
      attempt.allocatedLimits,
      FIGURE_AUTHORITY,
      { context: outcome.proof.context, goalPolicy: angleMethodPolicy(outcome.snapshot, prepared.question, 'geometry') },
    );
    expect(checked.ok, !checked.ok ? checked.error : '').toBe(true);
    expect(outcome.proof.applications.some((a) => a.rule === 'section.parallel-membership')).toBe(true);
    expect(Object.values(outcome.snapshot.points).filter((p) => p.origin === 'auxiliary')).toEqual([]);
    for (const locale of localesFor(localeTurn++)) {
      setAppLocale(locale);
      const rendered = renderAngleSolution(outcome.snapshot, outcome.proof, ANGLE_RULES, prepared.question, outcome.renderPlan);
      expect(
        rendered.solution.steps.length,
        JSON.stringify(rendered.solution.steps, (_key, value) => (typeof value === 'bigint' ? String(value) : value)),
      ).toBeLessThanOrEqual(CEILING);
      expect(rendered.solution.answerTex).toContain(expected);
      const covered = Object.values(rendered.rendered.diagnostics).flat();
      expect(covered.sort()).toEqual(outcome.proof.applications.map((a) => a.id).sort());
      expect(new Set(rendered.solution.steps.map((s) => s.title)).size).toBe(rendered.solution.steps.length);
      for (const step of rendered.solution.steps) {
        expect(step.cues.length).toBeGreaterThan(0);
        expect(step.lines.reduce((sum, line) => sum + 1 + (line.match(/\\\\/g)?.length ?? 0), 0)).toBeLessThanOrEqual(9);
        expect(step.note?.length).toBeLessThanOrEqual(340);
        if (locale === 'en') expect(step.note).not.toMatch(/[\u0400-\u04ff]/);
        for (const line of step.lines) expect(() => renderToString(line, { throwOnError: true })).not.toThrow();
      }
      const result = solve('angle-planes', { ...source });
      expect(result.ok, !result.ok ? result.error : '').toBe(true);
      if (result.ok) {
        expect(result.solution.answerTex).toContain(expected);
        const coordinate = solve('angle-planes', { ...source, method: 'coordinate' });
        expect(coordinate.ok && coordinate.solution.answerTex).toBe(result.solution.answerTex);
        expect(result.solution.steps.length).toBeLessThanOrEqual(CEILING);
        expect(result.diagnostics?.kind).toBe('semantic-proof');
      }
    }
  });
});

const frames = [
  { cycle: ['A', 'B', 'C', 'D'], across: ['A1', 'B1', 'C1', 'D1'], along: ['a', 'b'], normal: 'c' },
  { cycle: ['A1', 'B1', 'C1', 'D1'], across: ['A', 'B', 'C', 'D'], along: ['a', 'b'], normal: 'c' },
  { cycle: ['A', 'B', 'B1', 'A1'], across: ['D', 'C', 'C1', 'D1'], along: ['a', 'c'], normal: 'b' },
  { cycle: ['B', 'C', 'C1', 'B1'], across: ['A', 'D', 'D1', 'A1'], along: ['b', 'c'], normal: 'a' },
  { cycle: ['C', 'D', 'D1', 'C1'], across: ['B', 'A', 'A1', 'B1'], along: ['a', 'c'], normal: 'b' },
  { cycle: ['D', 'A', 'A1', 'D1'], across: ['C', 'B', 'B1', 'C1'], along: ['b', 'c'], normal: 'a' },
] as const;

function assertSource(source: ReturnType<typeof input>, width: string, height: string, publicPath = false) {
  const prepared = prepareAngle('angle-planes', source);
  expect(prepared.status).toBe('ready');
  if (prepared.status !== 'ready') throw Error(prepared.reason);
  const outcome = solvePreparedAngle(prepared, { rules: ANGLE_RULES });
  expect(outcome.status, String('error' in outcome ? outcome.error : 'reason' in outcome ? outcome.reason : '')).toBe('proved');
  if (outcome.status !== 'proved') throw Error(outcome.status);
  expect(outcome.planId).toBe('dihedral.native-box-parallel-intersection');
  const attempt = outcome.attempts.find((a) => a.id === outcome.planId)!;
  if (attempt.found.status !== 'proved') throw Error('Missing candidate');
  const checked = replay(
    outcome.snapshot,
    attempt.found.candidate,
    attempt.found.store,
    ANGLE_RULES,
    attempt.allocatedLimits,
    FIGURE_AUTHORITY,
    { context: outcome.proof.context, goalPolicy: angleMethodPolicy(outcome.snapshot, prepared.question, 'geometry') },
  );
  expect(checked.ok, !checked.ok ? checked.error : '').toBe(true);
  const root = outcome.proof.applications.find((a) => a.id === outcome.proof.root.app)!.outputs[outcome.proof.root.output];
  if (root.kind !== 'angle') throw Error('Expected angle');
  // Analytic right cross-section: cos² = transverse-width² / (transverse-width² + normal-height²).
  const w = parseExact(width),
    h = parseExact(height),
    w2 = radMul(w, w),
    h2 = radMul(h, h);
  expect(radEq(root.value.cosSquared, radDiv(w2, radAdd(w2, h2))!)).toBe(true);
  expect(root.value.cosSign).toBe(1);
  const membership = outcome.proof.applications.find((a) => a.binding.kind === 'section.parallel-membership');
  expect(membership).toBeDefined();
  const normal = outcome.proof.applications.find((a) => a.binding.kind === 'perpendicular.plane-direction')?.binding;
  if (normal?.kind !== 'perpendicular.plane-direction') throw Error('Missing native plane-normal application');
  expect(checkedBoxNormalWitness(outcome.snapshot, outcome.proof, normal.normal, normal.plane)).not.toBeNull();
  const unproved = {
    ...outcome.proof,
    applications: outcome.proof.applications.map((app) =>
      app.rule === 'definition.box' ? { ...app, outputs: app.outputs.filter((claim) => claim.kind !== 'orthogonal-directions') } : app,
    ),
  };
  expect(checkedBoxNormalWitness(outcome.snapshot, unproved, normal.normal, normal.plane)).toBeNull();

  expect(outcome.proof.applications.filter((a) => a.rule.startsWith('construction.'))).toEqual([]);
  // Deleting any incidence, perpendicular, metric or angle premise must break the checked theorem.
  const archive = new Map(outcome.proof.applications.map((app) => [app.id, app]));
  for (const app of outcome.proof.applications) {
    const premises = app.premises.map((ref) => archive.get(ref.app)!.outputs[ref.output]);
    const rule = ANGLE_RULES.find((r) => r.id === app.rule)!;
    for (let i = 0; i < premises.length; i++)
      expect(
        rule.check(
          outcome.snapshot,
          app.binding,
          premises.filter((_, j) => i !== j),
        ),
        `${app.rule} premise ${i}`,
      ).toBeNull();
  }
  for (const locale of localesFor(localeTurn++)) {
    setAppLocale(locale);
    const rendered = renderAngleSolution(outcome.snapshot, outcome.proof, ANGLE_RULES, prepared.question, outcome.renderPlan);
    expect(rendered.solution.steps.length).toBeLessThanOrEqual(CEILING);
    const incidenceStep = rendered.solution.steps.findIndex((step) => step.lines.some((line) => line.includes('\\parallel ')));
    const angleStep = rendered.solution.steps.findIndex((step) => step.lines.some((line) => line.includes('\\theta=')));
    expect(incidenceStep).toBeGreaterThanOrEqual(0);
    expect(incidenceStep).toBeLessThan(angleStep);
    expect(rendered.solution.steps.some((step) => step.lines.some((line) => line.includes('\\cap ')))).toBe(true);
    expect(Object.values(rendered.rendered.diagnostics).flat().sort()).toEqual(outcome.proof.applications.map((a) => a.id).sort());
    expect(new Set(rendered.solution.steps.map((s) => s.title)).size).toBe(rendered.solution.steps.length);
    for (const step of rendered.solution.steps) {
      expect(step.cues.length).toBeGreaterThan(0);
      expect(step.lines.reduce((sum, line) => sum + 1 + (line.match(/\\\\/g)?.length ?? 0), 0)).toBeLessThanOrEqual(9);
      expect(step.note?.length).toBeLessThanOrEqual(340);
      if (locale === 'en') expect(step.note).not.toMatch(/[\u0400-\u04ff]/);
      for (const line of step.lines) expect(() => renderToString(line, { throwOnError: true })).not.toThrow();
    }
    if (publicPath) {
      const result = solve('angle-planes', { ...source });
      expect(result.ok, !result.ok ? result.error : '').toBe(true);
      if (!result.ok) throw Error(result.error);
      expect(result.solution.steps.length).toBeLessThanOrEqual(CEILING);
      expect(result.diagnostics?.kind).toBe('semantic-proof');
      const coordinate = solve('angle-planes', { ...source, method: 'coordinate' });
      expect(coordinate.ok && coordinate.solution.answerTex).toBe(result.solution.answerTex);
    }
  }
  return { outcome, prepared };
}

describe('parallel intersection semantic orbit and exclusions', () => {
  it('sweeps six faces, four edge directions, both common endpoints, plane orders and source orders', () => {
    const dimensions = { a: '2', b: '3', c: '5' };
    // The default tier takes two of the four edge directions per face (each direction once on two faces, native and
    // renamed spellings in each face, both plane orders); DEEP=1 runs all 48 combinations.
    for (const [frameAt, frame] of frames.entries())
      for (let at = 0; at < 4; at++)
        for (const offset of [2, 3]) {
          if (!DEEP && (frameAt + Math.floor(at / 2)) % 2 !== 0) continue;
          const scene = templateScene('box', dimensions);
          const rename = at % 2 === 1;
          const id = (p: string) => (rename ? `native-${p}` : p);
          scene.points = scene.points.map((p) => ({ ...p, id: id(p.id), name: `Teacher ${p.name}` })).reverse();
          const base = [frame.cycle[(at + 2) % 4], frame.cycle[(at + 1) % 4], frame.cycle[at]].map(id) as unknown as Triple;
          const tilted = [frame.across[(at + 1) % 4], frame.cycle[(at + offset) % 4], frame.across[at]].map(id) as unknown as Triple;
          const source = input(scene, offset === 2 ? tilted : base, offset === 2 ? base : tilted);
          source.faces = [...source.faces!].reverse();
          assertSource(source, dimensions[frame.along[(at + 1) % 2]], dimensions[frame.normal]);
        }
  }, 30000);
  it('preserves both plane orders and every spelling of their defining triples', () => {
    const permutations = ([a, b, c]: Triple): Triple[] => [
      [a, b, c],
      [a, c, b],
      [b, a, c],
      [b, c, a],
      [c, a, b],
      [c, b, a],
    ];
    // The default tier takes the permutation pairs on three residue classes of the index sum: every spelling of
    // each defining triple still occurs twice, in both plane orders; DEEP=1 runs all 36 pairs.
    for (const [baseAt, base] of permutations(['A', 'B', 'C']).entries())
      for (const [tiltedAt, tilted] of permutations(['A1', 'B1', 'D']).entries()) {
        if (!DEEP && (baseAt + tiltedAt) % 3 !== 0) continue;
        const scene = templateScene('box', { a: '3', b: '4', c: '5' });
        for (const swap of [false, true]) assertSource(input(scene, swap ? tilted : base, swap ? base : tilted), '4', '5');
      }
  }, 30000);
  it.each([
    { a: '1/7', b: '11', c: '1/13' },
    { a: 'sqrt(2)', b: 'sqrt(3)', c: 'sqrt(5)' },
    { a: '13', b: '1/17', c: '13' },
  ])('uses the exact transverse dimension over positive scales $a,$b,$c', (dimensions) => {
    assertSource(input(templateScene('box', dimensions), ['A', 'B', 'C'], ['A1', 'B1', 'D']), dimensions.b, dimensions.c, true);
  });
  // Parent and independent reviewer assignments made before tuning; no recognizer calibration uses these values.
  it.each([
    { a: '5', b: '12', c: '13', first: ['A', 'B', 'B1'], second: ['D', 'C', 'A1'], width: '13', height: '12' },
    { a: '7', b: '11', c: '13', first: ['A1', 'B1', 'C1'], second: ['A', 'B', 'D1'], width: '11', height: '13' },
    { a: '2', b: '7', c: '11', first: ['D', 'C', 'B'], second: ['A', 'C1', 'B1'], width: '2', height: '11' },
    { a: '11', b: '7', c: '3', first: ['D', 'B1', 'A1'], second: ['C', 'B', 'A'], width: '7', height: '3' },
  ])('accepts independently assigned held-out $a,$b,$c', ({ a, b, c, first, second, width, height }) => {
    const scene = templateScene('box', { a, b, c });
    scene.points = scene.points.reverse().map((p) => ({ ...p, name: `Authored ${p.name}` }));
    assertSource(input(scene, first as unknown as Triple, second as unknown as Triple), width, height, true);
  });
  it('preserves the normalized symbolic 3a,4a,5a angle under reversed triples and source order', () => {
    const scene = templateScene('box', { a: '3', b: '4', c: '5' });
    scene.points.reverse();
    const source = { ...input(scene, ['D', 'B1', 'A1'], ['C', 'B', 'A']), scale: SYMBOL_SCALE };
    assertSource(source, '4', '5', true);
  });
  it('keeps the diagonal-plane pair outside the native recipe and replays its area-projection argument', () => {
    const scene = templateScene('cube', { a: '4' });
    const source = input(scene, ['A', 'B', 'C'], ['A1', 'C1', 'D']);
    const prepared = prepareAngle('angle-planes', source);
    if (prepared.status !== 'ready') throw Error(prepared.reason);
    const outcome = solvePreparedAngle(prepared, { rules: ANGLE_RULES });
    expect(outcome.status).toBe('proved');
    if (outcome.status !== 'proved') throw Error(outcome.status);
    expect(outcome.proof.applications.find((application) => application.id === outcome.proof.root.app)?.rule).toBe('angle.area-projection');
    const attempt = outcome.attempts.find((entry) => entry.id === outcome.planId);
    if (!attempt || attempt.found.status !== 'proved') throw Error('Missing searched candidate');
    expect(outcome.snapshot.figure).toMatchObject({ kind: 'box', mode: 'edges' });
    expect(outcome.proof.applications.some((app) => app.rule === 'definition.box')).toBe(true);
    const root = outcome.proof.applications.find((app) => app.id === outcome.proof.root.app)!.outputs[outcome.proof.root.output];
    if (root.kind !== 'angle') throw Error('Missing checked angle');
    // Normals (0,0,1) and (-1,1,1) give cos² = 1/3, with the non-obtuse plane angle.
    expect(root.value.cosSquared).toEqual(parseExact('1/3'));
    expect(root.value.cosSign).toBe(1);
    const fresh = prepareAngle('angle-planes', input(structuredClone(scene), ['A', 'B', 'C'], ['A1', 'C1', 'D']));
    if (fresh.status !== 'ready') throw Error(fresh.reason);
    const workspace = createExtensibleInferenceWorkspace(
      fresh.incremental!.source,
      fresh.context,
      ANGLE_RULES,
      FIGURE_AUTHORITY,
      undefined,
      ordinarySourceChecks(ANGLE_RULES),
    );
    expect(workspace.extend(outcome.snapshot).ok).toBe(true);
    expect(workspace.snapshot).not.toBe(outcome.snapshot);
    const checked = replay(
      workspace.snapshot,
      attempt.found.candidate,
      attempt.found.store,
      ANGLE_RULES,
      attempt.allocatedLimits,
      FIGURE_AUTHORITY,
      {
        context: outcome.proof.context,
        goalPolicy: angleMethodPolicy(workspace.snapshot, fresh.question, 'geometry'),
      },
    );
    expect(checked.ok, checked.ok ? '' : checked.error).toBe(true);
    for (const locale of localesFor(localeTurn++)) {
      setAppLocale(locale);
      const publicOutcome = solve('angle-planes', { ...source });
      expect(publicOutcome.ok, publicOutcome.ok ? '' : publicOutcome.error).toBe(true);
      if (!publicOutcome.ok) throw Error(publicOutcome.error);
      expect(publicOutcome.diagnostics?.kind).toBe('semantic-proof');
      if (publicOutcome.diagnostics?.kind !== 'semantic-proof') throw Error('Missing public proof provenance');
      expect(publicOutcome.diagnostics.proof.snapshot).toBe(outcome.snapshot.id);
      expect(publicOutcome.diagnostics.proof.root).toEqual(outcome.proof.root);
      expect(Object.values(publicOutcome.diagnostics.blocks).flat().sort()).toEqual(
        publicOutcome.diagnostics.proof.applications.map((app) => app.id).sort(),
      );
      expect(publicOutcome.solution.method).toBe('synthetic');
      expect(publicOutcome.solution.steps).toHaveLength(outcome.solution.steps.length);
      for (const step of publicOutcome.solution.steps) {
        expect(step.note?.length).toBeLessThanOrEqual(340);
        expect(step.lines.reduce((rows, line) => rows + 1 + (line.match(/\\\\/g)?.length ?? 0), 0)).toBeLessThanOrEqual(9);
        if (locale === 'en') expect(step.note).not.toMatch(/[\u0400-\u04ff]/);
        for (const line of step.lines) expect(() => renderToString(line, { throwOnError: true })).not.toThrow();
      }
    }
  });

  it('retains route and missing-source refusals and bounded failure without fallback', () => {
    const source = input(templateScene('cube', { a: '4' }), ['A', 'B', 'C'], ['A1', 'B1', 'D']);
    expect(prepareAngle('angle-planes', { ...source, route: { kind: 'plane', points: ['A', 'B', 'C'] } })).toEqual({
      status: 'outside-framework',
      reason: 'route',
    });
    expect(solve('angle-planes', { ...source, route: { kind: 'plane', points: ['A', 'B', 'C'] } }).ok).toBe(false);
    expect(prepareAngle('angle-planes', { ...source, scene: undefined }).status).toBe('outside-framework');
    const prepared = prepareAngle('angle-planes', source);
    if (prepared.status !== 'ready') throw Error('Expected source admission');
    const budget = solvePreparedAngle(prepared, { rules: ANGLE_RULES, limits: { proposals: 1, combinations: 1, expansions: 1 } });
    expect(budget.status).toBe('not-found');
    expect('solution' in budget).toBe(false);
  });
});
