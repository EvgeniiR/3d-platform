import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import type { Claim, RuleId } from '../claim/types';
import { schoolGoalTitle, schoolTheoremLabel, type GoalNames } from './schoolProofNames';
import { ANGLE_TARGETS, PLANES, quad, SAMPLES, SHAPES } from './schoolProofClaimSamples.testSupport';

/** Rules that only admit data and carry no theorem a student could choose. */
const INFRASTRUCTURE: readonly RuleId[] = ['source.admit', 'inverse.volume-source'];

/** Every rule id, read from the binding table that defines `RuleId`. */
function ruleIds(): RuleId[] {
  const source = readFileSync(new URL('../claim/types.ts', import.meta.url), 'utf8');
  const table = source.slice(source.indexOf('interface BindingFields'), source.indexOf('export type RuleId'));
  return [...table.matchAll(/^ {2}'([a-z0-9.-]+)':/gm)].map((match) => match[1] as RuleId);
}

const names: GoalNames = { points: (ids) => ids.join(''), plane: (id) => PLANES[id] };
const planeless: GoalNames = { points: names.points, plane: () => undefined };

afterEach(() => setAppLocale('ru'));

describe('school proof names', () => {
  it('names every rule except the infrastructure ones, in both languages', () => {
    const ids = ruleIds();
    expect(ids.length).toBeGreaterThan(200);
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      for (const id of ids) {
        const label = schoolTheoremLabel(id);
        if (INFRASTRUCTURE.includes(id)) {
          expect(label, id).toBeUndefined();
          continue;
        }
        expect(label, id).toBeTruthy();
        expect(label, id).toMatch(locale === 'ru' ? /^(по|через|как) / : /^(by|through|as) /);
        expect(label, id).not.toMatch(/[{}]/);
      }
    }
  });

  it('titles every claim kind from the given point names without leaking a value', () => {
    const claims: Claim[] = [
      ...Object.values(SAMPLES),
      ...ANGLE_TARGETS,
      ...SHAPES.map((property) => ({ kind: 'shape' as const, cycle: quad, property })),
    ];
    const kinds = new Set(claims.map((claim) => claim.kind));
    const source = readFileSync(new URL('../claim/types.ts', import.meta.url), 'utf8');
    const declared = new Set(
      [
        ...source
          .slice(source.indexOf('export type Claim ='))
          .split('export type PointDefinition')[0]
          .matchAll(/kind: '([a-z-]+)'/g),
      ].map((m) => m[1]),
    );
    for (const kind of declared) expect(kinds.has(kind as Claim['kind']), kind).toBe(true);
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      for (const claim of claims) {
        const title = schoolGoalTitle(claim, names);
        expect(title, claim.kind).toBeTruthy();
        expect(schoolGoalTitle(claim, planeless), claim.kind).toBeTruthy();
        expect(title, claim.kind).not.toMatch(/\d|[{}]/);
        if (locale === 'en') expect(title, claim.kind).not.toMatch(/[а-яё]/i);
      }
    }
  });

  it('phrases the common goals as school quantities', () => {
    expect(schoolGoalTitle(SAMPLES['length-sq'], names)).toBe('длина AB');
    expect(schoolGoalTitle(SAMPLES['triangle-area-sq'], names)).toBe('площадь треугольника ABC');
    expect(schoolGoalTitle(SAMPLES['tetra-volume-sq'], names)).toBe('объём тетраэдра ABCD');
    expect(schoolGoalTitle(SAMPLES['parallel-directions'], names)).toBe('AB ∥ CD');
    setAppLocale('en');
    expect(schoolGoalTitle(SAMPLES['length-sq'], names)).toBe('length of AB');
    expect(schoolTheoremLabel('metric.pythagoras')).toBe('by the Pythagorean theorem');
  });

  it('names the planes of a goal and falls back to the plane-less phrase when a plane has no name', () => {
    expect(schoolGoalTitle(SAMPLES['in-plane'], names)).toBe('точка M лежит в плоскости (ABC)');
    expect(schoolGoalTitle(SAMPLES['planes-parallel'], names)).toBe('плоскости (ABC) и (A₁B₁C₁) параллельны');
    expect(schoolGoalTitle(ANGLE_TARGETS[1], names)).toBe('угол между прямой AB и плоскостью (ABC)');
    expect(schoolGoalTitle(SAMPLES['distance-sq'], names)).toBe('расстояние от точки A до плоскости (ABC)');
    expect(schoolGoalTitle(SAMPLES['section-area-sq'], names)).toBe('площадь сечения ABCD плоскостью (ABC)');
    expect(schoolGoalTitle(SAMPLES['in-plane'], planeless)).toBe('точка M лежит в данной плоскости');
    expect(schoolGoalTitle(SAMPLES['planes-parallel'], { points: names.points, plane: (id) => (id === 'p' ? PLANES.p : undefined) })).toBe(
      'две плоскости параллельны',
    );
    setAppLocale('en');
    expect(schoolGoalTitle(SAMPLES['in-plane'], names)).toBe('point M lies in the plane (ABC)');
    expect(schoolGoalTitle(SAMPLES['planes-parallel'], names)).toBe('the planes (ABC) and (A₁B₁C₁) are parallel');
  });
});
