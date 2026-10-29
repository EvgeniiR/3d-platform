import { afterEach, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { templateScene } from '../../test/scenes';
import { application, candidate, ref } from '../claim/core.testSupport';
import { auxiliaryId, factKey } from '../claim/identity';
import { planeReference, requirePlaneTriple } from '../claim/planes';
import { buildRenderPlan } from '../claim/render';
import { replay } from '../claim/replay';
import type { Application, Claim, EvidenceRef, LineRef, NamingContext, RuleBinding, Triple } from '../claim/types';
import { createMathTemplate } from '../templates/math';
import { teachingRuleCoverage } from '../claim/teachingQuality';
import { schoolTheoremLabel } from '../exploration/schoolProofNames';
import { incidenceNormalProjection } from './normalProjectionIncidence';
import { createFigureSnapshot, FIGURE_AUTHORITY } from './figureSources';
import { POINT_PLANE_RULES } from './pointPlaneRegistry';

const context = { chapter: 'perpendicularity', method: 'synthetic', allowBeyondSyllabus: false } as const;
function fixture(scale = '2', reversed = false) {
  const line: LineRef = reversed ? ['A1', 'A'] : ['A', 'A1'];
  const triple: Triple = reversed ? ['C', 'B', 'A'] : ['A', 'B', 'C'];
  const definition = { kind: 'foot-line' as const, point: 'B', line };
  const foot = auxiliaryId(definition);
  const snapshot = createFigureSnapshot(
    templateScene('box', { a: scale, b: `2*(${scale})`, c: `3*(${scale})` }),
    [],
    { base: { triple } },
    { [foot]: { origin: 'auxiliary', definition, preferredName: 'H' } },
  )!;
  if (!snapshot) throw Error('Source rejected');
  const apps: Application[] = [];
  const add = (binding: RuleBinding, premises: EvidenceRef[] = []) => {
    const inputs = premises.map((r) => apps.find((a) => a.id === r.app)!.outputs[r.output]);
    const checked = POINT_PLANE_RULES.find((r) => r.id === binding.kind)!.check(snapshot, binding, inputs);
    if (!checked) throw Error(`Rejected ${binding.kind}`);
    const app = application(snapshot, binding, premises, checked.outputs, checked.introduces);
    apps.push(app);
    return app;
  };
  const source = add({ kind: 'definition.box', source: 'figure' });
  const normalClaim: Claim = { kind: 'line-perp-plane', line, plane: 'base' };
  const normal = source.outputs.findIndex((claim) => factKey(claim) === factKey(normalClaim));
  if (normal < 0) throw Error('Missing source normal');
  const member = add({ kind: 'incidence.definition', point: 'B', carrier: { kind: 'plane', plane: 'base' } });
  const construction = add({ kind: 'construction.foot-line', point: 'B', line, foot });
  const binding = { kind: 'incidence.normal-projection', point: 'B', foot, line, plane: 'base' } as const;
  const root = add(binding, [ref(member), ref(source, normal), ref(construction)]);
  const graph = candidate(apps, root);
  const checked = replay(snapshot, graph.candidate, graph.store, POINT_PLANE_RULES, undefined, FIGURE_AUTHORITY, { context });
  if (!checked.ok) throw Error(checked.error);
  return { snapshot, binding, root, graph, proof: checked.proof, source };
}

afterEach(() => setAppLocale('ru'));
it('replays projections across exact scales and reversed line and plane orientations', () => {
  for (const scale of ['1/3', '6', 'sqrt(2)'])
    for (const reversed of [false, true]) {
      const f = fixture(scale, reversed);
      expect(f.root.outputs).toEqual([{ kind: 'in-plane', point: f.binding.foot, plane: 'base' }]);
      const premises = f.root.premises.map((r) => f.graph.store[r.app].outputs[r.output]);
      for (let missing = 0; missing < premises.length; missing++)
        expect(
          incidenceNormalProjection.check(
            f.snapshot,
            f.binding,
            premises.filter((_, i) => i !== missing),
          ),
        ).toBeNull();
      expect(incidenceNormalProjection.check(f.snapshot, f.binding, [...premises].reverse())).toBeNull();
      expect(
        incidenceNormalProjection.check(f.snapshot, f.binding, [premises[0], { ...premises[1], line: ['A', 'B'] } as Claim, premises[2]]),
      ).toBeNull();
      expect(incidenceNormalProjection.check(f.snapshot, { ...f.binding, point: 'B1' }, premises)).toBeNull();
      expect(incidenceNormalProjection.check(f.snapshot, { ...f.binding, foot: 'C' }, premises)).toBeNull();
      const rules = POINT_PLANE_RULES.filter((r) => r.id !== incidenceNormalProjection.id);
      expect(replay(f.snapshot, f.graph.candidate, f.graph.store, rules, undefined, FIGURE_AUTHORITY, { context }).ok).toBe(false);
      const missingSource = { ...f.graph.store };
      delete missingSource[f.source.id];
      expect(replay(f.snapshot, f.graph.candidate, missingSource, POINT_PLANE_RULES, undefined, FIGURE_AUTHORITY, { context }).ok).toBe(
        false,
      );
      expect(
        replay(f.snapshot, f.graph.candidate, f.graph.store, POINT_PLANE_RULES, undefined, { validate: () => false }, { context }).ok,
      ).toBe(false);
    }
});

it('prints the incidence and its geometric reason in both interface languages', () => {
  const f = fixture();
  expect(teachingRuleCoverage(incidenceNormalProjection)).toBe('perpendicular-projection');
  const naming: NamingContext = {
    names: Object.fromEntries(Object.entries(f.snapshot.points).map(([id, r]) => [id, r.name ?? r.preferredName ?? id])),
    point: (id) => ({ id, name: naming.names[id], position: f.proof.points[id] }),
    planeRef: (id) => planeReference(f.snapshot.planes[id]),
    plane: (id) => requirePlaneTriple(f.snapshot, id).map((p) => naming.point(p)),
    forApplication: () => naming,
  };
  const block = buildRenderPlan(f.snapshot, f.proof, POINT_PLANE_RULES).blocks.find((b) => b.applications.some((a) => a.id === f.root.id))!;
  expect(block).toBeDefined();
  for (const locale of ['ru', 'en'] as const) {
    setAppLocale(locale);
    expect(schoolTheoremLabel('incidence.normal-projection')).toBeTruthy();
    const rendered = createMathTemplate(f.snapshot, f.proof).renderApplication(
      f.proof.applications.find((a) => a.id === f.root.id)!,
      { block, naming },
    )!;
    expect(rendered.lines).toContain('H\\in (ABC)');
    expect(rendered.notes.join(' ')).toContain(locale === 'en' ? 'projection' : 'Проекция');
    if (locale === 'en') expect(rendered.notes.join(' ')).not.toMatch(/[А-Яа-я]/);
  }
});
