import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { templateScene } from '../../test/scenes';
import { application, candidate, ref } from '../claim/core.testSupport';
import { factKey, freezeSnapshot, stableKey } from '../claim/identity';
import { planeReference, requirePlaneTriple } from '../claim/planes';
import { buildRenderPlan } from '../claim/render';
import { replay } from '../claim/replay';
import { holds } from '../claim/truth';
import type { Claim, NamingContext, ProofContext, ProofSnapshot, RuleBinding, RuleSpec, SourceAuthority } from '../claim/types';
import { parseExact } from '../../math/parse';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { POSITION_RULES } from '../rules/positions';
import { createMathNames, createMathTemplate } from './math';
import { createPositionTemplate, positionNoteProfile, positionProfile } from './positions';

afterEach(() => setAppLocale('ru'));
const context: ProofContext = { chapter: 'polyhedra', method: 'synthetic', allowBeyondSyllabus: false };

/** Isolated typed-premise render fixtures, not a production adapter or source catalog. */
function cases(): readonly [RuleBinding, readonly Claim[]][] {
  return [
    [{ kind: 'position.native-outside', point: 'A1', plane: 'base', face: ['A', 'B', 'C', 'D'] }, []],
    [
      { kind: 'position.division-outside', point: 'P', a: 'A', b: 'A1', plane: 'base' },
      [
        { kind: 'division', point: 'P', a: 'A', b: 'A1', t: parseExact('1/2') },
        { kind: 'in-plane', point: 'A', plane: 'base' },
        { kind: 'not-in-plane', point: 'A1', plane: 'base' },
      ],
    ],
    [
      { kind: 'position.parallel-lines', first: ['A', 'B'], second: ['C', 'D'], witness: { kind: 'noncollinear', point: 'A' } },
      [
        { kind: 'parallel-directions', first: ['A', 'B'], second: ['C', 'D'] },
        { kind: 'on-line', point: 'A', line: ['A', 'B'] },
        { kind: 'noncollinear', triangle: ['A', 'C', 'D'] },
      ],
    ],
    [
      {
        kind: 'position.parallel-lines',
        first: ['A1', 'B1'],
        second: ['A', 'B'],
        witness: { kind: 'outside-plane', point: 'A1', plane: 'base' },
      },
      [
        { kind: 'parallel-directions', first: ['A1', 'B1'], second: ['A', 'B'] },
        { kind: 'on-line', point: 'A1', line: ['A1', 'B1'] },
        { kind: 'line-in-plane', line: ['A', 'B'], plane: 'base' },
        { kind: 'not-in-plane', point: 'A1', plane: 'base' },
      ],
    ],
    [
      { kind: 'position.parallel-line-plane', line: ['A1', 'B1'], plane: 'base', witness: 'A1' },
      [
        { kind: 'direction-in-plane', line: ['A1', 'B1'], plane: 'base' },
        { kind: 'on-line', point: 'A1', line: ['A1', 'B1'] },
        { kind: 'not-in-plane', point: 'A1', plane: 'base' },
      ],
    ],
    [
      {
        kind: 'position.plane-directions',
        first: 'base',
        second: 'top',
        directions: [
          ['A', 'B'],
          ['A', 'D'],
        ],
      },
      [
        { kind: 'direction-in-plane', line: ['A', 'B'], plane: 'base' },
        { kind: 'direction-in-plane', line: ['A', 'B'], plane: 'top' },
        { kind: 'direction-in-plane', line: ['A', 'D'], plane: 'base' },
        { kind: 'direction-in-plane', line: ['A', 'D'], plane: 'top' },
        { kind: 'not-parallel-directions', first: ['A', 'B'], second: ['A', 'D'] },
      ],
    ],
    [
      { kind: 'position.parallel-planes', first: 'top', second: 'base', witness: 'A1' },
      [
        { kind: 'parallel-plane-directions', first: 'top', second: 'base' },
        { kind: 'in-plane', point: 'A1', plane: 'top' },
        { kind: 'not-in-plane', point: 'A1', plane: 'base' },
      ],
    ],
    [
      { kind: 'position.intersection', first: ['A', 'C'], second: ['B', 'D'], point: 'O' },
      [
        { kind: 'on-line', point: 'O', line: ['A', 'C'] },
        { kind: 'on-line', point: 'O', line: ['B', 'D'] },
        { kind: 'not-parallel-directions', first: ['A', 'C'], second: ['B', 'D'] },
      ],
    ],
    [
      { kind: 'position.coincident', first: ['A', 'B'], second: ['A', 'M'] },
      [
        { kind: 'on-line', point: 'A', line: ['A', 'M'] },
        { kind: 'on-line', point: 'B', line: ['A', 'M'] },
      ],
    ],
    [
      { kind: 'position.skew', first: ['A', 'A1'], second: ['B', 'C'], plane: 'base', intersection: 'A', outside: 'A1' },
      [
        { kind: 'line-in-plane', line: ['B', 'C'], plane: 'base' },
        { kind: 'on-line', point: 'A', line: ['A', 'A1'] },
        { kind: 'in-plane', point: 'A', plane: 'base' },
        { kind: 'on-line', point: 'A1', line: ['A', 'A1'] },
        { kind: 'not-in-plane', point: 'A1', plane: 'base' },
        { kind: 'noncollinear', triangle: ['A', 'B', 'C'] },
      ],
    ],
  ];
}
function fixture(binding: RuleBinding, premises: readonly Claim[], divisionShare = '1/2') {
  const scene = templateScene('cube', { a: '2' });
  scene.points.push(
    ...([
      { id: 'P', name: 'Teacher P', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'A1', t: divisionShare } },
      { id: 'M', name: 'Teacher M', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'B' } },
      { id: 'O', name: 'Teacher O', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'C' } },
    ] as const),
  );
  const native = createFigureSnapshot(
    scene,
    ['P', 'M', 'O'],
    { base: { triple: ['A', 'B', 'C'] }, top: { triple: ['A1', 'B1', 'C1'] } },
    {},
  )!;
  const { id: _, ...data } = native;
  const snapshot: ProofSnapshot =
    binding.kind === 'position.native-outside'
      ? native
      : freezeSnapshot({
          ...data,
          admission: undefined,
          sources: Object.fromEntries(
            premises.map((claim, i) => [String(i), { claim, origin: { kind: 'template' as const, clause: 'isolated-typed-hypothesis' } }]),
          ),
        });
  const authority: SourceAuthority =
    binding.kind === 'position.native-outside' ? FIGURE_AUTHORITY : { validate: (actual) => actual === snapshot };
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
  const sources = premises.map((claim, i) => application(snapshot, { kind: 'source.admit', source: String(i) }, [], [claim]));
  const rule = POSITION_RULES.find((rule) => rule.id === binding.kind)!;
  const result = rule.check(snapshot, binding, premises);
  if (!result) throw Error(`Invalid fixture ${binding.kind}`);
  const app = application(
    snapshot,
    binding,
    sources.map((a) => ref(a)),
    result.outputs,
  );
  const graph = candidate([...sources, app]),
    rules = [sourceRule, ...POSITION_RULES];
  const checked = replay(snapshot, graph.candidate, graph.store, rules, undefined, authority, { context });
  if (!checked.ok) throw Error(checked.error);
  const proof = checked.proof,
    checkedApp = proof.applications.find((a) => a.id === app.id)!;
  const naming: NamingContext = {
    names: Object.fromEntries(Object.entries(snapshot.points).map(([id, p]) => [id, p.name ?? id])),
    point: (id) => ({ id, name: snapshot.points[id].name ?? id, position: proof.points[id] }),
    plane: (id) => requirePlaneTriple(snapshot, id).map((p) => ({ id: p, name: snapshot.points[p].name ?? p, position: proof.points[p] })),
    planeRef: (id) => planeReference(snapshot.planes[id]),
    forApplication: () => {
      throw Error('No grouped fixture');
    },
  };
  const block = buildRenderPlan(snapshot, proof, rules).blocks.find((block) => block.applications.includes(checkedApp))!;
  return { snapshot, proof, app: checkedApp, block, naming, sources };
}

describe('paired localized position fragments from checked leaf applications', () => {
  it('renders all nine theorems and both strict parallel witnesses within physical and note budgets', () => {
    for (const [binding, premises] of cases()) {
      const f = fixture(binding, premises),
        before = stableKey([f.snapshot, f.proof]);
      const renderer = createPositionTemplate(f.snapshot, f.proof, createMathTemplate(f.snapshot, f.proof));
      let russian: ReturnType<typeof renderer> | undefined;
      for (const locale of ['ru', 'en'] as const) {
        setAppLocale(locale);
        const used: string[] = [],
          fragment = renderer(f.app, { block: f.block, naming: f.naming, onUse: (id) => used.push(id) })!;
        expect(fragment.title).toBeTruthy();
        expect(fragment.notes.join(' ').length).toBeLessThanOrEqual(340);
        expect(fragment.notes.join(' ').length).toBeLessThanOrEqual(positionNoteProfile(f.app)!);
        expect(fragment.lines.flatMap((line) => line.split('\\\\')).length).toBeLessThanOrEqual(9);
        expect(fragment.lines.length).toBeLessThanOrEqual(positionProfile(f.app, new Map())!);
        expect(fragment.lines.every((line) => !line.includes('+'))).toBe(true);
        expect(fragment.segments.length + fragment.planes.length).toBeGreaterThan(0);
        expect(fragment.uses).toEqual(expect.arrayContaining(used));
        expect(new Set(used)).toEqual(new Set(fragment.uses));
        if (locale === 'en') {
          expect(fragment.title + fragment.notes.join(' ')).not.toMatch(/[А-Яа-яЁё]/);
          expect(fragment.lines).toEqual(russian!.lines);
          expect(fragment.uses).toEqual(russian!.uses);
          expect(fragment.notes).not.toEqual(russian!.notes);
        } else russian = fragment;
        if (binding.kind === 'position.division-outside') expect(fragment.notes.join(' ')).not.toMatch(/0 <|между|between/);
        if (binding.kind === 'position.plane-directions')
          expect(fragment.notes.join(' ')).toMatch(locale === 'en' ? /or coincident/ : /или совпадают/);
        if (binding.kind === 'position.intersection') expect(fragment.lines.join(' ')).toContain('Teacher');
        // Two such steps of one solution differ by the vertex outside the plane, and the title says which.
        if (binding.kind === 'position.native-outside') expect(fragment.title).toMatch(/: A₁$/);
      }
      expect(() => renderer({ ...f.app }, { block: f.block, naming: f.naming })).toThrow('outside its checked proof');
      if (f.sources.length) {
        expect(renderer(f.sources[0], { block: f.block, naming: f.naming })).toBeNull();
        expect(positionProfile(f.sources[0], new Map())).toBeNull();
        expect(positionNoteProfile(f.sources[0])).toBeNull();
      }
      expect(stableKey([f.snapshot, f.proof])).toBe(before);
      expect(f.app.outputs.map(factKey)).toHaveLength(1);
    }
  });
});

it('renders the nonzero share from the in-plane endpoint even when the retained source share is zero', () => {
  for (const share of ['0', '1/3', '-2']) {
    const binding: RuleBinding = { kind: 'position.division-outside', point: 'P', a: 'A1', b: 'A', plane: 'top' };
    const premises: Claim[] = [
      { kind: 'division', point: 'P', a: 'A', b: 'A1', t: parseExact(share) },
      { kind: 'in-plane', point: 'A1', plane: 'top' },
      { kind: 'not-in-plane', point: 'A', plane: 'top' },
    ];
    const f = fixture(binding, premises, share),
      names = createMathNames(f.naming),
      math = createMathTemplate(f.snapshot, f.proof);
    expect(math.premises(f.app)[0]).toEqual(premises[0]);
    expect(f.app.premises[0]).toEqual(ref(f.sources[0]));
    const renderer = createPositionTemplate(f.snapshot, f.proof, math);
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const fragment = renderer(f.app, { block: f.block, naming: f.naming })!;
      expect(fragment.lines[0]).toBe(`\\dfrac{\\overline{${names.line(['A1', 'P'])}}}{\\overline{${names.line(['A1', 'A'])}}}\\ne 0`);
      expect(fragment.lines).toHaveLength(4);
      expect(fragment.notes.join(' ').length).toBeLessThanOrEqual(positionNoteProfile(f.app)!);
      if (locale === 'en') expect(fragment.title + fragment.notes.join(' ')).not.toMatch(/[А-Яа-яЁё]/);
    }
  }
});

it('renders retained equality or signed scale with both strict parallel witness schemas in RU and EN', () => {
  for (const [binding, original] of cases().filter(([binding]) => binding.kind === 'position.parallel-lines')) {
    if (binding.kind !== 'position.parallel-lines') throw Error('Expected strict parallel fixture');
    const second = binding.witness.kind === 'noncollinear' ? (['D', 'C'] as const) : (['A', 'B'] as const);
    for (const relation of [
      { kind: 'equal-directed-segments', first: binding.first, second },
      { kind: 'directed-scale', first: [...binding.first].reverse(), second, scale: parseExact('-1') },
    ] as Claim[]) {
      const f = fixture(binding, [relation, ...original.slice(1)]),
        render = createPositionTemplate(f.snapshot, f.proof, createMathTemplate(f.snapshot, f.proof));
      expect(f.app.premises).toEqual(f.sources.map((source) => ref(source)));
      let rows: readonly string[] | undefined;
      for (const locale of ['ru', 'en'] as const) {
        setAppLocale(locale);
        const fragment = render(f.app, { block: f.block, naming: f.naming })!;
        // School form: no vector; the sign of a scale is the opposite direction of the two segments.
        expect(fragment.lines[0]).not.toContain('\\overrightarrow');
        expect(fragment.lines[0]).toContain('=');
        expect(fragment.lines[0]).toContain(relation.kind === 'directed-scale' ? '\\uparrow\\downarrow' : '\\parallel');
        expect(fragment.lines.join(' ')).toContain('\\notin');
        expect(fragment.uses).toContain(binding.witness.point);
        if (binding.witness.kind === 'outside-plane') expect(fragment.planes).toEqual(['base']);
        expect(fragment.lines.flatMap((line) => line.split('\\\\')).length).toBeLessThanOrEqual(positionProfile(f.app, new Map())!);
        expect(fragment.notes.join(' ').length).toBeLessThanOrEqual(positionNoteProfile(f.app)!);
        if (locale === 'en') {
          expect([fragment.title, ...fragment.notes].join(' ')).not.toMatch(/[А-Яа-яЁё]/);
          expect(fragment.lines).toEqual(rows);
        } else rows = fragment.lines;
      }
    }
  }
});
