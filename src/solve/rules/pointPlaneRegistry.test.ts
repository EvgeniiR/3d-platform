import { describe, expect, it } from 'vitest';
import { POINT_PLANE_RULES } from './pointPlaneRegistry';

describe('the production point-plane rule registry', () => {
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
