import { afterEach, describe, expect, it } from 'vitest';
import { q } from '../claim/core.testSupport';
import { setAppLocale } from '../../i18n/locale';
import type { Application, Claim } from '../claim/types';
import { choiceTheorems } from './schoolProofTheorems';
import { schoolConstructionTitle, schoolGoalTitle, schoolRuleWeight, type GoalNames } from './schoolProofNames';
import { claimDrawing, claimPoints, planeName, schoolActionPresentation, type SchoolProofNaming } from './schoolProofText';
import { ANGLE_TARGETS, PLANES, SAMPLES } from './schoolProofClaimSamples.testSupport';

const TRIPLES: Readonly<Record<string, readonly string[]>> = { p: ['A', 'B', 'C'], q: ['A', 'B', 'D'] };
const naming = (built?: (id: string) => boolean): SchoolProofNaming => ({
  point: (id) => id,
  plane: (id) => TRIPLES[id],
  ...(built ? { built } : {}),
});
const goalNames = (built?: (ids: readonly string[]) => boolean): GoalNames => ({
  points: (ids) => ids.join(''),
  plane: (id) => PLANES[id],
  ...(built ? { board: built } : {}),
});
const drawn = (drawing: ReturnType<typeof claimDrawing>) => [drawing.points, drawing.segments, drawing.planes, drawing.polygons].flat(3);

afterEach(() => setAppLocale('ru'));

describe('the drawing of a claim', () => {
  it('has something to draw for every kind of claim that names geometric objects', () => {
    for (const claim of [...Object.values(SAMPLES), ...ANGLE_TARGETS]) {
      const label = claim.kind === 'angle' ? `angle ${claim.target.kind}` : claim.kind;
      const drawing = claimDrawing(claim, 'result', naming());
      expect(Object.keys(drawing).length, label).toBeGreaterThan(0);
    }
  });

  it('keeps a hint to the objects of its own claim', () => {
    expect(claimDrawing(SAMPLES.division, 'result', naming())).toEqual({ points: ['M', 'A', 'B'], segments: [['A', 'B']] });
    expect(claimDrawing(SAMPLES.shape, 'premise', naming())).toEqual({ polygons: [{ cycle: ['A', 'B', 'C', 'D'], role: 'premise' }] });
    expect(claimDrawing(SAMPLES['foot-plane'], 'result', naming()).planes).toEqual([['A', 'B', 'C']]);
  });

  it('draws nothing that names a point still to be built', () => {
    const board = naming((id) => id !== 'D');
    for (const claim of [...Object.values(SAMPLES), ...ANGLE_TARGETS]) {
      const ids = drawn(claimDrawing(claim, 'result', board));
      expect(
        ids.flatMap((item) => (typeof item === 'object' && item !== null && 'cycle' in item ? item.cycle : item)),
        claim.kind,
      ).not.toContain('D');
    }
  });
});

describe('the titles of a figure whose vertices are still to be built', () => {
  const unbuilt = goalNames((ids) => !ids.includes('D'));
  it('names the section by its plane alone', () => {
    expect(schoolGoalTitle(SAMPLES['section-area-sq'], unbuilt)).toBe('площадь сечения плоскостью (ABC)');
    expect(schoolGoalTitle(SAMPLES['section-boundary'], unbuilt)).toBe('граница сечения плоскостью (ABC)');
    expect(schoolGoalTitle(SAMPLES['section-kind'], unbuilt)).toBe('вид сечения плоскостью (ABC)');
    expect(
      schoolGoalTitle(
        SAMPLES['section-area-sq'],
        goalNames(() => true),
      ),
    ).toBe('площадь сечения ABCD плоскостью (ABC)');
    setAppLocale('en');
    expect(schoolGoalTitle(SAMPLES['section-area-sq'], unbuilt)).toBe('area of the section by the plane (ABC)');
  });

  it('names a midpoint from its checked division, while a value-free position stays unspecified', () => {
    const midpoint = { ...SAMPLES.division, t: q('1/2') } as Claim;
    expect(schoolConstructionTitle(midpoint, 'M', goalNames())).toBe('Построить точку M — середину отрезка AB');
    expect(schoolConstructionTitle({ ...SAMPLES.division, t: q('0') } as Claim, 'M', goalNames())).toBe('Построить точку M на отрезке AB');
    setAppLocale('en');
    expect(schoolConstructionTitle(midpoint, 'M', goalNames())).toBe('Construct the point M, the midpoint of the segment AB');
  });

  it('titles the construction of a point by what it is', () => {
    expect(schoolConstructionTitle(SAMPLES.division, 'M', goalNames())).toBe('Построить точку M на отрезке AB');
    expect(schoolConstructionTitle(SAMPLES['polygon-centre'], 'O', goalNames())).toBe('Построить точку O — центр многоугольника ABCD');
    expect(schoolConstructionTitle(SAMPLES['foot-plane'], 'H', goalNames())).toBe(
      'Построить основание H перпендикуляра из точки A на плоскость (ABC)',
    );
    expect(schoolConstructionTitle(SAMPLES['in-plane'], 'M', goalNames())).toBe('Построить точку M в плоскости (ABC)');
    expect(schoolConstructionTitle(SAMPLES['length-sq'], 'X', goalNames())).toBe('Построить точку X — длина AB');
    setAppLocale('en');
    expect(schoolConstructionTitle(SAMPLES.division, 'M', goalNames())).toBe('Construct the point M on the segment AB');
  });
});

describe('a plane given by parallelism', () => {
  const parallel: SchoolProofNaming = {
    ...naming(),
    plane: (id) => TRIPLES[id],
    defined: (id) => (id === 'plane:k' ? { text: '(C, M ∥ BD)', points: ['C', 'M', 'B', 'D'] } : undefined),
  };
  const claim = { ...SAMPLES['in-plane'], plane: 'plane:k' } as Claim;

  it('is named as the statement names it, and its points belong to the claim', () => {
    expect(planeName(parallel, 'plane:k')).toBe('(C, M ∥ BD)');
    expect(planeName(parallel, 'p')).toBe('(ABC)');
    expect(planeName(naming(), 'plane:k')).toBeUndefined();
    expect(claimPoints(claim, parallel)).toEqual(expect.arrayContaining(['C', 'M', 'B', 'D']));
  });

  it('keeps a title from saying «данной плоскости»', () => {
    const names: GoalNames = { points: (ids) => ids.join(''), plane: (id) => planeName(parallel, id) };
    expect(schoolGoalTitle(claim, names)).toMatch(/в плоскости \(C, M ∥ BD\)$/);
    setAppLocale('en');
    expect(schoolGoalTitle(claim, names)).toMatch(/in the plane \(C, M ∥ BD\)$/);
  });
});

describe('the title of a choice', () => {
  const app = (id: string, rule: Application['rule'], premises: readonly string[] = []): Application =>
    ({ id, rule, premises: premises.map((app) => ({ app, output: 0, fact: app })), outputs: [], introduces: [] }) as unknown as Application;

  it('weighs a theorem above a definition above bookkeeping', () => {
    expect(schoolRuleWeight('metric.pythagoras')).toBe(2);
    expect(schoolRuleWeight('area.regular-fan')).toBe(2);
    expect(schoolRuleWeight('section.area-goal')).toBe(1);
    expect(schoolRuleWeight('construction.midpoint')).toBe(1);
    expect(schoolRuleWeight('distance.to-line')).toBe(1);
    expect(schoolRuleWeight('distance.from-foot')).toBe(1);
    expect(schoolRuleWeight('distance.lines-common-perpendicular')).toBe(1);
    expect(schoolRuleWeight('incidence.line-in-plane')).toBe(0);
    expect(schoolRuleWeight('section.direction-transfer')).toBe(0);
    expect(schoolRuleWeight('source.admit')).toBe(0);
  });

  it('is named by the theorem under the definition of its goal, not by the definition', () => {
    const step = [app('fan', 'area.regular-fan'), app('equilateral', 'area.equilateral'), app('goal', 'section.area-goal', ['fan'])];
    expect(choiceTheorems(step[2], step, new Set(['goal']))).toEqual(['area.regular-fan']);
  });

  it('looks through transfers and keeps the definition when no theorem lies under it', () => {
    const transfer = [app('line', 'incidence.line-in-plane'), app('boundary', 'section.boundary', ['line'])];
    expect(choiceTheorems(transfer[1], transfer, new Set(['boundary']))).toEqual(['section.boundary']);
    const chain = [
      app('thales', 'section.thales'),
      app('move', 'section.direction-transfer', ['thales']),
      app('goal', 'incidence.line-in-plane', ['move']),
    ];
    expect(choiceTheorems(chain[2], chain, new Set(['goal']))).toEqual(['section.thales']);
  });

  it('names a second theorem the step concludes with outside the derivation of its goal', () => {
    const step = [app('parallelogram', 'section.parallelogram'), app('angles', 'angle.scaled-rays')];
    expect(choiceTheorems(step[0], step, new Set(['parallelogram', 'angles']))).toEqual(['section.parallelogram', 'angle.scaled-rays']);
    expect(choiceTheorems(step[0], step, new Set(['parallelogram']))).toEqual(['section.parallelogram']);
  });

  it('joins two theorems in the title and names a construction by the point it builds', () => {
    const action = {
      kind: 'school-step' as const,
      rule: 'construction.midpoint' as const,
      binding: {} as never,
      target: { claim: SAMPLES.division },
    };
    const info = { action, stepTitle: 'Шаг', premises: [] as Claim[], theorems: ['section.parallelogram', 'angle.scaled-rays'] as const };
    expect(schoolActionPresentation({ ...info, theorems: [...info.theorems] }, naming(), 'ru').title).toBe(
      'по признаку параллелограмма и по свойству смежных и вертикальных углов',
    );
    const built = schoolActionPresentation({ ...info, theorems: [], builds: 'M' }, naming(), 'ru');
    expect(built.title).toBe('Построить точку M на отрезке AB');
    expect(built.operation).toBe('construct');
    expect(schoolActionPresentation({ ...info, theorems: [] }, naming(), 'ru').title).toBe('Шаг');
  });
});

it('names the consumed normal carrier of a projection distance in either language without naming unbuilt points', () => {
  const info = {
    action: {
      kind: 'school-move' as const,
      rule: 'distance.perpendicular' as const,
      binding: { kind: 'distance.perpendicular' as const, point: 'A', foot: 'H', plane: 'p' },
      target: { claim: SAMPLES['distance-sq'] },
    },
    stepTitle: 'distance',
    premises: [] as Claim[],
    theorems: ['perpendicular.parallel-normal'] as const,
    normalProjection: ['A', 'C1'] as const,
  };
  for (const locale of ['ru', 'en'] as const) {
    setAppLocale(locale);
    const title = schoolActionPresentation(info, naming(), locale).title;
    expect(title).toContain('AC1');
    expect(title).toContain(locale === 'en' ? 'perpendicular to the plane' : 'перпендикулярную плоскости');
    expect(title).not.toContain(locale === 'en' ? 'parallel lines' : 'параллельных');
  }
  expect(
    schoolActionPresentation(
      info,
      naming((point) => point !== 'C1'),
      'en',
    ).title,
  ).not.toContain('C1');
});
