import { planeReference } from '../claim/planes';
import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { radFromInt } from '../../math/rad';
import { templateScene } from '../../test/scenes';
import { application, candidate, ref } from '../claim/core.testSupport';
import { factKey } from '../claim/identity';
import { PILOT_PROOF_CONTEXT } from '../claim/policy';
import { buildRenderPlan } from '../claim/render';
import { replay } from '../claim/replay';
import type { Application, Claim, EvidenceRef, NamingContext, RuleBinding, RuleSpec } from '../claim/types';
import { definitionBox } from '../rules/definitionBoxPrism';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { metricPythagoras, distancePerpendicular } from '../rules/pilotMetric';
import { incidenceDefinition } from '../rules/pilotIncidence';
import { sourceAdmit } from '../rules/pilotSources';
import { areaRightTriangle } from '../rules/triangleArea';
import { consumedSlots, createMathTemplate, formulaProfile, type MathApplicationContext, type MathFragment } from './math';

/** Assemble a small real checked DAG directly; presentation tests never run proof search. */
function fixture(quantity: 'length' | 'area' | 'distance') {
  const scene = templateScene('box', { a: '3', b: '4', c: '5' });
  const snapshot = createFigureSnapshot(scene, ['A'], { base: { triple: ['A', 'B', 'C'], displayOrder: ['C', 'B', 'A'] } }, {})!;
  const apps: Application[] = [];
  function append(rule: RuleSpec, binding: RuleBinding, premises: EvidenceRef[] = []) {
    const inputs = premises.map((entry) => apps.find((app) => app.id === entry.app)!.outputs[entry.output]);
    const checked = rule.check(snapshot, binding, inputs);
    if (!checked) throw new Error(`Rejected fixture application ${rule.id}`);
    const app = application(snapshot, binding, premises, checked.outputs, checked.introduces);
    apps.push(app);
    return app;
  }
  function admitted(predicate: (claim: Claim) => boolean) {
    const source = Object.keys(snapshot.sources).find((key) => predicate(snapshot.sources[key].claim));
    if (!source) throw new Error('Missing native source');
    return ref(append(sourceAdmit, { kind: 'source.admit', source }));
  }
  const definition = append(definitionBox, { kind: 'definition.box', source: 'figure' });
  const evidence = (predicate: (claim: Claim) => boolean) => {
    const index = definition.outputs.findIndex(predicate);
    if (index < 0) throw new Error('Missing native definition output');
    return ref(definition, index);
  };
  const edge = (a: string, b: string) =>
    admitted((claim) => claim.kind === 'length-sq' && claim.segment.includes(a) && claim.segment.includes(b));
  let root: Application;
  if (quantity === 'distance') {
    const length = edge('A', 'A1');
    const membership = ref(
      append(incidenceDefinition, { kind: 'incidence.definition', point: 'A', carrier: { kind: 'plane', plane: 'base' } }),
    );
    const normal = evidence(
      (claim) => claim.kind === 'line-perp-plane' && claim.plane === 'base' && claim.line.includes('A') && claim.line.includes('A1'),
    );
    root = append(distancePerpendicular, { kind: 'distance.perpendicular', point: 'A1', foot: 'A', plane: 'base' }, [
      membership,
      normal,
      length,
    ]);
  } else {
    const first = edge('A', 'B'),
      second = edge('A', 'D');
    const orthogonal = evidence(
      (claim) =>
        claim.kind === 'orthogonal-directions' &&
        factKey(claim) === factKey({ kind: 'orthogonal-directions', first: ['A', 'B'], second: ['A', 'D'] }),
    );
    root =
      quantity === 'length'
        ? append(metricPythagoras, { kind: 'metric.pythagoras', at: 'A', a: 'B', b: 'D' }, [orthogonal, first, second])
        : append(areaRightTriangle, { kind: 'area.right-triangle', triangle: ['A', 'B', 'D'], rightVertex: 'A' }, [
            orthogonal,
            first,
            second,
          ]);
  }
  const rules = [sourceAdmit, definitionBox, incidenceDefinition, metricPythagoras, areaRightTriangle, distancePerpendicular];
  const input = candidate(apps, root);
  const checked = replay(snapshot, input.candidate, input.store, rules, {}, FIGURE_AUTHORITY, { context: PILOT_PROOF_CONTEXT });
  if (!checked.ok) throw new Error(checked.error);
  const proof = checked.proof;
  const names = Object.fromEntries(Object.entries(snapshot.points).map(([id, record]) => [id, record.name!]));
  const naming: NamingContext = {
    planeRef: (id) => planeReference(snapshot.planes[id]),
    forApplication: () => {
      throw new Error('Fixture does not render grouped applications');
    },
    names,
    point: (id) => ({ id, name: names[id], position: proof.points[id] }),
    plane: (id) =>
      planeReference(snapshot.planes[id]).refs.map((point) => ({
        id: point,
        name: names[point],
        position: proof.points[point],
      })),
  };
  const app = proof.applications.find((app) => app.id === root.id)!;
  const block = buildRenderPlan(snapshot, proof, rules).blocks.find((block) => block.applications.some((entry) => entry.id === app.id))!;
  return { snapshot, proof, app, definition: proof.applications.find((app) => app.id === definition.id)!, block, naming };
}

afterEach(() => setAppLocale('ru'));

describe('goal-independent checked mathematical fragments', () => {
  it('renders a length argument with exact substitution, owned triangle cues and unchanged proof data', () => {
    const f = fixture('length');
    const before = JSON.stringify([f.snapshot, f.proof], (_, value) => (typeof value === 'bigint' ? String(value) : value));
    const math = createMathTemplate(f.snapshot, f.proof);
    const context: MathApplicationContext = { block: f.block, naming: f.naming, title: 'An existing construction' };
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const fragment: MathFragment = math.renderApplication(f.app, context)!;
      expect(fragment.title).toBe(context.title);
      expect(fragment.lines).toEqual(['BD^{2}=AB^{2}+AD^{2}', 'BD^{2}=9+16=25', 'BD=5']);
      expect(fragment.notes).toHaveLength(1);
      expect(fragment.notes[0]).toContain(locale === 'ru' ? 'прямом угле' : 'right angle');
      expect(new Set(fragment.segments.map((segment) => [...segment].sort().join(',')))).toEqual(new Set(['B,D', 'A,B', 'A,D']));
      expect(new Set(fragment.uses)).toEqual(new Set(['A', 'B', 'D']));
      expect(formulaProfile(f.app, consumedSlots(f.proof))).toBe(3);
    }
    expect(JSON.stringify([f.snapshot, f.proof], (_, value) => (typeof value === 'bigint' ? String(value) : value))).toBe(before);
    expect(() => math.squared('B', 'C')).toThrow('checked squared-length evidence');
    expect(() => math.renderApplication({ ...f.app }, context)).toThrow('outside its checked proof');
  });

  it('sizes the side-midpoint rows of a regular radius by the renderer, whichever of its outputs is consumed', () => {
    for (const [cycle, rows] of [
      [['A', 'B', 'C', 'D'], 3],
      [['A', 'B', 'C'], 4],
      [['A', 'B', 'C', 'D', 'E', 'F'], 4],
    ] as const) {
      const binding = { kind: 'regular.radius', cycle, centre: 'O', vertex: 'A', sideMidpoint: 'N' } as const;
      const app = {
        id: 'radius',
        binding,
        outputs: [
          { kind: 'length-sq', segment: ['O', 'N'], value: radFromInt(1) },
          { kind: 'orthogonal-directions', first: ['O', 'N'], second: ['A', 'B'] },
        ],
      } as unknown as Application;
      expect(formulaProfile(app, new Map([['radius', new Set([0])]])), `length ${cycle.length}`).toBe(rows);
      expect(formulaProfile(app, new Map([['radius', new Set([1])]])), `orthogonal ${cycle.length}`).toBe(rows);
    }
  });

  it('keeps shared area text independent of a distance target and shows its numerical product', () => {
    const f = fixture('area');
    const math = createMathTemplate(f.snapshot, f.proof);
    const fragment = math.renderApplication(f.app, { block: f.block, naming: f.naming })!;
    expect(fragment.lines).toEqual(['S_{ABD}=\\dfrac{AB\\cdot AD}2', 'S_{ABD}=\\dfrac{3\\cdot 4}{2}=6']);
    expect(fragment.title).toContain('ABD');
    expect(fragment.uses).toEqual(expect.arrayContaining(['A', 'B', 'D']));
    const area = f.app.outputs[0];
    if (area.kind !== 'triangle-area-sq') throw new Error('Expected an area root');
    expect(math.areaValue(['D', 'B', 'A'])).toEqual(area.value);
  });

  it('labels distances by their actual point and spelled plane unless the family supplies a semantic symbol', () => {
    const f = fixture('distance');
    const math = createMathTemplate(f.snapshot, f.proof);
    const fragment = math.renderApplication(f.app, { block: f.block, naming: f.naming })!;
    expect(fragment.lines[0]).toMatch(/^d\(A_\{1\},\(CBA\)\)=/);
    expect(fragment.planes).toEqual(['base']);
    expect(fragment.uses).toEqual(expect.arrayContaining(['A1', 'A', 'B', 'C']));
    const label = createMathTemplate(f.snapshot, f.proof, {
      distanceLabel: (point, plane) => {
        expect([point, plane]).toEqual(['A1', 'base']);
        return '\\delta';
      },
    });
    const labelled = label.renderApplication(f.app, { block: f.block, naming: f.naming })!;
    expect(labelled.lines[0]).toMatch(/^\\delta=/);
    // The symbol replaces the point's name, not its use: the point is still declared as read by the step.
    expect(labelled.uses).toContain('A1');
  });

  it('retains only definition outputs actually consumed in this block as semantic highlights', () => {
    const f = fixture('length');
    const fragment = createMathTemplate(f.snapshot, f.proof).renderApplication(f.definition, { block: f.block, naming: f.naming })!;
    expect(fragment.segments).toEqual([
      ['A', 'B'],
      ['A', 'D'],
    ]);
    expect(fragment.planes).toEqual([]);
    expect(fragment.uses).toEqual([]);
  });
});
