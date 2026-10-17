import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { templateScene } from '../../test/scenes';
import { application, candidate, ref } from '../claim/core.testSupport';
import { auxiliaryId } from '../claim/identity';
import { planeReference, requirePlaneTriple } from '../claim/planes';
import { buildRenderPlan } from '../claim/render';
import { replay } from '../claim/replay';
import type { Application, EvidenceRef, NamingContext, RuleBinding, Square, Triple } from '../claim/types';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { faceCentreRules } from '../rules/faceCentres';
import { sourceAdmit } from '../rules/pilotSources';
import { constructionMidpoint } from '../rules/pilotSquarePyramid';
import { sectionDivisionScale } from '../rules/sectionRatios';
import { createMathTemplate, consumedSlots } from './math';
import { faceCentresNoteProfile, faceCentresProfile, renderFaceCentres } from './faceCentres';

const context = { chapter: 'planimetry' as const, method: 'synthetic' as const, allowBeyondSyllabus: false as const };
const rules = [sourceAdmit, constructionMidpoint, ...faceCentreRules, sectionDivisionScale];
/** Real source-authorized chains, with each resulting division consumed by an existing theorem. */
function fixture(kind: 'triangle' | 'parallelogram', scale = '1', slot = 0, auxiliary = false) {
  const triangle = kind === 'triangle';
  const scene = templateScene(triangle ? 'pyramid' : 'box', {
    n: '4',
    a: `3*(${scale})`,
    b: `4*(${scale})`,
    c: `5*(${scale})`,
    h: `5*(${scale})`,
  });
  const face: Triple | Square = triangle ? ['S', 'A', 'B'] : ['A', 'B', 'C', 'D'];
  scene.points.push({
    id: 'centre',
    name: 'K7',
    role: 'aux',
    def: { kind: 'face-center', definition: triangle ? 'triangle-medians' : 'parallelogram-diagonals', refs: [...face] },
  });
  const definition = { kind: 'midpoint' as const, a: 'A', b: 'B' };
  const midpoint = auxiliary ? auxiliaryId(definition) : 'midpoint';
  if (triangle && !auxiliary) scene.points.push({ id: midpoint, name: 'M3', role: 'aux', def: definition });
  const snapshot = createFigureSnapshot(
    scene,
    triangle && !auxiliary ? ['centre', midpoint] : ['centre'],
    {},
    triangle && auxiliary ? { [midpoint]: { origin: 'auxiliary', definition, preferredName: 'M3' } } : {},
  )!;
  if (!snapshot) throw new Error('Native face-centre source admission required');
  const apps: Application[] = [];
  const add = (binding: RuleBinding, premises: EvidenceRef[] = []) => {
    const claims = premises.map((edge) => apps.find((app) => app.id === edge.app)!.outputs[edge.output]);
    const checked = rules.find((rule) => rule.id === binding.kind)!.check(snapshot, binding, claims);
    if (!checked) throw new Error(`Rejected prescribed theorem ${binding.kind}`);
    const app = application(snapshot, binding, premises, checked.outputs, checked.introduces);
    apps.push(app);
    return app;
  };
  const source = add({ kind: 'source.admit', source: 'definition.centre' });
  let leaf: Application;
  if (triangle) {
    const middle = auxiliary
      ? add({ kind: 'construction.midpoint', point: midpoint, a: 'A', b: 'B' })
      : add({ kind: 'source.admit', source: `definition.${midpoint}` });
    leaf = add({ kind: 'centre.triangle-median', centre: 'centre', triangle: ['S', 'A', 'B'], midpoint }, [ref(source), ref(middle)]);
  } else leaf = add({ kind: 'centre.parallelogram-diagonals', centre: 'centre', cycle: ['A', 'B', 'C', 'D'] }, [ref(source)]);
  const output = leaf.outputs[slot];
  if (output.kind !== 'division') throw new Error('Division cooutput required');
  const root = add({ kind: 'section.division-scale', division: { point: output.point, a: output.a, b: output.b } }, [ref(leaf, slot)]);
  const graph = candidate(apps, root);
  const checked = replay(snapshot, graph.candidate, graph.store, rules, undefined, FIGURE_AUTHORITY, { context });
  if (!checked.ok) throw new Error(checked.error);
  const proof = checked.proof,
    actual = proof.applications.find((app) => app.id === leaf.id)!;
  const naming: NamingContext = {
    names: Object.fromEntries(Object.entries(snapshot.points).map(([id, record]) => [id, record.name ?? record.preferredName ?? id])),
    point: (id) => ({ id, name: naming.names[id], position: proof.points[id] }),
    planeRef: (id) => planeReference(snapshot.planes[id]),
    plane: (id) => requirePlaneTriple(snapshot, id).map((point) => naming.point(point)),
    forApplication: () => naming,
  };
  const plan = buildRenderPlan(snapshot, proof, rules);
  const renderContext = { naming, block: plan.blocks.find((block) => block.applications.some((app) => app.id === leaf.id))! };
  const math = createMathTemplate(snapshot, proof);
  const render = renderFaceCentres(snapshot, proof, math);
  return { snapshot, proof, graph, actual, source, root, math, render, renderContext, plan, midpoint };
}

afterEach(() => setAppLocale('ru'));
describe('face-centre proof fragments and public-source replay', () => {
  it('retains source provenance and consumes each diagonal cooutput independently', () => {
    for (const [kind, slot] of [
      ['triangle', 0],
      ['parallelogram', 0],
      ['parallelogram', 1],
    ] as const) {
      const f = fixture(kind, '1', slot);
      expect(f.snapshot.points.centre).toMatchObject({ origin: 'given', name: 'K7', definition: { kind: 'face-center' } });
      expect(f.actual.introduces).toEqual([]);
      expect(f.root.premises[0]).toEqual(ref(f.actual, slot));
      expect(consumedSlots(f.proof).get(f.actual.id)).toEqual(new Set([slot]));
      expect(f.proof.applications.filter((app) => app.rule === 'source.admit').length).toBe(kind === 'triangle' ? 2 : 1);
      for (const producer of f.actual.premises) {
        const store = { ...f.graph.store };
        delete store[producer.app];
        expect(replay(f.snapshot, f.graph.candidate, store, rules, undefined, FIGURE_AUTHORITY, { context }).ok).toBe(false);
      }
      const wrongSlot = { ...f.root, premises: [{ ...f.root.premises[0], output: slot === 0 ? 1 : 0 }] };
      expect(
        replay(f.snapshot, f.graph.candidate, { ...f.graph.store, [wrongSlot.id]: wrongSlot }, rules, undefined, FIGURE_AUTHORITY, {
          context,
        }).ok,
      ).toBe(false);
      const fragment = f.render(f.actual, f.renderContext)!;
      expect(fragment.title).toContain('K₇');
      expect(fragment.uses).toContain('centre');
      expect(fragment.segments.some((line) => line.includes('centre'))).toBe(true);
      expect(() => f.render({ ...f.actual }, f.renderContext)).toThrow('outside its checked proof');
      expect(faceCentresProfile(f.source, new Map())).toBeNull();
      expect(faceCentresNoteProfile(f.source, f.snapshot)).toBeNull();
      expect(f.render(f.source, f.renderContext)).toBeNull();
    }
  });

  it('keeps a newly required midpoint as an explicit counted and rendered construction', () => {
    const f = fixture('triangle', 'sqrt(2)', 0, true);
    const construction = f.proof.applications.find((app) => app.rule === 'construction.midpoint')!;
    expect(construction.introduces).toEqual([f.midpoint]);
    expect(f.actual.introduces).toEqual([]);
    expect(f.actual.premises[1]).toEqual(ref(construction));
    const block = f.plan.blocks.find((block) => block.applications.some((app) => app.id === construction.id))!;
    expect(block).toBeDefined();
    const fragment = f.math.renderApplication(construction, { naming: f.renderContext.naming, block });
    expect(fragment?.uses).toContain(f.midpoint);
    expect(fragment?.lines.join(' ')).toContain('M_{3}');
  });

  it('prints honest median and diagonal statements within RU/EN row and note envelopes', () => {
    for (const scale of ['1/3', 'sqrt(2)', '2+sqrt(3)'])
      for (const kind of ['triangle', 'parallelogram'] as const) {
        const f = fixture(kind, scale);
        for (const locale of ['ru', 'en'] as const) {
          setAppLocale(locale);
          const fragment = f.render(f.actual, f.renderContext)!;
          const rows = fragment.lines.reduce((total, row) => total + row.split('\\\\').length, 0);
          expect(rows).toBe(faceCentresProfile(f.actual, consumedSlots(f.proof)));
          expect(rows).toBeLessThanOrEqual(9);
          expect(fragment.notes.join(' ').length).toBeLessThanOrEqual(faceCentresNoteProfile(f.actual, f.snapshot)!);
          expect(fragment.notes.join(' ').length).toBeLessThanOrEqual(340);
          expect(fragment.lines.every((row) => !/[+−]|undefined|NaN/.test(row))).toBe(true);
          expect(fragment.segments.every(([a, b]) => a !== b && f.proof.points[a] && f.proof.points[b])).toBe(true);
          if (locale === 'en') expect(`${fragment.title} ${fragment.notes.join(' ')}`).not.toMatch(/[А-Яа-яЁё]/);
          if (kind === 'triangle') {
            expect(fragment.lines[3]).toBe('SK_{7}:K_{7}M_{3}=2:1');
            expect(fragment.lines[4]).toBe('SK_{7}=\\dfrac23\\cdot SM_{3}');
          } else expect(fragment.lines).toEqual(['K_{7}\\in AC', 'AK_{7}=K_{7}C', 'K_{7}\\in BD', 'BK_{7}=K_{7}D']);
          expect(fragment.notes.join(' ')).not.toMatch(/regular|equilateral|circum|правильн|равносторон/);
        }
      }
  });
});
