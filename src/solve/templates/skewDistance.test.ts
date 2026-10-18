import katex from 'katex';
import { setAppLocale } from '../../i18n/locale';
import { vEq } from '../../math/vec3';
import { buildRenderPlan } from '../claim/render';
import { planeReference } from '../claim/planes';
import { NOTE_BUDGET } from '../types';
import { consumedSlots, createMathTemplate } from './math';
import { createSkewDistanceTemplate, skewDistanceFormulaProfile } from './skewDistance';
import { afterEach, describe, expect, it } from 'vitest';
import { parseExact as q } from '../../math/parse';
import { radSquare } from '../../math/rad';
import { templateScene } from '../../test/scenes';
import { application, candidate, ref } from '../claim/core.testSupport';
import { factKey, stableKey } from '../claim/identity';
import { replay } from '../claim/replay';
import type { Application, Claim, EvidenceRef, LineRef, NamingContext, RuleBinding, RuleSpec } from '../claim/types';
import { angleLines, angleLinesDirections, angleCosine, parallelOnLine } from '../rules/angleMetric';
import { definitionBox } from '../rules/definitionBoxPrism';
import { distanceToLine, projectionFootLine } from '../rules/distanceReadings';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { parallelPerpendicularTransfer } from '../rules/parallelTransport';
import { incidenceDefinition, incidenceLineInPlane, orthogonal, sameLine } from '../rules/pilotIncidence';
import { distancePerpendicular, metricPythagoras } from '../rules/pilotMetric';
import { sourceAdmit } from '../rules/pilotSources';
import { sectionParallelogram } from '../rules/sectionShapes';
import { volumeBaseHeight } from '../rules/tetraVolume';
import { areaRightTriangle } from '../rules/triangleArea';
import { SKEW_DISTANCE_RULES } from '../rules/skewDistance';

type Mode = 'common' | 'parallel' | 'coplanar' | 'plane' | 'volume' | 'zero';
const context = { chapter: 'volumes', method: 'synthetic', allowBeyondSyllabus: false } as const;
/** Real native admission and theorem ancestry; no source for an answer, angle or volume. */
function fixture(
  mode: Mode,
  options: { a?: string; b?: string; c?: string; reverse?: boolean; exchange?: boolean; renamed?: boolean; oblique?: boolean } = {},
) {
  const { a = '2', b = '3', c = '5', reverse = false, exchange = false, renamed = false, oblique = false } = options;
  const scene = templateScene('box', { a, b, c });
  const ids = Object.fromEntries(scene.points.map((point, i) => [point.id, renamed ? `native-${i}` : point.id]));
  if (renamed) scene.points = scene.points.map((point) => ({ ...point, id: ids[point.id], name: `Q${point.id}` })).reverse();
  const id = (name: string) => ids[name],
    edge = (a: string, b: string): LineRef => [id(a), id(b)];
  const planes = {
    base: { triple: [id('A'), id('B'), id('D')] as const },
    top: { triple: [id('A1'), id('B1'), id('D1')] as const },
    side: { triple: [id('A'), id('B'), id('A1')] as const },
  };
  const snapshot = createFigureSnapshot(scene, [], planes, {})!;
  const apps: Application[] = [],
    rules: RuleSpec[] = [];
  function add(rule: RuleSpec, binding: RuleBinding, parents: readonly EvidenceRef[] = []) {
    const inputs = parents.map((entry) => apps.find((app) => app.id === entry.app)!.outputs[entry.output]);
    const checked = rule.check(snapshot, binding, inputs);
    if (!checked) throw new Error(`Rejected native skew fixture ${binding.kind}: ${stableKey(inputs)}`);
    const app = application(snapshot, binding, parents, checked.outputs, checked.introduces);
    if (!apps.some((existing) => existing.id === app.id)) apps.push(app);
    if (!rules.some((existing) => existing.id === rule.id)) rules.push(rule);
    return app;
  }
  const get = (claim: Claim) => {
    for (const app of apps) {
      const at = app.outputs.findIndex((output) => factKey(output) === factKey(claim));
      if (at >= 0) return ref(app, at);
    }
    throw new Error(`Missing native proof ${factKey(claim)}`);
  };
  add(definitionBox, { kind: 'definition.box', source: 'figure' });
  const length = (line: LineRef) => {
    const existing = apps.flatMap((app) => app.outputs).find((claim) => claim.kind === 'length-sq' && sameLine(claim.segment, line));
    if (existing) return get(existing);
    const source = Object.entries(snapshot.sources).find(
      ([, entry]) => entry.claim.kind === 'length-sq' && sameLine(entry.claim.segment, line),
    )![0];
    return ref(add(sourceAdmit, { kind: 'source.admit', source }));
  };
  const on = (point: string, line: LineRef) =>
    ref(add(incidenceDefinition, { kind: 'incidence.definition', point, carrier: { kind: 'line', line } }));
  const inPlane = (point: string, plane: string) =>
    ref(add(incidenceDefinition, { kind: 'incidence.definition', point, carrier: { kind: 'plane', plane } }));
  const inside = (line: LineRef, plane: string) =>
    ref(
      add(
        incidenceLineInPlane,
        { kind: 'incidence.line-in-plane', line, plane },
        line.map((point) => inPlane(point, plane)),
      ),
    );
  let first = edge('A', 'B'),
    second =
      mode === 'parallel'
        ? edge('A1', 'B1')
        : mode === 'zero'
          ? edge('A', 'B')
          : mode === 'coplanar'
            ? edge('A', 'D')
            : edge('A1', oblique ? 'C1' : 'D1');
  if (reverse) {
    first = [first[1], first[0]];
    second = [second[1], second[0]];
  }
  if (exchange) [first, second] = [second, first];
  const directionAngle = () => {
    if (mode !== 'coplanar') {
      add(
        parallelPerpendicularTransfer,
        { kind: 'parallel.perpendicular-transfer', first: edge('A', 'D'), second: edge('A1', 'D1'), normal: edge('A', 'B') },
        [
          get({ kind: 'parallel-directions', first: edge('A', 'D'), second: edge('A1', 'D1') }),
          get(orthogonal(edge('A', 'D'), edge('A', 'B'))),
        ],
      );
    }
    return ref(add(angleLinesDirections, { kind: 'angle.lines-directions', first, second }, [get(orthogonal(first, second))]));
  };
  let binding: RuleBinding, parents: EvidenceRef[];
  if (mode === 'common') {
    const p = id(exchange ? 'A1' : 'A'),
      q = id(exchange ? 'A' : 'A1');
    binding = { kind: 'distance.lines-common-perpendicular', first, second, p, q };
    parents = [on(p, first), on(q, second), length([p, q]), get(orthogonal([p, q], first)), get(orthogonal([p, q], second))];
  } else if (mode === 'parallel' || mode === 'zero') {
    const point = id(mode === 'zero' || exchange ? 'A' : 'A1'),
      foot = id(exchange ? 'A1' : 'A');
    if (mode === 'zero') {
      add(
        parallelOnLine,
        { kind: 'parallel.on-line', first, second },
        first.map((point) => on(point, second)),
      );
      add(distanceToLine, { kind: 'distance.to-line', point, line: first, foot: point }, [on(point, first)]);
    } else {
      const f = add(projectionFootLine, { kind: 'projection.foot-line', point, line: first, foot }, [
        on(foot, first),
        get(orthogonal([point, foot], first)),
      ]);
      add(distanceToLine, { kind: 'distance.to-line', point, line: first, foot }, [ref(f), length([point, foot])]);
    }
    binding = { kind: 'distance.lines-parallel', first, second, point };
    parents = [
      get({ kind: 'parallel-directions', first, second }),
      on(point, second),
      get({ kind: 'distance-to-line-sq', point, line: first, value: mode === 'zero' ? q('0') : radSquare(q(c)) }),
    ];
  } else if (mode === 'coplanar') {
    binding = { kind: 'distance.lines-coplanar', first, second, plane: 'base' };
    parents = [inside(first, 'base'), inside(second, 'base'), directionAngle()];
  } else if (mode === 'plane') {
    const plane = exchange ? 'top' : 'base',
      carrier = exchange ? edge('A1', 'B1') : edge('A', 'D'),
      point = id(exchange ? 'A' : 'A1'),
      foot = id(exchange ? 'A1' : 'A');
    const metric = add(distancePerpendicular, { kind: 'distance.perpendicular', point, foot, plane }, [
      inPlane(foot, plane),
      get({ kind: 'line-perp-plane', line: [point, foot], plane }),
      length([point, foot]),
    ]);
    binding = { kind: 'distance.lines-plane', first, second, plane, carrier, point };
    parents = [
      inside(first, plane),
      inside(carrier, plane),
      get({ kind: 'parallel-directions', first: second, second: carrier }),
      on(point, second),
      directionAngle(),
      ref(metric),
    ];
  } else {
    const base = [id('A'), id('B'), id('A1')] as const;
    const area = add(areaRightTriangle, { kind: 'area.right-triangle', triangle: base, rightVertex: id('A') }, [
      get(orthogonal(edge('A', 'B'), edge('A', 'A1'))),
      length(edge('A', 'B')),
      length(edge('A', 'A1')),
    ]);
    const apex = id(oblique ? 'C1' : 'D1'),
      foot = id(oblique ? 'B1' : 'A1');
    const footMember = oblique ? get({ kind: 'in-plane', point: foot, plane: 'side' }) : inPlane(foot, 'side');
    const volume = add(volumeBaseHeight, { kind: 'volume.base-height', tetra: [apex, ...base], apex, base, basePlane: 'side', foot }, [
      ref(area),
      ...base.map((point) => inPlane(point, 'side')),
      footMember,
      get({ kind: 'line-perp-plane', line: [apex, foot], plane: 'side' }),
      length([apex, foot]),
    ]);
    let angle: EvidenceRef;
    if (oblique) {
      const diagonal = (at: string, a: string, b: string) =>
        ref(
          add(metricPythagoras, { kind: 'metric.pythagoras', at: id(at), a: id(a), b: id(b) }, [
            get(orthogonal(edge(at, a), edge(at, b))),
            length(edge(at, a)),
            length(edge(at, b)),
          ]),
        );
      const ac = diagonal('B', 'A', 'C');
      diagonal('B1', 'A1', 'C1');
      const rays = add(angleCosine, { kind: 'angle.cosine', at: id('A'), a: id('B'), b: id('C') }, [
        length(edge('A', 'B')),
        ac,
        length(edge('B', 'C')),
      ]);
      const parallel = add(sectionParallelogram, { kind: 'section.parallelogram', cycle: [id('A'), id('A1'), id('C1'), id('C')] }, [
        get({ kind: 'equal-directed-segments', first: edge('A', 'A1'), second: edge('C', 'C1') }),
      ]);
      const relation = ref(
        parallel,
        parallel.outputs.findIndex((claim) => claim.kind === 'equal-directed-segments' && sameLine(claim.first, edge('A', 'C'))),
      );
      angle = ref(
        add(angleLines, { kind: 'angle.lines', first, second, at: id('A'), a: id(exchange ? 'C' : 'B'), b: id(exchange ? 'B' : 'C') }, [
          relation,
          ref(rays),
        ]),
      );
    } else angle = directionAngle();
    binding = { kind: 'distance.lines-volume', first, second };
    parents = [ref(volume), length(first), length(second), angle];
  }
  const rule = SKEW_DISTANCE_RULES.find((rule) => rule.id === binding.kind)!;
  const root = add(rule, binding, parents),
    visited = new Set<string>();
  function visit(app: Application) {
    if (visited.has(app.id)) return;
    visited.add(app.id);
    app.premises.forEach((p) => visit(apps.find((a) => a.id === p.app)!));
  }
  visit(root);
  const graph = candidate(
    apps.filter((app) => visited.has(app.id)),
    root,
  );
  const checked = replay(snapshot, graph.candidate, graph.store, rules, undefined, FIGURE_AUTHORITY, { context });
  if (!checked.ok) throw new Error(checked.error);
  const premises = parents.map((p) => graph.store[p.app].outputs[p.output]);
  return {
    snapshot,
    root,
    rule,
    binding,
    premises,
    graph,
    proof: checked.proof,
    rules,
    expected: mode === 'zero' || mode === 'coplanar' ? q('0') : radSquare(q(c)),
  };
}

function rendered(f: ReturnType<typeof fixture>) {
  const plan = buildRenderPlan(f.snapshot, f.proof, f.rules);
  const app = f.proof.applications.find((app) => app.id === f.root.id)!;
  const block = plan.blocks.find((block) => block.applications.some((entry) => entry.id === app.id))!;
  const names = Object.fromEntries(Object.entries(f.snapshot.points).map(([id, point]) => [id, point.name!]));
  const naming: NamingContext = {
    names,
    point: (id) => ({ id, name: names[id], position: f.proof.points[id] }),
    planeRef: (id) => planeReference(f.snapshot.planes[id]),
    plane: (id) => {
      const record = f.snapshot.planes[id];
      if (!('triple' in record)) throw new Error('Native fixture uses actual triples');
      return record.triple.map((id) => naming.point(id));
    },
    forApplication: () => naming,
  };
  const math = createMathTemplate(f.snapshot, f.proof),
    render = createSkewDistanceTemplate(f.snapshot, f.proof, math);
  const fragment = render(app, { block, naming })!;
  const rows = fragment.lines.reduce((sum, line) => sum + (line.includes('\\begin{aligned}') ? line.split('\\\\').length : 1), 0);
  expect(rows).toBeLessThanOrEqual(skewDistanceFormulaProfile(app, consumedSlots(f.proof))!);
  expect(rows).toBeLessThanOrEqual(9);
  expect(fragment.notes.join(' ').length).toBeLessThanOrEqual(NOTE_BUDGET);
  expect(fragment.lines.length).toBeGreaterThan(0);
  expect(fragment.notes.length).toBeGreaterThan(0);
  expect(fragment.segments.length).toBeGreaterThan(0);
  for (const line of fragment.lines) {
    expect(() => katex.renderToString(line, { throwOnError: true })).not.toThrow();
    noStackedFractions(line);
    boundedSums(line);
  }
  for (const [a, b] of fragment.segments) expect(vEq(f.proof.points[a], f.proof.points[b])).toBe(false);
  expect(new Set(fragment.segments.map((pair) => [...pair].sort().join('\0'))).size).toBe(fragment.segments.length);
  return { ...f, app, block, naming, render, fragment, math };
}
function noStackedFractions(tex: string) {
  for (const match of tex.matchAll(/\\d?frac/g)) {
    let at = match.index! + match[0].length;
    for (let arg = 0; arg < 2; arg++) {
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

function boundedSums(tex: string) {
  const flat = tex.replace(/\\(?:begin|end)\{aligned\}|\\(?:left|right)|[&\s]/g, '');
  function inspect(expression: string) {
    let outer = '';
    for (let at = 0; at < expression.length; at++) {
      const open = expression[at],
        close = open === '{' ? '}' : open === '(' ? ')' : undefined;
      if (!close) {
        outer += open;
        continue;
      }
      let depth = 1,
        end = at + 1;
      for (; end < expression.length && depth; end++) {
        if (expression[end] === open) depth++;
        if (expression[end] === close) depth--;
      }
      inspect(expression.slice(at + 1, end - 1));
      outer += end - at === 2 ? '' : 'x';
      at = end - 1;
    }
    for (const side of outer.split('='))
      expect(
        [...side].filter((char, at) => (char === '+' || char === '-') && at > 0 && !'+-'.includes(side[at - 1])).length,
        tex,
      ).toBeLessThanOrEqual(1);
  }
  for (const row of flat.split('\\\\')) inspect(row);
}

afterEach(() => setAppLocale('ru'));

describe('checked skew distance fragments', () => {
  it('reads the actual common perpendicular and preserves zero incidence without a zero cue', () => {
    const common = rendered(fixture('common')).fragment;
    expect(common.lines).toEqual([
      'A\\in AB',
      'A_{1}\\in A_{1}D_{1}',
      'AA_{1}\\perp AB',
      'AA_{1}\\perp A_{1}D_{1}',
      'd(AB,A_{1}D_{1})=AA_{1}=5',
    ]);
    expect(common.notes[0]).toContain('общий перпендикуляр');
    const zero = rendered(fixture('zero')).fragment;
    expect(zero.lines.at(-1)).toBe('d(AB,AB)=0');
    expect(zero.notes[0]).toContain('прямые совпадают');
    expect(zero.lines.join(' ')).not.toContain('\\perp');
    expect(zero.segments).toEqual([['A', 'B']]);
  });
  it('explains coplanar intersection and the nonparallel projection condition in the plane reduction', () => {
    const coplanar = rendered(fixture('coplanar')).fragment;
    expect(coplanar.lines).toContain('\\cos^{2}\\angle(AB,AD)=0<1');
    expect(coplanar.lines.at(-1)).toBe('d(AB,AD)=0');
    expect(coplanar.notes[0]).toContain('не параллельны, поэтому пересекаются');
    const plane = rendered(fixture('plane')).fragment;
    expect(plane.lines).toContain('\\overrightarrow{A_{1}D_{1}}\\parallel\\overrightarrow{AD}');
    expect(plane.lines.at(-1)).toBe('d(AB,A_{1}D_{1})=d(A_{1},(ABD))=5');
    expect(plane.notes[0]).toContain('Проекция второй прямой');
    expect(plane.notes[0]).toContain('поскольку их направления не параллельны');
    expect(plane.planes).toEqual(['base']);
    expect(plane.segments).toContainEqual(['A', 'D']);
  });
  it('prints the named skew-volume identity, measured factors, substitution and exact result in nine rows', () => {
    const f = rendered(fixture('volume', { a: '2', b: '3', c: '5/3', oblique: true }));
    expect(f.fragment.lines).toHaveLength(9);
    expect(f.fragment.lines[0]).toBe('a=AB=2');
    expect(f.fragment.lines[1]).toBe('b=A_{1}C_{1}=\\sqrt{13}');
    expect(f.fragment.lines[2]).toBe('V=V_{ABA_{1}C_{1}}=\\dfrac{5}{3}');
    expect(f.fragment.lines[4]).toBe('s=\\sin^{2}\\varphi=1-\\dfrac{4}{13}=\\dfrac{9}{13}');
    expect(f.fragment.lines).toContain('6V=a\\cdot b\\cdot d\\cdot\\sin\\varphi');
    expect(f.fragment.lines[6]).toBe('d^{2}=\\dfrac{36V^{2}}{a^{2}b^{2}s}');
    expect(f.fragment.lines[7]).toContain(' : ');
    expect(f.fragment.lines.at(-1)).toBe('d(AB,A_{1}C_{1})=d=\\dfrac{5}{3}');
    expect(f.fragment.notes[0]).toContain('По теореме об объёме тетраэдра через противоположные рёбра');
    expect(f.fragment.notes[0]).not.toContain('независим');
    expect(f.fragment.segments).toHaveLength(6);
    expect(f.fragment.planes).toEqual([]);
  });
  it('keeps exact fractional and radical grids, reversals, exchanged roles and semantic names within profiles', () => {
    for (const mode of ['common', 'parallel', 'coplanar', 'plane', 'volume'] as const)
      for (const c of ['1/3', 'sqrt(2)/3'])
        for (const exchange of [false, true])
          for (const reverse of [false, true]) {
            const f = rendered(fixture(mode, { a: '3/2', b: '4/3', c, exchange, reverse, renamed: true }));
            expect(f.fragment.uses).toContain('native-0');
            expect(f.fragment.title).toContain('QA');
          }
  });

  it('renders actual directed-equality alternatives through the same replayed carriers', () => {
    for (const mode of ['parallel', 'plane'] as const) {
      const f = fixture(mode),
        at = mode === 'parallel' ? 0 : 2;
      const original = f.premises[at];
      if (original.kind !== 'parallel-directions') throw new Error('Expected relation premise');
      const equality: Claim = { ...original, kind: 'equal-directed-segments' };
      let evidence: EvidenceRef | undefined;
      for (const app of f.proof.applications) {
        const slot = app.outputs.findIndex((claim) => factKey(claim) === factKey(equality));
        if (slot >= 0) evidence = ref(app, slot);
      }
      if (!evidence) throw new Error('Missing native directed equality');
      const parents = f.root.premises.map((entry, slot) => (slot === at ? evidence! : entry));
      const root = application(f.snapshot, f.binding, parents, f.root.outputs);
      const apps = f.proof.applications.filter((app) => app.id !== f.root.id);
      const graph = candidate([...apps, root], root);
      const result = replay(f.snapshot, graph.candidate, graph.store, f.rules, undefined, FIGURE_AUTHORITY, { context });
      if (!result.ok) throw new Error(result.error);
      const adapted = rendered({ ...f, root, graph, proof: result.proof });
      if (mode === 'parallel') expect(adapted.fragment.notes[0]).toContain('равенство направленных отрезков');
      expect(adapted.fragment.lines.at(-1)).toContain('=5');
    }
  });

  it('retains supplied titles and rejects foreign applications while formulas remain locale independent', () => {
    const f = rendered(fixture('volume'));
    const used: string[] = [];
    const renamed: NamingContext = { ...f.naming, point: (id) => ({ ...f.naming.point(id), name: id === 'A1' ? 'Teacher1' : id }) };
    const adapted = f.render(f.app, { block: f.block, naming: renamed, title: 'Chosen title', onUse: (id) => used.push(id) })!;
    expect(adapted.title).toBe('Chosen title');
    expect(adapted.lines.join(' ')).toContain('Teacher_{1}');
    expect(new Set(used)).toEqual(new Set(adapted.uses));
    expect(() => f.render({ ...f.app }, { block: f.block, naming: f.naming })).toThrow('outside its checked proof');
    const source = f.proof.applications.find((app) => app.rule === 'source.admit')!;
    expect(f.render(source, { block: f.block, naming: f.naming })).toBeNull();
    expect(skewDistanceFormulaProfile(source, consumedSlots(f.proof))).toBeNull();
    const expected = [...f.fragment.lines];
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      expect(rendered(fixture('volume')).fragment.lines).toEqual(expected);
    }
  });
});
