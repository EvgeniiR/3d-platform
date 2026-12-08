import { describe, expect, it } from 'vitest';
import { POINT_PLANE_RULES, pointPlaneRules } from './pointPlaneRegistry';
import { pyramidFaceApothem } from './pyramidDimensions';

describe('the production point-plane rule registry', () => {
  it('offers the native face apothem to the synthetic normal-section search', () => {
    const apothem = pointPlaneRules('synthetic').find(({ id }) => id === pyramidFaceApothem.id);
    expect(apothem?.check).toBe(pyramidFaceApothem.check);
    expect(apothem?.propose).toBe(pyramidFaceApothem.propose);
    expect(apothem?.theorem?.outputs).toBe(pyramidFaceApothem.theorem?.outputs);
    expect(apothem?.theorem?.inverse).toBeUndefined();
    expect(pyramidFaceApothem.theorem?.inverse).toBeDefined();
    expect(pointPlaneRules('volume')).toBe(POINT_PLANE_RULES);
    expect(pointPlaneRules('volume').some(({ id }) => id === pyramidFaceApothem.id)).toBe(false);
  });

  it('has one implementation per closed rule, including the independently derived volume spine', () => {
    const ids = POINT_PLANE_RULES.map((rule) => rule.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual(
      expect.arrayContaining([
        'definition.box',
        'definition.prism',
        'definition.regular-base',
        'construction.division',
        'metric.pythagoras-leg',
        'distance.from-volume',
        'volume.base-height',
        'volume.trirectangular',
        'volume.affine-scale',
      ]),
    );
    expect(Object.isFrozen(POINT_PLANE_RULES)).toBe(true);
  });

  it('requires explicit finite pedagogical metadata for every registered theorem', () => {
    for (const rule of POINT_PLANE_RULES) {
      expect(rule.family, rule.id).toBeDefined();
      expect(rule.chapter, rule.id).toBeDefined();
      expect(Number.isFinite(rule.cost), rule.id).toBe(true);
      expect(rule.cost, rule.id).toBeGreaterThanOrEqual(0);
      expect(rule.family, rule.id).not.toBe('beyond-syllabus');
    }
  });
});

it('admits the shared source prerequisite grammar through every distance consumer', async () => {
  const { METRIC_SOURCE_PREREQUISITE_RULES } = await import('../planning/metricSourcePrerequisites');
  const { POINT_LINE_RULES } = await import('../pointLine/registry');
  const { SKEW_RULES } = await import('../skew/registry');
  const common = new Map(POINT_PLANE_RULES.map((rule) => [rule.id, rule]));
  for (const id of METRIC_SOURCE_PREREQUISITE_RULES) {
    expect(common.has(id), id).toBe(true);
    for (const registry of [POINT_LINE_RULES, SKEW_RULES])
      expect(
        registry.find((rule) => rule.id === id),
        id,
      ).toBe(common.get(id));
  }
});
