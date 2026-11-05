import { describe, expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { parseExact } from '../../math/parse';
import { auxiliaryId, stableKey } from '../claim/identity';
import { factShape } from '../claim/factShape';
import { PILOT_PROOF_CONTEXT } from '../claim/policy';
import { replayOrdinaryAcyclicProgram as replay } from '../claim/replay';
import { createOrdinaryFamilySession, ORDINARY_WORK } from '../claim/ordinaryFamily';
import { ANGLE_RULES } from '../angles/registry';
import { DEFERRED_TOOL_RULES } from '../claim/toolClasses';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { holds } from '../claim/truth';
import type { ClaimPattern, PointDefinition, RuleRegistry } from '../claim/types';
import { ordinaryConstructorFrame } from './ordinaryConstructorFrame';
import { declareMetricSourcePlanes } from './structure/metricSourceCapabilities';

function fixture(definition?: PointDefinition) {
  const scene = templateScene('cube', { a: '6' });
  scene.points.push(
    { id: 'K', name: 'K', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'B' } },
    { id: 'L', name: 'L', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'D' } },
    { id: 'P', name: 'P', role: 'aux', def: { kind: 'midpoint', a: 'C', b: 'C1' } },
  );
  const point = definition ? auxiliaryId(definition) : undefined;
  const snapshot = ordinaryConstructorFrame(
    declareMetricSourcePlanes(
      createFigureSnapshot(
        scene,
        ['K', 'L', 'P'],
        {},
        definition ? { [point!]: { origin: 'auxiliary', definition, preferredName: 'H' } } : {},
        'definition-arena-v1',
      )!,
    ),
  )!;
  return { snapshot, point };
}

/** One original workspace serves both goals; fresh extraction/replay checks each consumed certificate. */
function kernel(snapshot: ReturnType<typeof fixture>['snapshot'], rules: RuleRegistry = ANGLE_RULES) {
  const owner = createOrdinaryFamilySession({
    task: { owner: 'shared-planar-altitude-fixture', source: snapshot, context: PILOT_PROOF_CONTEXT, goals: [] },
    rules,
    authority: FIGURE_AUTHORITY,
    limits: { proposals: ORDINARY_WORK, expansions: ORDINARY_WORK },
  });
  const { workspace, agenda } = owner;
  const prove = (root: ClaimPattern, wanted: (rule: string) => boolean = () => true) => {
    expect(agenda.addRoot(root)).toBe(true);
    for (let slice = 0; slice < 2048; slice++) {
      owner.advance(64);
      const support = owner.supports.find(
        (ref) =>
          factShape(workspace.facts[ref.node.edge.outputs[ref.output]]) === factShape(root) &&
          Object.values(workspace.materialize(ref).store).some(({ rule }) => wanted(rule)),
      );
      if (support) {
        const concrete = workspace.materialize(support);
        const checked = replay(workspace.snapshot, concrete.candidate, concrete.store, rules, undefined, FIGURE_AUTHORITY, {
          context: PILOT_PROOF_CONTEXT,
        });
        expect(checked.ok).toBe(true);
        if (!checked.ok) throw Error(checked.error);
        const claim = checked.proof.applications.find((app) => app.id === checked.proof.root.app)!.outputs[checked.proof.root.output];
        expect(holds(workspace.snapshot, claim)).toBe(true);
        return { ...concrete, snapshot: workspace.snapshot, proof: checked.proof, claim };
      }
      const diagnostic = owner.diagnostics();
      if (diagnostic.agenda.state !== 'running' && diagnostic.extraction.status !== 'running') break;
    }
    const diagnostic = owner.diagnostics();
    throw Error(
      `No original proof for ${factShape(root)}: ${stableKey({ agenda: diagnostic.agenda.state, caps: diagnostic.agenda.caps, work: diagnostic.agenda.work, extraction: diagnostic.extraction })}`,
    );
  };
  return { workspace, agenda, prove };
}
const area: ClaimPattern = { kind: 'triangle-area-sq', triangle: ['C', 'K', 'L'] };
const slant: ClaimPattern = { kind: 'distance-to-line-sq', point: 'P', line: ['K', 'L'] };
/** Heron holds the area of three known sides first, and the agenda goes on to the altitude that the slant distance shares. */
const altitudeArea = (rule: string) => rule === 'area.base-altitude';

describe('original-theorem-backed shared planar altitudes', () => {
  it.each([false, true])('shares one isosceles altitude between inclination and area, area first=%s', (areaFirst) => {
    // The area of three known sides falls to the general-purpose tools first; this is the structural rival of the product.
    const job = kernel(fixture().snapshot, areaFirst ? ANGLE_RULES.filter(({ id }) => !DEFERRED_TOOL_RULES.has(id)) : ANGLE_RULES);
    const slantTarget: ClaimPattern = { kind: 'distance-to-line-sq', point: 'P', line: areaFirst ? ['K', 'L'] : ['L', 'K'] };
    const first = job.prove(areaFirst ? area : slantTarget),
      second = job.prove(areaFirst ? slantTarget : area);
    const areaProof = areaFirst ? first : second,
      slantProof = areaFirst ? second : first;
    expect(areaProof.claim).toMatchObject({ kind: 'triangle-area-sq', value: parseExact('729/4') });
    expect(slantProof.claim).toMatchObject({ kind: 'distance-to-line-sq', value: parseExact('99/2') });
    const foot = slantProof.proof.applications.find((app) => app.binding.kind === 'distance.to-line')?.binding;
    if (!foot || foot.kind !== 'distance.to-line') throw Error('Expected the proved slant foot');
    expect(job.workspace.snapshot.points[foot.foot].definition).toMatchObject({ kind: 'midpoint', a: 'K', b: 'L' });
    const projection = job.prove({ kind: 'foot-line', point: 'C', line: ['L', 'K'], foot: foot.foot });
    expect(projection.claim).toMatchObject({ kind: 'foot-line', foot: foot.foot });
    expect(areaProof.proof.applications.some((app) => app.binding.kind === 'area.base-altitude' && app.binding.foot === foot.foot)).toBe(
      true,
    );
    const introductions = new Set(
      [...areaProof.proof.applications, ...slantProof.proof.applications, ...projection.proof.applications].flatMap(
        ({ introduces }) => introduces,
      ),
    );
    expect([...introductions]).toEqual([foot.foot]);
    expect(
      [...areaProof.proof.applications, ...slantProof.proof.applications].some(({ rule }) => rule === 'metric.foot-line-lengths'),
    ).toBe(false);
    const altitude = areaProof.proof.applications.find(({ rule }) => rule === 'metric.isosceles-altitude');
    expect(altitude).toBeDefined();
    const incomplete = { ...areaProof.store };
    delete incomplete[altitude!.id];
    expect(
      replay(areaProof.snapshot, areaProof.candidate, incomplete, ANGLE_RULES, undefined, FIGURE_AUTHORITY, {
        context: PILOT_PROOF_CONTEXT,
      }).ok,
    ).toBe(false);
  });
  it('retains an existing foot definition and its original constructor cooutputs instead of a coincident midpoint', () => {
    const definition = { kind: 'foot-line' as const, point: 'C', line: ['K', 'L'] as const },
      input = fixture(definition),
      job = kernel(input.snapshot);
    const projection = job.prove({ kind: 'foot-line', point: 'C', line: ['K', 'L'], foot: input.point! });
    const found = job.prove(area, altitudeArea);
    const slantProof = job.prove(slant);
    expect(slantProof.proof.applications.some((app) => app.binding.kind === 'distance.to-line' && app.binding.foot === input.point)).toBe(
      true,
    );
    expect(found.claim).toMatchObject({ kind: 'triangle-area-sq', value: parseExact('729/4') });
    expect(job.workspace.snapshot.points[input.point!].definition).toEqual(definition);
    expect(found.proof.applications.some((app) => app.binding.kind === 'area.base-altitude' && app.binding.foot === input.point)).toBe(
      true,
    );
    expect(new Set([...found.proof.applications, ...slantProof.proof.applications].flatMap(({ introduces }) => introduces))).toEqual(
      new Set([input.point]),
    );
    expect(
      projection.proof.applications.some((app) => app.rule === 'construction.foot-line' && app.introduces.includes(input.point!)),
    ).toBe(true);
    expect(
      [...projection.proof.applications, ...found.proof.applications, ...slantProof.proof.applications].some(
        (app) => app.binding.kind === 'projection.foot-line' && app.binding.point === 'C' && app.binding.foot === input.point,
      ),
    ).toBe(false);
  });
  it('does not make coincidence or an unregistered rule a foot witness and preserves the original source on failed queries', () => {
    const definition = { kind: 'midpoint' as const, a: 'K', b: 'L' },
      input = fixture(definition),
      job = kernel(input.snapshot);
    const before = stableKey(input.snapshot);
    const empty = kernel(input.snapshot, []);
    expect(() => empty.prove({ kind: 'foot-line', point: 'C', line: ['K', 'L'], foot: input.point! })).toThrow();
    expect(stableKey(input.snapshot)).toBe(before);
    const actual = job.prove({ kind: 'foot-line', point: 'C', line: ['K', 'L'], foot: input.point! });
    const lacking = ANGLE_RULES.filter(({ id }) => id !== 'projection.foot-line');
    expect(
      replay(actual.snapshot, actual.candidate, actual.store, lacking, undefined, FIGURE_AUTHORITY, { context: PILOT_PROOF_CONTEXT }).ok,
    ).toBe(false);
    // A coincident named point still needs its own original projection or construction producer.
    expect(actual.proof.applications.some(({ rule }) => rule === 'projection.foot-line' || rule === 'construction.foot-line')).toBe(true);
    expect(holds(input.snapshot, { kind: 'foot-line', point: 'B', line: ['A', 'C1'], foot: input.point! })).toBe(false);
    expect(stableKey(input.snapshot)).toBe(before);
  });
});
