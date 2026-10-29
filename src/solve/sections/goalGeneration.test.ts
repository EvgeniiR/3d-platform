import { expect, it, vi } from 'vitest';
import { templateScene } from '../../test/scenes';
import { factKey, freezeSnapshot, semanticPlaneId, stableKey } from '../claim/identity';
import { replay } from '../claim/replay';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { sectionGoalPolicy } from './goalPolicy';
import { parseExact } from '../../math/parse';
import { radEq } from '../../math/rad';
import { application, ref } from '../claim/core.testSupport';
import type { Application, EvidenceRef, FactEntry, Triple } from '../claim/types';
import { MetricSpine } from '../planning/metricDemands';
import { focusRules } from '../planning/focus';
import { proofContext } from '../claim/policy';
import { createFigureSnapshot } from '../rules/figureSources';
import { sourceTraceSectionBoundaryPlans } from './sourceTraceSectionStrategies';
import { SECTION_RULES } from './registry';
import { setAppLocale } from '../../i18n/locale';
import { sectionNoteEnvelope, createSectionRenderPolicy } from './renderPolicy';
import { renderSectionSolution } from './templates';
import { generateSectionAreaProposals } from './goalGeneration';

const cases: {
  technique: string;
  shape: string;
  params: Record<string, string>;
  triple: Triple;
  expected: string;
  midpoints?: readonly [string, string, string][];
  expectedRule?: string;
}[] = [
  {
    technique: 'projection',
    shape: 'cube',
    params: { a: '6' },
    triple: ['K', 'L', 'P'],
    expected: '4851/4',
    midpoints: [
      ['K', 'A', 'B'],
      ['L', 'A', 'D'],
      ['P', 'C', 'C1'],
    ],
    expectedRule: 'section.area-corner-cuts',
  },
  {
    technique: 'plane-altitude',
    shape: 'pyramid',
    params: { n: '4', a: '6', h: '4' },
    triple: ['A', 'C', 'M'],
    expected: '153',
    midpoints: [['M', 'S', 'B']],
    expectedRule: 'perpendicular.two-directions',
  },
  {
    technique: 'plane-altitude',
    shape: 'pyramid',
    params: { n: '4', a: '10/3', h: '7/4' },
    triple: ['M', 'C', 'A'],
    expected: '31025/2592',
    midpoints: [['M', 'B', 'S']],
    expectedRule: 'perpendicular.two-directions',
  },
  ...['projection', 'partition', 'strip'].map((technique) => ({
    technique,
    shape: 'prism',
    params: { n: '6', a: '2', h: '3' },
    triple: ['A1', 'B1', 'D'] as Triple,
    expected: '189',
  })),
  {
    technique: 'right',
    shape: 'general-prism',
    params: { a: '3', b: '4', angle: '90', h: '5', foot: 'A' },
    triple: ['A', 'B', 'C'],
    expected: '36',
  },
  {
    technique: 'direct-height',
    shape: 'general-prism',
    params: { a: '3', b: '4', angle: '90', h: '5', foot: 'A' },
    triple: ['A', 'B', 'A1'],
    expected: '225',
  },
  { technique: 'rectangle', shape: 'prism', params: { n: '4', a: '3', h: '5' }, triple: ['A', 'B', 'C1'], expected: '306' },
  { technique: 'parallelogram', shape: 'cube', params: { a: '4' }, triple: ['A', 'B', 'C1'], expected: '512' },
  { technique: 'perpendicular-diagonals', shape: 'cube', params: { a: '4' }, triple: ['A', 'B', 'C'], expected: '256' },
  { technique: 'rectangle', shape: 'cube', params: { a: '4' }, triple: ['A', 'B', 'C1'], expected: '512' },
  {
    technique: 'rectangle',
    shape: 'general-prism',
    params: { a: '3', b: '4', angle: '60', h: '5', foot: 'A' },
    triple: ['A', 'B', 'A1'],
    expected: '225',
  },
];
it.each(cases)(
  'generates and independently replays $technique for $shape after removing every handwritten area and metric demand',
  ({ technique, shape, params, triple, expected, midpoints = [], expectedRule }) => {
    const scene = templateScene(shape, params);
    for (const [id, a, b] of midpoints) scene.points.push({ id, name: id, role: 'aux', def: { kind: 'midpoint', a, b } });
    const record = { triple },
      plane = semanticPlaneId(record);
    const initial = createFigureSnapshot(scene, triple, { [plane]: record }, {});
    if (!initial) throw Error('Expected figure source');
    const base = freezeSnapshot({
      ...initial,
      admission: { ...initial.admission!, question: { kind: 'section', plane: { refs: [...triple] } } },
      section: { kind: 'section', plane, goalCorners: [] },
    });
    const context = proofContext({ method: 'synthetic', chapter: 'perpendicularity', allowBeyondSyllabus: false });
    const original = sourceTraceSectionBoundaryPlans({ base, context, question: { kind: 'section', plane } })[0];
    expect(original).toBeDefined();
    const recipe = {
      ...original,
      demands: original.demands.filter((d) => !/^(metric\.|length\.|area\.|angle\.|section\.area-)/.test(d.binding.kind)),
    };
    const originalEnsure = MetricSpine.prototype.ensureLength;
    let irrelevantAttempts = 0;
    const measurement = ['right', 'direct-height'].includes(technique)
      ? vi.spyOn(MetricSpine.prototype, 'ensureLength').mockImplementation(function (this: MetricSpine, a, b) {
          if (
            (technique === 'right'
              ? [['B', 'C']]
              : [
                  ['B', 'A1'],
                  ['A', 'B1'],
                ]
            ).some((pair) => pair.every((point) => [a, b].includes(point)))
          ) {
            irrelevantAttempts++;
            // Model a valid but expensive metric alternative: its helpers alone exceed the planning auxiliary allowance.
            const vertices = Object.keys(base.points);
            let added = 0;
            for (let i = 0; i < vertices.length && added < 9; i++)
              for (let j = i + 1; j < vertices.length && added < 9; j++, added++)
                this.addAux({ kind: 'midpoint', a: vertices[i], b: vertices[j] });
          }
          return originalEnsure.call(this, a, b);
        })
      : undefined;
    let generation;
    try {
      generation = generateSectionAreaProposals(base, recipe, { plans: 24, constructionsPerFamily: 256 });
    } finally {
      measurement?.mockRestore();
    }
    const proposals = generation.plans;
    if (['right', 'direct-height'].includes(technique)) {
      expect(irrelevantAttempts).toBeGreaterThan(0);
      expect(generation.generation.auxiliaryCapHit).toBe(true);
    }
    const projection = proposals.find((p) =>
      technique === 'plane-altitude'
        ? p.id.includes('.fan.') && p.demands.some((d) => d.binding.kind === 'perpendicular.two-directions')
        : technique === 'direct-height'
          ? p.id.includes('.parallel-bases.') && !p.demands.some((d) => d.binding.kind === 'metric.foot-line-lengths')
          : technique === 'right'
            ? p.id.includes('.fan.') && p.demands.some((d) => d.binding.kind === 'area.right-triangle')
            : technique === 'projection'
              ? p.id.includes('.projection.0')
              : technique === 'strip'
                ? p.id.includes('.strip.')
                : ['rectangle', 'parallelogram', 'perpendicular-diagonals'].includes(technique)
                  ? p.id.includes(`.${technique}.`)
                  : p.id.includes('.partition.') && p.demands.filter((d) => d.binding.kind === 'section.area-parallel-bases').length === 2,
    );
    if (expectedRule) expect(projection?.demands.some((d) => d.binding.kind === expectedRule)).toBe(true);
    if (technique === 'plane-altitude') expect(projection?.demands.some((d) => d.binding.kind === 'section.diagonal-midpoints')).toBe(true);
    expect(projection, proposals.map((p) => p.id).join('\n')).toBeDefined();
    const snapshot = freezeSnapshot({
      ...base,
      points: { ...base.points, ...projection!.auxiliaries },
      planes: projection!.planes,
      section: { kind: 'section', plane, goalCorners: projection!.goalCorners },
    });
    const allowedRules = ['right', 'direct-height', 'plane-altitude'].includes(technique)
      ? SECTION_RULES.filter((rule) => !['area.heron', 'metric.affine-length', 'metric.division-pair'].includes(rule.id))
      : SECTION_RULES;
    const rules = focusRules(snapshot, projection!.demands, allowedRules, projection!.ruleIds, { finiteOnly: true });
    if (['right', 'direct-height'].includes(technique)) {
      expect(Object.keys(projection!.auxiliaries)).toHaveLength(0);
      expect(projection!.demands.some((d) => ['area.heron', 'metric.affine-length', 'metric.division-pair'].includes(d.binding.kind))).toBe(
        false,
      );
    }
    const facts = new Map<string, FactEntry>(),
      evidence = new Map<string, EvidenceRef>(),
      apps = new Map<string, Application>();
    const applied = new Set<string>();
    for (let round = 0; round < 25; round++) {
      let progress = false;
      for (const rule of rules)
        for (const proposal of rule.propose({ snapshot, facts: [...facts.values()], spend: () => true })) {
          const key = stableKey(proposal.binding);
          if (applied.has(key)) continue;
          const checked = rule.check(
            snapshot,
            proposal.binding,
            proposal.premises.map((key) => facts.get(key)!.claim),
          );
          if (!checked) throw Error(`Unchecked ${rule.id}`);
          applied.add(key);
          const app = application(
            snapshot,
            proposal.binding,
            proposal.premises.map((key) => evidence.get(key)!),
            checked.outputs,
            checked.introduces,
          );
          apps.set(app.id, app);
          checked.outputs.forEach((claim, at) => {
            const key = factKey(claim);
            if (!facts.has(key)) {
              facts.set(key, { key, claim });
              evidence.set(key, ref(app, at));
              progress = true;
            }
          });
        }
      if (!progress) break;
    }
    const pending = projection!.demands.filter((d) => !applied.has(stableKey(d.binding)));
    const area = [...facts.values()].find(({ claim }) => claim.kind === 'section-area-sq');
    expect(area, pending.map((d) => stableKey(d)).join('\n')).toBeDefined();
    expect(
      [...apps.values()].some(
        (app) =>
          app.rule ===
          (technique === 'plane-altitude'
            ? 'area.base-altitude'
            : technique === 'direct-height'
              ? 'section.area-parallel-bases'
              : technique === 'right'
                ? 'area.right-triangle'
                : technique === 'projection'
                  ? 'section.area-projection'
                  : technique === 'strip'
                    ? 'section.area-trapezoid-strip'
                    : technique === 'parallelogram'
                      ? 'section.area-parallelogram'
                      : technique === 'perpendicular-diagonals'
                        ? 'section.area-perpendicular-diagonals'
                        : technique === 'rectangle'
                          ? 'section.area-rectangle'
                          : 'section.area-partition'),
      ),
    ).toBe(true);
    expect(area!.claim.kind === 'section-area-sq' && radEq(area!.claim.value, parseExact(expected))).toBe(true);
    const root = evidence.get(area!.key)!,
      reached = new Set<string>();
    const visit = (entry: EvidenceRef) => {
      if (reached.has(entry.app)) return;
      reached.add(entry.app);
      apps.get(entry.app)!.premises.forEach(visit);
    };
    visit(root);
    const checked = replay(
      snapshot,
      { root, applications: [...reached] },
      Object.fromEntries(apps),
      allowedRules,
      { auxiliaries: 8, goalCorners: projection!.goalCorners.length },
      SECTION_AUTHORITY,
      { context: context, goalPolicy: sectionGoalPolicy(snapshot, context) },
    );
    expect(checked.ok, checked.ok ? '' : checked.error).toBe(true);
    if (technique === 'plane-altitude' && checked.ok) {
      expect(checked.proof.applications.some((app) => app.rule === 'section.diagonal-midpoints')).toBe(true);
      expect(checked.proof.applications.some((app) => app.rule === 'section.thales-converse')).toBe(true);
      expect(checked.proof.applications.some((app) => app.rule === 'metric.affine-length' || app.rule === 'area.heron')).toBe(false);
    }
    if (expectedRule && checked.ok) {
      const missing = checked.proof.applications.flatMap((app) => {
        try {
          sectionNoteEnvelope(app, snapshot, checked.proof);
          return [];
        } catch {
          return [app.rule];
        }
      });
      expect([...new Set(missing)]).toEqual([]);
      try {
        for (const locale of ['ru', 'en'] as const) {
          setAppLocale(locale);
          const published = renderSectionSolution(
            snapshot,
            checked.proof,
            SECTION_RULES,
            projection!,
            createSectionRenderPolicy([snapshot]),
          );
          expect(published.gaps).toEqual([]);
          for (const step of published.solution.steps) {
            expect(step.lines.length).toBeGreaterThan(0);
            expect(step.note!.length).toBeLessThanOrEqual(340);
            expect(step.cues.length).toBeGreaterThan(0);
            if (locale === 'en') expect(step.title + step.note).not.toMatch(/[А-Яа-яЁё]/);
          }
        }
      } finally {
        setAppLocale('ru');
      }
    }
  },
);
