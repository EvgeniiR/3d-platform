import { describe, expect, it } from 'vitest';
import { radFromInt } from '../../math/rad';
import { templateScene } from '../../test/scenes';
import { createFigureSnapshot } from '../rules/figureSources';
import { metricCongruentRightTriangles } from '../rules/elementaryMetric';
import { metricEqualSegment } from '../rules/parallelTransport';
import type { Claim, ProofSnapshot, Square } from '../claim/types';
import {
  nativeSectionActionChoiceKey,
  nativeSectionAreaMethodAction,
  nativeSectionGoal,
  nativeSectionGoalKey,
  nativeSectionTheoremAction,
  parseNativeSectionAreaIntent,
} from './nativeSectionExplorationVocabulary';
const cycle: Square = ['V1', 'V3', 'V7', 'V5'];
const snapshot: Pick<ProofSnapshot, 'planes'> = { planes: { alpha: { triple: ['V1', 'V3', 'V5'] }, beta: { triple: ['V2', 'V4', 'V6'] } } };
const area: Claim = { kind: 'section-area-sq', plane: 'alpha', cycle, value: radFromInt(625) };
describe('closed native exploration mathematical vocabulary', () => {
  it('describes mathematical objects without hidden values, raw source identifiers or proof handles', () => {
    const goal = nativeSectionGoal(snapshot, area);
    expect(goal).toEqual({ kind: 'section-area', plane: ['V1', 'V3', 'V5'], cycle });
    const text = JSON.stringify(goal);
    for (const forbidden of ['value', '625', 'alpha', 'source', 'application', 'snapshot']) expect(text).not.toContain(forbidden);
    expect(Object.isFrozen(goal)).toBe(true);
    expect(Object.isFrozen(goal && 'cycle' in goal ? goal.cycle : [])).toBe(true);
    expect(nativeSectionGoal(snapshot, { ...area, value: radFromInt(1024) })).toEqual(goal);
  });
  it('canonicalizes the same geometric goals while retaining directed-segment orientation', () => {
    const first = nativeSectionGoal(snapshot, { kind: 'length-sq', segment: ['V2', 'V1'], value: radFromInt(9) })!;
    const second = nativeSectionGoal(snapshot, { kind: 'length-sq', segment: ['V1', 'V2'], value: radFromInt(16) })!;
    expect(nativeSectionGoalKey(first)).toBe(nativeSectionGoalKey(second));
    const directed = nativeSectionGoal(snapshot, { kind: 'equal-directed-segments', first: ['V1', 'V2'], second: ['V3', 'V4'] })!;
    const reversed = nativeSectionGoal(snapshot, { kind: 'equal-directed-segments', first: ['V4', 'V3'], second: ['V2', 'V1'] })!;
    const oneReversed = nativeSectionGoal(snapshot, { kind: 'equal-directed-segments', first: ['V2', 'V1'], second: ['V3', 'V4'] })!;
    expect(nativeSectionGoalKey(directed)).toBe(nativeSectionGoalKey(reversed));
    expect(nativeSectionGoalKey(directed)).not.toBe(nativeSectionGoalKey(oneReversed));
    expect(nativeSectionGoal(snapshot, { ...area, cycle: [...cycle].reverse() })).toEqual(nativeSectionGoal(snapshot, area));
  });
  it('has no fallback for unsupported quantities, unnamed planes or unsupported theorem schemas', () => {
    expect(nativeSectionGoal(snapshot, { kind: 'tetra-volume-sq', tetra: ['V1', 'V2', 'V3', 'V4'], value: radFromInt(4) })).toBeUndefined();
    expect(nativeSectionGoal(snapshot, { ...area, plane: 'foreign' })).toBeUndefined();
    expect(
      nativeSectionTheoremAction(
        snapshot,
        { kind: 'metric.division-length', point: 'M', a: 'V1', b: 'V2' },
        { kind: 'length-sq', segment: ['V1', 'M'], value: radFromInt(4) },
        [],
      ),
    ).toBeUndefined();
    expect(
      nativeSectionTheoremAction(
        snapshot,
        { kind: 'incidence.definition', point: 'V1', carrier: { kind: 'line', line: ['V1', 'V2'] } },
        { kind: 'on-line', point: 'V1', line: ['V1', 'V2'] },
        [],
      ),
    ).toBeUndefined();
  });
  it('retains binding witnesses which the selected target and ordered premises alone do not identify', () => {
    const selected: Claim = { kind: 'not-in-plane', point: 'V7', plane: 'alpha' };
    const first = nativeSectionTheoremAction(
      snapshot,
      { kind: 'position.native-outside', point: 'V7', plane: 'alpha', face: ['V1', 'V2', 'V3', 'V4'] },
      selected,
      [],
    )!;
    const second = nativeSectionTheoremAction(
      snapshot,
      { kind: 'position.native-outside', point: 'V7', plane: 'alpha', face: ['V1', 'V2', 'V6', 'V5'] },
      selected,
      [],
    )!;
    expect(first.target).toEqual(second.target);
    expect(nativeSectionActionChoiceKey(first)).not.toBe(nativeSectionActionChoiceKey(second));
    expect(JSON.stringify(first)).not.toContain('position.native-outside');
    expect(Object.isFrozen(first.witnesses)).toBe(true);
  });
  it('describes checked right-triangle congruence and its known-length transfer without losing ordered witnesses', () => {
    const source = createFigureSnapshot(templateScene('box', { a: '3', b: '4', c: '5' }), [], {}, {})!;
    const binding = {
      kind: 'metric.congruent-right-triangles' as const,
      first: ['B', 'A', 'C'] as const,
      second: ['B1', 'A1', 'C1'] as const,
    };
    const facts: Claim[] = [
      { kind: 'orthogonal-directions', first: ['B', 'A'], second: ['B', 'C'] },
      { kind: 'orthogonal-directions', first: ['B1', 'A1'], second: ['B1', 'C1'] },
      { kind: 'length-sq', segment: ['B', 'A'], value: radFromInt(9) },
      { kind: 'length-sq', segment: ['B', 'C'], value: radFromInt(16) },
      { kind: 'length-sq', segment: ['B1', 'A1'], value: radFromInt(9) },
      { kind: 'length-sq', segment: ['B1', 'C1'], value: radFromInt(16) },
    ];
    const equality = metricCongruentRightTriangles.check(source, binding, facts)!.outputs[0];
    const action = nativeSectionTheoremAction(source, binding, equality, facts)!;
    expect(action).toMatchObject({
      kind: 'school-theorem',
      theorem: 'congruent-right-triangles',
      target: { kind: 'equal-length', first: ['A', 'C'], second: ['A1', 'C1'] },
    });
    expect(action.requires).toHaveLength(6);
    expect(action.witnesses).toEqual([
      { kind: 'triangle', triangle: binding.first },
      { kind: 'triangle', triangle: binding.second },
      { kind: 'point', point: 'B' },
      { kind: 'point', point: 'B1' },
    ]);
    const swapped = nativeSectionTheoremAction(source, { ...binding, first: binding.second, second: binding.first }, equality, facts)!;
    expect(swapped.target).toEqual(action.target);
    expect(nativeSectionActionChoiceKey(swapped)).not.toBe(nativeSectionActionChoiceKey(action));
    const known: Claim = { kind: 'length-sq', segment: ['A', 'C'], value: radFromInt(25) };
    const transferBinding = { kind: 'metric.equal-segment' as const, first: ['A', 'C'] as const, second: ['A1', 'C1'] as const };
    const selected = metricEqualSegment.check(source, transferBinding, [equality, known])!.outputs[0];
    const transfer = nativeSectionTheoremAction(source, transferBinding, selected, [equality, known])!;
    expect(transfer).toMatchObject({
      kind: 'school-theorem',
      theorem: 'equal-segment-length',
      target: { kind: 'segment-length', segment: ['A1', 'C1'] },
      requires: [action.target, { kind: 'segment-length', segment: ['A', 'C'] }],
    });
    expect(transfer.witnesses).toEqual([
      { kind: 'line', line: ['A', 'C'] },
      { kind: 'line', line: ['A1', 'C1'] },
    ]);
    expect(nativeSectionGoal(source, { kind: 'equal-length', first: ['C1', 'A1'], second: ['C', 'A'] })).toEqual(action.target);
    expect(JSON.stringify([action, transfer])).not.toMatch(/"value"|25|metric\./);
  });
  it('describes the actual area producer and rejects another plane or an unrelated area binding', () => {
    const root = { kind: 'section.area-goal' as const, plane: 'alpha', cycle };
    const boundary: Claim = { kind: 'section-boundary', plane: 'alpha', cycle };
    const rectangle = nativeSectionAreaMethodAction(snapshot, root, { kind: 'section.area-rectangle', cycle }, area, [boundary]);
    const fan = nativeSectionAreaMethodAction(
      snapshot,
      root,
      {
        kind: 'section.area-fan',
        cycle,
        triangles: [
          [cycle[0], cycle[1], cycle[2]],
          [cycle[0], cycle[2], cycle[3]],
        ],
      },
      area,
      [boundary],
    );
    expect(rectangle).toMatchObject({ kind: 'section-area-method', method: 'rectangle', target: { kind: 'section-area' } });
    expect(fan).toMatchObject({ kind: 'section-area-method', method: 'fan' });
    expect(rectangle && nativeSectionActionChoiceKey(rectangle)).not.toBe(fan && nativeSectionActionChoiceKey(fan));
    expect(
      nativeSectionAreaMethodAction(snapshot, { ...root, plane: 'beta' }, { kind: 'section.area-rectangle', cycle }, area, [boundary]),
    ).toBeUndefined();
    expect(
      nativeSectionAreaMethodAction(snapshot, root, { kind: 'area.heron', triangle: ['V1', 'V3', 'V5'] }, area, [boundary]),
    ).toBeUndefined();
  });
  it('parses only finite method intent and never invokes caller accessors', () => {
    expect(parseNativeSectionAreaIntent({ kind: 'section-area', areaMethod: 'rectangle' })).toEqual({
      kind: 'section-area',
      areaMethod: 'rectangle',
    });
    for (const value of [
      { kind: 'section-area', areaMethod: 'synthetic' },
      { kind: 'section-area', areaMethod: 'rectangle', source: 'opaque' },
      { kind: 'section-area' },
    ])
      expect(parseNativeSectionAreaIntent(value)).toBeUndefined();
    let read = false;
    expect(
      parseNativeSectionAreaIntent({
        kind: 'section-area',
        get areaMethod() {
          read = true;
          return 'rectangle';
        },
      }),
    ).toBeUndefined();
    expect(read).toBe(false);
  });
});
