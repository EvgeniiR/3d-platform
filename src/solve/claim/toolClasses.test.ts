import { describe, expect, it } from 'vitest';
import { ANGLE_RULES } from '../angles/registry';
import { MEASURE_RULES } from '../measures/registry';
import { METRIC_RULES } from '../rules/metricRegistry';
import { PILOT_RULES } from '../rules/pilotRegistry';
import { TETRA_VOLUME_RULES } from '../rules/tetraVolume';
import { SKEW_RULES } from '../skew/registry';
import { DEFERRED_TOOL_RULES, PRICED_TOOL_RULES, RULE_TOOL_CLASS, routeAllows, toolClassOf } from './toolClasses';

describe('tool classes', () => {
  it('names only registered rules', () => {
    const registered = new Set(
      [...ANGLE_RULES, ...MEASURE_RULES, ...METRIC_RULES, ...PILOT_RULES, ...SKEW_RULES, ...TETRA_VOLUME_RULES].map((rule) => rule.id),
    );
    expect(Object.keys(RULE_TOOL_CLASS).filter((rule) => !registered.has(rule as never))).toEqual([]);
  });
  it('classifies a rule once and leaves structural rules out', () => {
    expect(toolClassOf('angle.cosine')).toBe('law-of-cosines');
    expect(toolClassOf('metric.pythagoras')).toBeUndefined();
    expect(toolClassOf('angle.equilateral')).toBeUndefined();
  });
  it('prices the general-purpose tools of the ledger, the bookkeeping lengths included, and no volume-method step', () => {
    expect([...PRICED_TOOL_RULES].sort()).toEqual([
      'angle.cosine',
      'area.heron',
      'distance.share-scale',
      'length.cosine',
      'metric.affine-length',
      'metric.foot-line-lengths',
      'metric.pythagoras-converse',
      'metric.translation-length',
    ]);
    expect(DEFERRED_TOOL_RULES.has('distance.from-volume' as never)).toBe(false);
  });
  it('lets a route that names the class use it', () => {
    expect(routeAllows(['Pythagoras', 'law-of-cosines'], 'law-of-cosines')).toBe(true);
    expect(routeAllows(['Pythagoras'], 'law-of-cosines')).toBe(false);
    expect(routeAllows(['similarity'], 'share-scale')).toBe(true);
  });
});
