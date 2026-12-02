/** Wake scheduling shares a consumer without deleting repeated original mathematical premise roles. */
import { afterEach, expect, it, vi } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { parseExact } from '../../math/parse';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { applicationId, factKey, planeId } from '../claim/identity';
import { factShape } from '../claim/factShape';
import { proofContext } from '../claim/policy';
import { replayOrdinaryAcyclicProgram } from '../claim/replay';
import type { Application, ClaimPattern, RuleBinding, RuleSpec } from '../claim/types';
import { captureArgument, reconstructArgument } from '../argumentSelection/reconstruct';
import { createArgumentOperation } from '../argumentSelection/operation';
import { solve } from '../solvers';
import { measureGoalPolicy } from '../measures/solve';
import { auditPointPlaneMethod, pointPlaneMethodPolicy } from '../pointPlane/pointPlaneMethodPolicy';
import { POINT_PLANE_RULES } from '../rules/pointPlaneRegistry';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { sourceAdmit } from '../rules/pilotSources';
import { definitionBox } from '../rules/definitionBoxPrism';
import { incidenceDefinition } from '../rules/pilotIncidence';
import { areaRightTriangle } from '../rules/triangleArea';
import { volumeBaseHeight } from '../rules/tetraVolume';
import { baseHeightRoles } from '../rules/tetraVolumeRoles';
import * as discovery from './incrementalSearch';

afterEach(() => {
  vi.restoreAllMocks();
  setAppLocale('ru');
});

it('retains both native A memberships in the original base-height certificate', () => {
  const plane = planeId(['A', 'B', 'B1']);
  const snapshot = createFigureSnapshot(
    templateScene('box', { a: '3', b: '4', c: '12' }),
    ['D', 'A', 'B', 'A1'],
    { [plane]: { triple: ['A', 'B', 'B1'] } },
    {},
  )!;
  const applications: Application[] = [];
  const evidence = (pattern: ClaimPattern) => {
    for (const app of applications) {
      const output = app.outputs.findIndex((claim) => factShape(claim) === factShape(pattern));
      if (output >= 0) return { app: app.id, output, fact: factKey(app.outputs[output]) };
    }
    throw Error(`Missing original ${pattern.kind} premise`);
  };
  const append = (rule: RuleSpec, binding: RuleBinding, patterns: readonly ClaimPattern[]) => {
    const premises = patterns.map(evidence);
    const inputs = premises.map((port) => applications.find((app) => app.id === port.app)!.outputs[port.output]);
    const checked = rule.check(snapshot, binding, inputs);
    if (!checked) throw Error(`Original ${rule.id} rejects fixture`);
    const payload = { snapshot: snapshot.id, rule: rule.id, revision: rule.revision, binding, premises, ...checked };
    const application = { ...payload, id: applicationId(payload) };
    applications.push(application);
    return application;
  };
  for (const source of Object.keys(snapshot.sources)) append(sourceAdmit, { kind: 'source.admit', source }, []);
  append(definitionBox, { kind: 'definition.box', source: 'figure' }, []);
  append(areaRightTriangle, { kind: 'area.right-triangle', triangle: ['A', 'B', 'A1'], rightVertex: 'A' }, [
    { kind: 'orthogonal-directions', first: ['A', 'B'], second: ['A', 'A1'] },
    { kind: 'length-sq', segment: ['A', 'B'] },
    { kind: 'length-sq', segment: ['A', 'A1'] },
  ]);
  for (const point of ['A', 'B'])
    append(incidenceDefinition, { kind: 'incidence.definition', point, carrier: { kind: 'plane', plane } }, []);
  const binding = {
    kind: 'volume.base-height',
    tetra: ['D', 'A', 'B', 'A1'],
    apex: 'D',
    base: ['A', 'B', 'A1'],
    basePlane: plane,
    foot: 'A',
  } as const;
  const volume = append(volumeBaseHeight, binding, baseHeightRoles(binding));
  expect(volume.premises).toHaveLength(7);
  expect(volume.premises[1]).toEqual(volume.premises[4]);
  expect(volume.outputs[0]).toMatchObject({ kind: 'tetra-volume-sq', value: parseExact('576') });
  const store = Object.fromEntries(applications.map((app) => [app.id, app]));
  const ancestry = new Set<string>();
  const visit = (id: string) => {
    if (!ancestry.has(id)) {
      ancestry.add(id);
      store[id].premises.forEach((port) => visit(port.app));
    }
  };
  visit(volume.id);
  const candidate = { root: { app: volume.id, output: 0, fact: factKey(volume.outputs[0]) }, applications: [...ancestry] };
  const rules = [sourceAdmit, definitionBox, areaRightTriangle, incidenceDefinition, volumeBaseHeight];
  const context = proofContext({ chapter: 'perpendicularity', method: 'volume', allowBeyondSyllabus: false });
  const checked = replayOrdinaryAcyclicProgram(snapshot, candidate, store, rules, undefined, FIGURE_AUTHORITY, {
    context,
    goalPolicy: measureGoalPolicy(snapshot, { kind: 'tetrahedron-volume', tetra: binding.tetra }),
  });
  if (!checked.ok) throw Error(checked.error);
  expect(checked.ok).toBe(true);
  const inputs = volume.premises.map((port) => store[port.app].outputs[port.output]);
  expect(
    volumeBaseHeight.check(
      snapshot,
      binding,
      inputs.filter((_claim, at) => at !== 4),
    ),
  ).toBeNull();
});

it.each(['ru', 'en'] as const)(
  'publishes and captures the independent box volume distance with repeated native memberships in %s',
  (locale) => {
    setAppLocale(locale);
    const input = {
      ...assembleSolveInput({
        scene: templateScene('box', { a: '3', b: '4', c: '12' }),
        taskKind: 'distance-point-plane',
        slots: { point: ['A'], plane: ['B', 'D', 'A1'] },
      }),
      method: 'volume' as const,
    };
    const published = solve('distance-point-plane', input);
    expect(published.ok, !published.ok ? `${published.reason}: ${published.detail}` : '').toBe(true);
    if (!published.ok || published.diagnostics?.kind !== 'semantic-proof' || !published.diagnostics.snapshot)
      throw Error('Expected a current checked public volume argument');
    const { proof, snapshot } = published.diagnostics;
    const root = proof.applications.find((app) => app.id === proof.root.app)!.outputs[proof.root.output];
    expect(root).toMatchObject({ kind: 'distance-sq', value: parseExact('72/13') });
    const goal = { point: 'A', plane: planeId(['B', 'D', 'A1']) };
    expect(auditPointPlaneMethod(snapshot, proof, goal, 'volume').ok).toBe(true);
    expect(proof.applications.some((app) => app.rule === 'distance.from-volume')).toBe(true);
    expect(published.diagnostics.derivation?.gaps).toEqual([]);
    const candidate = { root: proof.root, applications: proof.applications.map((app) => app.id) };
    const store = Object.fromEntries(proof.applications.map((app) => [app.id, app]));
    expect(
      replayOrdinaryAcyclicProgram(snapshot, candidate, store, POINT_PLANE_RULES, undefined, FIGURE_AUTHORITY, {
        context: proof.context,
        goalPolicy: pointPlaneMethodPolicy(snapshot, goal, 'volume'),
      }).ok,
    ).toBe(true);
    const captured = captureArgument('distance-point-plane', input, published, createArgumentOperation());
    expect(captured.status, captured.status === 'ready' ? undefined : captured.reason).toBe('ready');
    if (captured.status !== 'ready') throw Error(captured.reason);
    const search = vi.spyOn(discovery, 'createIncrementalSearch').mockImplementation(() => {
      throw Error('A saved proof does not rediscover');
    });
    const restored = reconstructArgument('distance-point-plane', input, captured.intent, createArgumentOperation());
    expect(restored.status, restored.status === 'published' ? undefined : restored.reason).toBe('published');
    if (restored.status !== 'published') throw Error(restored.reason);
    expect(restored.solution.answerTex).toBe(published.solution.answerTex);
    expect(restored.diagnostics.derivation?.gaps).toEqual([]);
    expect(search).not.toHaveBeenCalled();
  },
);
