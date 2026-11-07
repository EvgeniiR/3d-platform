import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { templateScene } from '../../test/scenes';
import { application, candidate, ref } from '../claim/core.testSupport';
import { factKey } from '../claim/identity';
import { buildRenderPlan, renderProof } from '../claim/render';
import { replay } from '../claim/replay';
import type { Application, Claim, EvidenceRef, NamingContext, RuleBinding, RuleSpec, Tetra } from '../claim/types';
import { NOTE_BUDGET } from '../types';
import { volumeBoxCorners } from '../rules/boxCornersVolume';
import { definitionBox } from '../rules/definitionBoxPrism';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { line, orthogonal } from '../rules/pilotIncidence';
import { sourceAdmit } from '../rules/pilotSources';
import { boxCornersVolumeFormulaProfile, createBoxCornersVolumeTemplate } from './boxCornersVolume';
import { consumedSlots, createMathTemplate } from './math';

/** Assemble real admitted metrics and definition angles; no solver or search fixture. */
function fixture(a = '2', b = '3', c = '4', other = false, reordered = false) {
  const snapshot = createFigureSnapshot(templateScene('box', { a, b, c }), [], {}, {})!;
  const apps: Application[] = [];
  function append(rule: RuleSpec, binding: RuleBinding, premises: EvidenceRef[] = []) {
    const inputs = premises.map((entry) => apps.find((app) => app.id === entry.app)!.outputs[entry.output]);
    const checked = rule.check(snapshot, binding, inputs);
    if (!checked) throw new Error(`Rejected real fragment fixture ${rule.id}`);
    const app = application(snapshot, binding, premises, checked.outputs);
    apps.push(app);
    return app;
  }
  const definition = append(definitionBox, { kind: 'definition.box', source: 'figure' });
  const axes = [line('A', 'B'), line('A', 'D'), line('A', 'A1')];
  const angle = (claim: Claim) =>
    ref(
      definition,
      definition.outputs.findIndex((output) => factKey(output) === factKey(claim)),
    );
  const metricRefs = axes.map((axis) => {
    const source = Object.entries(snapshot.sources).find(
      ([, entry]) => entry.claim.kind === 'length-sq' && factKey({ ...entry.claim, segment: axis }) === factKey(entry.claim),
    )![0];
    return ref(append(sourceAdmit, { kind: 'source.admit', source }));
  });
  let tetra: Tetra = other ? ['B', 'D', 'A1', 'C1'] : ['A', 'C', 'B1', 'D1'];
  if (reordered) tetra = [tetra[3], tetra[1], tetra[0], tetra[2]];
  const root = append(volumeBoxCorners, { kind: 'volume.box-corners', tetra }, [
    angle(orthogonal(axes[0], axes[1])),
    angle(orthogonal(axes[0], axes[2])),
    angle(orthogonal(axes[1], axes[2])),
    ...metricRefs,
  ]);
  const input = candidate(apps, root),
    rules = [sourceAdmit, definitionBox, volumeBoxCorners];
  // A theorem-root rendering fixture does not claim a public volume-method distance proof.
  const checked = replay(snapshot, input.candidate, input.store, rules, undefined, FIGURE_AUTHORITY, {
    context: { chapter: 'volumes', method: 'synthetic', allowBeyondSyllabus: false },
  });
  if (!checked.ok) throw new Error(checked.error);
  const proof = checked.proof,
    app = proof.applications.find((entry) => entry.id === root.id)!;
  const plan = buildRenderPlan(snapshot, proof, rules),
    block = plan.blocks.find((entry) => entry.applications.some((member) => member.id === app.id))!;
  const names = Object.fromEntries(Object.entries(snapshot.points).map(([id, point]) => [id, point.name!]));
  const naming: NamingContext = {
    planeRef: () => {
      throw new Error('Fixture does not render semantic planes');
    },
    forApplication: () => {
      throw new Error('Fixture does not render grouped applications');
    },
    names,
    point: (id) => ({ id, name: names[id], position: proof.points[id] }),
    plane: () => {
      throw new Error('No plane target invented');
    },
  };
  const math = createMathTemplate(snapshot, proof),
    render = createBoxCornersVolumeTemplate(snapshot, proof, math);
  return { snapshot, proof, app, plan, block, naming, math, render, tetra };
}
function noStackedFractions(tex: string) {
  for (const match of tex.matchAll(/\\d?frac/g)) {
    let at = match.index! + match[0].length;
    for (let argument = 0; argument < 2; argument++) {
      if (tex[at] !== '{') {
        at++;
        continue;
      }
      const start = ++at;
      let depth = 1;
      for (; at < tex.length && depth; at++) {
        if (tex[at] === '{') depth++;
        if (tex[at] === '}') depth--;
      }
      expect(tex.slice(start, at - 1), tex).not.toMatch(/\\d?frac/);
    }
  }
}
function rendered(f: ReturnType<typeof fixture>) {
  const fragment = f.render(f.app, { block: f.block, naming: f.naming })!;
  const rows = fragment.lines.reduce((sum, line) => sum + (line.includes('\\begin{aligned}') ? line.split('\\\\').length : 1), 0);
  expect(rows).toBe(7);
  expect(rows).toBeLessThanOrEqual(boxCornersVolumeFormulaProfile(f.app, consumedSlots(f.proof))!);
  expect(fragment.notes.join(' ').length).toBeLessThanOrEqual(NOTE_BUDGET);
  fragment.lines.forEach(noStackedFractions);
  expect(fragment.planes).toEqual([]);
  expect(fragment.segments).toHaveLength(18);
  expect(new Set(fragment.segments.map((edge) => [...edge].sort().join(','))).size).toBe(18);
  expect(new Set(fragment.uses)).toEqual(new Set(Object.keys(f.snapshot.points)));
  return fragment;
}
afterEach(() => setAppLocale('ru'));

describe('checked box corner dissection fragment', () => {
  it('explains the whole box, four one-sixth corner pieces and the selected one-third remainder', () => {
    const f = fixture(),
      fragment = rendered(f);
    expect(fragment.title).toBe('Четыре угловых тетраэдра');
    expect(fragment.lines).toEqual([
      'V_0=AB\\cdot AD\\cdot AA_{1}=2\\cdot 3\\cdot 4=24',
      'V_{BACB_{1}}=\\dfrac13\\cdot\\dfrac12\\,BA\\cdot BC\\cdot BB_{1}=\\dfrac16\\,V_0',
      'V_{DACD_{1}}=\\dfrac13\\cdot\\dfrac12\\,DA\\cdot DC\\cdot DD_{1}=\\dfrac16\\,V_0',
      'V_{A_{1}AB_{1}D_{1}}=\\dfrac13\\cdot\\dfrac12\\,A_{1}A\\cdot A_{1}B_{1}\\cdot A_{1}D_{1}=\\dfrac16\\,V_0',
      'V_{C_{1}CB_{1}D_{1}}=\\dfrac13\\cdot\\dfrac12\\,C_{1}C\\cdot C_{1}B_{1}\\cdot C_{1}D_{1}=\\dfrac16\\,V_0',
      'V=V_0-4\\cdot\\dfrac{V_0}{6}=\\dfrac{V_0}{3}',
      'V=\\dfrac13\\cdot 24=8',
    ]);
    expect(fragment.notes[0]).toContain('V₀');
    expect(fragment.notes.join(' ')).toContain('основание — половина грани');
    expect(fragment.notes.join(' ')).toContain('не имеют общих внутренних точек');
    expect(fragment.notes.join(' ')).not.toMatch(/куб|координат|определител/);
    const selected = new Set(f.tetra);
    const selectedEdges = fragment.segments.filter((edge) => edge.every((point) => selected.has(point)));
    expect(selectedEdges).toHaveLength(6);
    const complement = Object.keys(f.snapshot.points).filter((point) => !selected.has(point));
    for (const corner of complement) {
      // Each corner tetrahedron includes all three native arms and the selected face diagonals.
      expect(fragment.segments.filter((edge) => edge.includes(corner))).toHaveLength(3);
    }
  });
  it('renders fractional and unequal measured factors with the four corners and the subtraction in seven physical rows', () => {
    for (const a of ['1/3', 'sqrt(2)/3'])
      for (const b of ['3/2', 'sqrt(3)'])
        for (const c of ['5/4', '7'])
          for (const other of [false, true]) {
            const fragment = rendered(fixture(a, b, c, other));
            expect(fragment.lines[0]).toMatch(/^V_0=/);
            expect(fragment.lines[5]).toBe('V=V_0-4\\cdot\\dfrac{V_0}{6}=\\dfrac{V_0}{3}');
            expect(fragment.lines[6]).toMatch(/^V=\\dfrac13\\cdot /);
            // Every expression in this range has at most two summands, including the subtraction.
            expect(fragment.lines.every((line) => [...line].filter((char) => char === '+' || char === '-').length <= 1)).toBe(true);
          }
  });
  it('preserves selected order and semantic names without changing any proof data', () => {
    const f = fixture('1/3', '3/2', '5/4', true, true),
      before = JSON.stringify([f.snapshot, f.proof], (_, value) => (typeof value === 'bigint' ? String(value) : value));
    const used: string[] = [];
    const naming: NamingContext = {
      ...f.naming,
      point: (id) => ({ ...f.naming.point(id), name: id === 'A1' ? 'Q2' : f.naming.point(id).name }),
    };
    const fragment = f.render(f.app, { block: f.block, naming, title: 'Existing title', onUse: (id) => used.push(id) })!;
    expect(fragment.title).toBe('Existing title');
    expect(fragment.lines[0]).toContain('AQ_{2}');
    expect(fragment.lines.slice(1, 5).every((row) => row.endsWith('=\\dfrac16\\,V_0'))).toBe(true);
    expect(new Set(used)).toEqual(new Set(fragment.uses));
    expect(JSON.stringify([f.snapshot, f.proof], (_, value) => (typeof value === 'bigint' ? String(value) : value))).toBe(before);
  });
  it('composes with the shared renderer from the actual checked application', () => {
    const f = fixture();
    expect(f.plan.blocks).toHaveLength(1);
    const output = renderProof(f.snapshot, f.proof, f.plan, (block, naming) => {
      const fragment = f.render(f.app, { block, naming })!;
      return {
        title: fragment.title,
        lines: fragment.lines,
        note: fragment.notes.join(' '),
        uses: fragment.uses,
        cues: fragment.segments.map(([a, b]) => ({
          kind: 'segment' as const,
          from: naming.point(a).position,
          to: naming.point(b).position,
          color: 'result' as const,
        })),
      };
    });
    expect(output.steps).toHaveLength(1);
    expect(output.steps[0].lines).toHaveLength(7);
    expect(f.proof.cost).toBe(3);
  });
  it('rejects applications outside the checked DAG and delegates other rules to their fragments', () => {
    const f = fixture();
    expect(() => f.render({ ...f.app }, { block: f.block, naming: f.naming })).toThrow('outside its checked proof');
    expect(() => createBoxCornersVolumeTemplate({ ...f.snapshot, id: 'stale' }, f.proof, f.math)).toThrow('stale checked proof');
    const source = f.proof.applications.find((app) => app.rule === 'source.admit')!;
    expect(f.render(source, { block: f.block, naming: f.naming })).toBeNull();
    expect(boxCornersVolumeFormulaProfile(source, consumedSlots(f.proof))).toBeNull();
    expect(f.math.renderApplication(f.app, { block: f.block, naming: f.naming })).toBeNull();
  });
});
