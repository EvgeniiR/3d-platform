import { afterEach, describe, expect, it } from 'vitest';
import katex from 'katex';
import { setAppLocale } from '../../i18n/locale';
import { parseExact as q } from '../../math/parse';
import { radMul } from '../../math/rad';
import { v3, vEq } from '../../math/vec3';
import { application, candidate, ref } from '../claim/core.testSupport';
import { freezeSnapshot } from '../claim/identity';
import { replay } from '../claim/replay';
import { buildRenderPlan } from '../claim/render';
import type { Claim, NamingContext, PointRecord, RuleSpec } from '../claim/types';
import { DISTANCE_READING_RULES, distanceToLine, projectionFootLine } from '../rules/distanceReadings';
import { orthogonal } from '../rules/pilotIncidence';
import { NOTE_BUDGET } from '../types';
import { createDistanceReadingsTemplate, distanceReadingsFormulaProfile } from './distanceReadings';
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
function fixture(mode: 'foot' | 'distance' | 'zero', t = '1/2', reverse = false) {
  const x = radMul(q('2'), q(t)),
    carrier = (reverse ? ['B', 'A'] : ['A', 'B']) as readonly [string, string];
  const fixed = (x: ReturnType<typeof q>, y: ReturnType<typeof q>): PointRecord => ({
    origin: 'given',
    definition: { kind: 'fixed', position: v3(x, y, q('0')) },
  });
  const points = { A: fixed(q('0'), q('0')), B: fixed(q('2'), q('0')), P: fixed(x, q(mode === 'zero' ? '0' : '3')), H: fixed(x, q('0')) };
  const premises: Claim[] =
    mode === 'zero'
      ? [{ kind: 'on-line', point: 'P', line: carrier }]
      : [
          { kind: 'on-line', point: 'H', line: carrier },
          orthogonal(['P', 'H'], carrier),
          ...(mode === 'distance' ? [{ kind: 'length-sq' as const, segment: ['P', 'H'] as const, value: q('9') }] : []),
        ];
  const snapshot = freezeSnapshot({
    points,
    planes: {},
    reservedNames: [],
    sources: Object.fromEntries(
      premises.map((claim, at) => [String(at), { claim, origin: { kind: 'template' as const, clause: 'test-stated-premise' } }]),
    ),
  });
  const apps = premises.map((claim, at) => application(snapshot, { kind: 'source.admit', source: String(at) }, [], [claim]));
  if (mode !== 'zero') {
    const binding = { kind: 'projection.foot-line', point: 'P', line: carrier, foot: 'H' } as const;
    const checked = projectionFootLine.check(snapshot, binding, premises.slice(0, 2));
    if (!checked) throw new Error('Invalid reused-foot fixture');
    apps.push(
      application(
        snapshot,
        binding,
        apps.slice(0, 2).map((app) => ref(app)),
        checked.outputs,
      ),
    );
  }
  if (mode !== 'foot') {
    const binding = { kind: 'distance.to-line', point: 'P', line: carrier, foot: mode === 'zero' ? 'P' : 'H' } as const;
    const refs = mode === 'zero' ? [ref(apps[0])] : [ref(apps.at(-1)!), ref(apps[2])];
    const inputs = refs.map((r) => apps.find((app) => app.id === r.app)!.outputs[r.output]);
    const checked = distanceToLine.check(snapshot, binding, inputs);
    if (!checked) throw new Error('Invalid distance fixture');
    apps.push(application(snapshot, binding, refs, checked.outputs));
  }
  const submitted = candidate(apps),
    rules = [source, ...DISTANCE_READING_RULES];
  const checked = replay(
    snapshot,
    submitted.candidate,
    submitted.store,
    rules,
    undefined,
    { validate: (s) => s.id === snapshot.id },
    { context: { chapter: 'perpendicularity', method: 'synthetic', allowBeyondSyllabus: false } },
  );
  if (!checked.ok) throw new Error(checked.error);
  const proof = checked.proof,
    app = proof.applications.find((a) => a.id === submitted.candidate.root.app)!;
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
  return { snapshot, proof, app, block, naming, render: createDistanceReadingsTemplate(snapshot, proof, math), math };
}
function render(f: ReturnType<typeof fixture>) {
  const fragment = f.render(f.app, { block: f.block, naming: f.naming })!;
  expect(fragment.lines.length).toBeLessThanOrEqual(distanceReadingsFormulaProfile(f.app, consumedSlots(f.proof))!);
  expect(fragment.lines.length).toBeLessThanOrEqual(9);
  expect(fragment.notes.join(' ').length).toBeLessThanOrEqual(NOTE_BUDGET);
  expect(fragment.segments.length).toBeGreaterThan(0);
  for (const line of fragment.lines) expect(() => katex.renderToString(line, { throwOnError: true })).not.toThrow();
  for (const [a, b] of fragment.segments) expect(vEq(f.proof.points[a], f.proof.points[b])).toBe(false);
  return fragment;
}
afterEach(() => setAppLocale('ru'));

describe('checked distance reading fragments', () => {
  it('states the proved foot and measured distance with explicit extension wording and cues', () => {
    for (const reverse of [false, true])
      for (const t of ['-1/2', '0', '1/3', '1', '3/2']) {
        const foot = render(fixture('foot', t, reverse));
        const carrier = reverse ? 'BA' : 'AB';
        expect(foot.lines).toEqual([`H\\in ${carrier}`, `PH\\perp ${carrier}`]);
        expect(foot.notes.join(' ')).toContain('основание перпендикуляра из P');
        const measured = render(fixture('distance', t, reverse));
        expect(measured.lines).toEqual([`d(P,${carrier})=PH=3`]);
        const external = t === '-1/2' || t === '3/2';
        for (const fragment of [foot, measured]) {
          expect(fragment.notes.join(' ').includes('на продолжении')).toBe(external);
          if (external) {
            const end = t === '-1/2' ? 'A' : 'B';
            expect(fragment.notes.join(' ')).toContain(`за точкой ${end}`);
            expect(fragment.segments.some((segment) => segment.includes(end) && segment.includes('H'))).toBe(true);
          }
          expect(fragment.segments.some((segment) => segment.includes('P') && segment.includes('H'))).toBe(true);
        }
      }
  });
  it('shows zero by incidence without drawing a coincident segment or perpendicular', () => {
    for (const t of ['-1/2', '0', '1/3', '1', '3/2']) {
      const fragment = render(fixture('zero', t));
      expect(fragment.lines).toEqual(['P\\in AB', 'd(P,AB)=0']);
      expect(fragment.lines.join(' ')).not.toContain('\\perp');
      expect(fragment.segments.some((segment) => segment.includes('H'))).toBe(false);
      expect(fragment.notes[0]).toContain('принадлежит прямой');
    }
  });
  it('honors semantic naming and checked archive boundaries without inventing a target', () => {
    const f = fixture('distance', '-1/2');
    const used: string[] = [];
    const renamed: NamingContext = {
      ...f.naming,
      point: (id) => ({ ...f.naming.point(id), name: id === 'H' ? 'K1' : id === 'P' ? 'Teacher' : id }),
    };
    const fragment = f.render(f.app, { block: f.block, naming: renamed, title: 'Chosen title', onUse: (id) => used.push(id) })!;
    expect(fragment.title).toBe('Chosen title');
    expect(fragment.lines[0]).toContain('K_{1}');
    expect(fragment.notes.join(' ')).toContain('K₁');
    expect(new Set(used)).toEqual(new Set(fragment.uses));
    expect(() => f.render({ ...f.app }, { block: f.block, naming: f.naming })).toThrow('outside its checked proof');
    expect(() => createDistanceReadingsTemplate(freezeSnapshot({ ...f.snapshot, reservedNames: ['Other'] }), f.proof, f.math)).toThrow(
      'checked snapshot',
    );
    const sourceApp = f.proof.applications.find((app) => app.rule === 'source.admit')!;
    expect(f.render(sourceApp, { block: f.block, naming: f.naming })).toBeNull();
    expect(distanceReadingsFormulaProfile(sourceApp, consumedSlots(f.proof))).toBeNull();
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      expect(render(f).lines[0]).toBe('d(P,AB)=PH=3');
    }
  });
});
