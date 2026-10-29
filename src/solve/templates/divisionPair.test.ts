import { afterEach, describe, expect, it } from 'vitest';
import katex from 'katex';
import { setAppLocale } from '../../i18n/locale';
import { parseExact as q } from '../../math/parse';
import { radSquare, radSub } from '../../math/rad';
import { v3, vEq } from '../../math/vec3';
import { application, candidate, ref } from '../claim/core.testSupport';
import { freezeSnapshot } from '../claim/identity';
import { replay } from '../claim/replay';
import { buildRenderPlan } from '../claim/render';
import type { Claim, NamingContext, PointRecord, RuleSpec } from '../claim/types';
import { metricDivisionPair } from '../rules/divisionPair';
import { NOTE_BUDGET } from '../types';
import { createDivisionPairTemplate, divisionPairFormulaProfile } from './divisionPair';
import { consumedSlots, createMathTemplate } from './math';

const source: RuleSpec = {
  id: 'source.admit',
  revision: 1,
  cost: 0,
  family: 'definition',
  chapter: 'foundations',
  print: 'inline',
  *propose() {},
  check(snapshot, binding, premises) {
    if (binding.kind !== 'source.admit' || premises.length || !snapshot.sources[binding.source]) return null;
    return { outputs: [snapshot.sources[binding.source].claim], introduces: [] };
  },
};
function fixture(t = '-1/2', u = '3/2', reverse = false, first = 'E', second = 'F', scale = '2') {
  const fixed = (x: ReturnType<typeof q>): PointRecord => ({
    origin: 'given',
    definition: { kind: 'fixed', position: v3(x, q('0'), q('0')) },
  });
  const points = {
    A: fixed(q('0')),
    B: fixed(q(scale)),
    E: { origin: 'given', definition: { kind: 'division', a: 'A', b: 'B', t: q(t) } } as PointRecord,
    F: { origin: 'given', definition: { kind: 'division', a: 'B', b: 'A', t: radSub(q('1'), q(u)) } } as PointRecord,
  };
  const located = (point: string): Claim =>
    point === 'A' || point === 'B'
      ? { kind: 'on-line', point, line: ['A', 'B'] }
      : point === 'E'
        ? { kind: 'division', point, a: 'A', b: 'B', t: q(t) }
        : { kind: 'division', point, a: 'B', b: 'A', t: radSub(q('1'), q(u)) };
  const premises: Claim[] = [located(first), located(second), { kind: 'length-sq', segment: ['A', 'B'], value: radSquare(q(scale)) }];
  const snapshot = freezeSnapshot({
    points,
    planes: {},
    reservedNames: [],
    sources: Object.fromEntries(
      premises.map((claim, at) => [String(at), { claim, origin: { kind: 'template' as const, clause: 'test-stated-premise' } }]),
    ),
  });
  const apps = premises.map((claim, at) => application(snapshot, { kind: 'source.admit', source: String(at) }, [], [claim]));
  const binding = { kind: 'metric.division-pair', first, second, a: reverse ? 'B' : 'A', b: reverse ? 'A' : 'B' } as const;
  const result = metricDivisionPair.check(snapshot, binding, premises);
  if (!result) throw new Error('Invalid division-pair fixture');
  const root = application(
    snapshot,
    binding,
    apps.map((app) => ref(app)),
    result.outputs,
  );
  apps.push(root);
  const submitted = candidate(apps),
    rules = [source, metricDivisionPair];
  const checked = replay(
    snapshot,
    submitted.candidate,
    submitted.store,
    rules,
    undefined,
    { validate: (s) => s.id === snapshot.id },
    { context: { chapter: 'planimetry', method: 'synthetic', allowBeyondSyllabus: false } },
  );
  if (!checked.ok) throw new Error(checked.error);
  const proof = checked.proof,
    app = proof.applications.find((a) => a.id === root.id)!;
  const block = buildRenderPlan(snapshot, proof, rules).blocks.find((b) => b.applications.some((a) => a.id === app.id))!;
  const naming: NamingContext = {
    planeRef: () => {
      throw new Error('Fixture does not render semantic planes');
    },
    forApplication: () => {
      throw new Error('Fixture does not render grouped applications');
    },
    names: Object.fromEntries(Object.keys(points).map((id) => [id, id])),
    point: (id) => ({ id, name: id, position: proof.points[id] }),
    plane: () => {
      throw new Error('No invented plane');
    },
  };
  const math = createMathTemplate(snapshot, proof);
  return { snapshot, proof, app, block, naming, math, render: createDivisionPairTemplate(snapshot, proof, math) };
}
/** Check fraction group contents, including braced fractions within a substitution. */
function noStackedBars(tex: string) {
  for (const match of tex.matchAll(/\\d?frac/g)) {
    let at = match.index! + match[0].length;
    for (let argument = 0; argument < 2; argument++) {
      if (tex[at] !== '{') {
        at++;
        continue;
      }
      const start = ++at;
      let depth = 1;
      for (; at < tex.length && depth; at++) {
        if (tex[at] === '{') depth++;
        if (tex[at] === '}') depth--;
      }
      expect(tex.slice(start, at - 1), tex).not.toMatch(/\\d?frac/);
    }
  }
}
function render(f: ReturnType<typeof fixture>) {
  const fragment = f.render(f.app, { block: f.block, naming: f.naming })!;
  expect(fragment.lines).toHaveLength(5);
  expect(fragment.lines.length).toBeLessThanOrEqual(divisionPairFormulaProfile(f.app, consumedSlots(f.proof))!);
  expect(fragment.lines.length).toBeLessThanOrEqual(9);
  expect(fragment.notes.join(' ').length).toBeLessThanOrEqual(NOTE_BUDGET);
  expect(fragment.planes).toEqual([]);
  for (const line of fragment.lines) {
    noStackedBars(line);
    expect(() => katex.renderToString(line, { throwOnError: true })).not.toThrow();
  }
  for (const [a, b] of fragment.segments) expect(vEq(f.proof.points[a], f.proof.points[b])).toBe(false);
  expect(new Set(fragment.segments.map((segment) => [...segment].sort().join('\0'))).size).toBe(fragment.segments.length);
  return fragment;
}
afterEach(() => setAppLocale('ru'));

describe('checked division-pair fragments', () => {
  it('prints a signed-share identity, actual substitutions and a positive measured result', () => {
    const fragment = render(fixture());
    expect(fragment.lines[0]).toBe('\\dfrac{\\overline{AE}}{\\overline{AB}}=t=-\\dfrac{1}{2}');
    expect(fragment.lines[1]).toBe('\\dfrac{\\overline{AF}}{\\overline{AB}}=u=\\dfrac{3}{2}');
    expect(fragment.lines[2]).toBe('EF^{2}=(t-u)^{2}AB^{2}');
    expect(fragment.lines[3]).toContain('-\\dfrac{1}{2}-\\dfrac{3}{2}');
    expect(fragment.lines[3]).toContain('\\cdot 4');
    expect(fragment.lines[4]).toBe('EF=4');
    expect(fragment.notes[0]).toContain('|t−u|');
    expect(fragment.notes[0]).toContain('на продолжении');
    expect(fragment.segments).toContainEqual(['A', 'E']);
    expect(fragment.segments).toContainEqual(['B', 'F']);
  });
  it('normalizes reversed carriers and covers negative, zero, one and exterior shares without zero cues', () => {
    for (const t of ['-2', '0', '1/3', '1', '2'])
      for (const reverse of [false, true]) {
        const fragment = render(fixture(t, '3/2', reverse));
        expect(fragment.lines[2]).toBe(`EF^{2}=(t-u)^{2}${reverse ? 'BA' : 'AB'}^{2}`);
        if (t === '0' || t === '1') {
          const endpoint = t === '0' ? 'A' : 'B';
          expect(fragment.segments.some((segment) => segment.includes('E') && segment.includes(endpoint))).toBe(false);
        }
      }
    const forward = render(fixture()),
      reverse = render(fixture('-1/2', '3/2', true));
    expect(reverse.lines.at(-1)).toBe(forward.lines.at(-1));
    expect(reverse.lines[0]).toContain('=\\dfrac{3}{2}');
    expect(reverse.lines[1]).toContain('=-\\dfrac{1}{2}');
  });
  it('prints literal carrier endpoints as 0 or 1 with their actual defining incidence', () => {
    for (const reverse of [false, true]) {
      const fragment = render(fixture('-1/2', '3/2', reverse, 'A', 'F'));
      expect(fragment.lines[0]).toBe(reverse ? 't=1' : 't=0');
      expect(fragment.lines[0]).not.toContain('\\overline{AA}');
      expect(fragment.lines.at(-1)).toBe('AF=3');
    }
    // Repeating the stated carrier length is redundant but remains an acyclic proof.
    const whole = fixture('-1/2', '3/2', false, 'A', 'B');
    expect(whole.app.outputs.at(-1)).toMatchObject({ kind: 'length-sq', segment: ['A', 'B'] });
    expect(render(whole).lines.at(-1)).toBe('AB=2');
  });
  it('keeps fractional and radical substitutions within the row and note budgets', () => {
    for (const scale of ['1/3', 'sqrt(2)/3', '1+sqrt(2)']) {
      const fragment = render(fixture('-1/3', '4/3', false, 'E', 'F', scale));
      expect(fragment.lines[3]).toContain('\\cdot');
      expect(fragment.lines.at(-1)).not.toMatch(/=-/);
    }
  });
  it('uses checked archive identity and caller names in either interface language', () => {
    const f = fixture();
    const renamed: NamingContext = {
      ...f.naming,
      point: (id) => ({ ...f.naming.point(id), name: id === 'E' ? 'K1' : id }),
    };
    const used: string[] = [];
    const fragment = f.render(f.app, { block: f.block, naming: renamed, title: 'Chosen title', onUse: (id) => used.push(id) })!;
    expect(fragment.title).toBe('Chosen title');
    expect(fragment.lines.at(-1)).toBe('K_{1}F=4');
    expect(new Set(used)).toEqual(new Set(fragment.uses));
    expect(() => f.render({ ...f.app }, { block: f.block, naming: f.naming })).toThrow('outside its checked proof');
    expect(() => createDivisionPairTemplate(freezeSnapshot({ ...f.snapshot, reservedNames: ['Other'] }), f.proof, f.math)).toThrow(
      'checked snapshot',
    );
    const sourceApp = f.proof.applications.find((app) => app.rule === 'source.admit')!;
    expect(f.render(sourceApp, { block: f.block, naming: f.naming })).toBeNull();
    expect(divisionPairFormulaProfile(sourceApp, consumedSlots(f.proof))).toBeNull();
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      expect(render(f).lines.at(-1)).toBe('EF=4');
    }
  });
});
