import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { parseExact as q } from '../../math/parse';
import { radToTex, rootValue } from '../../math/format';
import { radAdd, radEq, radMul, radSquare, radSub, radToNumber } from '../../math/rad';
import { renderToString } from 'katex';
import { readTexQuantity } from '../claim/texArithmetic';
import { v3, vEq } from '../../math/vec3';
import { application, candidate, ref } from '../claim/core.testSupport';
import { freezeSnapshot } from '../claim/identity';
import { replay } from '../claim/replay';
import { buildRenderPlan } from '../claim/render';
import type { Claim, NamingContext, PointRecord, RuleBinding, RuleSpec } from '../claim/types';
import { NOTE_BUDGET } from '../types';
import { ELEMENTARY_METRIC_RULES, metricDivisionLength } from '../rules/elementaryMetric';
import { metricPythagoras } from '../rules/pilotMetric';
import { areaBaseAltitude } from '../rules/triangleArea';
import { line } from '../rules/pilotIncidence';
import { consumedSlots, createMathTemplate } from './math';
import { createElementaryMetricTemplate, elementaryMetricFormulaProfile } from './elementaryMetric';

type MetricId =
  | 'metric.division-length'
  | 'metric.affine-length'
  | 'metric.pythagoras-converse'
  | 'metric.isosceles-altitude'
  | 'metric.foot-line-lengths';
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
/** Direct assembly of a real checked DAG; presentation fixtures do not run search. */
function fixture(
  id: MetricId,
  options: {
    t?: string;
    offset?: string;
    height?: string;
    scale?: string;
    output?: number;
    point?: string;
    hypotenuseProof?: boolean;
    consumeDivision?: boolean;
  } = {},
) {
  const { t = '1/2', offset = '1/2', height = '1/2', scale = '2', output = 0, point = 'P' } = options;
  const l = q(scale),
    x = radMul(l, q(offset)),
    y = radMul(l, q(height));
  const fixed = (name: string, x: ReturnType<typeof q>, y: ReturnType<typeof q>): PointRecord => ({
    origin: 'given',
    name,
    definition: { kind: 'fixed', position: v3(x, y, q('0')) },
  });
  const points: Record<string, PointRecord> = {
    A: fixed('A', q('0'), q('0')),
    B: fixed('B', l, q('0')),
    V: fixed('V', x, y),
    P: { origin: 'given', name: 'P', definition: { kind: 'division', a: 'A', b: 'B', t: q(t) } },
    H: { origin: 'given', name: 'H', definition: { kind: 'foot-line', point: 'V', line: ['A', 'B'] } },
  };
  const length = (a: string, b: string, value: ReturnType<typeof q>): Claim => ({ kind: 'length-sq', segment: line(a, b), value });
  const base = length('A', 'B', radSquare(l));
  const first = length('V', 'A', radAdd(radSquare(x), radSquare(y)));
  const second = length('V', 'B', radAdd(radSquare(radSub(x, l)), radSquare(y)));
  const division: Claim = { kind: 'division', point, a: 'A', b: 'B', t: q(t) };
  const foot: Claim = { kind: 'foot-line', point: 'V', line: ['A', 'B'], foot: 'H' };
  const binding: RuleBinding =
    id === 'metric.division-length'
      ? { kind: id, point, a: 'A', b: 'B' }
      : id === 'metric.affine-length'
        ? { kind: id, point, vertex: 'V', a: 'A', b: 'B' }
        : id === 'metric.pythagoras-converse'
          ? { kind: id, at: 'V', a: 'A', b: 'B' }
          : id === 'metric.isosceles-altitude'
            ? { kind: id, vertex: 'V', a: 'A', b: 'B', midpoint: point }
            : { kind: id, point: 'V', a: 'A', b: 'B', foot: 'H' };
  const premises =
    id === 'metric.division-length'
      ? [division, base]
      : id === 'metric.pythagoras-converse'
        ? [first, second, base]
        : id === 'metric.foot-line-lengths'
          ? [foot, base, first, second]
          : [division, first, second, base];
  const right: Claim = { kind: 'orthogonal-directions', first: line('V', 'A'), second: line('V', 'B') };
  const consumerClaims: Claim[] = options.consumeDivision
    ? [
        { kind: 'on-line', point: 'H', line: line('A', 'H') },
        { kind: 'orthogonal-directions', first: line('V', 'H'), second: line('A', 'H') },
      ]
    : [];
  const sourceClaims = [...premises, ...(options.hypotenuseProof ? [right] : []), ...consumerClaims];
  const snapshot = freezeSnapshot({
    points,
    planes: {},
    reservedNames: [],
    sources: Object.fromEntries(
      sourceClaims.map((claim, at) => [
        String(at),
        {
          claim,
          origin: { kind: 'template' as const, clause: 'test-stated-premise' },
        },
      ]),
    ),
  });
  const premiseApps = premises.map((claim, at) =>
    options.hypotenuseProof && at === 1 ? null : application(snapshot, { kind: 'source.admit', source: String(at) }, [], [claim]),
  );
  const apps = premiseApps.filter((app): app is NonNullable<typeof app> => app !== null);
  if (options.hypotenuseProof) {
    if (id !== 'metric.foot-line-lengths') throw Error('The hypotenuse fixture measures a foot');
    const admittedRight = application(snapshot, { kind: 'source.admit', source: String(premises.length) }, [], [right]);
    const pythagoras: RuleBinding = { kind: 'metric.pythagoras', at: 'V', a: 'A', b: 'B' };
    const checked = metricPythagoras.check(snapshot, pythagoras, [right, first, second]);
    if (!checked) throw Error('Invalid checked hypotenuse fixture');
    const derived = application(snapshot, pythagoras, [ref(admittedRight), ref(premiseApps[2]!), ref(premiseApps[3]!)], checked.outputs);
    apps.push(admittedRight, derived);
    premiseApps[1] = derived;
  }
  const rule = ELEMENTARY_METRIC_RULES.find((rule) => rule.id === id)!;
  const checked = rule.check(snapshot, binding, premises);
  if (!checked) throw new Error(`Invalid metric fixture ${id}`);
  const root = application(
    snapshot,
    binding,
    premiseApps.map((app) => ref(app!)),
    checked.outputs,
  );
  apps.push(root);
  let final = root;
  if (options.consumeDivision) {
    if (id !== 'metric.foot-line-lengths') throw Error('The division consumer needs a foot');
    const binding: RuleBinding = { kind: 'metric.division-length', point: 'H', a: 'A', b: 'B' };
    const divided = metricDivisionLength.check(snapshot, binding, [root.outputs[0], base]);
    if (!divided) throw Error('Invalid checked projection-length consumer');
    const projection = application(snapshot, binding, [ref(root, 0), ref(premiseApps[1]!)], divided.outputs);
    const extra = consumerClaims.map((claim, at) =>
      application(
        snapshot,
        {
          kind: 'source.admit',
          source: String(premises.length + Number(Boolean(options.hypotenuseProof)) + at),
        },
        [],
        [claim],
      ),
    );
    const area: RuleBinding = { kind: 'area.base-altitude', triangle: ['A', 'H', 'V'], vertex: 'V', foot: 'H' };
    const checkedArea = areaBaseAltitude.check(snapshot, area, [...consumerClaims, projection.outputs[0], root.outputs[1]]);
    if (!checkedArea) throw Error('Invalid checked projection-and-height consumer');
    final = application(snapshot, area, [ref(extra[0]), ref(extra[1]), ref(projection), ref(root, 1)], checkedArea.outputs);
    apps.push(projection, ...extra, final);
  }
  const submitted = candidate(apps, final);
  const rules = [
    source,
    rule,
    ...(options.hypotenuseProof ? [metricPythagoras] : []),
    ...(options.consumeDivision ? [metricDivisionLength, areaBaseAltitude] : []),
  ];
  const result = replay(
    snapshot,
    { ...submitted.candidate, root: ref(final, options.consumeDivision ? 0 : output) },
    submitted.store,
    rules,
    undefined,
    { validate: (actual) => actual.id === snapshot.id },
    { context: { chapter: 'planimetry', method: 'synthetic', allowBeyondSyllabus: false } },
  );
  if (!result.ok) throw new Error(result.error);
  const proof = result.proof,
    app = proof.applications.find((app) => app.id === root.id)!;
  const planned = buildRenderPlan(snapshot, proof, rules).blocks.find((block) => block.applications.some((entry) => entry.id === app.id))!;
  // The block never states the given division itself unless a test joins them (`stated`).
  const given = (entry: (typeof proof.applications)[number]) => entry.outputs.some((claim) => claim.kind === 'division');
  const block = { ...planned, applications: planned.applications.filter((entry) => entry.rule !== 'source.admit' || !given(entry)) };
  const naming: NamingContext = {
    planeRef: () => {
      throw new Error('Fixture does not render semantic planes');
    },
    forApplication: () => {
      throw new Error('Fixture does not render grouped applications');
    },
    names: Object.fromEntries(Object.keys(points).map((id) => [id, id])),
    point: (id) => ({ id, name: points[id].name!, position: proof.points[id] }),
    plane: () => {
      throw new Error('No invented plane target');
    },
  };
  const math = createMathTemplate(snapshot, proof),
    render = createElementaryMetricTemplate(snapshot, proof, math);
  return { snapshot, proof, app, block, naming, math, render };
}
/** Inspect displayed rows and nested groups, rather than counting formula array entries. */
function physicalRows(line: string) {
  return line.includes('\\begin{aligned}') ? line.split('\\\\').length : 1;
}
function assertBoundedSums(tex: string) {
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
    for (const side of outer.split('=')) {
      const additions = [...side].filter((char, at) => (char === '+' || char === '-') && at > 0 && !'+-'.includes(side[at - 1]));
      expect(additions.length, tex).toBeLessThanOrEqual(1);
    }
  }
  for (const row of flat.split('\\\\')) inspect(row);
}
function assertNoStackedFractions(tex: string) {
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
function rendered(f: ReturnType<typeof fixture>) {
  const fragment = f.render(f.app, { block: f.block, naming: f.naming })!;
  const rows = fragment.lines.reduce((count, line) => count + physicalRows(line), 0);
  expect(rows).toBeLessThanOrEqual(elementaryMetricFormulaProfile(f.app, consumedSlots(f.proof))!);
  expect(rows).toBeLessThanOrEqual(9);
  for (const line of fragment.lines) {
    assertBoundedSums(line);
    assertNoStackedFractions(line);
  }
  expect(fragment.notes.join(' ').length).toBeLessThanOrEqual(NOTE_BUDGET);
  for (const text of [...fragment.lines, ...fragment.notes]) {
    expect(text).not.toMatch(/(?<![\p{L}\\])t(?![\p{L}])/u);
    expect(text).not.toMatch(/направленн(?:ая|ой|ую|ых) дол/);
  }
  expect(fragment.planes).toEqual([]);
  for (const [a, b] of fragment.segments) expect(vEq(f.proof.points[a], f.proof.points[b]), `${a}${b} is a zero cue`).toBe(false);
  expect(new Set(fragment.segments.map((pair) => [...pair].sort().join(','))).size).toBe(fragment.segments.length);
  return fragment;
}
afterEach(() => setAppLocale('ru'));

describe('checked elementary metric fragments', () => {
  it('shows the median theorem with measured substitutions and preserves semantic naming and title precedence', () => {
    const f = fixture('metric.affine-length');
    const fragment = rendered(f);
    expect(fragment.title).toBe('Длина медианы VP');
    expect(fragment.lines).toContain('VP^{2}=\\dfrac{VA^{2}+VB^{2}}2-\\dfrac{AB^{2}}4');
    expect(fragment.lines).toContain('VP^{2}=\\dfrac{2+2}{2}-\\dfrac{4}{4}=1');
    expect(fragment.lines.at(-1)).toBe('VP=1');
    expect(fragment.notes[0]).toContain('косинусы смежных углов');
    const used: string[] = [];
    const renamed: NamingContext = {
      ...f.naming,
      point: (id) => ({ ...f.naming.point(id), name: id === 'V' ? 'Q1' : id }),
    };
    const adapted = f.render(f.app, { block: f.block, naming: renamed, title: 'Existing title', onUse: (id) => used.push(id) })!;
    expect(adapted.title).toBe('Existing title');
    expect(adapted.lines.join(' ')).toContain('Q_{1}P');
    expect(new Set(used)).toEqual(new Set(adapted.uses));
  });
  it('derives affine lengths by cosine elimination for signed, exterior and radical shares', () => {
    for (const scale of ['1/3', 'sqrt(2)'])
      for (const t of ['-2', '-1/2', '1/3', '2', 'sqrt(2)']) {
        const f = fixture('metric.affine-length', { t, offset: '-1/3', height: 'sqrt(3)', scale });
        const fragment = rendered(f);
        // The identity and its substitution both carry the coefficients as numbers.
        expect(fragment.lines[0]).toMatch(/^\\begin\{aligned\}VP\^\{2\}=\{\}&/);
        expect(fragment.lines[0]).toContain('VA^{2}');
        expect(fragment.lines[0]).toContain('AB^{2}');
        expect(fragment.lines.filter((line) => line.includes('\\begin{aligned}'))).toHaveLength(2);
        expect(fragment.notes[0]).toContain('VAB и VAP');
        expect(fragment.notes[0].includes('углы при A смежные')).toBe(t.startsWith('-'));
        expect(fragment.lines.join(' ')).not.toContain('\\vec');
      }
  });
  it('writes the coefficients of the cosine elimination as numbers and they add up to the checked square', () => {
    const cases: [string, string[]][] = [
      [
        '1/3',
        [
          '\\begin{aligned}VP^{2}={}&\\dfrac{2}{3}\\,VA^{2}+\\dfrac{1}{3}\\,VB^{2}\\\\&-\\dfrac{2}{9}\\,AB^{2}\\end{aligned}',
          '\\begin{aligned}VP^{2}={}&\\dfrac{2}{3}\\cdot 28+\\dfrac{1}{3}\\cdot 43\\\\&-\\dfrac{2}{9}\\cdot 9\\end{aligned}',
        ],
      ],
      [
        '-1/2',
        [
          '\\begin{aligned}VP^{2}={}&\\dfrac{3}{2}\\,VA^{2}-\\dfrac{1}{2}\\,VB^{2}\\\\&+\\dfrac{3}{4}\\,AB^{2}\\end{aligned}',
          '\\begin{aligned}VP^{2}={}&\\dfrac{3}{2}\\cdot 28-\\dfrac{1}{2}\\cdot 43\\\\&+\\dfrac{3}{4}\\cdot 9\\end{aligned}',
        ],
      ],
      [
        '2',
        [
          '\\begin{aligned}VP^{2}={}&-VA^{2}+2\\,VB^{2}\\\\&+2\\,AB^{2}\\end{aligned}',
          '\\begin{aligned}VP^{2}={}&-28+2\\cdot 43\\\\&+2\\cdot 9\\end{aligned}',
        ],
      ],
    ];
    for (const [t, expected] of cases) {
      const f = fixture('metric.affine-length', { t, offset: '-1/3', height: 'sqrt(3)', scale: '3' });
      const fragment = rendered(f);
      expect(fragment.lines.slice(0, 2)).toEqual(expected);
      // 28, 43 and 9 are the checked squares VA², VB², AB² of this fixture: the printed sum is the checked VP².
      const share = radToNumber(q(t));
      const square = (1 - share) * 28 + share * 43 - share * (1 - share) * 9;
      const output = f.app.outputs[0] as Extract<Claim, { kind: 'length-sq' }>;
      expect(rootValue(output.value).approx ** 2).toBeCloseTo(square, 9);
    }
  });
  it('handles endpoints directly and signed division coefficients without zero segment cues', () => {
    for (const t of ['0', '1']) {
      const f = fixture('metric.affine-length', { t });
      const fragment = rendered(f);
      expect(fragment.lines.join(' ')).not.toContain('\\cos');
      expect(fragment.lines.at(-1)).toContain(t === '0' ? 'VP=VA=' : 'VP=VB=');
      const incidence = rendered(fixture('metric.division-length', { t, output: 1 }));
      expect(incidence.lines.at(-1)).toBe(t === '0' ? 'P=A' : 'P=B');
      expect(incidence.lines).toEqual([`AP : AB=${t}`, t === '0' ? 'P=A' : 'P=B']);
      expect(incidence.title).toBe('Точка P на прямой AB');
      expect(incidence.notes).toEqual([`AP : AB = ${t}, поэтому точка P совпадает с концом ${t === '0' ? 'A' : 'B'}.`]);
    }
    for (const t of ['-2', '-1/2', '0', '1', '2', 'sqrt(2)']) {
      const f = fixture('metric.division-length', { t });
      const fragment = rendered(f);
      expect(fragment.lines.join(' ')).toContain(t === '0' ? 'BP' : 'AP');
      // Each part is a non-negative multiple of the whole, however the point stands on the line.
      expect(fragment.lines.join(' ')).not.toContain('\\left(-');
      for (const output of f.math.neededOutputs(f.app))
        if (output.kind === 'length-sq') expect(fragment.lines.some((line) => line.endsWith(`=${rootValue(output.value).tex}`))).toBe(true);
      const place = radToNumber(q(t));
      expect(fragment.notes[0].includes('за точкой A')).toBe(place < 0);
      expect(fragment.notes[0].includes('за точкой B')).toBe(place > 1);
    }
    expect(rendered(fixture('metric.division-length', { t: '1/2' })).notes[0]).toBe('P — середина AB, поэтому AP = ½·AB.');
    const quarter = rendered(fixture('metric.division-length', { t: '1/4' }));
    expect(quarter.lines).toEqual(['AP=\\dfrac{1}{4}\\,AB', 'AP=\\dfrac{1}{4}\\cdot 2=\\dfrac{1}{2}']);
    expect(quarter.notes[0]).toBe('P делит AB в отношении AP : PB = 1 : 3, поэтому AP = 1/4·AB.');
    const endpoint = fixture('metric.division-length', { t: '0', point: 'A' });
    expect(rendered(endpoint).lines.at(-1)).toBe('BA=AB=2');
  });
  it('does not restate a given division in the block that already states it', () => {
    for (const [t, output, expected] of [
      ['1/2', 0, 'Поэтому AP = ½·AB.'],
      ['1/4', 0, 'Поэтому AP = 1/4·AB.'],
      ['0', 1, 'Поэтому точка P совпадает с концом A.'],
    ] as const) {
      const f = fixture('metric.division-length', { t, output });
      const given = f.proof.applications.find(
        (app) => app.rule === 'source.admit' && app.outputs.some((claim) => claim.kind === 'division'),
      )!;
      const joined = { ...f.block, applications: [given, ...f.block.applications] };
      expect(f.block.applications).not.toContain(given);
      const fragment = f.render(f.app, { block: joined, naming: f.naming })!;
      expect(fragment.notes).toEqual([expected]);
    }
  });
  it('shows the independent numerical converse and only the needed isosceles altitude conclusions', () => {
    const converse = rendered(fixture('metric.pythagoras-converse'));
    expect(converse.lines).toEqual(['VA^{2}+VB^{2}=2+2', 'VA^{2}+VB^{2}=4=AB^{2}', 'VA\\perp VB']);
    const perpendicular = rendered(fixture('metric.isosceles-altitude'));
    expect(perpendicular.lines).toHaveLength(3);
    expect(perpendicular.lines.join(' ')).not.toContain('VP=1');
    expect(perpendicular.title).toBe('Высота равнобедренного треугольника VAB');
    const height = rendered(fixture('metric.isosceles-altitude', { output: 1 }));
    expect(height.lines).toContain('VA^{2}=2=VB^{2}');
    expect(height.lines).toContain('VP^{2}=2-\\dfrac{4}{4}=1');
    expect(height.lines.at(-1)).toBe('VP=1');
    const compactFixture = fixture('metric.isosceles-altitude', { output: 1 });
    const compact = compactFixture.render(compactFixture.app, {
      block: compactFixture.block,
      naming: compactFixture.naming,
      presentation: { compactCalculations: true },
    })!;
    expect(compact.lines).toHaveLength(height.lines.length - 1);
    expect(compact.lines.at(-1)).toBe('VP^{2}=2-\\dfrac{4}{4}=1,\\quad VP=1');
    expect(height.notes.join(' ')).toContain('теореме Пифагора');
    expect(perpendicular.notes.join(' ')).not.toContain('Пифагора');
  });
  it('derives the projection of a side by the cosine law before the perpendicular, including external and zero feet', () => {
    for (const offset of ['-2', '0', '1/3', '1', '2', 'sqrt(2)']) {
      const f = fixture('metric.foot-line-lengths', { offset, output: 1 });
      const fragment = rendered(f);
      // The foot lies beyond A exactly when the side VB is longer than the sum of the squares VA² + AB² allows.
      const outward = radToNumber(q(offset)) < 0;
      expect(fragment.lines[0]).toBe('\\begin{aligned}2\\,AB\\cdot \\overline{AH}={}&VA^{2}+AB^{2}\\\\&-VB^{2}\\end{aligned}');
      expect(fragment.lines).toContain('VH^{2}=VA^{2}-\\left(\\dfrac{\\overline{AH}}{AB}\\right)^{2}AB^{2}');
      expect(fragment.lines.at(-1)).toBe('VH=1');
      const division = fragment.lines.find((line) => line.startsWith('\\dfrac{\\overline{AH}}{AB}='))!;
      expect(division.endsWith(`=${radToTex(q(offset))}`)).toBe(true);
      for (const term of division.split('=').slice(1)) {
        const read = readTexQuantity(term);
        expect(read, term).not.toBeNull();
        if (read) expect(radEq(read.value, q(offset))).toBe(true);
      }
      expect(fragment.lines.some((line) => /^AH=/.test(line))).toBe(false);
      fragment.lines.forEach((line) => expect(() => renderToString(line, { throwOnError: true })).not.toThrow());
      expect(fragment.notes.join(' ').includes('тупой')).toBe(outward);
      expect(fragment.notes.join(' ').includes('лежит за точкой B')).toBe(radToNumber(q(offset)) > 1);
    }
    const divisionOnly = rendered(fixture('metric.foot-line-lengths'));
    expect(divisionOnly.lines).toHaveLength(3);
    expect(divisionOnly.title).toBe('Проекция VA на прямую AB');
    expect(divisionOnly.notes.join(' ')).not.toContain('по теореме Пифагора');
    expect(divisionOnly.lines.join(' ')).not.toContain('VH=');
    for (const offset of ['-2', '1/3', '2']) {
      const zero = rendered(fixture('metric.foot-line-lengths', { offset, height: '0', output: 1 }));
      expect(zero.lines.at(-1)).toBe('V\\in AB');
      expect(zero.lines.at(-2)).toMatch(/=0$/);
      expect(zero.segments.some((segment) => segment.includes('V') && segment.includes('H'))).toBe(false);
    }
  });
  it('keeps fractional metric substitutions free of stacked bars within eight physical rows', () => {
    for (const scale of ['1/3', 'sqrt(2)/3', '1+sqrt(2)']) {
      rendered(fixture('metric.affine-length', { scale }));
      rendered(fixture('metric.isosceles-altitude', { scale, output: 1 }));
      for (const offset of ['-1/3', '1/3', '4/3']) {
        const foot = rendered(fixture('metric.foot-line-lengths', { scale, offset, output: 1 }));
        expect(foot.lines.reduce((count, line) => count + physicalRows(line), 0)).toBe(8);
      }
    }
    const zero = rendered(fixture('metric.foot-line-lengths', { offset: '1/3', height: '0', output: 1 }));
    expect(zero.lines[2]).toContain(' : ');
    expect(zero.lines[2]).toContain('=\\dfrac{1}{3}');
  });
  it('reduces foot algebra only through the actual checked hypotenuse producer while retaining consumed division work', () => {
    const compact = fixture('metric.foot-line-lengths', { output: 1, hypotenuseProof: true });
    const given = fixture('metric.foot-line-lengths', { output: 1 });
    const division = fixture('metric.foot-line-lengths', { output: 1, hypotenuseProof: true, consumeDivision: true });
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const reduced = rendered(compact);
      expect(reduced.lines).toEqual(['VH^{2}=\\dfrac{VA^{2}\\cdot VB^{2}}{AB^{2}}', 'VH^{2}=\\dfrac{2\\cdot 2}{4}=1', 'VH=1']);
      expect(reduced.lines.reduce((sum, line) => sum + physicalRows(line), 0)).toBe(3);
      expect(reduced.notes.join(' ')).toContain(locale === 'ru' ? 'равенство Пифагора' : 'Pythagorean equality');
      const arithmetic = readTexQuantity('\\dfrac{2\\cdot 2}{4}');
      expect(arithmetic?.value).toEqual(q('1'));
      // Equal scalar data alone cannot replace the theorem's actual consumed ancestry.
      const stated = rendered(given);
      expect(stated.lines).toHaveLength(6);
      expect(stated.lines[0]).toContain('\\overline{AH}');
      expect(stated.lines.at(-1)).toBe('VH=1');
      const retained = rendered(division);
      expect(retained.lines).toHaveLength(6);
      expect(retained.lines.some((line) => line.startsWith('\\dfrac{\\overline{AH}}{AB}='))).toBe(true);
      expect(retained.lines.at(-1)).toBe('VH=1');
    }
    const hypotenuse = compact.proof.applications.find(({ id }) => id === compact.app.premises[1].app)!;
    expect(hypotenuse.binding).toEqual({ kind: 'metric.pythagoras', at: 'V', a: 'A', b: 'B' });
    expect(
      hypotenuse.premises.map(({ app, output }) => compact.proof.applications.find(({ id }) => id === app)!.outputs[output].kind),
    ).toEqual(['orthogonal-directions', 'length-sq', 'length-sq']);
  });
  it('composes only checked applications without mutating the proof or needing a family goal', () => {
    const f = fixture('metric.affine-length');
    const before = JSON.stringify([f.snapshot, f.proof], (_, value) => (typeof value === 'bigint' ? String(value) : value));
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const fragment = rendered(f);
      expect(fragment.lines.at(-1)).toBe('VP=1');
      expect(fragment.uses).toEqual(expect.arrayContaining(['V', 'A', 'B', 'P']));
      expect(f.math.renderApplication(f.app, { block: f.block, naming: f.naming })).toBeNull();
    }
    const sourceApp = f.proof.applications.find((app) => app.rule === 'source.admit')!;
    expect(f.render(sourceApp, { block: f.block, naming: f.naming })).toBeNull();
    expect(elementaryMetricFormulaProfile(sourceApp, consumedSlots(f.proof))).toBeNull();
    expect(() => f.render({ ...f.app }, { block: f.block, naming: f.naming })).toThrow('outside its checked proof');
    expect(JSON.stringify([f.snapshot, f.proof], (_, value) => (typeof value === 'bigint' ? String(value) : value))).toBe(before);
  });
});
