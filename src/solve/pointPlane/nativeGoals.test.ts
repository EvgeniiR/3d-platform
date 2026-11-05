import { parseExact } from '../../math/parse';
import { solve } from '../solvers';
import { captureArgument } from '../argumentSelection/reconstruct';
import { createArgumentOperation } from '../argumentSelection/operation';
import { describe, expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { findLibraryTask, loadLibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { planeId } from '../claim/identity';
import { replay } from '../claim/replay';
import { resolvePoint, holds } from '../claim/truth';
import type { SearchLimits } from '../claim/types';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { POINT_PLANE_RULES } from '../rules/pointPlaneRegistry';
import { pyramidHeightDirection } from '../rules/definitionRegular';
import { createFigureSnapshot } from '../rules/figureSources';
import type { SolveInput } from '../types';
import { pointPlaneMethodPolicy } from './pointPlaneMethodPolicy';
import { preparePointPlane as prepareOrdinaryPointPlane, type PreparedPointPlaneTask } from './prepare';
import { solveOrdinaryFixture } from '../claim/ordinaryFixture.testSupport';
import { buildRenderPlan } from '../claim/render';
import { publishPointPlaneSemanticArgument, pointPlaneSemanticRenderPolicy } from './publish';
import type { PointPlaneArgumentPlan } from './prepare';

const preparePointPlane = prepareOrdinaryPointPlane;

function input(id: string, method: 'synthetic' | 'volume', dimensions?: Readonly<Record<string, string>>): SolveInput {
  const original = findLibraryTask(id)!;
  const task = dimensions
    ? {
        ...original,
        template: {
          ...original.template,
          params: Object.fromEntries(Object.entries(original.template.params).map(([key, value]) => [key, dimensions[key] ?? value])),
        },
      }
    : original;
  const loaded = loadLibraryTask(task);
  if (!loaded.ok) throw new Error(loaded.error);
  return {
    ...assembleSolveInput({
      scene: loaded.loaded.scene,
      slots: loaded.loaded.slots,
      taskKind: task.kind,
      statement: { mode: 'scene', nodes: loaded.loaded.statement, edited: false, generator: { kind: 'library', taskId: task.id } },
    }),
    method,
  };
}
type SourceQuestion = PreparedPointPlaneTask & { readonly argumentPlan: PointPlaneArgumentPlan };
function ready(
  value: SolveInput,
  argumentPlan: PointPlaneArgumentPlan = value.method === 'volume' ? 'volume' : 'geometry',
): SourceQuestion {
  const prepared = preparePointPlane(value);
  if (prepared.status !== 'ready') throw Error(prepared.reason);
  return { ...prepared, argumentPlan };
}
function sourceRings(prepared: SourceQuestion) {
  const figure = prepared.figure;
  if (figure.kind === 'box' || figure.kind === 'regular-prism') return { base: figure.bottom, top: figure.top };
  if (figure.kind === 'regular-pyramid') return { base: figure.base, top: undefined };
  throw Error('This source does not have a native cyclic base');
}
function prove(prepared: SourceQuestion, limits?: Partial<SearchLimits>) {
  const selected = solveOrdinaryFixture({
    snapshot: prepared.source,
    context: prepared.context,
    rules: POINT_PLANE_RULES,
    authority: FIGURE_AUTHORITY,
    limits,
    root: { kind: 'distance-sq', point: prepared.question.point, plane: prepared.question.plane },
    goal: (claim) => claim.kind === 'distance-sq',
    goalPolicy: {
      id: `native-question-${prepared.argumentPlan}`,
      accept: (snapshot, proof) =>
        pointPlaneMethodPolicy(snapshot, prepared.question, prepared.argumentPlan).accept(snapshot, proof) &&
        proof.applications.some((app) => app.rule === 'distance.from-volume') === (prepared.argumentPlan === 'volume'),
    },
  });
  expect(selected.status, JSON.stringify('stats' in selected ? selected.stats : selected)).toBe('proved');
  if (selected.status !== 'proved') throw Error(selected.status);
  const policy = pointPlaneMethodPolicy(selected.snapshot, prepared.question, prepared.argumentPlan);
  const checked = replay(selected.snapshot, selected.candidate, selected.store, POINT_PLANE_RULES, limits, FIGURE_AUTHORITY, {
    context: prepared.context,
    goalPolicy: policy,
  });
  expect(checked.ok).toBe(true);
  if (!checked.ok) throw Error(checked.error);
  const root = selected.store[selected.candidate.root.app].outputs[selected.candidate.root.output];
  if (root.kind !== 'distance-sq') throw Error('Expected original distance conclusion');
  const plan = buildRenderPlan(selected.snapshot, checked.proof, POINT_PLANE_RULES, { policy: pointPlaneSemanticRenderPolicy });
  const published = publishPointPlaneSemanticArgument(selected.snapshot, checked.proof, POINT_PLANE_RULES, prepared.question, plan);
  expect(published.derivation.gaps).toEqual([]);
  // Each searched argument (the first proof and every bounded rival) stays within the allowance it was allocated.
  for (const attempt of selected.attempts)
    for (const key of ['proposals', 'combinations', 'expansions', 'goals', 'facts', 'applications'] as const)
      expect(attempt.found.stats[key], `${attempt.id} ${key}`).toBeLessThanOrEqual(attempt.allocatedLimits[key]);
  return { ...selected, ...published, value: root.value, squared: root.value, renderPlan: published.plan };
}

/** Compare independently checked mathematical work without using printed grouping as a tie-break. */

describe('native point-plane open goal programs', () => {
  it('keeps an authored alias of a native base outside the original height-direction source checker', () => {
    const scene = templateScene('pyramid', { n: '4', a: '6', h: '4', origin: 'center' });
    scene.points.push({ id: 'O', name: 'O', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'C' } });
    const base = planeId(['A', 'B', 'C']),
      alias = planeId(['A', 'B', 'O']),
      snapshot = createFigureSnapshot(
        scene,
        ['S', 'A', 'B', 'C', 'O'],
        {
          [base]: { triple: ['A', 'B', 'C'] },
          [alias]: { triple: ['A', 'B', 'O'] },
        },
        {},
      )!;
    const binding = { kind: 'pyramid.height-direction' as const, apex: 'S', centre: 'O', base },
      centre = { kind: 'polygon-centre' as const, point: 'O', cycle: ['A', 'B', 'C', 'D'] as const };
    expect(pyramidHeightDirection.check(snapshot, binding, [centre])).not.toBeNull();
    expect(holds(snapshot, { kind: 'line-perp-plane', line: ['S', 'O'], plane: alias })).toBe(true);
    expect(pyramidHeightDirection.check(snapshot, { ...binding, base: alias }, [centre])).toBeNull();
  });
  it('uses the original theorem declarations and a source-only question without prepared proof programs', () => {
    const task = ready(input('school-pyramid4-centre-face-distance', 'synthetic'));
    expect(task.ordinary.source).toBe(task.source);
    expect(POINT_PLANE_RULES.some((rule) => rule.theorem?.inverse)).toBe(true);
    prove(task);
  });
  it.each(['school-prism3-oblique-plane-distance', 'school-pyramid4-edge-height-ratio'])(
    'retains the original source independently of the requested method for %s',
    (id) => {
      const task = ready(input(id, 'synthetic'));
      expect(FIGURE_AUTHORITY.validate(task.source)).toBe(true);
      expect(task.context.method).toBe('synthetic');
      expect(task.ordinary.context).toBe(task.context);
    },
  );

  it.each([
    ['prism6-distance-plane', 'synthetic'],
    ['prism6-distance-plane', 'volume'],
    ['school-prism3-oblique-plane-distance', 'synthetic'],
  ] as const)('retains a checked ordinary proof for %s / %s within the shared budget', (id, method) => {
    const request = input(id, method),
      prepared = ready(request),
      found = prove(prepared);
    if (id !== 'prism6-distance-plane' || method !== 'volume') return;
    expect(found.squared).toEqual(parseExact('3'));
    const volume = found.proof.applications.find(
      ({ binding }) => binding.kind === 'volume.base-height' && binding.apex === 'C1' && binding.foot === 'C',
    );
    expect(volume).toBeDefined();
    if (!volume || volume.binding.kind !== 'volume.base-height') throw Error('Missing independent given-height volume');
    const binding = volume.binding;
    expect([...binding.base].sort()).toEqual(['A', 'B', 'C']);
    expect(['A', 'B', 'C'].every((point) => holds(found.snapshot, { kind: 'in-plane', point, plane: binding.basePlane }))).toBe(
      true,
    );
    const areaPort = volume.premises[0],
      area = found.store[areaPort.app].outputs[areaPort.output],
      heightPort = volume.premises.at(-1)!,
      heightSource = found.store[heightPort.app],
      height = heightSource.outputs[heightPort.output];
    expect(area.kind).toBe('triangle-area-sq');
    if (area.kind !== 'triangle-area-sq') throw Error('Missing consumed base area');
    expect([...area.triangle].sort()).toEqual(['A', 'B', 'C']);
    expect(area.value).toEqual(parseExact('3'));
    expect(heightSource.binding.kind).toBe('source.admit');
    expect(height.kind).toBe('length-sq');
    if (height.kind !== 'length-sq') throw Error('Missing given prism height');
    expect([...height.segment].sort()).toEqual(['C', 'C1']);
    expect(height.value).toEqual(parseExact('9'));
    const incomplete = { ...found.store };
    delete incomplete[heightPort.app];
    expect(
      replay(found.snapshot, found.candidate, incomplete, POINT_PLANE_RULES, undefined, FIGURE_AUTHORITY, { context: prepared.context }).ok,
    ).toBe(false);
    const published = solve('distance-point-plane', request);
    expect(published.ok).toBe(true);
    const captured = captureArgument('distance-point-plane', request, published, createArgumentOperation());
    expect(captured.status, captured.status === 'ready' ? undefined : captured.reason).toBe('ready');
  });

  it('uses the original height directly and retains only the forward target-volume scaling', () => {
    const prepared = ready(input('school-pyramid4-edge-height-ratio', 'volume'));
    const found = prove(prepared),
      applications = found.proof.applications;
    const rootVolume = applications.find((app) => app.rule === 'volume.base-height')!;
    expect(rootVolume.binding).toMatchObject({ apex: 'S', basePlane: planeId(['A', 'B', 'C']) });
    expect(applications.filter((app) => app.rule === 'volume.affine-scale')).toHaveLength(1);
    expect(applications.some((app) => app.rule === 'metric.right-triangle-altitude')).toBe(false);
    const forward = applications.filter((application) => application.binding.kind === 'volume.affine-scale');
    expect(forward.length).toBeGreaterThan(0);
    for (const application of forward) {
      if (application.binding.kind !== 'volume.affine-scale') throw Error('Wrong scaling role');
      const reference = application.premises.at(-1)!,
        parent = found.store[reference.app].outputs[reference.output];
      expect(parent.kind).toBe('tetra-volume-sq');
      if (parent.kind !== 'tetra-volume-sq') throw Error('Missing independent parent volume');
      expect(parent.tetra.includes(application.binding.point)).toBe(false);
      expect(application.binding.point).toBe(prepared.question.point);
    }
  });

  // The volume argument for the hexagon is outside what the bounded search proves.
  it.each(['synthetic'] as const)('proves each other native lateral carrier for hexagon / %s', (method) => {
    const original = input('prism6-distance-plane', method);
    const prepared = ready(original),
      { base, top } = sourceRings(prepared);
    const quad = [base[1], base[2], top![1], top![2]];
    for (let omit = 0; omit < quad.length; omit++) {
      const ids = quad.filter((_, i) => i !== omit);
      if (planeId(ids as [string, string, string]) === prepared.question.plane) continue;
      const face = ids.map((id) => ({ id, name: prepared.source.points[id].name!, position: resolvePoint(prepared.source, id)! }));
      prove(ready({ ...original, slots: { ...original.slots, plane: face }, planeNames: [face] }));
    }
  });

  it('keeps original checkers and publication ownership independent of native source recipes', () => {
    for (const id of ['prism6-distance-plane', 'school-box-distance-intercepts']) {
      const prepared = ready(input(id, id === 'prism6-distance-plane' ? 'synthetic' : 'volume'));
      const found = prove(prepared);
      expect(found.rendered.semanticExplanation).toBeDefined();
      expect(found.derivation.gaps).toEqual([]);
      for (const application of found.proof.applications) {
        const original = POINT_PLANE_RULES.find((rule) => rule.id === application.rule)!;
        const premises = application.premises.map((port) => found.store[port.app].outputs[port.output]);
        expect(original.check(found.snapshot, application.binding, premises)).toEqual({
          outputs: application.outputs,
          introduces: application.introduces,
        });
      }
    }
  });
});
