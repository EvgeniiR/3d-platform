import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { templateScene } from '../../test/scenes';
import { application, candidate, ref } from '../claim/core.testSupport';
import { auxiliaryId, freezeSnapshot } from '../claim/identity';
import { replay } from '../claim/replay';
import { buildRenderPlan, renderProof } from '../claim/render';
import type { Application, EvidenceRef, LineRef, RuleBinding, RuleSpec } from '../claim/types';
import { definitionPrism } from '../rules/definitionBoxPrism';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { constructionMidpoint } from '../rules/pilotSquarePyramid';
import { directedScaleValue, sectionDivisionScale, sectionScaleCompose } from '../rules/sectionRatios';
import { genericSectionPriority } from './genericPresentation';
import { createSectionRenderPolicy } from './renderPolicy';
import { createSectionMathTemplate } from './templates';

function fixture(sides: string, height: string) {
  const P = auxiliaryId({ kind: 'midpoint', a: 'A', b: 'A1' }),
    Q = auxiliaryId({ kind: 'midpoint', a: 'B', b: 'B1' });
  const base = createFigureSnapshot(
    templateScene('prism', { n: sides, a: '2', h: height }),
    ['A', 'A1', 'B', 'B1'],
    { base: { triple: ['A', 'B', 'C'] } },
    {},
  )!;
  const snapshot = freezeSnapshot({
    ...base,
    section: { kind: 'section', plane: 'base', goalCorners: [] },
    points: {
      ...base.points,
      [P]: { origin: 'auxiliary', preferredName: 'P', definition: { kind: 'midpoint', a: 'A', b: 'A1' } },
      [Q]: { origin: 'auxiliary', preferredName: 'Q', definition: { kind: 'midpoint', a: 'B', b: 'B1' } },
    },
  });
  const apps: Application[] = [];
  const add = (rule: RuleSpec, binding: RuleBinding, premises: readonly EvidenceRef[] = []) => {
    const claims = premises.map((r) => apps.find((app) => app.id === r.app)!.outputs[r.output]);
    const checked = rule.check(snapshot, binding, claims);
    if (!checked) throw Error(`Rejected fixture ${rule.id}`);
    const app = application(snapshot, binding, premises, checked.outputs, checked.introduces);
    apps.push(app);
    return app;
  };
  const scaleRef = (app: Application, first: LineRef, second: LineRef) => {
    const at = app.outputs.findIndex(
      (c) => (c.kind === 'directed-scale' || c.kind === 'equal-directed-segments') && directedScaleValue(c, first, second) !== null,
    );
    if (at < 0) throw Error('Missing fixture scale');
    return ref(app, at);
  };
  const prism = add(definitionPrism, { kind: 'definition.prism', source: 'figure' });
  const p = add(constructionMidpoint, { kind: 'construction.midpoint', point: P, a: 'A', b: 'A1' });
  const q = add(constructionMidpoint, { kind: 'construction.midpoint', point: Q, a: 'B', b: 'B1' });
  const pScale = add(sectionDivisionScale, { kind: 'section.division-scale', division: { point: P, a: 'A', b: 'A1' } }, [ref(p)]);
  const qScale = add(sectionDivisionScale, { kind: 'section.division-scale', division: { point: Q, a: 'B', b: 'B1' } }, [ref(q)]);
  const first = add(sectionScaleCompose, { kind: 'section.scale-compose', first: ['A', P], via: ['A', 'A1'], second: ['B', 'B1'] }, [
    scaleRef(pScale, ['A', P], ['A', 'A1']),
    scaleRef(prism, ['A', 'A1'], ['B', 'B1']),
  ]);
  add(sectionScaleCompose, { kind: 'section.scale-compose', first: ['A', P], via: ['B', 'B1'], second: ['B', Q] }, [
    scaleRef(first, ['A', P], ['B', 'B1']),
    scaleRef(qScale, ['B', 'B1'], ['B', Q]),
  ]);
  const graph = candidate(apps),
    rules = [definitionPrism, constructionMidpoint, sectionDivisionScale, sectionScaleCompose];
  const checked = replay(snapshot, graph.candidate, graph.store, rules, { auxiliaries: 2 }, FIGURE_AUTHORITY, {
    context: { method: 'synthetic', chapter: 'perpendicularity', allowBeyondSyllabus: false },
    goalPolicy: { id: 'fixture.relations', accept: () => true },
  });
  if (!checked.ok) throw Error(checked.error);
  return { snapshot, proof: checked.proof, rules };
}

afterEach(() => setAppLocale('ru'));
describe('generic semantic section presentation', () => {
  it('prefers literal given dimensions among dependency-ready blocks', () => {
    const f = fixture('6', '3');
    const source = Object.entries(f.snapshot.sources).find(([, record]) => record.claim.kind === 'length-sq');
    if (!source) throw Error('Expected a literal given dimension');
    const given = application(f.snapshot, { kind: 'source.admit', source: source[0] }, [], [source[1].claim]);
    expect(genericSectionPriority([given], f.proof)).toBeLessThan(genericSectionPriority([f.proof.applications.at(-1)!], f.proof));
  });
  it('groups repeated relation transfers independently of the native polygon and scale', () => {
    for (const sides of ['3', '4', '6', '8'])
      for (const height of ['1', '5']) {
        const f = fixture(sides, height),
          policy = createSectionRenderPolicy([f.snapshot]);
        const plan = buildRenderPlan(f.snapshot, f.proof, f.rules, { policy });
        expect(plan.blocks.length).toBeLessThan(f.proof.applications.length);
        for (const locale of ['ru', 'en'] as const) {
          setAppLocale(locale);
          const rendered = renderProof(f.snapshot, f.proof, plan, createSectionMathTemplate(f.snapshot, f.proof));
          expect(Object.values(rendered.diagnostics).flat().sort()).toEqual(f.proof.applications.map((app) => app.id).sort());
          expect(rendered.steps.flatMap((s) => s.lines).join('\n')).not.toContain('\\overrightarrow');
          expect(rendered.steps.flatMap((s) => s.lines).join('\n')).not.toContain('\\cdot');
          expect(rendered.steps.flatMap((s) => s.lines).join('\n')).not.toContain('AA_{1}=BB_{1}');
          for (const step of rendered.steps) {
            expect(step.lines.length).toBeGreaterThan(0);
            expect(step.lines.reduce((n, line) => n + 1 + (line.match(/\\\\/g)?.length ?? 0), 0)).toBeLessThanOrEqual(9);
            expect(step.note!.length).toBeLessThanOrEqual(340);
            expect(step.cues.length).toBeGreaterThan(0);
            if (locale === 'en') expect(step.note! + step.title).not.toMatch(/[А-Яа-яЁё]/);
          }
          const reverse = { ...f.proof, applications: [...f.proof.applications].reverse() };
          expect(buildRenderPlan(f.snapshot, reverse, f.rules, { policy })).toEqual(plan);
        }
      }
  });
});
