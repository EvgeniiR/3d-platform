import { afterEach, describe, expect, it } from 'vitest';
import katex from 'katex';
import { setAppLocale } from '../../i18n/locale';
import { templateScene } from '../../test/scenes';
import { application, candidate, ref } from '../claim/core.testSupport';
import { auxiliaryId, canonicalLine, factKey, planeId } from '../claim/identity';
import { buildRenderPlan } from '../claim/render';
import { replay } from '../claim/replay';
import type { Application, Claim, EvidenceRef, LineRef, PointRecord, PlaneRecord, RuleBinding, RuleSpec } from '../claim/types';
import { POINT_LINE_RULES } from '../pointLine/registry';
import type { DistanceQuestion } from '../planning/distanceTypes';
import { definitionBox } from '../rules/definitionBoxPrism';
import { distanceToLine, projectionFootLine } from '../rules/distanceReadings';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { incidenceDefinition } from '../rules/pilotIncidence';
import { distancePerpendicular } from '../rules/pilotMetric';
import { sourceAdmit } from '../rules/pilotSources';
import { NOTE_BUDGET } from '../types';
import { consumedSlots } from './math';
import { DISTANCE_RENDER_POLICY, distanceBlockProfile, distanceFormulaProfile, renderDistanceSolution } from './distanceMath';
import {
  genericProjectionRenderingFixture,
  boxCornerVolumeRenderingFixture,
  hexagonalPrismDistanceRenderingFixture,
} from './distanceMath.genericProjection.testSupport';

/** Actual rule applications are replayed once; composition tests need no search or invented theorem. */
function fixture(plane = false, zero = false) {
  const snapshot = createFigureSnapshot(templateScene('cube', { a: '4' }), ['A1', 'A', 'B'], { base: { triple: ['A', 'B', 'C'] } }, {})!;
  const apps: Application[] = [],
    registered = new Map<string, RuleSpec>();
  const append = (rule: RuleSpec, binding: RuleBinding, premises: EvidenceRef[] = []) => {
    const claims = premises.map((premise) => apps.find((app) => app.id === premise.app)!.outputs[premise.output]);
    const checked = rule.check(snapshot, binding, claims);
    if (!checked) throw new Error(`Rejected real distance rendering fixture ${rule.id}`);
    const app = application(snapshot, binding, premises, checked.outputs, checked.introduces);
    apps.push(app);
    registered.set(rule.id, rule);
    return app;
  };
  const evidence = (app: Application, claim: Claim) => {
    const at = app.outputs.findIndex((output) => factKey(output) === factKey(claim));
    if (at < 0) throw new Error('Fixture needs an actual checked output');
    return ref(app, at);
  };
  let question: DistanceQuestion;
  if (zero) {
    const membership = append(incidenceDefinition, {
      kind: 'incidence.definition',
      point: 'A',
      carrier: { kind: 'line', line: ['A', 'B'] },
    });
    append(distanceToLine, { kind: 'distance.to-line', point: 'A', line: ['A', 'B'], foot: 'A' }, [ref(membership)]);
    question = { kind: 'distance-point-line', point: 'A', line: ['A', 'B'] };
  } else {
    const definition = append(definitionBox, { kind: 'definition.box', source: 'figure' });
    const source = Object.entries(snapshot.sources).find(
      ([, value]) => value.claim.kind === 'length-sq' && value.claim.segment.includes('A') && value.claim.segment.includes('A1'),
    )![0];
    const metric = append(sourceAdmit, { kind: 'source.admit', source });
    if (plane) {
      const membership = append(incidenceDefinition, {
        kind: 'incidence.definition',
        point: 'A',
        carrier: { kind: 'plane', plane: 'base' },
      });
      append(distancePerpendicular, { kind: 'distance.perpendicular', point: 'A1', foot: 'A', plane: 'base' }, [
        ref(membership),
        evidence(definition, { kind: 'line-perp-plane', line: ['A', 'A1'], plane: 'base' }),
        ref(metric),
      ]);
      question = { kind: 'distance-point-plane', point: 'A1', plane: 'base' };
    } else {
      const membership = append(incidenceDefinition, {
        kind: 'incidence.definition',
        point: 'A',
        carrier: { kind: 'line', line: ['A', 'B'] },
      });
      const foot = append(projectionFootLine, { kind: 'projection.foot-line', point: 'A1', line: ['A', 'B'], foot: 'A' }, [
        ref(membership),
        evidence(definition, { kind: 'orthogonal-directions', first: ['A', 'A1'], second: ['A', 'B'] }),
      ]);
      append(distanceToLine, { kind: 'distance.to-line', point: 'A1', line: ['A', 'B'], foot: 'A' }, [ref(foot), ref(metric)]);
      question = { kind: 'distance-point-line', point: 'A1', line: ['A', 'B'] };
    }
  }
  const input = candidate(apps),
    rules = [...registered.values()];
  const checked = replay(snapshot, input.candidate, input.store, rules, undefined, FIGURE_AUTHORITY, {
    context: { method: 'synthetic', chapter: 'perpendicularity', allowBeyondSyllabus: false },
  });
  if (!checked.ok) throw new Error(checked.error);
  return { snapshot, proof: checked.proof, rules, question };
}

/** Replay the school arguments from their native givens, including every incidence premise. */
function schoolReadingFixture(prism: boolean, edge = '4', renamed = false) {
  const scene = prism ? templateScene('prism', { n: '3', a: edge, h: '8' }) : templateScene('cube', { a: edge });
  if (renamed)
    scene.points.forEach((point, at) => {
      point.name = `Teacher${at}`;
    });
  const ends: LineRef = prism ? ['B', 'C'] : ['B', 'D'];
  const definition = { kind: 'midpoint' as const, a: ends[0], b: ends[1] };
  const h = auxiliaryId(definition),
    base = planeId(['A', 'B', 'C']);
  const snapshot = createFigureSnapshot(scene, ['A1', ...ends], prism ? { [base]: { triple: ['A', 'B', 'C'] } } : {}, {
    [h]: { origin: 'auxiliary', definition, preferredName: 'H' },
  })!;
  const apps: Application[] = [];
  const append = (binding: RuleBinding, premises: EvidenceRef[] = []) => {
    const rule = POINT_LINE_RULES.find((rule) => rule.id === binding.kind)!;
    const checked = rule.check(
      snapshot,
      binding,
      premises.map((ref) => apps.find((app) => app.id === ref.app)!.outputs[ref.output]),
    );
    if (!checked) throw new Error(`Rejected school fixture ${binding.kind}`);
    const app = application(snapshot, binding, premises, checked.outputs, checked.introduces);
    apps.push(app);
    return app;
  };
  const evidence = (app: Application, claim: Claim) => {
    const index = app.outputs.findIndex((output) => factKey(output) === factKey(claim));
    if (index < 0) throw new Error('Missing school theorem premise');
    return ref(app, index);
  };
  const source = (a: string, b: string) => append({ kind: 'source.admit', source: `figure.edge.${JSON.stringify(canonicalLine([a, b]))}` });
  const given = append({ kind: prism ? 'definition.prism' : 'definition.box', source: 'figure' });
  const pythagoras = (at: string, a: string, b: string) =>
    append({ kind: 'metric.pythagoras', at, a, b }, [
      evidence(given, { kind: 'orthogonal-directions', first: [at, a], second: [at, b] }),
      ref(source(at, a)),
      ref(source(at, b)),
    ]);
  const sides = prism
    ? [source('A', 'B'), source('A', 'C'), source('B', 'C')]
    : [pythagoras('B1', 'A1', 'B'), pythagoras('D1', 'A1', 'D'), pythagoras('A', 'B', 'D')];
  const midpoint = append({ kind: 'construction.midpoint', point: h, a: ends[0], b: ends[1] });
  const vertex = prism ? 'A' : 'A1';
  const altitude = append({ kind: 'metric.isosceles-altitude', vertex, a: ends[0], b: ends[1], midpoint: h }, [
    ref(midpoint),
    ...sides.map((app) => ref(app)),
  ]);
  const endpoints = ends.map((point) => append({ kind: 'incidence.definition', point, carrier: { kind: 'line', line: ends } }));
  const membership = append({ kind: 'incidence.affine', point: h, carrier: { kind: 'line', line: ends } }, [
    ref(midpoint),
    ...endpoints.map((app) => ref(app)),
  ]);
  let foot = append({ kind: 'projection.foot-line', point: vertex, foot: h, line: ends }, [ref(membership), ref(altitude)]);
  let metric = ref(altitude, 1);
  if (prism) {
    const inPlane = (point: string) => append({ kind: 'incidence.definition', point, carrier: { kind: 'plane', plane: base } });
    const aInPlane = inPlane('A'),
      bInPlane = inPlane('B'),
      cInPlane = inPlane('C');
    const normal = evidence(given, { kind: 'line-perp-plane', line: ['A', 'A1'], plane: base });
    const planeFoot = append({ kind: 'projection.foot-plane', point: 'A1', foot: 'A', plane: base }, [ref(aInPlane), normal]);
    const contained = append({ kind: 'incidence.line-in-plane', line: ends, plane: base }, [ref(bInPlane), ref(cInPlane)]);
    foot = append({ kind: 'perpendicular.three', point: 'A1', projection: 'A', foot: h, line: ends, plane: base }, [
      ref(planeFoot),
      ref(aInPlane),
      ref(contained),
      ref(foot),
    ]);
    const hInPlane = append({ kind: 'incidence.point-on-contained-line', point: h, line: ends, plane: base }, [
      ref(membership),
      ref(contained),
    ]);
    const projection = append({ kind: 'incidence.line-in-plane', line: ['A', h], plane: base }, [ref(aInPlane), ref(hInPlane)]);
    const right = append({ kind: 'perpendicular.plane-direction', normal: ['A', 'A1'], line: ['A', h], plane: base }, [
      normal,
      ref(projection),
    ]);
    metric = ref(append({ kind: 'metric.pythagoras', at: 'A', a: 'A1', b: h }, [ref(right), ref(source('A', 'A1')), metric]));
  }
  append({ kind: 'distance.to-line', point: 'A1', foot: h, line: ends }, [ref(foot), metric]);
  const input = candidate(apps);
  const checked = replay(snapshot, input.candidate, input.store, POINT_LINE_RULES, undefined, FIGURE_AUTHORITY, {
    context: { method: 'synthetic', chapter: 'perpendicularity', allowBeyondSyllabus: false },
  });
  if (!checked.ok) throw new Error(checked.error);
  return {
    snapshot,
    proof: checked.proof,
    rules: POINT_LINE_RULES,
    question: { kind: 'distance-point-line' as const, point: 'A1', line: ends },
    input,
  };
}

/** Fixed public certificates; recompute all outputs with real rules instead of searching. */
function incomingReadingFixture(hexagon: boolean, renamed = false) {
  const scene = hexagon
    ? templateScene('prism', { n: '6', a: '2/3', h: '7/2', origin: 'center' })
    : templateScene('pyramid', { n: '4', a: '6', h: '4', origin: 'center' });
  if (renamed)
    scene.points.forEach((point, at) => {
      point.name = `Teacher${at}`;
    });
  const base = planeId(['A', 'B', 'C']),
    upper = planeId(['A1', 'B1', 'C1']);
  const hDefinition = hexagon
    ? { kind: 'foot-line' as const, point: 'A1', line: ['B', 'E1'] as LineRef }
    : { kind: 'midpoint' as const, a: 'A', b: 'B' };
  const oDefinition = { kind: 'midpoint' as const, a: 'A', b: 'C' };
  const h = auxiliaryId(hDefinition),
    o = auxiliaryId(oDefinition);
  const auxiliaries: Record<string, PointRecord> = { [h]: { origin: 'auxiliary', definition: hDefinition, preferredName: 'H' } };
  if (!hexagon) auxiliaries[o] = { origin: 'auxiliary', definition: oDefinition, preferredName: 'O' };
  const planes: Record<string, PlaneRecord> = { [base]: { triple: ['A', 'B', 'C'] } };
  if (hexagon) planes[upper] = { triple: ['A1', 'B1', 'C1'] };
  const question: DistanceQuestion = hexagon
    ? { kind: 'distance-point-line', point: 'A1', line: ['B', 'E1'] }
    : { kind: 'distance-point-line', point: 'S', line: ['A', 'B'] };
  const snapshot = createFigureSnapshot(scene, [question.point, ...question.line], planes, auxiliaries)!;
  const slot = (index: number, output = 0): readonly [number, number] => [index, output];
  const transcript: readonly (readonly [RuleBinding, readonly (readonly [number, number])[]])[] = hexagon
    ? [
        [{ kind: 'construction.foot-line', point: 'A1', line: ['B', 'E1'], foot: h }, []],
        [{ kind: 'definition.regular-base', source: 'figure', cycle: ['A1', 'B1', 'C1', 'D1', 'E1', 'F1'] }, []],
        [{ kind: 'source.admit', source: 'figure.edge.["A1","B1"]' }, []],
        [{ kind: 'incidence.definition', point: 'A1', carrier: { kind: 'line', line: ['A1', 'B1'] } }, []],
        [
          { kind: 'regular.side-altitude', cycle: ['A1', 'B1', 'C1', 'D1', 'E1', 'F1'], vertex: 'E1', side: ['A1', 'B1'], foot: 'A1' },
          [slot(1), slot(3), slot(2)],
        ],
        [{ kind: 'source.admit', source: 'figure.edge.["B","B1"]' }, []],
        [{ kind: 'definition.prism', source: 'figure' }, []],
        [{ kind: 'incidence.definition', point: 'B1', carrier: { kind: 'plane', plane: upper } }, []],
        [{ kind: 'incidence.definition', point: 'A1', carrier: { kind: 'plane', plane: upper } }, []],
        [{ kind: 'incidence.line-in-plane', line: ['A1', 'B1'], plane: upper }, [slot(8), slot(7)]],
        [{ kind: 'perpendicular.plane-direction', normal: ['B', 'B1'], line: ['A1', 'B1'], plane: upper }, [slot(6, 49), slot(9)]],
        [{ kind: 'metric.pythagoras', at: 'B1', a: 'B', b: 'A1' }, [slot(10), slot(5), slot(2)]],
        [{ kind: 'incidence.definition', point: 'A1', carrier: { kind: 'line', line: ['A1', 'E1'] } }, []],
        [{ kind: 'projection.foot-line', point: 'B1', foot: 'A1', line: ['A1', 'E1'] }, [slot(12), slot(4)]],
        [{ kind: 'incidence.line-in-plane', line: ['A1', 'E1'], plane: upper }, [slot(8), slot(1, 2)]],
        [{ kind: 'projection.foot-plane', point: 'B', foot: 'B1', plane: upper }, [slot(7), slot(6, 49)]],
        [
          { kind: 'perpendicular.three', point: 'B', projection: 'B1', foot: 'A1', plane: upper, line: ['A1', 'E1'] },
          [slot(15), slot(7), slot(14), slot(13)],
        ],
        [{ kind: 'metric.pythagoras', at: 'A1', a: 'B', b: 'E1' }, [slot(16, 1), slot(11), slot(4, 1)]],
        [
          { kind: 'metric.right-triangle-altitude', at: 'A1', a: 'B', b: 'E1', foot: h },
          [slot(16, 1), slot(11), slot(4, 1), slot(17), slot(0)],
        ],
        [{ kind: 'distance.to-line', point: 'A1', line: ['B', 'E1'], foot: h }, [slot(0), slot(18)]],
      ]
    : [
        [{ kind: 'construction.midpoint', point: h, a: 'A', b: 'B' }, []],
        [{ kind: 'source.admit', source: 'template.base.1' }, []],
        [{ kind: 'source.admit', source: 'template.base.0' }, []],
        [{ kind: 'incidence.affine', point: h, carrier: { kind: 'plane', plane: base } }, [slot(0), slot(2), slot(1)]],
        [{ kind: 'construction.midpoint', point: o, a: 'A', b: 'C' }, []],
        [{ kind: 'source.admit', source: 'template.base.2' }, []],
        [{ kind: 'incidence.affine', point: o, carrier: { kind: 'plane', plane: base } }, [slot(4), slot(2), slot(5)]],
        [{ kind: 'incidence.line-in-plane', line: [h, o], plane: base }, [slot(3), slot(6)]],
        [{ kind: 'source.admit', source: 'template.square' }, []],
        [{ kind: 'square.centre', square: ['A', 'B', 'C', 'D'], centre: o }, [slot(8), slot(4)]],
        [{ kind: 'pyramid.height-direction', apex: 'S', centre: o, base: base }, [slot(9)]],
        [{ kind: 'perpendicular.plane-direction', normal: ['S', o], line: [h, o], plane: base }, [slot(10), slot(7)]],
        [{ kind: 'source.admit', source: 'template.side.0' }, []],
        [{ kind: 'square.midpoint-radius', square: ['A', 'B', 'C', 'D'], centre: o, midpoint: h }, [slot(8), slot(9), slot(0), slot(12)]],
        [{ kind: 'pyramid.stated-height', apex: 'S', centre: o, base: base }, [slot(9)]],
        [{ kind: 'metric.pythagoras', at: o, a: 'S', b: h }, [slot(11), slot(14), slot(13, 1)]],
        [{ kind: 'projection.foot-plane', point: 'S', foot: o, plane: base }, [slot(6), slot(10)]],
        [{ kind: 'incidence.definition', point: 'B', carrier: { kind: 'line', line: ['A', 'B'] } }, []],
        [{ kind: 'incidence.definition', point: 'A', carrier: { kind: 'line', line: ['A', 'B'] } }, []],
        [{ kind: 'incidence.affine', point: h, carrier: { kind: 'line', line: ['A', 'B'] } }, [slot(0), slot(18), slot(17)]],
        [{ kind: 'projection.foot-line', point: o, foot: h, line: ['A', 'B'] }, [slot(19), slot(13)]],
        [{ kind: 'incidence.line-in-plane', line: ['A', 'B'], plane: base }, [slot(2), slot(1)]],
        [
          { kind: 'perpendicular.three', point: 'S', projection: o, foot: h, plane: base, line: ['A', 'B'] },
          [slot(16), slot(6), slot(21), slot(20)],
        ],
        [{ kind: 'distance.to-line', point: 'S', line: ['A', 'B'], foot: h }, [slot(22), slot(15)]],
      ];
  const apps: Application[] = [];
  for (const [binding, inputs] of transcript) {
    const premises = inputs.map(([index, output]) => ref(apps[index], output));
    const rule = POINT_LINE_RULES.find((rule) => rule.id === binding.kind)!;
    const checked = rule.check(
      snapshot,
      binding,
      inputs.map(([index, output]) => apps[index].outputs[output]),
    );
    if (!checked) throw new Error(`Rejected incoming certificate ${binding.kind}`);
    apps.push(application(snapshot, binding, premises, checked.outputs, checked.introduces));
  }
  const input = candidate(apps);
  const checked = replay(snapshot, input.candidate, input.store, POINT_LINE_RULES, undefined, FIGURE_AUTHORITY, {
    context: { method: 'synthetic', chapter: 'perpendicularity', allowBeyondSyllabus: false },
  });
  if (!checked.ok) throw new Error(checked.error);
  return { snapshot, proof: checked.proof, rules: POINT_LINE_RULES, question };
}

/** These positive-length school formulas have at most two terms in every physical row. */
function checkSchoolRows(lines: readonly string[]) {
  const rows = lines.flatMap((line) => line.split('\\\\'));
  expect(rows.length).toBeLessThanOrEqual(9);
  for (const row of rows) expect([...row].filter((char) => char === '+' || char === '-').length).toBeLessThanOrEqual(1);
  for (const line of lines) expect(() => katex.renderToString(line, { throwOnError: true })).not.toThrow();
}

afterEach(() => setAppLocale('ru'));

describe('shared checked distance presentation', () => {
  it('keeps the incoming spatial and metric arguments complete for native and teacher labels', () => {
    for (const hexagon of [false, true])
      for (const renamed of [false, true]) {
        const f = incomingReadingFixture(hexagon, renamed);
        for (const locale of ['ru', 'en'] as const) {
          setAppLocale(locale);
          const result = renderDistanceSolution(f.snapshot, f.proof, f.rules, f.question);
          expect(result.plan.cost).toBe(f.proof.cost);
          // The midpoint and the foot of the perpendicular restate premises, so each joins the step that uses it: six planned blocks print as four.
          expect(result.plan.blocks).toHaveLength(4);
          expect(result.plan.blocks.flatMap((block) => block.applications)).toHaveLength(f.proof.applications.length);
          for (const [at, step] of result.solution.steps.entries()) {
            expect(step.note!.length).toBeLessThanOrEqual(NOTE_BUDGET);
            expect(step.note!.length).toBeGreaterThan(0);
            expect(step.lines.length).toBeGreaterThan(0);
            expect(step.lines.length).toBeLessThanOrEqual(9);
            expect(step.lines.length).toBeLessThanOrEqual(distanceBlockProfile(result.plan.blocks[at].applications, f.proof));
            expect(step.cues.length).toBeGreaterThan(0);
            checkSchoolRows(step.lines);
          }
        }
      }
  });

  it('shares the checked median and foot claims while keeping all three diagonal calculations', () => {
    for (const edge of ['2/3', '4']) {
      const f = schoolReadingFixture(false, edge, edge === '2/3');
      const plan = buildRenderPlan(f.snapshot, f.proof, f.rules, { policy: DISTANCE_RENDER_POLICY });
      expect(plan.cost).toBe(f.proof.cost);
      expect(plan.blocks).toHaveLength(2);
      expect(plan.blocks[0].applications.filter((app) => app.rule === 'metric.pythagoras')).toHaveLength(3);
      for (const locale of ['ru', 'en'] as const) {
        setAppLocale(locale);
        const result = renderDistanceSolution(f.snapshot, f.proof, f.rules, f.question, plan);
        // The given edge lengths take two lines and the three calculations, which would overflow the step in full, two lines each.
        expect(result.solution.steps.map((step) => step.lines.length)).toEqual([8, 8]);
        expect(result.solution.steps[1].lines.filter((line) => line.includes('\\perp'))).toHaveLength(1);
        for (const [at, step] of result.solution.steps.entries()) {
          expect(step.lines.length).toBe(distanceBlockProfile(plan.blocks[at].applications, f.proof));
          expect(step.note!.length).toBeLessThanOrEqual(NOTE_BUDGET);
          expect(step.cues.length).toBeGreaterThan(0);
          checkSchoolRows(step.lines);
        }
      }
      expect(
        plan.blocks
          .flatMap((block) => block.applications)
          .map((app) => app.id)
          .sort(),
      ).toEqual(f.proof.applications.map((app) => app.id).sort());
      const reduced = { ...f.input.store };
      delete reduced[f.proof.applications.find((app) => app.rule === 'incidence.affine')!.id];
      expect(replay(f.snapshot, f.input.candidate, reduced, f.rules, undefined, FIGURE_AUTHORITY, { context: f.proof.context }).ok).toBe(
        false,
      );
    }
  });

  it('retains the three-perpendiculars argument in three complete blocks', () => {
    const f = schoolReadingFixture(true, '6', true);
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const result = renderDistanceSolution(f.snapshot, f.proof, f.rules, {
        ...f.question,
        line: [...f.question.line].reverse() as unknown as LineRef,
      });
      expect(result.plan.cost).toBe(f.proof.cost);
      // The midpoint joins the altitude it serves, and the foot with its membership joins the criterion that uses it.
      expect(result.plan.blocks).toHaveLength(3);
      expect(result.plan.blocks[0].applications.map((app) => app.rule)).toContain('metric.isosceles-altitude');
      expect(result.plan.blocks[1].applications.map((app) => app.rule)).toContain('projection.foot-line');
      expect(result.plan.blocks[1].applications.map((app) => app.rule)).toContain('projection.foot-plane');
      expect(result.plan.blocks[1].applications.map((app) => app.rule)).toContain('perpendicular.three');
      // Each step that substitutes a given length states it first: the altitude step and the closing Pythagorean step gain one line.
      expect(result.solution.steps.map((step) => step.lines.length)).toEqual([8, 6, 5]);
      for (const [at, step] of result.solution.steps.entries()) {
        expect(step.lines.length).toBeLessThanOrEqual(distanceBlockProfile(result.plan.blocks[at].applications, f.proof));
        expect(step.note!.length).toBeLessThanOrEqual(NOTE_BUDGET);
        expect(step.cues.length).toBeGreaterThan(0);
        checkSchoolRows(step.lines);
      }
      expect(result.plan.blocks.flatMap((block) => block.applications)).toHaveLength(f.proof.applications.length);
    }
  });
  it('keeps independent box dissection and regular-polygon explanations complete in their own semantic blocks', () => {
    for (const [f, blocks] of [
      [boxCornerVolumeRenderingFixture(), 5],
      [hexagonalPrismDistanceRenderingFixture(), 10],
    ] as const) {
      const plans = [];
      for (const locale of ['ru', 'en'] as const) {
        setAppLocale(locale);
        const rendered = renderDistanceSolution(f.snapshot, f.proof, f.rules, f.question);
        plans.push(rendered.plan);
        expect(rendered.plan.cost).toBe(f.proof.cost);
        expect(rendered.plan.blocks).toHaveLength(blocks);
        for (const step of rendered.solution.steps) {
          expect(step.note!.length).toBeLessThanOrEqual(NOTE_BUDGET);
          expect(step.lines.length).toBeLessThanOrEqual(9);
          expect(step.lines.length).toBeGreaterThan(0);
        }
        const dissection = rendered.plan.blocks.find((block) => block.applications.some((app) => app.rule === 'volume.box-corners'));
        if (dissection) {
          expect(dissection.applications.map((app) => app.rule)).toEqual(['volume.box-corners']);
          const step = rendered.solution.steps.find((step) => step.id === dissection.id)!;
          expect(step.lines).toHaveLength(7);
          expect(step.note).toContain(locale === 'ru' ? 'непересекающиеся внутренности' : 'disjoint interiors');
          const givens = rendered.plan.blocks.find((block) => block.applications.some((app) => app.rule === 'definition.box'))!;
          const premiseStep = rendered.solution.steps.find((step) => step.id === givens.id)!;
          expect(premiseStep.lines).toHaveLength(3);
          expect(premiseStep.lines.length).toBe(distanceBlockProfile(givens.applications, f.proof));
        }
        expect(rendered.plan.blocks.flatMap((block) => block.applications).length).toBe(f.proof.applications.length);
      }
      expect(plans[0]).toEqual(plans[1]);
    }
  });

  it('keeps the full four-point projection argument within the row and note budgets in both languages', () => {
    const f = genericProjectionRenderingFixture();
    const plans = [];
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const rendered = renderDistanceSolution(f.snapshot, f.proof, f.rules, f.question);
      plans.push(rendered.plan);
      expect(rendered.plan.cost).toBe(f.proof.cost);
      expect(rendered.plan.blocks).toHaveLength(13);
      expect(rendered.solution.steps.length).toBeGreaterThan(5);
      for (const step of rendered.solution.steps) {
        expect(step.note!.length).toBeLessThanOrEqual(NOTE_BUDGET);
        expect(step.lines.length).toBeLessThanOrEqual(9);
        expect(step.lines.length).toBeGreaterThan(0);
      }
      expect(rendered.plan.blocks.flatMap((block) => block.applications).length).toBe(f.proof.applications.length);
    }
    expect(plans[0]).toEqual(plans[1]);
  });

  it('composes the same fragment and row policy for line, plane and source-free zero certificates', () => {
    for (const f of [fixture(), fixture(true), fixture(false, true)]) {
      const result = renderDistanceSolution(f.snapshot, f.proof, f.rules, f.question);
      const consumed = consumedSlots(f.proof);
      for (const block of result.plan.blocks) {
        const step = result.solution.steps.find((step) => step.id === block.id)!;
        expect(step.lines.length).toBeLessThanOrEqual(9);
        expect(step.lines.length).toBeLessThanOrEqual(
          block.applications.reduce((total, app) => total + distanceFormulaProfile(app, consumed), 0),
        );
        expect(step.note!.length).toBeLessThanOrEqual(NOTE_BUDGET);
        expect(step.cues.length).toBeGreaterThan(0);
        for (const formula of step.lines) expect(() => katex.renderToString(formula, { throwOnError: true })).not.toThrow();
        expect(step.view).toBeUndefined();
      }
      expect(result.solution.answerTex).not.toContain('\\,a');
      expect(result.rendered.names.A1).toBe('A1');
      expect(result.plan.cost).toBe(f.proof.cost);
    }
  });

  it('uses locale only at presentation and preserves plan identities and semantic labels', () => {
    const f = fixture();
    setAppLocale('ru');
    const ru = renderDistanceSolution(f.snapshot, f.proof, f.rules, f.question);
    setAppLocale('en');
    const en = renderDistanceSolution(f.snapshot, f.proof, f.rules, f.question);
    expect(en.plan).toEqual(ru.plan);
    expect(en.rendered.names).toEqual(ru.rendered.names);
    expect(en.solution.question).toMatch(/^Distance/);
    expect(en.solution.steps.map((step) => step.id)).toEqual(ru.solution.steps.map((step) => step.id));
  });

  it('rejects another target before rendering and accepts the reversed semantic line', () => {
    const f = fixture();
    expect(() =>
      renderDistanceSolution(f.snapshot, f.proof, f.rules, { kind: 'distance-point-line', point: 'D1', line: ['A', 'B'] }),
    ).toThrow('semantic question');
    expect(() =>
      renderDistanceSolution(f.snapshot, f.proof, f.rules, { kind: 'distance-point-line', point: 'A1', line: ['A', 'D'] }),
    ).toThrow('semantic question');
    expect(() =>
      renderDistanceSolution(f.snapshot, f.proof, f.rules, { kind: 'distance-point-line', point: 'A1', line: ['B', 'A'] }),
    ).not.toThrow();
  });
});
