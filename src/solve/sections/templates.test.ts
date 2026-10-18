import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { templateScene } from '../../test/scenes';
import { createFigureSnapshot } from '../rules/figureSources';
import { application, ref } from '../claim/core.testSupport';
import { auxiliaryId } from '../claim/identity';
import { applicationCost } from '../claim/policy';
import { buildRenderPlan, renderProof } from '../claim/render';
import { resolvePoint } from '../claim/truth';
import type { Application, RenderPolicy, ReplayedProof } from '../claim/types';
import { constructionFootLine } from '../rules/pilotMetric';
import { sourceAdmit } from '../rules/pilotSources';
import { NOTE_BUDGET } from '../types';
import { rebuild, sectionBase, sectionInput } from './prepare.testSupport';
import { createSectionMathTemplate } from './templates';

afterEach(() => setAppLocale('ru'));
/** Fragment/metadata fixture, not a completed section proof. Each fragment uses its actual checked rule output. */
function fragments() {
  const base = sectionBase();
  const defs = [
    { kind: 'foot-line', point: 'K', line: ['B', 'C'] },
    { kind: 'foot-line', point: 'C1', line: ['A', 'D'] },
  ] as const;
  const ids = defs.map(auxiliaryId);
  const snapshot = rebuild(base, {
    points: {
      ...base.points,
      ...Object.fromEntries(
        defs.map((definition, i) => [ids[i], { origin: 'auxiliary' as const, definition, preferredName: i ? 'J' : 'H' }]),
      ),
    },
  });
  const binding = { kind: 'source.admit' as const, source: 'definition.K' };
  const seed = application(snapshot, binding, [], sourceAdmit.check(snapshot, binding, [])!.outputs);
  const apps: Application[] = [seed];
  defs.forEach((d, i) => {
    const b = { kind: 'construction.foot-line' as const, point: d.point, line: d.line, foot: ids[i] };
    const result = constructionFootLine.check(snapshot, b, [])!;
    if (!result) throw new Error('Expected actual foot construction');
    apps.push(application(snapshot, b, [], result.outputs, result.introduces));
  });
  const context = { chapter: 'polyhedra' as const, method: 'traces' as const, allowBeyondSyllabus: false as const };
  const registry = [sourceAdmit, constructionFootLine];
  const proof: ReplayedProof = {
    context,
    snapshot: snapshot.id,
    root: ref(apps.at(-1)!),
    applications: apps,
    points: Object.fromEntries(Object.keys(snapshot.points).map((id) => [id, resolvePoint(snapshot, id)!])),
    cost: apps.reduce(
      (sum, app) =>
        sum +
        applicationCost(
          registry.find((r) => r.id === app.rule)!,
          app,
          context,
        ),
      0,
    ),
  };
  const policy: RenderPolicy = {
    id: 'test.two-foot-fragment-composition',
    group: (blocks) => [blocks.flatMap((b) => b.applications.map((a) => a.id))],
    split: (block) => [block.applications.map((a) => a.id)],
  };
  return { snapshot, proof, registry, policy, ids };
}
describe('ordered section fragment composition', () => {
  it('visits zero-row fragments and both introductions in order, preserving plural names, cues and diagnostic coverage', () => {
    const f = fragments(),
      plan = buildRenderPlan(f.snapshot, f.proof, f.registry, { policy: f.policy });
    expect(plan.blocks).toHaveLength(1);
    expect(plan.blocks[0].definedPoints).toHaveLength(2);
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const rendered = renderProof(f.snapshot, f.proof, plan, createSectionMathTemplate(f.snapshot, f.proof));
      const step = rendered.steps[0];
      expect(step.definedPoints).toHaveLength(2);
      expect(step.defines).toBeUndefined();
      expect(step.lines).toHaveLength(4);
      expect(step.note!.length).toBeLessThanOrEqual(NOTE_BUDGET);
      expect(new Set(Object.values(rendered.diagnostics).flat())).toEqual(new Set(f.proof.applications.map((a) => a.id)));
      for (const id of f.ids) expect(step.cues.some((c) => c.kind === 'point' && c.label === rendered.names[id])).toBe(true);
      expect(plan.cost).toBe(f.proof.cost);
    }
  });
  it('prints the exact consumed source data when it forms a standalone premise block', () => {
    for (const family of ['cube', 'pyramid'] as const) {
      const snapshot = sectionBase(sectionInput(family));
      for (const [source, fact] of Object.entries(snapshot.sources)) {
        const binding = { kind: 'source.admit' as const, source };
        const checked = sourceAdmit.check(snapshot, binding, []);
        if (!checked) throw new Error('Expected an admitted source fixture');
        const app = application(snapshot, binding, [], checked.outputs);
        const proof: ReplayedProof = {
          snapshot: snapshot.id,
          context: { chapter: 'polyhedra', method: 'synthetic', allowBeyondSyllabus: false },
          root: ref(app),
          applications: [app],
          cost: 0,
          points: Object.fromEntries(Object.keys(snapshot.points).map((id) => [id, resolvePoint(snapshot, id)!])),
        };
        const plan = buildRenderPlan(snapshot, proof, [sourceAdmit]);
        for (const locale of ['ru', 'en'] as const) {
          setAppLocale(locale);
          const result = renderProof(snapshot, proof, plan, createSectionMathTemplate(snapshot, proof));
          expect(result.steps[0].lines).toHaveLength(1);
          expect(result.steps[0].note!.length).toBeLessThanOrEqual(NOTE_BUDGET);
          expect(result.steps[0].note).not.toContain(source);
          if (fact.claim.kind === 'division') expect(result.steps[0].lines[0]).toContain('overline');
          if (fact.claim.kind === 'in-plane') expect(result.steps[0].lines[0]).toContain('in ');
        }
      }
    }
  });
  it.each([
    ['60', '\\dfrac{1}{2}'],
    ['90', '0'],
  ] as const)('prints an independently admitted %s degree source angle with both actual ray cues', (angle, cosine) => {
    const scene = templateScene('parallelepiped', { a: '3', b: '4', angle, h: '5', foot: 'A' });
    const snapshot = createFigureSnapshot(scene, [], {}, {});
    if (!snapshot) throw Error('Expected admitted general figure');
    const entry = Object.entries(snapshot.sources).find(([, source]) => source.claim.kind === 'angle');
    if (!entry || entry[1].claim.kind !== 'angle' || entry[1].claim.target.kind !== 'rays')
      throw Error('Expected an actual stated ray angle');
    const binding = { kind: 'source.admit' as const, source: entry[0] },
      checked = sourceAdmit.check(snapshot, binding, []);
    if (!checked) throw Error('Expected independent source admission');
    const app = application(snapshot, binding, [], checked.outputs),
      proof: ReplayedProof = {
        snapshot: snapshot.id,
        context: { chapter: 'polyhedra', method: 'synthetic', allowBeyondSyllabus: false },
        root: ref(app),
        applications: [app],
        cost: 0,
        points: Object.fromEntries(Object.keys(snapshot.points).map((id) => [id, resolvePoint(snapshot, id)!])),
      };
    const plan = buildRenderPlan(snapshot, proof, [sourceAdmit]);
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const result = renderProof(snapshot, proof, plan, createSectionMathTemplate(snapshot, proof));
      expect(result.steps[0].lines).toEqual([`\\cos\\angle BAD=${cosine}`]);
      expect(result.steps[0].cues.filter((c) => c.kind === 'segment')).toHaveLength(2);
      expect(result.steps[0].note!.length).toBeLessThanOrEqual(NOTE_BUDGET);
    }
  });
  it('preserves canonical naming and cost when the input application order changes', () => {
    const f = fragments();
    const a = buildRenderPlan(f.snapshot, f.proof, f.registry, { policy: f.policy });
    const reversed = { ...f.proof, applications: [...f.proof.applications].reverse() };
    const b = buildRenderPlan(f.snapshot, reversed, f.registry, { policy: f.policy });
    expect(b).toEqual(a);
    expect(renderProof(f.snapshot, reversed, b, createSectionMathTemplate(f.snapshot, reversed))).toEqual(
      renderProof(f.snapshot, f.proof, a, createSectionMathTemplate(f.snapshot, f.proof)),
    );
  });
});
