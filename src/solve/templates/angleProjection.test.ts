import { planeReference } from '../claim/planes';
import { requirePlaneTriple } from '../claim/planes';
import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { parseExact } from '../../math/parse';
import { application, candidate, ref } from '../claim/core.testSupport';
import { freezeSnapshot } from '../claim/identity';
import { replay } from '../claim/replay';
import { holds } from '../claim/truth';
import type { Application, Claim, NamingContext, PointRecord, RuleBinding, RuleSpec } from '../claim/types';
import { ANGLE_PROJECTION_RULES } from '../rules/angleProjection';
import { LIBRARY, loadLibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { solve } from '../solvers';
import { templateScene } from '../../test/scenes';
import { consumedSlots, createMathTemplate } from './math';
import { angleProjectionProfile, createAngleProjectionTemplate } from './angleProjection';

const n = parseExact;
function fixture(binding: RuleBinding, premises: readonly Claim[]) {
  const fixed = (x: string, y: string, z: string): PointRecord => ({
    origin: 'given',
    name: '',
    definition: { kind: 'fixed', position: { x: n(x), y: n(y), z: n(z) } },
  });
  const snapshot = freezeSnapshot({
    points: {
      A: fixed('0', '0', '0'),
      B: fixed('3', '0', '0'),
      C: fixed('0', '4', '0'),
      P: fixed('3', '0', '4'),
      Q: fixed('3', '2', '0'),
      Z: fixed('3', '2', '4'),
      N: fixed('0', '0', '4'),
    },
    planes: { base: { triple: ['A', 'B', 'C'] }, section: { triple: ['A', 'B', 'P'] } },
    reservedNames: [],
    sources: Object.fromEntries(
      premises.map((claim, i) => [String(i), { claim, origin: { kind: 'template' as const, clause: `fixture.${i}` } }]),
    ),
  });
  const source: RuleSpec = {
    id: 'source.admit',
    revision: 1,
    family: 'definition',
    chapter: 'foundations',
    cost: 0,
    print: 'inline',
    *propose() {},
    check(s, binding, inputs) {
      const claim = binding.kind === 'source.admit' ? s.sources[binding.source]?.claim : null;
      return s.id === snapshot.id && inputs.length === 0 && claim && holds(s, claim) ? { outputs: [claim], introduces: [] } : null;
    },
  };
  const rule = ANGLE_PROJECTION_RULES.find((rule) => rule.id === binding.kind)!;
  const apps: Application[] = premises.map((claim, i) => application(snapshot, { kind: 'source.admit', source: String(i) }, [], [claim]));
  const result = rule.check(snapshot, binding, premises);
  expect(result).not.toBeNull();
  apps.push(
    application(
      snapshot,
      binding,
      apps.map((app) => ref(app)),
      result!.outputs,
    ),
  );
  const graph = candidate(apps),
    checked = replay(
      snapshot,
      graph.candidate,
      graph.store,
      [source, rule],
      undefined,
      { validate: (s) => s.id === snapshot.id },
      { context: { chapter: 'perpendicularity', method: 'synthetic', allowBeyondSyllabus: false } },
    );
  if (!checked.ok) throw new Error(checked.error);
  const proof = checked.proof,
    app = proof.applications.find((app) => app.rule === binding.kind)!;
  const naming: NamingContext = {
    planeRef: (id) => planeReference(snapshot.planes[id]),
    forApplication: () => {
      throw new Error('Fixture does not render grouped applications');
    },
    names: Object.fromEntries(Object.keys(snapshot.points).map((id) => [id, id])),
    point: (id) => ({ id, name: id, position: proof.points[id] }),
    plane: (id) => requirePlaneTriple(snapshot, id).map((point) => ({ id: point, name: point, position: proof.points[point] })),
  };
  const context = { block: { id: 'fixture', applications: proof.applications, dependsOn: [] }, naming };
  return { snapshot, proof, app, context, render: createAngleProjectionTemplate(snapshot, proof, createMathTemplate(snapshot, proof)) };
}
const on = (point: string, line: readonly [string, string]): Claim => ({ kind: 'on-line', point, line });
const inPlane = (point: string, plane = 'base'): Claim => ({ kind: 'in-plane', point, plane });
const normal: Claim = { kind: 'line-perp-plane', line: ['B', 'P'], plane: 'base' };
const foot: Claim = { kind: 'foot-plane', point: 'P', plane: 'base', foot: 'B' };
const cases: { binding: RuleBinding; premises: Claim[] }[] = [
  {
    binding: { kind: 'perpendicular.planes', first: 'section', second: 'base', line: ['B', 'P'] },
    premises: [{ kind: 'line-in-plane', line: ['B', 'P'], plane: 'section' }, normal],
  },
  {
    binding: { kind: 'perpendicular.plane-section', first: 'section', second: 'base', edge: ['A', 'B'], line: ['B', 'P'], at: 'B' },
    premises: [
      { kind: 'planes-perpendicular', first: 'section', second: 'base' },
      { kind: 'line-in-plane', line: ['A', 'B'], plane: 'section' },
      { kind: 'line-in-plane', line: ['A', 'B'], plane: 'base' },
      { kind: 'line-in-plane', line: ['B', 'P'], plane: 'section' },
      { kind: 'orthogonal-directions', first: ['A', 'B'], second: ['B', 'P'] },
      on('B', ['A', 'B']),
      on('B', ['B', 'P']),
    ],
  },
  {
    binding: { kind: 'perpendicular.three', point: 'Z', projection: 'Q', foot: 'B', plane: 'base', line: ['A', 'B'] },
    premises: [
      { kind: 'foot-plane', point: 'Z', plane: 'base', foot: 'Q' },
      inPlane('Q'),
      { kind: 'line-in-plane', line: ['A', 'B'], plane: 'base' },
      { kind: 'foot-line', point: 'Q', line: ['A', 'B'], foot: 'B' },
    ],
  },
  {
    binding: { kind: 'angle.line-plane-projection', line: ['A', 'P'], plane: 'base', at: 'A', far: 'P', foot: 'B' },
    premises: [
      inPlane('A'),
      on('A', ['A', 'P']),
      on('P', ['A', 'P']),
      foot,
      { kind: 'angle', target: { kind: 'rays', at: 'A', first: 'P', second: 'B' }, value: { cosSquared: n('9/25'), cosSign: 1 } },
    ],
  },
  {
    binding: { kind: 'angle.line-plane-normal', line: ['A', 'P'], plane: 'base', normal: ['B', 'P'] },
    premises: [
      normal,
      { kind: 'angle', target: { kind: 'lines', first: ['A', 'P'], second: ['B', 'P'] }, value: { cosSquared: n('16/25'), cosSign: 1 } },
    ],
  },
  {
    binding: { kind: 'angle.line-plane-distance', line: ['A', 'P'], plane: 'base', at: 'A', far: 'P' },
    premises: [
      inPlane('A'),
      on('A', ['A', 'P']),
      on('P', ['A', 'P']),
      { kind: 'distance-sq', point: 'P', plane: 'base', value: n('16') },
      { kind: 'length-sq', segment: ['A', 'P'], value: n('25') },
    ],
  },
];
afterEach(() => setAppLocale('ru'));
describe('checked projection fragments', () => {
  it('renders only checked applications, records every semantic cue point, and fits its profile', () => {
    for (const locale of ['ru', 'en'] as const)
      for (const entry of cases) {
        setAppLocale(locale);
        const f = fixture(entry.binding, entry.premises),
          fragment = f.render(f.app, f.context)!;
        expect(fragment).not.toBeNull();
        expect(fragment.lines.length).toBeGreaterThan(0);
        expect(fragment.lines.length).toBeLessThanOrEqual(angleProjectionProfile(f.app, consumedSlots(f.proof))!);
        expect(fragment.notes.length).toBeGreaterThan(0);
        const cuePoints = [
          ...fragment.segments.flat(),
          ...(fragment.angles ?? []).flatMap((angle) => [angle.at, angle.first, angle.second]),
          ...fragment.planes.flatMap((plane) => requirePlaneTriple(f.snapshot, plane)),
        ];
        for (const point of cuePoints) expect(fragment.uses).toContain(point);
        expect(() => f.render({ ...f.app }, f.context)).toThrow(/outside its checked proof/);
      }
  });
  it('uses only the actual proved projection rays and never invents an acute normal-complement cue', () => {
    const projected = fixture(cases[3].binding, cases[3].premises),
      normal = fixture(cases[4].binding, cases[4].premises);
    expect(projected.render(projected.app, projected.context)!.angles).toEqual([{ at: 'A', first: 'P', second: 'B' }]);
    expect(normal.render(normal.app, normal.context)!.angles).toEqual([]);
    const lines = normal.render(normal.app, normal.context)!.lines;
    expect(lines.findIndex((line) => line.includes('\\beta=\\angle(AP,BP)'))).toBeLessThan(
      lines.findIndex((line) => line.includes('90^\\circ-\\beta')),
    );
    expect(normal.render(normal.app, normal.context)!.notes.join(' ')).not.toContain('неострый');
  });
  it('states zero and ninety degrees without a fictitious nondegenerate right triangle', () => {
    const zero = fixture({ kind: 'angle.line-plane-distance', line: ['A', 'B'], plane: 'base', at: 'A', far: 'B' }, [
      inPlane('A'),
      on('A', ['A', 'B']),
      on('B', ['A', 'B']),
      { kind: 'distance-sq', point: 'B', plane: 'base', value: n('0') },
      { kind: 'length-sq', segment: ['A', 'B'], value: n('9') },
    ]);
    const right = fixture({ kind: 'angle.line-plane-distance', line: ['A', 'N'], plane: 'base', at: 'A', far: 'N' }, [
      inPlane('A'),
      on('A', ['A', 'N']),
      on('N', ['A', 'N']),
      { kind: 'distance-sq', point: 'N', plane: 'base', value: n('16') },
      { kind: 'length-sq', segment: ['A', 'N'], value: n('16') },
    ]);
    for (const [f, degrees] of [
      [zero, 0],
      [right, 90],
    ] as const) {
      const fragment = f.render(f.app, f.context)!;
      expect(fragment.lines).toContain(`\\varphi=${degrees}^\\circ`);
      expect(fragment.lines).toHaveLength(3);
      expect(fragment.angles).toEqual([]);
      expect(fragment.notes.join(' ')).not.toMatch(/катет|гипотенуз/);
      expect(angleProjectionProfile(f.app, consumedSlots(f.proof))).toBe(3);
    }
  });
  it('returns null for unowned mathematical fragments', () => {
    const f = fixture(cases[0].binding, cases[0].premises),
      source = f.proof.applications.find((app) => app.rule === 'source.admit')!;
    expect(angleProjectionProfile(source, consumedSlots(f.proof))).toBeNull();
    expect(f.render(source, f.context)).toBeNull();
  });
  it('does not draw a zero in-plane segment when the two feet are the same named point', () => {
    const f = fixture({ kind: 'perpendicular.three', point: 'P', projection: 'B', foot: 'B', plane: 'base', line: ['A', 'B'] }, [
      foot,
      inPlane('B'),
      { kind: 'line-in-plane', line: ['A', 'B'], plane: 'base' },
      { kind: 'foot-line', point: 'B', line: ['A', 'B'], foot: 'B' },
    ]);
    const fragment = f.render(f.app, f.context)!;
    expect(fragment.lines.join(' ')).not.toContain('BB');
    expect(fragment.segments.every(([a, b]) => a !== b)).toBe(true);
    expect(fragment.notes.join(' ')).not.toContain('наклонной');
  });
  it('does not label zero or ninety-degree normal complements as acute', () => {
    for (const [carrier, cosSquared] of [
      [['A', 'B'], '0'],
      [['B', 'P'], '1'],
    ] as const) {
      const f = fixture({ kind: 'angle.line-plane-normal', line: carrier, plane: 'base', normal: ['B', 'P'] }, [
        normal,
        {
          kind: 'angle',
          target: { kind: 'lines', first: carrier, second: ['B', 'P'] },
          value: { cosSquared: n(cosSquared), cosSign: cosSquared === '0' ? 0 : 1 },
        },
      ]);
      const fragment = f.render(f.app, f.context)!;
      expect(fragment.notes.join(' ')).not.toContain('Угол острый');
      expect(fragment.lines.join(' ')).not.toContain('operatorname{tg}');
    }
  });
});

describe('a line-plane proof ends in the function the answer is written with', () => {
  const functionOf = (tex: string) => /\\operatorname\{(\w+)\}/.exec(tex)?.[1] ?? 'degrees';
  const tasks = LIBRARY.filter((task) => task.kind === 'angle-line-plane');
  it('covers a sweep of the book', () => expect(tasks.length).toBeGreaterThanOrEqual(8));
  it.each(tasks.map((task) => task.id))('closes %s in its answer function', (id) => {
    const task = tasks.find((candidate) => candidate.id === id)!;
    const loaded = loadLibraryTask(task);
    if (!loaded.ok) throw Error(loaded.error);
    const input = assembleSolveInput({
      ...loaded.loaded,
      taskKind: task.kind,
      statement: { mode: 'scene', nodes: loaded.loaded.statement, edited: false, generator: { kind: 'library', taskId: task.id } },
    });
    const result = solve(task.kind, { ...input, method: 'synthetic', scale: null });
    if (!result.ok) return;
    const closing = result.solution.steps
      .flatMap((step) => step.lines)
      .filter((line) => line.startsWith('\\varphi=') && !line.startsWith('\\varphi=\\angle'))
      .at(-1);
    if (!closing) return;
    expect(functionOf(closing), `${id}: ${closing} / ${result.solution.answerTex}`).toBe(functionOf(result.solution.answerTex!));
  });
  it('holds over boxes of every proportion for the diagonal against each face plane', () => {
    let checked = 0;
    for (const [a, b, c] of [
      ['3', '4', '12'],
      ['1', '1', '1'],
      ['2', '3', '5'],
      ['1', '2', '2'],
      ['5', '12', '3'],
      ['1/3', '1/3', '2'],
      ['√2', '1', '√3'],
    ])
      for (const plane of [
        ['A', 'B', 'C'],
        ['A', 'B', 'B1'],
        ['A', 'D', 'D1'],
      ]) {
        const input = assembleSolveInput({ scene: templateScene('box', { a, b, c }), slots: { line: ['A', 'C1'], plane } });
        const result = solve('angle-line-plane', { ...input, method: 'synthetic', scale: null });
        expect(result.ok, `${a}×${b}×${c} / ${plane.join('')}`).toBe(true);
        if (!result.ok) continue;
        const closing = result.solution.steps
          .flatMap((step) => step.lines)
          .filter((line) => line.startsWith('\\varphi=') && !line.startsWith('\\varphi=\\angle'))
          .at(-1);
        expect(closing, `${a}×${b}×${c} / ${plane.join('')}`).toBeDefined();
        expect(functionOf(closing!), `${a}×${b}×${c} / ${plane.join('')}: ${closing}`).toBe(functionOf(result.solution.answerTex!));
        checked += 1;
      }
    expect(checked).toBe(21);
  });
});
