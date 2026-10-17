import { afterEach, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { parseExact } from '../../math/parse';
import { application, candidate, fixed, ref } from '../claim/core.testSupport';
import { factKey, freezeSnapshot, stableKey } from '../claim/identity';
import { buildRenderPlan } from '../claim/render';
import { replay } from '../claim/replay';
import { holds } from '../claim/truth';
import type { Claim, NamingContext, RuleBinding, RuleSpec } from '../claim/types';
import { CONCURRENCY_RULES, positionConcurrent } from '../rules/concurrency';
import { createConcurrencyTemplate, concurrencyNoteProfile, concurrencyProfile } from './concurrency';
import { createMathNames, createMathTemplate } from './math';

afterEach(() => setAppLocale('ru'));

/** Isolated retained typed premises test rendering; they are not public figure sources. */
function fixture(repeated: boolean, reversed: boolean) {
  const binding: Extract<RuleBinding, { kind: 'position.concurrent' }> = {
    kind: 'position.concurrent',
    point: 'T',
    segments: [['A', 'B'], ['C', 'D'], repeated ? ['A', 'B'] : ['E', 'F']],
  };
  const claims: Claim[] = binding.segments.map(([a, b]) => ({
    kind: 'division',
    point: 'T',
    a: reversed ? b : a,
    b: reversed ? a : b,
    t: parseExact(reversed ? '2/3' : '1/3'),
  }));
  claims.push({ kind: 'not-parallel-directions', first: binding.segments[1], second: binding.segments[0] });
  const snapshot = freezeSnapshot({
    points: Object.fromEntries(
      Object.entries({
        A: fixed(-1, 0, 0),
        B: fixed(2, 0, 0),
        C: fixed(0, -1, 0),
        D: fixed(0, 2, 0),
        E: fixed(0, 0, -1),
        F: fixed(0, 0, 2),
        T: fixed(0, 0, 0),
      }).map(([id, point]) => [id, { ...point, name: `Teacher ${id}` }]),
    ),
    planes: {},
    reservedNames: [],
    sources: Object.fromEntries(
      claims.map((claim, i) => [
        String(i),
        { claim, origin: { kind: 'template' as const, clause: 'isolated-typed-concurrency-hypothesis' } },
      ]),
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
  const result = positionConcurrent.check(snapshot, binding, claims);
  if (!result) throw Error('Invalid concurrency fragment fixture');
  const root = application(
      snapshot,
      binding,
      parents.map((app) => ref(app)),
      result.outputs,
    ),
    graph = candidate([...parents, root]),
    rules = [sourceRule, ...CONCURRENCY_RULES];
  const checked = replay(
    snapshot,
    graph.candidate,
    graph.store,
    rules,
    undefined,
    { validate: (actual) => actual === snapshot },
    { context: { chapter: 'polyhedra', method: 'synthetic', allowBeyondSyllabus: false } },
  );
  if (!checked.ok) throw Error(checked.error);
  const proof = checked.proof,
    app = proof.applications.find((app) => app.id === root.id)!;
  const naming: NamingContext = {
    names: Object.fromEntries(Object.entries(snapshot.points).map(([id, point]) => [id, point.name!])),
    point: (id) => ({ id, name: snapshot.points[id].name!, position: proof.points[id] }),
    plane: () => {
      throw Error('No plane in concurrency fixture');
    },
    planeRef: () => {
      throw Error('No plane in concurrency fixture');
    },
    forApplication: () => {
      throw Error('No grouped fixture');
    },
  };
  const block = buildRenderPlan(snapshot, proof, rules).blocks.find((block) => block.applications.includes(app))!;
  return { snapshot, proof, app, block, naming, parents, claims, binding };
}

it('renders actual RU/EN fragments with all three strict interior witnesses and unique intersection', () => {
  for (const repeated of [false, true])
    for (const reversed of [false, true]) {
      const f = fixture(repeated, reversed),
        before = stableKey([f.snapshot, f.proof]),
        math = createMathTemplate(f.snapshot, f.proof),
        render = createConcurrencyTemplate(f.snapshot, f.proof, math);
      expect(math.premises(f.app)).toEqual(f.claims);
      expect(f.app.premises).toEqual(f.parents.map((parent) => ref(parent)));
      let rows: readonly string[] | undefined;
      for (const locale of ['ru', 'en'] as const) {
        setAppLocale(locale);
        const used: string[] = [],
          fragment = render(f.app, { block: f.block, naming: f.naming, onUse: (id) => used.push(id) })!,
          names = createMathNames(f.naming);
        for (const [a, b] of f.binding.segments)
          expect(fragment.lines).toContain(`0<\\dfrac{\\overline{${names.line([a, 'T'])}}}{\\overline{${names.line([a, b])}}}<1`);
        expect(fragment.lines.join(' ')).toContain('\\nparallel');
        expect(fragment.lines.join(' ')).toContain('\\cap');
        expect(fragment.lines.at(-1)).toContain('\\in[');
        expect(fragment.lines.flatMap((row) => row.split('\\\\')).length).toBeLessThanOrEqual(concurrencyProfile(f.app, new Map())!);
        expect(fragment.lines.every((row) => !row.includes('+'))).toBe(true);
        expect(fragment.notes.join(' ').length).toBeLessThanOrEqual(concurrencyNoteProfile(f.app)!);
        expect(fragment.notes.join(' ').length).toBeLessThanOrEqual(340);
        expect(new Set(fragment.uses)).toEqual(new Set(used));
        expect(fragment.uses).toEqual(expect.arrayContaining(['T', ...f.binding.segments.flat()]));
        const cues = new Set(fragment.segments.map((segment) => factKey({ kind: 'on-line', point: 'T', line: segment })));
        for (const segment of f.binding.segments) expect(cues.has(factKey({ kind: 'on-line', point: 'T', line: segment }))).toBe(true);
        if (locale === 'en') {
          expect(fragment.title + fragment.notes.join(' ')).not.toMatch(/[А-Яа-яЁё]/);
          expect(fragment.notes.join(' ')).toContain('unique');
          expect(fragment.lines).toEqual(rows);
        } else rows = fragment.lines;
      }
      expect(stableKey([f.snapshot, f.proof])).toBe(before);
    }
});

it('rejects detached applications and leaves unowned fragment profiles unknown', () => {
  const f = fixture(false, false),
    render = createConcurrencyTemplate(f.snapshot, f.proof, createMathTemplate(f.snapshot, f.proof)),
    context = { block: f.block, naming: f.naming };
  expect(() => render({ ...f.app }, context)).toThrow('outside its checked proof');
  expect(render(f.parents[0], context)).toBeNull();
  expect(concurrencyProfile(f.parents[0], new Map())).toBeNull();
  expect(concurrencyNoteProfile(f.parents[0])).toBeNull();
});
