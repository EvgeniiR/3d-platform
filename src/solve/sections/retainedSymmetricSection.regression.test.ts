/** Original retained sources exercise real competition, fresh replay and the locally enabled public boundary. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { renderToString } from 'katex';
import { setAppLocale } from '../../i18n/locale';
import { radEq, radMul, radSquare } from '../../math/rad';
import { templateScene } from '../../test/scenes';
import { addPoint } from '../../model/sceneObjects';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { parseExact as q } from '../../math/parse';
import { findLibraryTask } from '../../tasks/library';
import { libraryInput } from '../../tasks/libraryCorpus.testSupport';
import { SECTION_REFERENCES } from '../bench/references.sections';
import { application, ref } from '../claim/core.testSupport';
import { factKey } from '../claim/identity';
import { replay } from '../claim/replay';
import type { Application, EvidenceRef, RuleBinding } from '../claim/types';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { solve } from '../solvers';
import type { SolveInput } from '../types';
import { sectionGoalPolicy } from './goalPolicy';
import { prepareOrdinarySection as prepareSection } from './ordinary';
import { SECTION_RULES } from './registry';
import { createSectionRenderPolicy } from './renderPolicy';
import { sectionArgumentFrame } from './argumentSource';
import { solvePreparedSection } from './solve';
import { renderSectionSolution } from './templates';
import { localesFor } from '../../test/deep.testSupport';

/** The default tier renders the first use in both languages and each later one in one, alternating (`localesFor`); `DEEP=1` renders both everywhere. */
let localeTurn = 0;
vi.mock('./publicAdapter', async (original) => {
  const actual = await original<typeof import('./publicAdapter')>();
  return {
    ...actual,
    sectionOutcome: (kind: Parameters<typeof actual.sectionOutcome>[0], input: SolveInput) => actual.sectionOutcome(kind, input, true),
  };
});
afterEach(() => setAppLocale('ru'));
const tasks = ['school-tetrahedron-midpoint-square-section', 'school-octahedron-equatorial-section'] as const;
function original(task: (typeof tasks)[number]) {
  const input = { ...libraryInput(findLibraryTask(task)!).input, method: 'synthetic' as const };
  const prepared = prepareSection(input, 'section');
  expect(prepared.status).toBe('ready');
  if (prepared.status !== 'ready') throw Error(prepared.reason);
  const result = solvePreparedSection(prepared);
  expect(result.status, result.status === 'render-error' ? result.error : result.status).toBe('proved');
  if (result.status !== 'proved') throw Error(result.status);
  if (result.kind !== 'section') throw Error('Area result expected');
  return { input, prepared, result };
}
for (const task of tasks)
  it(
    task,
    () => {
      const reference = SECTION_REFERENCES.find((r) => r.task === task && r.method === 'synthetic')!,
        { input, prepared, result } = original(task);
      if (reference.expected.quantity !== 'area') throw Error('Area reference required');
      expect(radEq(result.value, reference.expected.squared)).toBe(true);
      expect(result.renderPlan.cost).toBe(result.proof.cost);
      const checked = replay(
        result.snapshot,
        result.candidate,
        result.store,
        SECTION_RULES,
        result.attempts[0].allocatedLimits,
        SECTION_AUTHORITY,
        { context: prepared.context, goalPolicy: sectionGoalPolicy(result.snapshot, prepared.context) },
      );
      expect(checked.ok, !checked.ok ? checked.error : '').toBe(true);
      if (!checked.ok) return;
      expect(checked.proof).toEqual(result.proof);
      const assigned = Object.values(result.rendered.diagnostics).flat();
      expect(new Set(assigned)).toEqual(new Set(result.proof.applications.map((a) => a.id)));
      expect(assigned).toHaveLength(result.proof.applications.length);
      expect(result.derivation.gaps).toEqual([]);
      const policy = createSectionRenderPolicy([result.snapshot]);
      for (const locale of localesFor(localeTurn++)) {
        setAppLocale(locale);
        const rendered = renderSectionSolution(
          result.snapshot,
          checked.proof,
          SECTION_RULES,
          sectionArgumentFrame(result.snapshot, result.proof),
          policy,
          result.renderPlan,
        );
        // The minimum for complete notes at the 6-line card: six for the unnamed render here, seven on the public path, whose task-order names change the note lengths.
        expect(rendered.solution.steps.length).toBeLessThanOrEqual(task === tasks[0] ? 6 : reference.teacherSteps.length + 1);
        expect(new Set(Object.values(rendered.rendered.diagnostics).flat())).toEqual(new Set(assigned));
        for (const step of rendered.solution.steps) {
          expect(step.note?.length).toBeGreaterThan(0);
          expect(step.note!.length).toBeLessThanOrEqual(340);
          expect(step.cues.length).toBeGreaterThan(0);
          expect(step.lines.reduce((n, l) => n + 1 + (l.match(/\\\\/g)?.length ?? 0), 0)).toBeLessThanOrEqual(9);
          for (const line of step.lines) expect(() => renderToString(line, { throwOnError: true })).not.toThrow();
          if (locale === 'en') expect(step.title + step.note).not.toMatch(/[А-Яа-яЁё]/);
        }
        const publicResult = solve('section', input);
        expect(publicResult.ok).toBe(true);
        if (!publicResult.ok) throw Error(publicResult.error);
        expect(publicResult.diagnostics?.kind).toBe('semantic-proof');
        expect(publicResult.solution.steps.length).toBeGreaterThan(0);
        expect(publicResult.solution.steps.length).toBeLessThanOrEqual(task === tasks[0] ? 7 : reference.teacherSteps.length + 1);
        expect(publicResult.solution.answerTex).toBe(rendered.solution.answerTex);
        const evidence = process.env.RETAINED_SYMMETRIC_SECTION_EVIDENCE_DIR;
        if (evidence) {
          mkdirSync(evidence, { recursive: true });
          writeFileSync(
            join(evidence, `${task}.${locale}.json`),
            JSON.stringify(
              {
                task,
                locale,
                steps: publicResult.solution.steps,
                cost: result.proof.cost,
                limits: result.attempts[0].allocatedLimits,
                stats: result.stats,
                replay: true,
                ceiling: reference.teacherSteps.length + 1,
                applications: checked.proof.applications,
              },
              (_k, v) => (typeof v === 'bigint' ? String(v) : v),
              2,
            ),
          );
        }
      }
      for (const app of result.proof.applications.filter((a) =>
        [
          'section.boundary',
          'perpendicular.two-directions',
          'metric.isosceles-altitude',
          'section.area-rectangle',
          'section.area-goal',
        ].includes(a.rule),
      )) {
        const rule = SECTION_RULES.find((r) => r.id === app.rule)!;
        const premises = app.premises.map((p) => result.store[p.app].outputs[p.output]);
        for (let i = 0; i < premises.length; i++)
          expect(
            rule.check(
              result.snapshot,
              app.binding,
              premises.filter((_, j) => j !== i),
            ),
          ).toBeNull();
      }
      const removed = checked.proof.applications.find((a) => a.rule === 'section.boundary')!;
      expect(
        replay(
          result.snapshot,
          { ...result.candidate, applications: result.candidate.applications.filter((id) => id !== removed.id) },
          result.store,
          SECTION_RULES,
          result.attempts[0].allocatedLimits,
          SECTION_AUTHORITY,
          { context: prepared.context, goalPolicy: sectionGoalPolicy(result.snapshot, prepared.context) },
        ).ok,
      ).toBe(false);
    },
    120000,
  );

it('publishes a legitimate alternative length producer and rejects unreachable evidence', () => {
  const { result, prepared } = original(tasks[0]),
    snapshot = result.snapshot;
  const archive = new Map(result.proof.applications.map((a) => [a.id, a]));
  const add = (binding: RuleBinding, parents: readonly EvidenceRef[]): Application => {
    const rule = SECTION_RULES.find((r) => r.id === binding.kind)!,
      checked = rule.check(
        snapshot,
        binding,
        parents.map((p) => archive.get(p.app)!.outputs[p.output]),
      );
    if (!checked) throw Error(`Invalid alternative ${binding.kind}`);
    const app = application(snapshot, binding, parents, checked.outputs, checked.introduces);
    archive.set(app.id, app);
    return app;
  };
  const metric = (a: string, b: string) => {
    for (const app of archive.values()) {
      const at = app.outputs.findIndex((c) => c.kind === 'length-sq' && c.segment.includes(a) && c.segment.includes(b));
      if (at >= 0) return ref(app, at);
    }
    throw Error('Missing native metric');
  };
  const division = (point: string) => {
    for (const app of archive.values()) {
      const at = app.outputs.findIndex((c) => c.kind === 'division' && c.point === point);
      if (at >= 0) {
        const c = app.outputs[at];
        if (c.kind !== 'division') throw Error('Division expected');
        return { claim: c, evidence: ref(app, at) };
      }
    }
    throw Error('Missing division');
  };
  const old = result.proof.applications.find((a) => a.binding.kind === 'section.scale-length')!;
  if (old.binding.kind !== 'section.scale-length') throw Error('Scale expected');
  const [x, y] = old.binding.first,
    p = division(x),
    q = division(y);
  const from = (vertex: string) => {
    if ([q.claim.a, q.claim.b].includes(vertex)) {
      add({ kind: 'metric.division-length', point: y, a: q.claim.a, b: q.claim.b }, [q.evidence, metric(q.claim.a, q.claim.b)]);
    } else
      add({ kind: 'metric.affine-length', point: y, a: q.claim.a, b: q.claim.b, vertex }, [
        q.evidence,
        metric(vertex, q.claim.a),
        metric(vertex, q.claim.b),
        metric(q.claim.a, q.claim.b),
      ]);
    return metric(vertex, y);
  };
  const alternative = add({ kind: 'metric.affine-length', point: x, a: p.claim.a, b: p.claim.b, vertex: y }, [
    p.evidence,
    from(p.claim.a),
    from(p.claim.b),
    metric(p.claim.a, p.claim.b),
  ]);
  const memo = new Map<string, Application>([[old.id, alternative]]);
  const rewrite = (id: string): Application => {
    const known = memo.get(id);
    if (known) return known;
    const original = result.store[id],
      parents = original.premises.map((r) => {
        const app = rewrite(r.app);
        const at = app.outputs.findIndex((c) => factKey(c) === r.fact);
        if (at < 0) throw Error('Lost alternative output');
        return ref(app, at);
      });
    const copy = add(original.binding, parents);
    memo.set(id, copy);
    return copy;
  };
  const root = rewrite(result.proof.root.app),
    used = new Set<string>();
  const visit = (a: Application) => {
    if (used.has(a.id)) return;
    used.add(a.id);
    a.premises.forEach((p) => visit(archive.get(p.app)!));
  };
  visit(root);
  const checked = replay(
    snapshot,
    { root: ref(root), applications: [...used] },
    Object.fromEntries(archive),
    SECTION_RULES,
    result.attempts[0].allocatedLimits,
    SECTION_AUTHORITY,
    { context: prepared.context, goalPolicy: sectionGoalPolicy(snapshot, prepared.context) },
  );
  expect(checked.ok, !checked.ok ? checked.error : '').toBe(true);
  if (!checked.ok) return;
  expect(checked.proof.applications.some((a) => a.id === alternative.id)).toBe(true);
  const alternate = renderSectionSolution(
    snapshot,
    checked.proof,
    SECTION_RULES,
    sectionArgumentFrame(snapshot, checked.proof),
    createSectionRenderPolicy([snapshot]),
  );
  expect(alternate.solution.steps.length).toBeGreaterThan(0);
  expect(
    replay(
      snapshot,
      { root: checked.proof.root, applications: [...used, old.id] },
      Object.fromEntries(archive),
      SECTION_RULES,
      result.attempts[0].allocatedLimits,
      SECTION_AUTHORITY,
      { context: prepared.context, goalPolicy: sectionGoalPolicy(snapshot, prepared.context) },
    ).ok,
  ).toBe(false);
  // A valid reversed directed binding must still print a positive ordinary length.
  const signed = add({ ...old.binding, first: [old.binding.first[1], old.binding.first[0]] }, old.premises);
  memo.clear();
  memo.set(old.id, signed);
  const signedRoot = rewrite(result.proof.root.app);
  used.clear();
  visit(signedRoot);
  const signedProof = replay(
    snapshot,
    { root: ref(signedRoot), applications: [...used] },
    Object.fromEntries(archive),
    SECTION_RULES,
    result.attempts[0].allocatedLimits,
    SECTION_AUTHORITY,
    { context: prepared.context, goalPolicy: sectionGoalPolicy(snapshot, prepared.context) },
  );
  expect(signedProof.ok, !signedProof.ok ? signedProof.error : '').toBe(true);
  if (!signedProof.ok) return;
  const rendered = renderSectionSolution(
    snapshot,
    signedProof.proof,
    SECTION_RULES,
    sectionArgumentFrame(snapshot, signedProof.proof),
    createSectionRenderPolicy([snapshot]),
  );
  expect(rendered.solution.steps.length).toBeGreaterThan(0);
  expect(
    rendered.solution.steps
      .flatMap((s) => s.lines)
      // A signed scale (k = -1 for opposite vectors) is a legitimate negative value; a length product is never negative.
      .filter((l) => l.includes('\\cdot') && !l.includes('k_{'))
      .some((l) => l.includes('=-')),
  ).toBe(false);
}, 120000);

it('preserves the geometric midpoint and central-square orbits across scale, names, endpoint reversal and plane order', () => {
  for (const [scale, carriers] of [
    [
      '1/2',
      [
        ['A', 'B'],
        ['A', 'C'],
        ['C', 'D'],
      ],
    ],
    [
      'sqrt(2)',
      [
        ['D', 'C'],
        ['D', 'B'],
        ['B', 'A'],
      ],
    ],
    [
      '5/2',
      [
        ['B', 'A'],
        ['B', 'D'],
        ['D', 'C'],
      ],
    ],
  ] as const) {
    let scene = templateScene('tetrahedron', { a: scale });
    for (let i = 0; i < 3; i++)
      scene = addPoint(scene, {
        name: ['M', 'N', 'K'][i],
        role: 'aux',
        def: { kind: 'midpoint', a: carriers[i][1], b: carriers[i][0] },
      }).scene;
    scene.points.find((p) => p.id === 'M')!.name = 'Teacher midpoint';
    const input = {
      ...assembleSolveInput({ scene, taskKind: 'section', slots: { plane: ['K', 'N', 'M'] } }),
      method: 'synthetic' as const,
    };
    const prepared = prepareSection(input, 'section');
    expect(prepared.status).toBe('ready');
    if (prepared.status !== 'ready') throw Error(prepared.reason);
    const result = solvePreparedSection(prepared);
    expect(result.status).toBe('proved');
    if (result.status !== 'proved') throw Error(result.status);
    if (result.kind !== 'section') throw Error('Area result expected');
    expect(radEq(result.value, radMul(q('1/16'), radSquare(radSquare(q(scale)))))).toBe(true);
    // Eight cards is the minimum for complete notes at the 6-line card.
    expect(result.visibleSteps).toBeLessThanOrEqual(8);
    expect(Object.values(result.rendered.names)).toContain('Teacher midpoint');
    const checked = replay(
      result.snapshot,
      result.candidate,
      result.store,
      SECTION_RULES,
      result.attempts[0].allocatedLimits,
      SECTION_AUTHORITY,
      { context: prepared.context, goalPolicy: sectionGoalPolicy(result.snapshot, prepared.context) },
    );
    expect(checked.ok).toBe(true);
  }
  for (const anchors of [
    ['C', 'B', 'A'],
    ['S1', 'A', 'S'],
    ['B', 'S', 'S1'],
  ]) {
    const scene = templateScene('octahedron', { a: '5/2' }),
      input = { ...assembleSolveInput({ scene, taskKind: 'section', slots: { plane: anchors } }), method: 'synthetic' as const };
    const prepared = prepareSection(input, 'section');
    expect(prepared.status).toBe('ready');
    if (prepared.status !== 'ready') throw Error(prepared.reason);
    const result = solvePreparedSection(prepared);
    expect(result.status).toBe('proved');
    if (result.status !== 'proved') throw Error(result.status);
    if (result.kind !== 'section') throw Error('Area result expected');
    expect(radEq(result.value, radSquare(radSquare(q('5/2'))))).toBe(true);
    // Eight cards is the minimum for complete notes at the 6-line card.
    expect(result.visibleSteps).toBeLessThanOrEqual(8);
  }
}, 120000);

it('retains admission boundaries for a changed midpoint configuration and stale resolved input', () => {
  const { input, prepared } = original(tasks[0]);
  const wrong = structuredClone(input.scene!);
  const m = wrong.points.find((p) => p.id === 'M')!;
  if (m.def.kind !== 'midpoint') throw Error('Original midpoint expected');
  m.def = { ...m.def, b: 'D' };
  const changed = {
    ...assembleSolveInput({ scene: wrong, taskKind: 'section', slots: { plane: ['M', 'N', 'K'] } }),
    method: 'synthetic' as const,
  };
  const current = prepareSection(changed, 'section');
  expect(current.status).toBe('ready');
  if (current.status !== 'ready') throw Error(current.reason);
  expect(current.source!.base.id).not.toBe(prepared.source!.base.id);
  const stale = { ...input, scene: wrong };
  expect(prepareSection(stale, 'section')).toEqual({ status: 'invalid-input', reason: 'point-mismatch' });
}, 120000);
