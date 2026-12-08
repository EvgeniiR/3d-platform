/** Explicit source-derived integration fixture; no proposal search or winner selection. */
import { afterEach, expect, it, vi } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { parseExact } from '../../math/parse';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { templateScene } from '../../test/scenes';
import { application, candidate, ref } from '../claim/core.testSupport';
import { auxiliaryId, factKey, planeId, stableKey } from '../claim/identity';
import { buildRenderPlan } from '../claim/render';
import { replay } from '../claim/replay';
import * as ordinary from '../claim/ordinaryFamily';
import type { Application, Claim, EvidenceRef, RuleBinding } from '../claim/types';
import { admitConstructionWorld } from '../planning/constructionRequests';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { solidEstablishedOctahedronHeights, solidMeasuresProfile } from '../templates/solidMeasures';
import { prepareSolid } from './prepare';
import { SOLID_RULES } from './registry';
import { createSolidRenderPolicy } from './renderPolicy';
import { solidGoalPolicy } from './solve';
import { renderSolidSolution } from './templates';

afterEach(() => {
  setAppLocale('ru');
  vi.restoreAllMocks();
});

it('composes the checked central axes, both radius metrics and whole volume without repeated normal rows', () => {
  const searching = vi.spyOn(ordinary, 'solveOrdinaryFamily').mockImplementation(() => {
    throw Error('Explicit fixture must not search');
  });
  const task = prepareSolid('solid-volume', {
    ...assembleSolveInput({ scene: templateScene('octahedron', { a: '3' }), taskKind: 'solid-volume', slots: {} }),
    chapter: 'volumes',
    method: 'synthetic',
  });
  if (task.status !== 'ready') throw Error(task.reason);
  const figure = task.source.figure;
  if (figure?.kind !== 'regular-octahedron') throw Error('Expected octahedron');
  const [a, b, c] = figure.equator,
    definition = { kind: 'midpoint' as const, a, b: c },
    centre = auxiliaryId(definition),
    plane = planeId([a, b, c]),
    admitted = admitConstructionWorld(
      task.source,
      { [centre]: { origin: 'auxiliary', definition, preferredName: 'O' } },
      task.source.constructors!.limits,
    );
  if (!admitted.ok) throw Error(admitted.reason);
  const snapshot = admitted.snapshot,
    axesBinding = { kind: 'octahedron.central-axes' as const, equator: figure.equator, poles: figure.poles, centre, plane };
  const apps: Application[] = [],
    evidence = new Map<string, EvidenceRef>();
  const add = (binding: RuleBinding, inputs: readonly Claim[] = []) => {
    const rule = SOLID_RULES.find((rule) => rule.id === binding.kind)!;
    const checked = rule.check(snapshot, binding, inputs);
    if (!checked) throw Error(`Rejected explicit application ${binding.kind}`);
    const parents = inputs.map((claim) => {
      const edge = evidence.get(factKey(claim));
      if (!edge) throw Error(`Missing source-derived ${claim.kind}`);
      return edge;
    });
    const app = application(snapshot, binding, parents, checked.outputs, checked.introduces);
    apps.push(app);
    app.outputs.forEach((claim, output) => {
      if (!evidence.has(factKey(claim))) evidence.set(factKey(claim), ref(app, output));
    });
    return app;
  };
  for (const source of Object.keys(snapshot.sources)) add({ kind: 'source.admit', source });
  for (const point of [a, b, c]) add({ kind: 'incidence.definition', point, carrier: { kind: 'plane', plane } });
  const native = add({ kind: 'definition.octahedron', source: 'figure' }),
    midpoint = add({ kind: 'construction.midpoint', point: centre, a, b: c }),
    axes = add(axesBinding, [
      ...native.outputs.filter((claim) => claim.kind === 'square'),
      midpoint.outputs[0],
      ...figure.equator.map((point): Claim => ({ kind: 'in-plane', point, plane })),
    ]);
  const measured = (first: string, second: string) => {
    const claim = apps
      .flatMap((app) => app.outputs)
      .find((claim) => claim.kind === 'length-sq' && claim.segment.includes(first) && claim.segment.includes(second));
    if (!claim || claim.kind !== 'length-sq') throw Error('Missing literal source edge');
    return claim;
  };
  const centralSquare = axes.outputs[1];
  if (centralSquare.kind !== 'polygon-centre') throw Error('Expected central-square centre');
  const heights = figure.poles.map((vertex) =>
    add({ kind: 'regular.radius', cycle: centralSquare.cycle, centre, vertex }, [
      { kind: 'regular-polygon', cycle: centralSquare.cycle },
      centralSquare,
      measured(figure.poles[0], a),
    ]),
  );
  const area = add({ kind: 'section.area-rectangle', cycle: figure.equator }, [
    { kind: 'square', cycle: figure.equator },
    measured(a, b),
    measured(b, c),
  ]);
  const root = add(
    { kind: 'solid.octahedron-volume', vertices: task.question.vertices, equator: figure.equator, poles: figure.poles, centre, plane },
    [
      area.outputs[0],
      ...figure.equator.map((point): Claim => ({ kind: 'in-plane', point, plane })),
      axes.outputs[4],
      axes.outputs[5],
      heights[0].outputs[0],
      axes.outputs[6],
      heights[1].outputs[0],
    ],
  );
  const reached = new Set<string>(),
    archive = new Map(apps.map((app) => [app.id, app]));
  const visit = (app: Application) => {
    if (reached.has(app.id)) return;
    reached.add(app.id);
    app.premises.forEach((edge) => visit(archive.get(edge.app)!));
  };
  visit(root);
  const graph = candidate(
      apps.filter((app) => reached.has(app.id)),
      root,
    ),
    checked = replay(snapshot, graph.candidate, graph.store, SOLID_RULES, undefined, FIGURE_AUTHORITY, {
      context: task.context,
      goalPolicy: solidGoalPolicy(snapshot, task.question),
    });
  if (!checked.ok) throw Error(checked.error);
  const proof = checked.proof,
    before = stableKey([snapshot, proof]),
    actualRoot = proof.applications.find((app) => app.id === root.id)!;
  expect(proof.cost).toBe(10); // This fixed certificate, not a bounded search minimum.
  expect(actualRoot.outputs[0]).toMatchObject({ kind: 'solid-volume-sq', value: parseExact('162') });
  expect(solidEstablishedOctahedronHeights(actualRoot, proof)).toBe(true);
  expect(solidMeasuresProfile(actualRoot, new Map(), proof)).toBe(5);
  const actualAxes = proof.applications.find((app) => app.id === axes.id)!;
  if (actualAxes.binding.kind !== 'octahedron.central-axes') throw Error('Expected replayed axes');
  for (const binding of [
    { ...actualAxes.binding, centre: a },
    { ...actualAxes.binding, plane: 'unrelated-plane' },
    { ...actualAxes.binding, poles: [a, c] as const },
    { ...actualAxes.binding, equator: [a, b, c, figure.poles[0]] as const },
  ]) {
    const corrupt = { ...proof, applications: proof.applications.map((app) => (app === actualAxes ? { ...app, binding } : app)) };
    expect(solidEstablishedOctahedronHeights(actualRoot, corrupt)).toBe(false);
  }
  const policy = createSolidRenderPolicy([snapshot]),
    plan = buildRenderPlan(snapshot, proof, SOLID_RULES, { policy });
  for (const locale of ['ru', 'en'] as const) {
    setAppLocale(locale);
    const rendered = renderSolidSolution(snapshot, proof, SOLID_RULES, task.question, policy, plan);
    expect(Object.values(rendered.rendered.diagnostics).flat().sort()).toEqual(proof.applications.map((app) => app.id).sort());
    const notes = rendered.solution.steps.map(({ note }) => note).join(' ');
    expect(notes).toContain(locale === 'ru' ? 'Диагонали квадратов' : 'The diagonals of squares');
    expect(notes).not.toMatch(/сфер|sphere/iu);
    for (const step of rendered.solution.steps) {
      const rows = step.lines.reduce((count, line) => count + line.split('\\\\').length, 0);
      expect(rows).toBeLessThanOrEqual(9);
      expect((step.note ?? '').length).toBeLessThanOrEqual(340);
      expect(step.cues.length).toBeGreaterThan(0);
      if (locale === 'en') expect(step.note).not.toMatch(/[\u0400-\u04ff]/);
    }
  }
  expect(stableKey([snapshot, proof])).toBe(before);
  expect(searching).not.toHaveBeenCalled();
});
