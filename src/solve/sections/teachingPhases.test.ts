import { afterEach, expect, it } from 'vitest';
import { renderToString } from 'katex';
import { setAppLocale } from '../../i18n/locale';
import { parseExact } from '../../math/parse';
import { radEq, radMul, radSquare } from '../../math/rad';
import { templateScene } from '../../test/scenes';
import { application, ref } from '../claim/core.testSupport';
import { canonicalLine, factKey, freezeSnapshot, semanticPlaneId, stableKey } from '../claim/identity';
import { proofRenderSource } from '../claim/render';
import { withCompetitionScope } from '../claim/competitionScope';
import { angleCosine } from '../rules/angleMetric';
import { metricPythagoras } from '../rules/pilotMetric';
import { proofContext } from '../claim/policy';
import { replay } from '../claim/replay';
import type { Application, EvidenceRef, FactEntry, RenderPolicy, LineRef } from '../claim/types';
import { focusRules } from '../planning/focus';
import { createFigureSnapshot } from '../rules/figureSources';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { generateSectionAreaProposals } from './goalGeneration';
import { sectionGoalPolicy } from './goalPolicy';
import { projectedPolygonAreaTeachingModel, projectedPolygonAreaTeachingPhases } from './projectedPolygonAreaTeaching';
import { SECTION_RULES } from './registry';
import { createSectionRenderPolicy, sectionPolicyForNames, selectedSectionPresentation } from './renderPolicy';
import { sourceTraceSectionBoundaryPlans } from './sourceTraceSectionStrategies';
import { composeSectionTeachingPhases, sectionTeachingPhase } from './teachingPhases';
import { DEFAULT_SECTION_AUXILIARIES } from './types';
import { renderSectionSolution } from './templates';

afterEach(() => setAppLocale('ru'));

/** An actual generated projection program, executed through original rule checks without a search agenda. */
function buildProjection(edge: string, area: 'heron' | 'cuts' = 'heron') {
  const scene = templateScene('cube', { a: edge });
  for (const [id, a, b] of [
    ['K', 'A', 'B'],
    ['L', 'A', 'D'],
    ['P', 'C', 'C1'],
  ])
    scene.points.push({ id, name: id, role: 'aux', def: { kind: 'midpoint', a, b } });
  const record = { triple: ['K', 'L', 'P'] as const },
    plane = semanticPlaneId(record);
  const initial = createFigureSnapshot(scene, record.triple, { [plane]: record }, {})!;
  const base = freezeSnapshot({
    ...initial,
    admission: { ...initial.admission!, question: { kind: 'section', plane: { refs: [...record.triple] } } },
    section: { kind: 'section', plane, goalCorners: [] },
  });
  const context = proofContext({ method: 'synthetic', chapter: 'perpendicularity', allowBeyondSyllabus: false });
  const boundary = sourceTraceSectionBoundaryPlans({ base, context, question: { kind: 'section', plane } })[0];
  const seed = {
    ...boundary,
    demands: boundary.demands.filter((d) => !/^(metric\.|length\.|area\.|angle\.|section\.area-)/.test(d.binding.kind)),
  };
  const recipe = generateSectionAreaProposals(base, seed, { plans: 96, constructionsPerFamily: 256 }).plans.find(
    (plan) =>
      plan.demands.some((d) => d.binding.kind === 'section.area-projection') &&
      plan.demands.some((d) => d.binding.kind === (area === 'heron' ? 'area.heron' : 'section.area-corner-cuts')),
  );
  if (!recipe) throw Error('Missing generated Heron projection program');
  const snapshot = freezeSnapshot({
    ...base,
    points: { ...base.points, ...recipe.auxiliaries },
    planes: recipe.planes,
    section: { kind: 'section', plane, goalCorners: recipe.goalCorners },
  });
  const rules = focusRules(snapshot, recipe.demands, SECTION_RULES, recipe.ruleIds, { finiteOnly: true });
  const facts = new Map<string, FactEntry>(),
    evidence = new Map<string, EvidenceRef>(),
    apps = new Map<string, Application>();
  const applied = new Set<string>();
  for (let round = 0; round < 30; round++) {
    let progress = false;
    for (const rule of rules)
      for (const proposal of rule.propose({ snapshot, facts: [...facts.values()], spend: () => true })) {
        const key = stableKey(proposal.binding);
        if (applied.has(key)) continue;
        const result = rule.check(
          snapshot,
          proposal.binding,
          proposal.premises.map((key) => facts.get(key)!.claim),
        );
        if (!result) throw Error(`Unchecked phase fixture ${rule.id}`);
        applied.add(key);
        const app = application(
          snapshot,
          proposal.binding,
          proposal.premises.map((key) => evidence.get(key)!),
          result.outputs,
          result.introduces,
        );
        apps.set(app.id, app);
        result.outputs.forEach((claim, index) => {
          const key = factKey(claim);
          if (!facts.has(key)) {
            facts.set(key, { key, claim });
            evidence.set(key, ref(app, index));
            progress = true;
          }
        });
      }
    if (!progress) break;
  }
  const goal = [...facts.values()].find(({ claim }) => claim.kind === 'section-area-sq');
  if (!goal) throw Error('The phase fixture did not derive its section area');
  const root = evidence.get(goal.key)!,
    reached = new Set<string>();
  const visit = (ref: EvidenceRef) => {
    if (reached.has(ref.app)) return;
    reached.add(ref.app);
    apps.get(ref.app)!.premises.forEach(visit);
  };
  visit(root);
  const checked = replay(
    snapshot,
    { root, applications: [...reached] },
    Object.fromEntries(apps),
    SECTION_RULES,
    { auxiliaries: DEFAULT_SECTION_AUXILIARIES, goalCorners: recipe.goalCorners.length },
    SECTION_AUTHORITY,
    { context, goalPolicy: sectionGoalPolicy(snapshot, context) },
  );
  if (!checked.ok) throw Error(checked.error);
  const corners = new Set(recipe.goalCorners.map((corner) => corner.point));
  const auxiliaries = checked.proof.applications.flatMap((app) => app.introduces).filter((id) => !corners.has(id));
  expect(auxiliaries.length).toBeLessThanOrEqual(DEFAULT_SECTION_AUXILIARIES);
  return { snapshot, proof: checked.proof, recipe };
}

const fixtures = new Map<string, ReturnType<typeof buildProjection>>();
function checkedProjection(edge: string, area: 'heron' | 'cuts' = 'heron') {
  const key = `${edge}:${area}`;
  const existing = fixtures.get(key);
  if (existing) return existing;
  const fixture = buildProjection(edge, area);
  fixtures.set(key, fixture);
  return fixture;
}

it.each(['6', '5/2'])('retains compact contour and angle around ordinary Heron for edge %s', (edge) => {
  const { snapshot, proof, recipe } = checkedProjection(edge),
    unchanged = stableKey([snapshot, proof]);
  const heron = proof.applications.filter((app) => app.rule === 'area.heron');
  expect(heron.length).toBeGreaterThan(0);
  expect(projectedPolygonAreaTeachingModel(snapshot, proof)).toBeNull();
  const partial = projectedPolygonAreaTeachingPhases(snapshot, proof)!;
  expect(partial.stages.some((stage) => stage.id === 'projection-contour')).toBe(true);
  expect(partial.stages.some((stage) => stage.id === 'projection-plane-angle')).toBe(true);
  const selected = selectedSectionPresentation(snapshot, proof).presentation();
  if (selected.kind !== 'semantic' || !selected.phases) throw Error('No composed section presentation');
  expect(
    selected.phases
      .filter((phase) => phase.mode === 'ordinary')
      .some((phase) => phase.applications.some((id) => heron.some((app) => app.id === id))),
  ).toBe(true);
  const owner = new Map(selected.phases.flatMap((phase) => phase.applications.map((id) => [id, phase] as const)));
  expect(owner.size).toBe(proof.applications.length);
  for (const app of proof.applications)
    for (const ref of app.premises)
      if (owner.get(app.id) !== owner.get(ref.app)) {
        expect(owner.get(app.id)!.imports).toContainEqual(ref);
        expect(owner.get(ref.app)!.exports).toContainEqual(ref);
      }
  // The phase selection is independent of the order; the printed proof is rendered in its checked order (an unordered proof is refused by design).
  const reversed = { ...proof, applications: [...proof.applications].reverse() };
  expect(selectedSectionPresentation(snapshot, reversed).presentation()).toMatchObject({ partitions: selected.partitions });
  for (const locale of ['ru', 'en'] as const) {
    setAppLocale(locale);
    const names =
      edge === '5/2'
        ? Object.fromEntries(proof.applications.flatMap((app) => app.introduces).map((id, i) => [id, `HelperPoint${i + 1}`]))
        : {};
    const published = renderSectionSolution(
      snapshot,
      proof,
      SECTION_RULES,
      recipe,
      createSectionRenderPolicy([snapshot]),
      undefined,
      names,
    );
    expect(published.gaps).toEqual([]);
    expect(published.rendered.names.K).toBe('K');
    expect(published.rendered.names.L).toBe('L');
    expect(published.rendered.names.P).toBe('P');
    const owners = Object.values(published.rendered.diagnostics).flat();
    expect(owners.length).toBe(proof.applications.length);
    expect(new Set(owners).size).toBe(owners.length);
    for (const app of heron) {
      const [stepId] = Object.entries(published.rendered.diagnostics).find(([, apps]) => apps.includes(app.id))!;
      const step = published.solution.steps.find((step) => step.id === stepId)!;
      expect(step.title + step.note).toMatch(locale === 'ru' ? /Герон/ : /Heron/);
    }
    for (const step of published.solution.steps) {
      expect(step.cues.length).toBeGreaterThan(0);
      expect(step.note!.length).toBeLessThanOrEqual(340);
      // Ceiling in printed rows: Heron's formula and its substitution each take three rows when written out in an aligned block.
      expect(step.lines.reduce((n, line) => n + line.split('\\\\').length, 0)).toBeLessThanOrEqual(10);
      step.lines.forEach((line) => expect(() => renderToString(line, { throwOnError: true })).not.toThrow());
      if (locale === 'en') expect(step.title + step.note).not.toMatch(/[А-Яа-яЁё]/);
    }
  }
  const result = proof.applications.find((app) => app.id === proof.root.app)!.outputs[proof.root.output];
  expect(
    result.kind === 'section-area-sq' && radEq(result.value, radMul(parseExact('539/576'), radSquare(radSquare(parseExact(edge))))),
  ).toBe(true);
  expect(stableKey([snapshot, proof])).toBe(unchanged);
});

it('rejects invented ports and duplicate whole-application owners', () => {
  const { snapshot, proof } = checkedProjection('6');
  const model = projectedPolygonAreaTeachingPhases(snapshot, proof)!;
  const first = model.phases![0];
  const forged = { ...first, imports: [proof.root] };
  expect(() =>
    composeSectionTeachingPhases(
      snapshot,
      proof,
      { ...model, phases: [forged] },
      () => 1,
      () => 1,
    ),
  ).toThrow('ports');
  expect(() =>
    composeSectionTeachingPhases(
      snapshot,
      proof,
      { ...model, phases: [first, first] },
      () => 1,
      () => 1,
    ),
  ).toThrow('repeat');
  expect(() => sectionTeachingPhase(proof, 'bad', 'area', 'ordinary', [proof.root.app, proof.root.app])).toThrow('duplicate');
});

it('binds selection to locale and names while preserving external policies', () => {
  const { snapshot, proof, recipe } = checkedProjection('6');
  setAppLocale('ru');
  const russian = selectedSectionPresentation(snapshot, proof);
  setAppLocale('en');
  expect(selectedSectionPresentation(snapshot, proof)).not.toBe(russian);
  setAppLocale('ru');
  expect(selectedSectionPresentation(snapshot, proof)).toBe(russian);
  const names = Object.fromEntries(proof.applications.flatMap((app) => app.introduces).map((id, index) => [id, `LongHelper${index + 1}`]));
  expect(selectedSectionPresentation(snapshot, proof, names)).not.toBe(russian);
  const auxiliary = proof.applications.flatMap((app) => app.introduces)[0];
  expect(auxiliary).toBeDefined();
  withCompetitionScope({ id: 'performed-names', renderNames: { points: { [auxiliary]: 'Height7', worksheet: 'Height6' } } }, () => {
    const pinned = selectedSectionPresentation(snapshot, proof);
    expect(pinned).not.toBe(russian);
    expect(selectedSectionPresentation(snapshot, proof)).toBe(pinned);
    const source = proofRenderSource(snapshot, proof);
    expect(source.scene.namePins?.points[auxiliary]).toBe('Height7');
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const published = renderSectionSolution(snapshot, proof, SECTION_RULES, recipe, createSectionRenderPolicy([snapshot]));
      expect(published.gaps).toEqual([]);
      expect(published.rendered.names[auxiliary]).toBe('Height7');
      expect(published.rendered.names.worksheet).toBeUndefined();
      expect(published.rendered.names.K).toBe('K');
      for (const step of published.solution.steps)
        step.lines.forEach((line) => expect(() => renderToString(line, { throwOnError: true })).not.toThrow());
    }
    setAppLocale('ru');
  });
  expect(selectedSectionPresentation(snapshot, proof)).toBe(russian);
  const custom: RenderPolicy = {
    id: 'external-policy',
    partition: () => proof.applications.map((app) => [app.id]),
    split: (block) => [block.applications.map((app) => app.id)],
  };
  expect(sectionPolicyForNames(custom, names)).toBe(custom);
});

it('declines a cyclic compact boundary while retaining the shared producer exactly once', () => {
  const { snapshot, proof } = checkedProjection('6');
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  const last = proof.applications.find((app) => app.premises.some((ref) => archive.get(ref.app)!.premises.length))!;
  const middle = last.premises.map((ref) => archive.get(ref.app)!).find((app) => app.premises.length)!;
  const first = archive.get(middle.premises[0].app)!;
  const applications = [first.id, last.id];
  const stage = { id: 'cyclic', title: 'Test', note: 'Test', noteBound: 4, applications, rows: [{ app: last.id, emit: () => 'x=1' }] };
  const composed = composeSectionTeachingPhases(
    snapshot,
    proof,
    { stages: [stage], stageOf: new Map(applications.map((id) => [id, 0])) },
    () => 1,
    () => 1,
  );
  expect(composed.model.stages).toEqual([]);
  const ownership = composed.partitions.flat();
  expect(ownership.length).toBe(proof.applications.length);
  expect(new Set(ownership).size).toBe(ownership.length);
  const shared = proof.applications.find(
    (parent) => proof.applications.filter((app) => app.premises.some((ref) => ref.app === parent.id)).length > 1,
  )!;
  expect(ownership.filter((id) => id === shared.id)).toHaveLength(1);
});

/** Substitute another original checked angle theorem; no point, value or rule authority is invented. */
function cosineProjection() {
  const { snapshot, proof, recipe } = checkedProjection('6', 'cuts');
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  const ratio = proof.applications.find((app) => app.binding.kind === 'angle.right-ratio')!;
  if (ratio.binding.kind !== 'angle.right-ratio') throw Error('Expected a right-triangle angle port');
  const d = ratio.binding,
    far = d.a === d.right ? d.b : d.a;
  const inputs = ratio.premises.map((ref) => ({ ref, claim: archive.get(ref.app)!.outputs[ref.output] }));
  const length = (line: LineRef) => {
    for (const app of archive.values()) {
      const index = app.outputs.findIndex(
        (claim) => claim.kind === 'length-sq' && stableKey(canonicalLine(claim.segment)) === stableKey(canonicalLine(line)),
      );
      if (index >= 0) return ref(app, index);
    }
    throw Error('Missing retained angle length');
  };
  const add = (rule: typeof metricPythagoras | typeof angleCosine, binding: Application['binding'], premises: readonly EvidenceRef[]) => {
    const result = rule.check(
      snapshot,
      binding,
      premises.map((ref) => archive.get(ref.app)!.outputs[ref.output]),
    );
    if (!result) throw Error(`Alternate angle failed ${rule.id}`);
    const app = application(snapshot, binding, premises, result.outputs, result.introduces);
    archive.set(app.id, app);
    return app;
  };
  const orthogonal = inputs.find(({ claim }) => claim.kind === 'orthogonal-directions')!.ref;
  add(metricPythagoras, { kind: 'metric.pythagoras', at: d.right, a: d.at, b: far }, [
    orthogonal,
    length([d.right, d.at]),
    length([d.right, far]),
  ]);
  const target = ratio.outputs.find((claim) => claim.kind === 'angle')!;
  if (target.kind !== 'angle' || target.target.kind !== 'rays') throw Error('Expected ray angle');
  const rays = target.target;
  const cosine = add(angleCosine, { kind: 'angle.cosine', at: rays.at, a: rays.first, b: rays.second }, [
    length([rays.at, rays.first]),
    length([rays.at, rays.second]),
    length([rays.first, rays.second]),
  ]);
  const mapped = new Map<string, Application>([[ratio.id, cosine]]);
  for (const id of proofRenderSource(snapshot, proof).graph.order) {
    if (id === ratio.id) continue;
    const old = archive.get(id)!;
    const premises = old.premises.map((ref) => ({ ...ref, app: mapped.get(ref.app)?.id ?? ref.app }));
    const rule = SECTION_RULES.find((rule) => rule.id === old.rule)!;
    const result = rule.check(
      snapshot,
      old.binding,
      premises.map((ref) => archive.get(ref.app)!.outputs[ref.output]),
    );
    if (!result) throw Error(`Angle continuation failed ${rule.id}`);
    const app = application(snapshot, old.binding, premises, result.outputs, result.introduces);
    archive.set(app.id, app);
    mapped.set(id, app);
  }
  const root = { ...proof.root, app: mapped.get(proof.root.app)!.id },
    reached = new Set<string>();
  const visit = (ref: EvidenceRef) => {
    if (reached.has(ref.app)) return;
    reached.add(ref.app);
    archive.get(ref.app)!.premises.forEach(visit);
  };
  visit(root);
  const checked = replay(
    snapshot,
    { root, applications: [...reached] },
    Object.fromEntries(archive),
    SECTION_RULES,
    { auxiliaries: DEFAULT_SECTION_AUXILIARIES, goalCorners: recipe.goalCorners.length },
    SECTION_AUTHORITY,
    { context: proof.context, goalPolicy: sectionGoalPolicy(snapshot, proof.context) },
  );
  if (!checked.ok) throw Error(checked.error);
  return { snapshot, proof: checked.proof, recipe };
}

it('retains compact area and contour when the angle port uses the cosine theorem', () => {
  const { snapshot, proof, recipe } = cosineProjection();
  expect(proof.applications.some((app) => app.rule === 'angle.cosine')).toBe(true);
  expect(proof.applications.some((app) => app.rule === 'angle.right-ratio')).toBe(false);
  const partial = projectedPolygonAreaTeachingPhases(snapshot, proof)!;
  expect(partial.stages.map((stage) => stage.id)).toEqual(
    expect.arrayContaining(['projection-contour', 'projection-polygon-area', 'projection-section-area']),
  );
  expect(partial.stages.some((stage) => stage.id === 'projection-plane-angle')).toBe(false);
  const angle = proof.applications.find((app) => app.rule === 'angle.cosine')!;
  expect(partial.stages.some((stage) => stage.applications.includes(angle.id))).toBe(false);
  for (const locale of ['ru', 'en'] as const) {
    setAppLocale(locale);
    const published = renderSectionSolution(snapshot, proof, SECTION_RULES, recipe, createSectionRenderPolicy([snapshot]));
    expect(published.gaps).toEqual([]);
    expect(published.solution.steps.flatMap((step) => step.lines).some((line) => line.includes('\\dfrac{9}{2}'))).toBe(true);
    const owners = Object.values(published.rendered.diagnostics).flat();
    expect(owners.length).toBe(proof.applications.length);
    expect(new Set(owners).size).toBe(owners.length);
    const [id] = Object.entries(published.rendered.diagnostics).find(([, apps]) => apps.includes(angle.id))!;
    expect(published.solution.steps.find((step) => step.id === id)!.note).toMatch(locale === 'ru' ? /косинус/ : /cosine/);
  }
});
