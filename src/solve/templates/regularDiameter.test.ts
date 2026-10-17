import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { templateScene } from '../../test/scenes';
import { application, candidate, ref } from '../claim/core.testSupport';
import { stableKey } from '../claim/identity';
import { planeReference, requirePlaneTriple } from '../claim/planes';
import { buildRenderPlan } from '../claim/render';
import { PILOT_PROOF_CONTEXT } from '../claim/policy';
import { replay } from '../claim/replay';
import type { NamingContext, RuleBinding, RuleSpec } from '../claim/types';
import { definitionRegularBase } from '../rules/definitionRegular';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { sourceAdmit } from '../rules/pilotSources';
import { regularCentre } from '../rules/regularMetric';
import { regularDiameterIncidence } from '../rules/regularDiameter';
import { createMathTemplate } from './math';
import { createRegularDiameterTemplate, regularDiameterProfile } from './regularDiameter';

afterEach(() => setAppLocale('ru'));

describe('checked regular diameter fragments', () => {
  it('explains only incidence with the authoritative centre name and a genuine zero-row profile', () => {
    const scene = templateScene('prism', { n: '6', a: '2', h: '3', origin: 'vertex' });
    scene.points.push({ id: 'chosen', name: 'Teacher O', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'D' } });
    const snapshot = createFigureSnapshot(scene, ['chosen'], {}, {})!;
    const cycle = snapshot.figure!.kind === 'regular-prism' ? snapshot.figure!.bottom : [];
    const apps: ReturnType<typeof application>[] = [];
    const add = (rule: RuleSpec, binding: RuleBinding, parents: readonly ReturnType<typeof ref>[] = []) => {
      const inputs = parents.map((p) => apps.find((app) => app.id === p.app)!.outputs[p.output]);
      const result = rule.check(snapshot, binding, inputs)!;
      const app = application(snapshot, binding, parents, result.outputs, result.introduces);
      apps.push(app);
      return app;
    };
    const regular = add(definitionRegularBase, { kind: 'definition.regular-base', cycle, source: 'figure' });
    const division = add(sourceAdmit, { kind: 'source.admit', source: 'definition.chosen' });
    const centre = add(regularCentre, { kind: 'regular.centre', cycle, centre: 'chosen' }, [ref(regular), ref(division)]);
    add(regularDiameterIncidence, { kind: 'regular.diameter-incidence', cycle, centre: 'chosen', diameter: ['B', 'E'] }, [
      ref(regular),
      ref(centre),
    ]);
    const rules = [definitionRegularBase, sourceAdmit, regularCentre, regularDiameterIncidence],
      graph = candidate(apps);
    const checked = replay(snapshot, graph.candidate, graph.store, rules, undefined, FIGURE_AUTHORITY, { context: PILOT_PROOF_CONTEXT });
    if (!checked.ok) throw new Error(checked.error);
    const proof = checked.proof,
      app = proof.applications.find((a) => a.rule === 'regular.diameter-incidence')!;
    const naming: NamingContext = {
      names: Object.fromEntries(Object.entries(snapshot.points).map(([id, p]) => [id, p.name ?? id])),
      point: (id) => ({ id, name: snapshot.points[id].name ?? id, position: proof.points[id] }),
      plane: (id) => requirePlaneTriple(snapshot, id).map((id) => ({ id, name: id, position: proof.points[id] })),
      planeRef: (id) => planeReference(snapshot.planes[id]),
      forApplication: () => {
        throw new Error('No grouped applications');
      },
    };
    const renderer = createRegularDiameterTemplate(snapshot, proof, createMathTemplate(snapshot, proof));
    const block = buildRenderPlan(snapshot, proof, rules).blocks.find((block) => block.applications.includes(app))!;
    const before = stableKey([snapshot, proof]),
      used: string[] = [];
    const fragment = renderer(app, { block, naming, onUse: (point) => used.push(point) })!;
    expect(fragment.lines).toEqual([]);
    expect(regularDiameterProfile(app)).toBe(0);
    expect(fragment.notes.join(' ')).toContain('Teacher O');
    expect(fragment.notes.join(' ')).not.toMatch(/середин|радиус|длин/);
    expect(fragment.notes.join(' ').length).toBeLessThanOrEqual(340);
    expect(fragment.uses).toEqual(expect.arrayContaining(['chosen', 'B', 'E']));
    expect(used).toEqual(expect.arrayContaining(['chosen', 'B', 'E']));
    expect(fragment.segments).toEqual([['B', 'E']]);
    expect(fragment.angles).toBeUndefined();
    expect(regularDiameterProfile(regular)).toBeNull();
    expect(renderer(regular, { block, naming })).toBeNull();
    expect(() => renderer({ ...app }, { block, naming })).toThrow('outside its checked proof');
    expect(stableKey([snapshot, proof])).toBe(before);
  });
});
