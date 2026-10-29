import { afterAll, afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { parseExact as n } from '../../math/parse';
import { v3 } from '../../math/vec3';
import { freezeSnapshot, factKey } from '../claim/identity';
import type {
  Application,
  Claim,
  EvidenceRef,
  LineRef,
  NamingContext,
  ProofSnapshot,
  ReplayedProof,
  RuleBinding,
  RuleSpec,
} from '../claim/types';
import { sectionThalesConverse } from '../rules/sectionRatios';
import { createSectionRatiosTemplate, sectionRatiosProfile, sectionRatiosNoteProfile } from './sectionRatios';
import { fragmentFixture } from './dihedralRealization.testSupport';

afterEach(() => setAppLocale('ru'));
describe('consumed converse intercept fragments', () => {
  it.each(['1/2', '-1/2', 'sqrt(2)+sqrt(3)', '12345678901234567890123456789012345678901234567890/7'])(
    'renders the exact directed share %s without an absolute value',
    (share) => {
      const t = n(share);
      const base = freezeSnapshot({
        points: Object.fromEntries(
          Object.entries({
            E: v3(n('0'), n('0'), n('0')),
            F: v3(n('1'), n('0'), n('0')),
            P: v3(n('0'), n('1'), n('0')),
            H: v3(t, n('0'), n('0')),
            O: v3(n('0'), t, n('0')),
          }).map(([id, position]) => [id, { origin: 'given' as const, definition: { kind: 'fixed' as const, position } }]),
        ),
        planes: {},
        sources: {},
        reservedNames: [],
      });
      const inputs: Claim[] = [
        { kind: 'noncollinear', triangle: ['E', 'F', 'P'] },
        { kind: 'division', point: 'H', a: 'E', b: 'F', t },
        { kind: 'division', point: 'O', a: 'E', b: 'P', t },
      ];
      const f = fragmentFixture(
        base,
        inputs,
        { kind: 'section.thales-converse', apex: 'E', first: ['F', 'P'], second: ['H', 'O'] },
        sectionThalesConverse,
      );
      const render = createSectionRatiosTemplate(f.snapshot, f.proof, f.math);
      for (const locale of ['ru', 'en'] as const) {
        setAppLocale(locale);
        const fragment = render(f.root, f.context)!;
        expect(fragment.lines.length).toBeLessThanOrEqual(sectionRatiosProfile(f.root, new Map())!);
        const short = ['1/2', '-1/2'].includes(share);
        expect(sectionRatiosProfile(f.root, new Map())).toBe(short ? 4 : 9);
        if (short)
          expect(fragment.lines.at(-1)).toBe(
            `HO${share.startsWith('-') ? '\\uparrow\\downarrow' : '\\parallel'} FP,\\quad HO=\\dfrac{1}{2}\\,FP`,
          );
        expect(new Set(fragment.uses)).toEqual(new Set(['E', 'H', 'F', 'O', 'P']));
        if (locale === 'en') expect(fragment.notes.join(' ')).not.toMatch(/[А-Яа-я]/);
      }
      expect(() => render({ ...f.root }, f.context)).toThrow('outside their checked proof');
      const source = f.proof.applications.find((a) => a.rule === 'source.admit')!;
      expect(render(source, f.context)).toBeNull();
      expect(sectionRatiosProfile(source, new Map())).toBeNull();
    },
  );
});

import { renderToString } from 'katex';
import { templateScene } from '../../test/scenes';
import { application, candidate, ref } from '../claim/core.testSupport';
import { planeReference, requirePlaneTriple } from '../claim/planes';
import { replay } from '../claim/replay';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { sourceAdmit } from '../rules/pilotSources';
import { sectionNativeFace, sectionNoncollinear } from '../rules/sectionIncidence';
import * as R from '../rules/sectionRatios';
import { createMathTemplate } from './math';
const div = (point: string, a: string, b: string, t: string): Claim => ({ kind: 'division', point, a, b, t: n(t) });
const scale = (first: LineRef, second: LineRef, k: string): Claim => ({ kind: 'directed-scale', first, second, scale: n(k) });
const nc = (triangle: readonly [string, string, string]): Claim => ({ kind: 'noncollinear', triangle });
const par = (first: LineRef, second: LineRef): Claim => ({ kind: 'parallel-directions', first, second });
function pyramid(extra: readonly (readonly [string, string, string, string])[] = []) {
  const scene = templateScene('pyramid', { a: '6', h: '6', n: '4' });
  const defs = [
    ['M', 'S', 'B', '1/2'],
    ['N', 'S', 'D', '1/2'],
    ['O', 'B', 'D', '1/2'],
    ['T', 'M', 'N', '1/2'],
    ['E', 'S', 'A', '1/2'],
    ['P', 'S', 'A', '1/3'],
    ...extra,
  ];
  defs.forEach(([id, a, b, t]) => scene.points.push({ id, name: id, role: 'aux', def: { kind: 'on-line', a, b, t } }));
  return createFigureSnapshot(
    scene,
    defs.map((d) => d[0]),
    { sab: { triple: ['S', 'A', 'B'] } },
    {},
  )!;
}

function naming(snapshot: ProofSnapshot, proof: ReplayedProof): NamingContext {
  const point = (id: string) => ({ id, name: snapshot.points[id].name ?? id, position: proof.points[id] });
  return {
    names: {},
    point,
    plane: (id) => requirePlaneTriple(snapshot, id).map(point),
    planeRef: (id) => planeReference(snapshot.planes[id]),
    forApplication: () => {
      throw Error('Singleton application context');
    },
  };
}
const covered = new Set<string>();
afterAll(() => expect(covered).toEqual(new Set(R.SECTION_RATIO_RULES.map((rule) => rule.id))));
function paired(snapshot: ProofSnapshot, proof: ReplayedProof, app: Application) {
  covered.add(app.rule);
  const render = createSectionRatiosTemplate(snapshot, proof, createMathTemplate(snapshot, proof));
  const c = { naming: naming(snapshot, proof), block: { id: 'ratio', applications: [app], dependsOn: [] } };
  const fragments = (['ru', 'en'] as const).map((locale) => {
    setAppLocale(locale);
    const f = render(app, c)!;
    const rows = f.lines.flatMap((line) => line.split('\\\\'));
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.length).toBeLessThanOrEqual(sectionRatiosProfile(app, new Map())!);
    expect(rows.length).toBeLessThanOrEqual(9);
    rows.forEach((row) => expect((row.replace(/^[&+-]+/, '').match(/[+-]/g) ?? []).length).toBeLessThanOrEqual(1));
    f.lines.forEach((line) => expect(() => renderToString(line, { throwOnError: true })).not.toThrow());
    expect(f.notes.join(' ').length).toBeLessThanOrEqual(sectionRatiosNoteProfile(app, snapshot)!);
    expect(f.notes.join(' ').length).toBeLessThanOrEqual(340);
    if (locale === 'en') expect([f.title, ...f.notes].join(' ')).not.toMatch(/[А-Яа-яЁё]/);
    f.segments.flat().forEach((point) => expect(f.uses).toContain(point));
    return f;
  });
  expect(fragments[0].lines).toEqual(fragments[1].lines);
  expect(() => render({ ...app }, c)).toThrow('outside their checked proof');
  return fragments[0];
}
/** These isolated render fixtures replay truthful hypotheses; native closure is checked separately below. */
function isolated(snapshot: ProofSnapshot, binding: RuleBinding, inputs: Claim[], rule: RuleSpec) {
  const f = fragmentFixture(snapshot, inputs, binding, rule);
  return paired(f.snapshot, f.proof, f.root);
}
function check(s: ProofSnapshot, r: RuleSpec, b: RuleBinding, p: readonly Claim[]) {
  const answer = r.check(s, b, p);
  expect(answer, b.kind).not.toBeNull();
  return answer!;
}
describe('all registered signed section ratio fragments', () => {
  it('renders common-apex intercepts and their equal-share converse', () => {
    const s = pyramid();
    isolated(
      s,
      { kind: 'section.thales', apex: 'S', first: ['B', 'D'], second: ['M', 'N'] },
      [
        nc(['S', 'B', 'D']),
        { kind: 'on-line', point: 'M', line: ['S', 'B'] },
        { kind: 'on-line', point: 'N', line: ['S', 'D'] },
        par(['M', 'N'], ['B', 'D']),
        div('M', 'S', 'B', '1/2'),
      ],
      R.sectionThales,
    );
    isolated(
      s,
      { kind: 'section.thales-converse', apex: 'S', first: ['B', 'D'], second: ['M', 'N'] },
      [nc(['S', 'B', 'D']), div('M', 'S', 'B', '1/2'), div('N', 'S', 'D', '1/2')],
      R.sectionThalesConverse,
    );
    isolated(
      s,
      { kind: 'section.thales-nonparallel', apex: 'O', first: ['A', 'S'], second: ['C', 'T'] },
      [nc(['O', 'A', 'S']), div('C', 'O', 'A', '-1'), div('T', 'O', 'S', '1/2')],
      R.sectionThalesNonparallel,
    );
    isolated(
      s,
      { kind: 'section.midline-median', apex: 'S', outer: ['B', 'D'], inner: ['M', 'N'], outerPoint: 'O', innerPoint: 'T' },
      [
        { kind: 'parallel-triangles', first: ['S', 'M', 'N'], second: ['S', 'B', 'D'], scale: n('1/2') },
        div('O', 'B', 'D', '1/2'),
        div('T', 'M', 'N', '1/2'),
      ],
      R.sectionMidlineMedian,
    );
  });
  it('prints retained directed equality and reverse scale as correspondence evidence', () => {
    const s = createFigureSnapshot(templateScene('cube'), [], {}, {})!;
    const f = isolated(
      s,
      {
        kind: 'section.triangle-scale',
        first: ['A1', 'B1', 'C1'],
        second: ['A', 'B', 'C'],
        knownFirst: ['A1', 'B1'],
        knownSecond: ['A', 'B'],
      },
      [
        nc(['A', 'B', 'C']),
        scale(['B', 'A'], ['A1', 'B1'], '-1'),
        { kind: 'equal-directed-segments', first: ['A1', 'C1'], second: ['A', 'C'] },
        par(['B1', 'C1'], ['B', 'C']),
      ],
      R.sectionTriangleScale,
    );
    expect(f.lines).toContain('BA\\uparrow\\downarrow A_{1}B_{1},\\quad BA=A_{1}B_{1}');
    expect(f.lines).toContain('A_{1}C_{1}\\parallel AC,\\quad A_{1}C_{1}=AC');
    expect(f.lines).not.toContain('A_{1}B_{1}\\parallel AB');
  });
  it('shows the signed subsegment and scalar rebasing arithmetic', () => {
    const s = pyramid();
    isolated(
      s,
      { kind: 'section.division-scale', division: { point: 'P', a: 'S', b: 'A' } },
      [div('P', 'S', 'A', '1/3')],
      R.sectionDivisionScale,
    );
    isolated(
      s,
      { kind: 'section.scale-as-division', point: 'E', a: 'P', b: 'A' },
      [scale(['P', 'E'], ['P', 'A'], '1/4')],
      R.sectionScaleAsDivision,
    );
    const f = isolated(
      s,
      {
        kind: 'section.division-solve',
        equations: [
          { point: 'E', a: 'A', b: 'P' },
          { point: 'E', a: 'A', b: 'S' },
        ],
        target: { point: 'P', a: 'S', b: 'A' },
      },
      [div('E', 'P', 'A', '1/4'), div('E', 'S', 'A', '1/2')],
      R.sectionDivisionSolve,
    );
    expect(f.lines).toContain('x=\\dfrac{1}{3}');
    const one = isolated(
      s,
      { kind: 'section.division-solve', equations: [{ point: 'P', a: 'S', b: 'A' }], target: { point: 'A', a: 'S', b: 'P' } },
      [div('P', 'S', 'A', '1/3')],
      R.sectionDivisionSolve,
    );
    expect(one.lines).toContain('x=3');
  });
  it('shows normalized orientation in products and actual measured-side scaling', () => {
    const scene = templateScene('cube', { a: '6' });
    for (const [id, a, b] of [
      ['H', 'A', 'B'],
      ['J', 'D', 'C'],
    ])
      scene.points.push({ id, name: id, role: 'aux', def: { kind: 'on-line', a, b, t: '1/3' } });
    const s = createFigureSnapshot(scene, ['H', 'J'], {}, {})!;
    isolated(
      s,
      { kind: 'section.scale-compose', first: ['A', 'H'], via: ['A', 'B'], second: ['D', 'C'] },
      [scale(['B', 'A'], ['A', 'H'], '-3'), { kind: 'equal-directed-segments', first: ['D', 'C'], second: ['A', 'B'] }],
      R.sectionScaleCompose,
    );
    isolated(
      s,
      { kind: 'section.parallel-division-transfer', a: 'A', b: 'B', p: 'D', q: 'C', h: 'H', m: 'J' },
      [{ kind: 'equal-directed-segments', first: ['A', 'B'], second: ['D', 'C'] }, div('H', 'A', 'B', '1/3'), div('J', 'C', 'D', '2/3')],
      R.sectionParallelDivisionTransfer,
    );
    isolated(
      s,
      { kind: 'section.scale-length', first: ['A', 'H'], second: ['A', 'B'] },
      [scale(['A', 'H'], ['A', 'B'], '1/3'), { kind: 'length-sq', segment: ['B', 'A'], value: n('36') }],
      R.sectionScaleLength,
    );
  });
  it('keeps all radical terms outside the coefficient product and within two summands per row', () => {
    const scene = templateScene('cube', { a: '6' });
    scene.points.push({ id: 'H', name: 'H', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'B', t: 'sqrt(2)+sqrt(3)+sqrt(5)' } });
    const snapshot = createFigureSnapshot(scene, ['H'], {}, {})!;
    const f = isolated(
      snapshot,
      { kind: 'section.scale-compose', first: ['A', 'H'], via: ['A', 'B'], second: ['D', 'C'] },
      [
        scale(['A', 'H'], ['A', 'B'], 'sqrt(2)+sqrt(3)+sqrt(5)'),
        { kind: 'equal-directed-segments', first: ['A', 'B'], second: ['D', 'C'] },
      ],
      R.sectionScaleCompose,
    );
    expect(f.lines.join(' ')).toContain('\\sqrt{5}');
    expect(f.lines.some((line) => line.includes('\\begin{aligned}'))).toBe(true);
    expect(f.lines.join(' ')).toContain('k_{1}\\cdot 1');
  });
  it('renders source-backed common-apex similarity from a public native replay', () => {
    const { snapshot, proof } = nativeRatioProof();
    const app = proof.applications.find((app) => app.rule === 'section.thales-converse')!;
    paired(snapshot, proof, app);
    const source = proof.applications.find((app) => app.rule === 'source.admit')!;
    expect(sectionRatiosNoteProfile(source, snapshot)).toBeNull();
    expect(proof.applications.filter((app) => app.rule === 'source.admit')).toHaveLength(2);
  });
});

function nativeRatioProof() {
  const s = pyramid(),
    apps: Application[] = [],
    evidence = new Map<string, EvidenceRef>();
  const add = (rule: RuleSpec, b: RuleBinding, p: readonly Claim[] = []) => {
    const r = check(s, rule, b, p);
    const app = application(
      s,
      b,
      p.map((c) => {
        const e = evidence.get(factKey(c));
        if (!e) throw new Error('Missing ancestry');
        return e;
      }),
      r.outputs,
      r.introduces,
    );
    apps.push(app);
    r.outputs.forEach((c, i) => evidence.set(factKey(c), ref(app, i)));
  };
  add(sourceAdmit, { kind: 'source.admit', source: 'definition.E' });
  add(sourceAdmit, { kind: 'source.admit', source: 'definition.M' });
  add(sectionNativeFace, { kind: 'section.native-face', cycle: ['S', 'A', 'B'], plane: 'sab' });
  add(sectionNoncollinear, { kind: 'section.noncollinear', triangle: ['S', 'A', 'B'], cycle: ['S', 'A', 'B'] }, [
    { kind: 'convex-polygon', cycle: ['S', 'A', 'B'] },
  ]);
  add(R.sectionThalesConverse, { kind: 'section.thales-converse', apex: 'S', first: ['A', 'B'], second: ['E', 'M'] }, [
    nc(['S', 'A', 'B']),
    div('E', 'S', 'A', '1/2'),
    div('M', 'S', 'B', '1/2'),
  ]);
  const graph = candidate(apps),
    answer = replay(
      s,
      graph.candidate,
      graph.store,
      [sourceAdmit, sectionNativeFace, sectionNoncollinear, ...R.SECTION_RATIO_RULES],
      {},
      FIGURE_AUTHORITY,
      { context: { chapter: 'polyhedra', method: 'synthetic', allowBeyondSyllabus: false } },
    );
  if (!answer.ok) throw Error(answer.error);
  return { snapshot: s, proof: answer.proof };
}
