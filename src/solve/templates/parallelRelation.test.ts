import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { application, candidate, fixed, ref } from '../claim/core.testSupport';
import { freezeSnapshot } from '../claim/identity';
import { buildRenderPlan } from '../claim/render';
import { replay } from '../claim/replay';
import { holds } from '../claim/truth';
import type { Claim, LineRef, NamingContext, RuleBinding, RuleSpec } from '../claim/types';
import { parallelPerpendicularTransfer } from '../rules/parallelTransport';
import { orthogonal } from '../rules/pilotIncidence';
import { createMathTemplate } from './math';
import { directedEqualityTex, parallelRelationTex } from './parallelRelation';

afterEach(() => setAppLocale('ru'));

const names = { line: ([a, b]: LineRef) => `${a}${b}`, tex: (point: string) => point };

describe('the words of a parallel relation between two segments', () => {
  it('writes parallel segments of different lines as parallel', () => {
    expect(parallelRelationTex(['A', 'B'], ['C', 'D'], names)).toBe('AB\\parallel CD');
    expect(directedEqualityTex(['A', 'B'], ['C', 'D'], names, null)).toBe('AB\\parallel CD,\\quad AB=CD');
    expect(directedEqualityTex(['A', 'B'], ['C', 'D'], names, '2', true)).toBe('AB\\uparrow\\downarrow CD,\\quad AB=2\\,CD');
  });

  it('says that the free point lies on the line for segments with a common point, never that a line is parallel to itself', () => {
    expect(parallelRelationTex(['S', 'P'], ['S', 'B'], names)).toBe('P\\in (SB)');
    expect(parallelRelationTex(['K', 'S'], ['C', 'S'], names)).toBe('K\\in (CS)');
    expect(directedEqualityTex(['S', 'P'], ['S', 'B'], names, '\\dfrac{1}{3}')).toBe('P\\in (SB),\\quad SP=\\dfrac{1}{3}\\,SB');
    expect(directedEqualityTex(['P', 'B'], ['S', 'B'], names, null)).toBe('P\\in (SB),\\quad PB=SB');
  });

  it('writes nothing for the same segment, in either direction', () => {
    expect(parallelRelationTex(['B', 'K'], ['B', 'K'], names)).toBeNull();
    expect(parallelRelationTex(['B', 'K'], ['K', 'B'], names)).toBeNull();
    expect(directedEqualityTex(['A', 'B'], ['A', 'B'], names, null)).toBeNull();
  });

  it('never prints a parallel sign between segments that share a point, for any pair of the four points', () => {
    const points = ['A', 'B', 'C', 'D'];
    const segments = points.flatMap((a) => points.filter((b) => b !== a).map((b): LineRef => [a, b]));
    for (const first of segments)
      for (const second of segments) {
        const shared = first.some((point) => second.includes(point));
        for (const row of [parallelRelationTex(first, second, names), directedEqualityTex(first, second, names, '2')])
          if (row !== null) expect(row.includes('\\parallel'), `${first} ${second}: ${row}`).toBe(!shared);
      }
  });
});

/** An isolated transfer of a right angle along a parallel direction: the second segment is on the first one's line. */
function transfer(second: LineRef, tampered?: LineRef) {
  const first: LineRef = ['A', 'B'],
    normal: LineRef = ['C', 'D'];
  const binding: Extract<RuleBinding, { kind: 'parallel.perpendicular-transfer' }> = {
    kind: 'parallel.perpendicular-transfer',
    first,
    second,
    normal,
  };
  const claims: Claim[] = [{ kind: 'parallel-directions', first, second }, orthogonal(first, normal)];
  const snapshot = freezeSnapshot({
    points: Object.fromEntries(
      Object.entries({ A: fixed(0, 0, 0), B: fixed(1, 0, 0), C: fixed(0, 0, 0), D: fixed(0, 1, 0), E: fixed(2, 0, 0) }).map(
        ([id, point]) => [id, { ...point, name: id }],
      ),
    ),
    planes: {},
    reservedNames: [],
    sources: Object.fromEntries(
      claims.map((claim, i) => [String(i), { claim, origin: { kind: 'template' as const, clause: 'isolated-parallel-transfer' } }]),
    ),
  });
  const sourceRule: RuleSpec = {
    id: 'source.admit',
    revision: 1,
    family: 'definition',
    chapter: 'foundations',
    cost: 0,
    print: 'inline',
    *propose() {},
    check(actual, b, inputs) {
      if (actual !== snapshot || b.kind !== 'source.admit' || inputs.length) return null;
      const source = actual.sources[b.source];
      return source && holds(actual, source.claim) ? { outputs: [source.claim], introduces: [] } : null;
    },
  };
  const parents = claims.map((claim, i) => application(snapshot, { kind: 'source.admit', source: String(i) }, [], [claim]));
  const result = parallelPerpendicularTransfer.check(snapshot, binding, claims);
  if (!result) throw Error('Invalid transfer fixture');
  const root = application(
    snapshot,
    binding,
    parents.map((app) => ref(app)),
    result.outputs,
  );
  const graph = candidate([...parents, root]);
  const rules = [sourceRule, parallelPerpendicularTransfer];
  const checked = replay(
    snapshot,
    graph.candidate,
    graph.store,
    rules,
    undefined,
    { validate: (actual) => actual === snapshot },
    {
      context: { chapter: 'perpendicularity', method: 'synthetic', allowBeyondSyllabus: false },
    },
  );
  if (!checked.ok) throw Error(checked.error);
  const app = checked.proof.applications.find((entry) => entry.id === root.id)!;
  const naming: NamingContext = {
    names: Object.fromEntries(Object.entries(snapshot.points).map(([id, point]) => [id, point.name!])),
    point: (id) => ({ id, name: snapshot.points[id].name!, position: checked.proof.points[id] }),
    plane: () => {
      throw Error('No plane in the transfer fixture');
    },
    planeRef: () => {
      throw Error('No plane in the transfer fixture');
    },
    forApplication: () => {
      throw Error('No grouped fixture');
    },
  };
  const block = buildRenderPlan(snapshot, checked.proof, rules).blocks.find((entry) => entry.applications.includes(app))!;
  if (!tampered) return createMathTemplate(snapshot, checked.proof).renderApplication(app, { block, naming })!;
  // A circular transfer (the second segment is the first) never passes the checker; the template still has to agree with itself.
  const same = { ...app, binding: { ...binding, second: tampered } };
  const proof = { ...checked.proof, applications: checked.proof.applications.map((entry) => (entry === app ? same : entry)) };
  return createMathTemplate(snapshot, proof).renderApplication(same, { block, naming })!;
}

describe('the note of a right angle carried along a direction on one line', () => {
  it.each(['ru', 'en'] as const)('speaks of the points it shows, or of the segments that coincide (%s)', (locale) => {
    setAppLocale(locale);
    const longer = transfer(['A', 'E']);
    expect(longer.lines).toContain('E\\in (AB)');
    expect(longer.notes.join(' ')).toContain(locale === 'ru' ? 'Указанные точки' : 'displayed points');
    const same = transfer(['A', 'E'], ['B', 'A']);
    expect(same.lines.some((row) => row.includes('\\in ('))).toBe(false);
    expect(same.lines.some((row) => row.includes('\\parallel'))).toBe(false);
    expect(same.notes.join(' ')).not.toContain(locale === 'ru' ? 'Указанные точки' : 'displayed points');
    expect(same.notes.join(' ')).toContain(locale === 'ru' ? 'совпадают' : 'coincide');
  });
});
