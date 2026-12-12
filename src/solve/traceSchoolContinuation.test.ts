import { afterEach, describe, expect, it, vi } from 'vitest';
import katex from 'katex';
import { setAppLocale } from '../i18n/locale';
import { radDiv, radFromInt } from '../math/rad';
import { addPoint } from '../model/sceneObjects';
import { LIBRARY, loadLibraryTask, type LibraryTask } from '../tasks/library';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { templateScene } from '../test/scenes';
import { replay } from './claim/replay';
import { freezeSnapshot } from './claim/identity';
import * as traceContinuation from './traceSchoolContinuation';
import { noSearchDiagnostics } from './searchDiagnostics';
import { planeOfSlot } from './givenPlane';
import { SECTION_AUTHORITY } from './rules/sectionSources';
import { segmentMeetsPlane } from './segmentPlane';
import { solve } from './solvers';
import { traceOnPlane } from './traces';
import { prepareTraceContinuation, schoolSegmentPlaneContinuation, TRACE_MEASURE_RULES } from './traceSchoolContinuation';
import type { SolveInput } from './types';
const tetra = 'supplement1-tetrahedron-plane-dm-parallel-an',
  box = 'supplement1-box-plane-cm-b1d',
  chain = 'supplement1-tetrahedron-plane-l-ac-bk';
afterEach(() => setAppLocale('ru'));
function input(id: string, transform: (task: LibraryTask) => LibraryTask = (x) => x) {
  const task = transform(structuredClone(LIBRARY.find((t) => t.id === id)!)),
    loaded = loadLibraryTask(task);
  if (!loaded.ok) throw Error(loaded.error);
  return {
    task,
    input: {
      ...assembleSolveInput({ scene: loaded.loaded.scene, taskKind: task.kind, slots: loaded.loaded.slots }),
      method: 'traces' as const,
    },
  };
}
function retained(id: string, value: SolveInput) {
  const field = planeOfSlot(value, 'plane');
  if (typeof field === 'string') throw Error(field);
  const meeting = segmentMeetsPlane(value.slots.from[0].position, value.slots.to[0].position, field.plane);
  if (!meeting.ok) throw Error(meeting.cause);
  const face = (id === tetra ? ['A', 'B', 'C'] : ['B', 'B1', 'C1', 'C']).map((p) => value.allPoints!.find((q) => q.id === p)!);
  const trace = traceOnPlane(value, { kind: 'face', points: face }, undefined, [{ at: meeting.point, name: 'K' }]);
  if (!trace.ok) throw Error(trace.error);
  return { trace, meeting: { id: 'trace-K', name: 'K', position: meeting.point } };
}
describe('checked measurement after a retained trace', () => {
  it('uses the reflected trace and trapezoid in a nonrectangular parallelepiped', () => {
    const added = addPoint(templateScene('parallelepiped', { a: '7/2', b: '4', angle: '60', h: '5', foot: 'A' }), {
      name: 'M',
      role: 'aux',
      def: { kind: 'on-line', a: 'D', b: 'D1', t: '2/5' },
    });
    const taskKind = 'segment-plane-ratio';
    const value = assembleSolveInput({
      scene: added.scene,
      taskKind,
      slots: { plane: ['C', 'B1', 'A'], from: ['B'], to: [added.id] },
    });
    const result = solve(taskKind, { ...value, method: 'synthetic' });
    if (!result.ok || result.diagnostics?.kind !== 'semantic-proof')
      throw Error(`Expected a checked reflected trace: ${JSON.stringify(result.search)}`);
    // In the diagonal parallelogram the two parallel sides of the crossing trapezoid
    // have lengths one lateral edge and 1 + 2/5 of that edge.
    expect(result.solution.answerTex).toMatch(/= 5:7$/);
    expect(result.diagnostics.proof.applications.map(({ rule }) => rule)).toEqual(
      expect.arrayContaining(['definition.general-extrusion', 'section.diagonal-midpoints', 'section.triangle-scale']),
    );
    expect(result.solution.steps.map(({ title }) => title)).toContain('Подобие по параллельным основаниям трапеции');
    expect(result.diagnostics.derivation?.gaps).toEqual([]);
  });
  it('reads the ratio where a retained trace crosses another median of its carrier triangle', () => {
    for (const [a, reversed, method] of [
      ['5', false, 'synthetic'],
      ['7/2', true, 'traces'],
    ] as const) {
      let scene = templateScene('tetrahedron', { a });
      scene = addPoint(scene, { name: 'R', role: 'aux', def: { kind: 'midpoint', a: 'C', b: 'B' } }).scene;
      scene = addPoint(scene, { name: 'T', role: 'aux', def: { kind: 'midpoint', a: 'D', b: 'B' } }).scene;
      const taskKind = 'segment-plane-ratio';
      const input = assembleSolveInput({
        scene,
        taskKind,
        slots: {
          from: [reversed ? 'T' : 'C'],
          to: [reversed ? 'C' : 'T'],
          plane: reversed ? ['R', 'A', 'D'] : ['A', 'D', 'R'],
        },
      });
      const outcome = solve(taskKind, { ...input, method });
      if (!outcome.ok) throw Error(`Expected a checked median proof (${method}): ${JSON.stringify(outcome.search)}`);
      if (outcome.diagnostics?.kind !== 'semantic-proof')
        throw Error(`Expected a checked median proof (${method}): ${outcome.diagnostics?.kind}`);
      expect(outcome.solution.answerTex).toMatch(reversed ? /= 1:2$/ : /= 2:1$/);
      expect(outcome.diagnostics.proof.applications.some(({ rule }) => rule === 'centre.medians-cross')).toBe(true);
      expect(outcome.diagnostics.proof.applications.some(({ rule }) => rule === 'section.menelaus')).toBe(false);
      expect(outcome.diagnostics.derivation?.gaps).toEqual([]);
    }
  });
  it.each(['synthetic', 'traces'] as const)(
    'widens a median share over the whole diagonal of an auxiliary parallelogram in %s',
    (method) => {
      const { input: value } = input('supplement1-box-plane-a1dc1', (task) => ({
        ...task,
        template: { id: 'box', params: { a: '7/2', b: '6', c: '3' } },
        slots: { plane: ['C1', 'D', 'A1'], from: ['D1'], to: ['B'] },
      }));
      const result = solve('segment-plane-ratio', { ...value, method });
      if (!result.ok || result.diagnostics?.kind !== 'semantic-proof')
        throw Error(`Expected a checked diagonal ratio: ${JSON.stringify(result.search)}`);
      expect(result.solution.answerTex).toMatch(/= 1:2$/);
      const { applications } = result.diagnostics.proof;
      const rules = applications.map(({ rule }) => rule);
      expect(rules.filter((rule) => rule === 'section.diagonal-midpoints')).toHaveLength(2);
      expect(rules).toContain('centre.medians-cross');
      expect(rules).not.toContain('section.menelaus');
      const diagonal = applications.find(
        ({ binding }) =>
          binding.kind === 'section.diagonal-midpoints' &&
          applications.some((app) => app.rule === 'construction.line-intersection' && app.introduces.includes(binding.point)),
      );
      if (diagonal?.binding.kind !== 'section.diagonal-midpoints') throw Error('Expected the proved intersection of the diagonals');
      const point = diagonal.binding.point;
      const meet = applications.find((app) => app.rule === 'construction.line-intersection' && app.introduces.includes(point));
      expect(
        meet?.premises.some(({ app }) =>
          applications.some((proof) => proof.id === app && proof.rule === 'section.transversal-nonparallel'),
        ),
      ).toBe(true);
      expect(result.diagnostics.derivation?.gaps).toEqual([]);
    },
  );
  it.each([tetra, box])('proves %s with its original X/K and independently replays', (id) => {
    const { task, input: value } = input(id),
      kind = task.kind as 'segment-plane-ratio' | 'segment-plane-length';
    const r = retained(id, value),
      prepared = prepareTraceContinuation(kind, value, r.trace, r.meeting);
    expect(prepared.status).toBe('ready');
    if (prepared.status !== 'ready') throw Error(prepared.reason);
    const result = schoolSegmentPlaneContinuation(kind, value, r.trace, r.meeting);
    expect(result.ok).toBe(true);
    if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error('Expected checked proof');
    const proof = result.diagnostics.proof,
      store = Object.fromEntries(proof.applications.map((a) => [a.id, a]));
    const graph = { root: proof.root, applications: proof.applications.map((a) => a.id) };
    expect(
      replay(prepared.snapshot, graph, store, TRACE_MEASURE_RULES, {}, SECTION_AUTHORITY, {
        context: proof.context,
        goalPolicy: traceContinuation.traceMeasureGoalPolicy(prepared.snapshot, prepared.question, prepared.target),
      }).ok,
    ).toBe(true);
    const root = store[proof.root.app],
      rule = TRACE_MEASURE_RULES.find((r) => r.id === 'measure.trace-meeting')!;
    const rootFacts = root.premises.map((ref) => store[ref.app].outputs[ref.output]);
    expect(rule.check(prepared.snapshot, root.binding, rootFacts)).not.toBeNull();
    expect(
      rule.check(
        prepared.snapshot,
        root.binding,
        rootFacts.filter((c) => c.kind !== 'in-plane'),
      ),
    ).toBeNull();
    expect(
      rule.check(
        prepared.snapshot,
        root.binding,
        rootFacts.map((c) => (c.kind === 'division' ? { ...c, t: radFromInt(1) } : c)),
      ),
    ).toBeNull();
    expect(result.solution.steps).toHaveLength(id === tetra ? 4 : 5);
    if (id === tetra) expect(result.solution.steps.at(-1)?.note).toMatch(/Менелая|Menelaus/);
    expect(Object.values(prepared.names).sort()).toEqual(['K', 'X']);
    for (const point of Object.keys(prepared.names))
      expect(['line-intersection', 'parallel-intersection']).toContain(prepared.snapshot.points[point].definition.kind);
    expect(proof.applications.at(-1)?.binding.kind).toBe('measure.trace-meeting');
    expect(proof.applications.some((a) => a.binding.kind === 'section.menelaus')).toBe(id === tetra);
    expect(proof.applications.some((a) => a.binding.kind === 'section.triangle-scale')).toBe(id === box);
    const division = proof.applications.find((a) =>
      a.outputs.some((c) => c.kind === 'division' && c.point === Object.entries(prepared.names).find(([, name]) => name === 'X')![0]),
    )!;
    const altered = {
      ...store,
      [division.id]: { ...division, outputs: division.outputs.map((c) => (c.kind === 'division' ? { ...c, t: radFromInt(7) } : c)) },
    };
    expect(replay(prepared.snapshot, graph, altered, TRACE_MEASURE_RULES, {}, SECTION_AUTHORITY, { context: proof.context }).ok).toBe(
      false,
    );
    const changed = structuredClone(prepared.snapshot.admission!.scene),
      n = changed.points.find((p) => p.id === (id === tetra ? 'N' : 'M'))!;
    n.def = { kind: 'on-line', a: id === tetra ? 'B' : 'A', b: 'D', t: '1/3' };
    const { id: _old, ...data } = prepared.snapshot;
    expect(SECTION_AUTHORITY.validate(freezeSnapshot({ ...data, admission: { ...prepared.snapshot.admission!, scene: changed } }))).toBe(
      false,
    );
  });
  it('uses authored fractions throughout a rational tetrahedron grid and reversed target orientation', () => {
    for (const [m, n] of [
      [1, 3],
      [1, 2],
      [2, 3],
    ] as const) {
      const { input: value } = input(tetra, (t) => ({
        ...t,
        template: { ...t.template, params: { a: String(m + 5) } },
        extras: [
          { name: 'N', def: { kind: 'on-line', a: 'B', b: 'D', t: `${m}/${n}` } },
          { name: 'M', def: { kind: 'on-line', a: 'B', b: 'C', t: `${n - m}/${n}` } },
        ],
      }));
      for (const reverse of [false, true]) {
        const current = reverse ? { ...value, slots: { ...value.slots, from: value.slots.to, to: value.slots.from } } : value;
        const out = solve('segment-plane-ratio', current),
          coordinate = solve('segment-plane-ratio', { ...current, method: 'coordinate' });
        expect(out.ok && out.solution.argument).toBe('school');
        expect(out.ok && out.solution.answerTex).toBe(coordinate.ok && coordinate.solution.answerTex);
      }
    }
  });
  it.each([
    ['ru', false, '3:1', undefined],
    ['en', true, '6:7', ['2/3', '1/2', '1/3', '8', '5']],
    ['ru', false, '9:4', ['1/3', '2/3', '3/5', '4', '11']],
  ] as const)('proves the prism trace by similarity and Menelaus in %s (reversed %s, ratio %s)', (locale, reverse, expected, variant) => {
    setAppLocale(locale);
    const { task, input: value } = input('supplement1-prism-plane-nk-parallel-bm', (t) => {
      if (!variant) return t;
      const [am, bk, bn, a, h] = variant;
      return {
        ...t,
        statement: 'Find the ratio in which {field:plane} divides {line:A,C}, starting at {field:from}.',
        template: { ...t.template, params: { ...t.template.params, a, h } },
        extras: [
          { name: 'P', def: { kind: 'on-line', a: 'A', b: 'A1', t: am } },
          { name: 'Q', def: { kind: 'on-line', a: 'B', b: 'B1', t: bk } },
          { name: 'R', def: { kind: 'on-line', a: 'B', b: 'C', t: bn } },
        ],
        drawn: [
          ['R', 'Q'],
          ['B', 'P'],
        ],
        slots: { ...t.slots, plane: { refs: ['R', 'Q', 'B', 'P'], form: 'parallel-line' } },
      };
    });
    const request = reverse ? { ...value, slots: { ...value.slots, from: value.slots.to, to: value.slots.from } } : value;
    const school = solve(task.kind, request);
    expect(school).toMatchObject({
      ok: true,
      solution: { argument: 'school' },
      diagnostics: { kind: 'semantic-proof' },
      search: { outcome: 'checked' },
    });
    if (!school.ok || school.diagnostics?.kind !== 'semantic-proof') throw Error('Expected checked prism trace');
    const rules = school.diagnostics.proof.applications.map((app) => app.rule);
    expect(rules).toContain('section.triangle-scale');
    expect(rules.indexOf('section.menelaus')).toBeGreaterThan(rules.indexOf('section.triangle-scale'));
    const first = school.solution.steps[0];
    expect(first.lines.join(' ')).toContain('B\\in [AX]');
    expect(first.note).toContain(locale === 'ru' ? 'Продлим AB за B' : 'Extend AB beyond B');
    const rows = school.solution.steps.flatMap((step) => step.lines);
    expect(rows.some((line) => line.includes('\\sim'))).toBe(true);
    const landing = school.solution.steps.findIndex((step) => step.lines.some((line) => /\\in\[(AC|CA)\]/.test(line)));
    expect(landing).toBeGreaterThan(0);
    expect(landing).toBeLessThan(school.solution.steps.length - 1);
    expect(school.solution.steps[landing].note).toContain(locale === 'ru' ? 'Луч из X через' : 'The ray from X through');
    expect(rows.join(' ')).not.toContain('k_{');
    expect(rows.join(' ')).not.toContain('\\overrightarrow');
    expect(school.solution.steps.at(-1)?.note).toMatch(locale === 'ru' ? /Менелая/ : /Menelaus/);
    expect(school.solution.answerTex).toContain(expected);
    const coordinate = solve(task.kind, { ...request, method: 'coordinate' });
    expect(coordinate).toMatchObject({ ok: true, solution: { method: 'coordinate', answerTex: school.solution.answerTex } });
  });
  it('places an interior trace intersection on the closed side when the given points lie on extensions', () => {
    const { task, input: request } = input('supplement1-prism-plane-nk-parallel-bm', (t) => ({
      ...t,
      statement: 'Find the ratio in which {field:plane} divides {line:A,C}, starting at {field:from}.',
      extras: [
        { name: 'M', def: { kind: 'midpoint', a: 'A', b: 'A1' } },
        { name: 'K', def: { kind: 'on-line', a: 'B', b: 'B1', t: '-1/4' } },
        { name: 'N', def: { kind: 'on-line', a: 'B', b: 'C', t: '2' } },
      ],
    }));
    const result = solve(task.kind, request);
    if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error('Expected a checked trace');
    expect(result.solution.steps[0].lines.join(' ')).toContain('\\in [AB]');
    expect(result.solution.answerTex).toContain('2:1');
  });
  it('groups compound radical shares in the printed similarity and Menelaus ratios', () => {
    const { task, input: request } = input('supplement1-prism-plane-nk-parallel-bm', (t) => ({
      ...t,
      statement: 'Find the ratio in which {field:plane} divides {line:A,C}, starting at {field:from}.',
      extras: t.extras!.map((entry) =>
        entry.name === 'K' ? { ...entry, def: { kind: 'on-line', a: 'B', b: 'B1', t: 'sqrt(2)-1' } } : entry,
      ),
    }));
    const result = solve(task.kind, request);
    if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error('Expected a checked trace');
    const rows = result.solution.steps.flatMap((step) => step.lines).join(' ');
    expect(rows).toContain('\\left(\\sqrt{2}-1\\right):\\dfrac{1}{2}=2\\sqrt{2}-2');
    expect(rows).toContain('\\left(2\\sqrt{2}-1\\right):\\left(2\\sqrt{2}-2\\right)');
  });
  it('scales the box length from changed dimensions and authored shares without fixed task numbers', () => {
    for (const [share, height] of [
      ['1/5', '7'],
      ['1/2', '9'],
      ['4/5', '6'],
    ] as const) {
      const { input: value } = input(box, (t) => ({
        ...t,
        template: { ...t.template, params: { a: '5', b: '7', c: height } },
        extras: [{ name: 'M', def: { kind: 'on-line', a: 'A', b: 'D', t: share } }],
      }));
      value.scene!.points.forEach((p, i) => {
        p.name = `W${i}`;
      });
      const renamed = {
        ...assembleSolveInput({
          scene: value.scene!,
          taskKind: 'segment-plane-length',
          slots: { from: ['B'], to: ['B1'], plane: { refs: ['C', 'M', 'B1', 'D'], form: 'parallel-line' } },
        }),
        method: 'traces' as const,
      };
      const out = solve('segment-plane-length', renamed),
        coordinate = solve('segment-plane-length', { ...renamed, method: 'coordinate' });
      expect(out.ok && out.solution.argument).toBe('school');
      expect(out.ok && out.solution.answerTex).toBe(coordinate.ok && coordinate.solution.answerTex);
    }
  });
  it('rejects altered given-share annotations and an unselected diagonal carrier', () => {
    const { input: value } = input(tetra),
      r = retained(tetra, value),
      known = structuredClone(r.trace.known!);
    const given = known.find((p) => p.how.kind === 'given')!;
    if (given.how.kind !== 'given') throw Error('Expected given');
    given.how.share = radDiv(radFromInt(1), radFromInt(7))!;
    const bad = prepareTraceContinuation('segment-plane-ratio', value, { ...r.trace, known }, r.meeting);
    expect(bad.status).toBe('outside-framework');
    const { input: other } = input(box),
      b = retained(box, other);
    expect(
      prepareTraceContinuation('segment-plane-length', other, { ...b.trace, route: { kind: 'traces', sections: [] } }, b.meeting),
    ).toMatchObject({ status: 'outside-framework', reason: 'retained-route' });
  });
  it('refuses parallel transversals, degenerate triangles and missing scale premises', () => {
    const { input: value } = input(box),
      r = retained(box, value),
      prepared = prepareTraceContinuation('segment-plane-length', value, r.trace, r.meeting);
    if (prepared.status !== 'ready') throw Error(prepared.reason);
    const rule = TRACE_MEASURE_RULES.find((r) => r.id === 'section.transversal-nonparallel')!;
    const binding = { kind: 'section.transversal-nonparallel' as const, first: ['A', 'B'] as const, second: ['D', 'C'] as const };
    const facts = [
      { kind: 'noncollinear' as const, triangle: ['A', 'B', 'C'] as const },
      { kind: 'equal-directed-segments' as const, first: ['A', 'D'] as const, second: ['B', 'C'] as const },
    ];
    expect(rule.check(prepared.snapshot, binding, facts)).toBeNull();
    expect(rule.check(prepared.snapshot, { ...binding, first: ['A', 'A'] }, facts)).toBeNull();
    expect(rule.check(prepared.snapshot, binding, [facts[0]])).toBeNull();
  });
  it('retains a refused school admission on a supported coordinate continuation', () => {
    const { input: value } = input(box);
    const failed = noSearchDiagnostics('trace-measure', 'outside-framework', 'configuration');
    const spy = vi
      .spyOn(traceContinuation, 'schoolSegmentPlaneContinuation')
      .mockReturnValue({ ok: false, error: 'unsupported', search: failed });
    try {
      const result = solve('segment-plane-length', value);
      expect(result.ok).toBe(true);
      if (!result.ok) throw Error(result.error);
      expect(result.solution.argument).toBe('traces-coordinate');
      expect(result.search?.schoolAttempts).toContainEqual(failed);
    } finally {
      spy.mockRestore();
    }
  });
  it('keeps explicit coordinate selection independent in both languages', () => {
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      for (const id of [tetra, box]) {
        const { task, input: value } = input(id);
        const out = solve(task.kind, { ...value, method: 'coordinate' });
        expect(out.ok).toBe(true);
        const school = solve(task.kind, value);
        expect(school.ok && school.solution.argument).toBe('school');
        if (locale === 'en' && school.ok) expect(school.solution.steps.every((s) => !/[А-Яа-яЁё]/.test(s.note ?? ''))).toBe(true);
        if (out.ok) {
          expect(out.solution.method).toBe('coordinate');
          expect(out.solution.argument).not.toBe('school');
          expect(out.solution.coordinateFrame === 'affine' || out.solution.steps.some((s) => s.id.includes('coordinate-frame'))).toBe(true);
        }
      }
    }
  });
  it.each(['ru', 'en'] as const)('publishes plane memberships and ordinary length ratios (%s)', (locale) => {
    setAppLocale(locale);
    for (const id of [chain, box]) {
      const { task, input: value } = input(id);
      const result = solve(task.kind, value);
      expect(result.ok && result.solution.argument).toBe('school');
      if (!result.ok) throw Error(result.error);
      const lines = result.solution.steps.flatMap((step) => step.lines);
      const notes = result.solution.steps.map((step) => step.note).join(' ');
      for (const line of lines) expect(() => katex.renderToString(line, { throwOnError: true }), line).not.toThrow();
      expect(lines.join(' ')).not.toMatch(/k_\{|\\overrightarrow/);
      expect(notes).toMatch(locale === 'ru' ? /в секущей плоскости/ : /in the cutting plane/);
      if (id === chain) {
        const contained = locale === 'ru' ? /Эта прямая лежит в секущей плоскости/g : /This line lies in the cutting plane/g;
        expect(notes.match(contained)).toHaveLength(3);
        expect(lines.filter((line) => line.includes('\\parallel') && line.includes('\\in['))).toHaveLength(3);
      } else {
        expect(lines.filter((line) => line.includes('\\subset'))).toHaveLength(1);
      }
      expect(result.solution.answerTex).toBe(id === chain ? 'BM:MC = 1:2' : 'BK = 5');
    }
  });
});
