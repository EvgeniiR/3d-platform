import { describe, expect, it } from 'vitest';
import { v3int } from '../../math/vec3';
import { collectCorpus } from './corpus';
import { compareExports, validateComparisonExport, type ComparisonExport } from './comparisonExport';
import { GRID_FIGURES, enumerateGrid, gridCaseId, gridTask } from './grid';
import {
  assembleGridExport,
  detourCodes,
  formatHeadline,
  gridGate,
  gridPolicy,
  headline,
  isUnnatural,
  measureGridCase,
  summarizeGrid,
  tierOf,
} from './gridRecord';
import type { SolveOutcome } from '../types';

const revision = { role: 'candidate', commit: null, branch: null, dirty: null, collectedAt: null } as const;
const conditions = { process: 'test', node: null, cache: 'cold', note: 'test' };

/** A proof reduced to what the detour test reads. */
const outcomeOf = (applications: object[], points: Record<string, unknown> = {}): SolveOutcome =>
  ({ ok: true, diagnostics: { kind: 'semantic-proof', proof: { applications, points } } }) as unknown as SolveOutcome;
const app = (id: string, rule: string, extra: object = {}) => ({ id, rule, premises: [], outputs: [], introduces: [], ...extra });

describe('grid detours', () => {
  it('finds the five detours of the published proof', () => {
    const converse = app('c', 'metric.pythagoras-converse', { outputs: [{ kind: 'orthogonal-directions' }] });
    const user = app('u', 'perpendicular.plane-direction', { premises: [{ app: 'c', output: 0, fact: 'f' }] });
    const outside = app('x', 'construction.translation', { introduces: ['aux:t'] });
    const inside = app('y', 'construction.midpoint', { introduces: ['aux:m'] });
    expect(detourCodes(outcomeOf([app('a', 'angle.cosine'), app('b', 'area.heron'), app('d', 'metric.translation-length')]), null)).toEqual(
      ['law-of-cosines', 'heron', 'median-formula'],
    );
    expect(detourCodes(outcomeOf([converse]), null)).toEqual([]);
    expect(detourCodes(outcomeOf([converse, user]), null)).toEqual(['converse-pythagoras']);
    // The half-space x <= 1: a point at x = 2 is outside the hull, a point at x = 0 inside.
    const hull = [{ point: [1, 0, 0] as [number, number, number], normal: [1, 0, 0] as [number, number, number] }];
    const points = { 'aux:t': v3int(2, 0, 0), 'aux:m': v3int(0, 0, 0) };
    expect(detourCodes(outcomeOf([outside, inside], points), hull)).toEqual(['exterior-point']);
    expect(detourCodes(outcomeOf([inside], points), hull)).toEqual([]);
    expect(detourCodes(null, hull)).toEqual([]);
  });

  it('calls a detour unnatural only where the class names a structural argument', () => {
    expect(isUnnatural(['law-of-cosines'], 'foot', 'right')).toBe(true);
    expect(isUnnatural(['law-of-cosines'], 'common-foot', 'general')).toBe(false);
    expect(isUnnatural(['law-of-cosines'], 'other', 'right')).toBe(false);
    expect(isUnnatural(['exterior-point'], 'parallel-intersection', 'isosceles')).toBe(false);
    expect(isUnnatural(['exterior-point'], 'foot', 'right')).toBe(true);
    expect(isUnnatural(['converse-pythagoras'], 'perp-plane', null, { edgeLengthsOnly: true })).toBe(false);
    expect(isUnnatural(['heron', 'median-formula'], 'right', 'right')).toBe(true);
    expect(isUnnatural([], 'foot', 'right')).toBe(false);
  });

  it('reads the tier from the winning plan id', () => {
    expect(tierOf('technique.angle.planes.foot#S')).toBe('technique');
    expect(tierOf('goal.skew-common-perpendicular')).toBe('fallback');
    expect(tierOf('volume')).toBe('volume');
    expect(tierOf('dihedral.foot-perpendicular')).toBe('legacy-recipe');
    expect(tierOf(null)).toBeNull();
  });
});

describe('grid measurement', () => {
  const def = GRID_FIGURES.find((d) => d.id === 'pyramid-3')!;
  const { cases } = enumerateGrid(def, 'a6-h4', { constructed: false, kinds: ['lines-position', 'triangle-area'] });
  const measured = cases.slice(0, 4).map((c) => measureGridCase(c));
  const doc: ComparisonExport = assembleGridExport(revision, gridPolicy('core', ['pyramid-3'], null), conditions, measured);

  it('solves the synthetic method alone, without placeholders for the other three', () => {
    const task = gridTask(def, 'a6-h4', cases[0].question, gridCaseId(def, 'a6-h4', cases[0].question));
    const snapshot = collectCorpus([task], undefined, ['synthetic']);
    expect(snapshot.records.map((r) => [r.method, r.status])).toEqual([['synthetic', 'ok']]);
    expect(doc.records).toHaveLength(measured.length);
    expect(() => validateComparisonExport(doc)).not.toThrow();
  });

  it('records the class, the estimate and the verdict of every case, deterministically', () => {
    for (const [at, m] of measured.entries()) {
      const [record] = m.records;
      expect(m.exportInput).toMatchObject({
        source: 'grid',
        group: 'pyramid-3',
        variant: 'a6-h4',
        structure: cases[at].cls,
        orbitSize: cases[at].orbitSize,
      });
      expect(record.verdict).toBe('exact-success');
      expect(record.grid).toMatchObject({ estimate: cases[at].estimate, closing: cases[at].closing });
    }
    const again = cases.slice(0, 4).map((c) => measureGridCase(c));
    const strip = (items: typeof measured) => JSON.stringify(items.map((m) => m.records));
    expect(strip(again)).toBe(strip(measured));
  });

  it('summarizes cells and the headline, and gates a run against itself', () => {
    const cells = summarizeGrid(doc);
    expect([...cells.values()].reduce((sum, c) => sum + c.n, 0)).toBe(measured.length);
    expect(formatHeadline(headline(cells))).toContain('total');
    const gate = gridGate(doc, doc);
    expect(gate.failures).toEqual([]);
    expect(compareExports(doc, doc).counts.unchanged).toBe(measured.length);
  });

  it('fails the gate on a new refusal and on a wrong answer', () => {
    const worse = (patch: object): ComparisonExport => ({
      ...doc,
      records: doc.records.map((r, at) => (at === 0 ? { ...r, ...patch } : r)),
    });
    const refused = worse({
      outcome: 'refused',
      verdict: 'unsupported',
      failure: { stage: 'unclassified', diagnosis: 'unknown', code: 'x', detail: null },
    });
    expect(gridGate(doc, refused).ok).toBe(false);
    expect(gridGate(doc, refused).failures.join('\n')).toContain('refusals');
    expect(gridGate(doc, worse({ verdict: 'wrong-answer' })).failures.join('\n')).toContain('wrong');
    expect(gridGate(doc, doc).ok).toBe(true);
  });
});
