import { renderToString } from 'katex';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { factKey } from '../claim/identity';
import { createApqProvider } from './apqProvider';
import { explainPerformedApq } from './explanations';
import { createSolutionExploration } from './index';
import type { ApqMacro, ApqProjection } from './apqProjection';
import type { ExplorationRequest, ExplorationResult, ExplorationView } from './types';

function request(edge = '6'): ExplorationRequest {
  const scene = templateScene('tetrahedron', { a: edge });
  scene.points.push(
    { id: 'P', name: 'P', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'B', t: '1/3' } },
    { id: 'Q', name: 'Q', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'C', t: '2/3' } },
  );
  return {
    kind: 'triangle-area',
    input: { ...assembleSolveInput({ scene, taskKind: 'triangle-area', slots: { tri: ['A', 'P', 'Q'] } }), method: 'synthetic' },
    constraints: { method: 'synthetic' },
  };
}
function projections(edge = '6') {
  const provider = createApqProvider(request(edge));
  for (let n = 0; n < 4 && provider.status === 'pending'; n++) provider.advance();
  expect(provider.witnesses).toHaveLength(3);
  return provider.witnesses.map((w) => w.projection);
}
function value<T>(result: ExplorationResult<T>) {
  if (!result.ok) throw Error(result.reason);
  return result.value;
}
let pool: ApqProjection[];
beforeAll(() => {
  setAppLocale('ru');
  pool = projections();
});
afterEach(() => setAppLocale('ru'));
const knownBefore = (projection: ApqProjection, macro: ApqMacro) =>
  new Set([...projection.givens, ...macro.requires.map((port) => port.claim)].map(factKey));
const target = (macro: ApqMacro) => ('triangle' in macro.action ? macro.action.triangle.join('') : macro.action.segment.join(''));

describe('performed APQ explanations', () => {
  it.each(['ru', 'en'] as const)('renders each actual checked branch in %s without dormant cooutputs', (locale) => {
    setAppLocale(locale);
    for (const projection of pool) {
      const known = new Set(projection.givens.map(factKey));
      for (const macro of projection.macros) {
        const explanation = explainPerformedApq(projection, macro, known, locale);
        expect(explanation.note.length).toBeGreaterThan(30);
        expect(explanation.premises).toHaveLength(macro.requires.length);
        expect(explanation.lines.length).toBeGreaterThan(1);
        for (const line of [...explanation.premises, ...explanation.lines])
          expect(() => renderToString(line, { throwOnError: true })).not.toThrow();
        if (locale === 'en') expect(explanation.note).not.toMatch(/[А-Яа-я]/);
        const text = explanation.lines.join(' ');
        expect(text).not.toMatch(/S_\{(?:BPQ|BCQ)\}|(?:BP|CQ)=/);
        if (macro.action.kind === 'heron-area') {
          expect(explanation.note).toContain(locale === 'ru' ? 'Герона' : 'Heron');
          expect(explanation.lines.at(-1)).toMatch(/^S_\{.*\}=/);
          expect(text).toContain('16S_{' + target(macro) + '}');
        }
        macro.produces.forEach((port) => known.add(factKey(port.claim)));
      }
    }
  });
  it('distinguishes the nested host theorem from the direct goal theorem', () => {
    const hostE = pool.find((p) => p.hostMethod === 'equilateral')!;
    const hostH = pool.find((p) => p.hostMethod === 'heron')!;
    const direct = pool.find((p) => p.rootMethod === 'heron')!;
    const explain = (p: ApqProjection, name: string) => {
      const macro = p.macros.find((m) => target(m) === name)!;
      return explainPerformedApq(p, macro, knownBefore(p, macro), 'ru');
    };
    expect(explain(hostE, 'ABC').note).toContain('равносторонний');
    expect(explain(hostE, 'ABC').lines.join()).not.toContain('2xy');
    expect(explain(hostH, 'ABC').lines.join()).toContain('16S_{ABC}');
    expect(explain(direct, 'APQ').lines.join()).toContain('16S_{APQ}');
    expect(explain(direct, 'APQ').premises).toEqual(['AP^{2}=4', 'PQ^{2}=12', 'AQ^{2}=16']);
  });
  it('names the exact common-height bases, altitude vertex and consumed parent', () => {
    const p = pool.find((p) => p.hostMethod === 'equilateral')!;
    const middle = p.macros.find((m) => target(m) === 'ABQ')!;
    const root = p.macros.find((m) => target(m) === 'APQ')!;
    const first = explainPerformedApq(p, middle, knownBefore(p, middle), 'ru');
    const last = explainPerformedApq(p, root, knownBefore(p, root), 'ru');
    expect(first.note).toContain('Основания AQ и AC');
    expect(first.note).toContain('вершины B');
    expect(first.lines[0]).toBe('\\frac{S_{BAQ}}{S_{ABC}}=\\frac{AQ}{AC}');
    expect(last.note).toContain('Основания AP и AB');
    expect(last.note).toContain('вершины Q');
    expect(last.lines[0]).toBe('\\frac{S_{QAP}}{S_{BAQ}}=\\frac{AP}{AB}');
  });
  it('requires the actual AQ and BQ premises before explaining PQ', () => {
    const p = pool.find((p) => p.rootMethod === 'heron')!;
    const pq = p.macros.find((m) => target(m) === 'PQ')!;
    const known = new Set(p.givens.map(factKey));
    expect(() => explainPerformedApq(p, pq, known, 'ru')).toThrow('unproved premise');
    const aq = p.macros.find((m) => target(m) === 'AQ')!;
    aq.produces.forEach((port) => known.add(factKey(port.claim)));
    expect(() => explainPerformedApq(p, pq, known, 'ru')).toThrow('unproved premise');
    const bq = p.macros.find((m) => target(m) === 'BQ')!;
    bq.produces.forEach((port) => known.add(factKey(port.claim)));
    const shown = explainPerformedApq(p, pq, known, 'ru');
    expect(shown.premises).toContain('AQ^{2}=16');
    expect(shown.premises).toContain('BQ^{2}=28');
    expect(shown.note).toContain('косинусов');
    expect(shown.lines.join()).toContain('QP^{2}');
    expect(shown.lines.join()).not.toContain('S_');
    expect(() => explainPerformedApq(pool[0], pq, known, 'ru')).toThrow('binding changed');
    setAppLocale('en');
    expect(() => explainPerformedApq(p, pq, known, 'ru')).toThrow('binding changed');
  });
  it('restores the shared scale and ordinary units after the coefficient calculation', () => {
    const p = pool.find((p) => p.hostMethod === 'heron')!,
      macro = p.macros.find((m) => target(m) === 'ABC')!;
    for (const scale of [
      { kind: 'symbol', symbol: 'a' },
      { kind: 'unit', unit: 'cm' },
    ] as const) {
      const explanation = explainPerformedApq(p, macro, knownBefore(p, macro), 'ru', scale);
      expect(explanation.note).toContain('Последнее равенство');
      expect(explanation.lines.at(-1)).toContain(scale.kind === 'symbol' ? 'a^{2}' : '\\text{см}^{2}');
    }
    const changed = projections('12').find((p) => p.hostMethod === 'heron')!;
    const changedMacro = changed.macros.find((m) => target(m) === 'ABC')!;
    const fresh = explainPerformedApq(changed, changedMacro, knownBefore(changed, changedMacro), 'ru');
    expect(fresh.premises).toEqual(['AB^{2}=144', 'BC^{2}=144', 'AC^{2}=144']);
    expect(fresh.lines.at(-1)).toContain('36');
  });
  it('publishes explanations only after perform and drops the discarded suffix on backtrack', () => {
    const admission = createSolutionExploration(request());
    if (admission.status !== 'ready') throw Error(admission.reason);
    const session = admission.session;
    let view = value(session.advance(4));
    const pick = (kind: ApqMacro['action']['kind']) => {
      const choice = view.choices.find((c) => c.action.kind === kind)!;
      view = value(session.choose(view.state, choice.ref));
    };
    const noHidden = (v: ExplorationView) => {
      expect(v.history.every((event) => !('explanation' in event))).toBe(true);
      expect(JSON.stringify(v.choices)).not.toContain('premises');
    };
    noHidden(view);
    pick('common-height-area');
    pick('common-height-area');
    const fork = view.state;
    pick('heron-area');
    noHidden(view);
    pick('heron-area');
    const performed = view.history.at(-1)!;
    expect(performed.kind).toBe('perform');
    if (performed.kind !== 'perform') throw Error('Expected checked action');
    expect(performed.explanation.lines.join()).toContain('S_{ABC}');
    expect(performed.explanation.lines.join()).not.toContain('S_{APQ}');
    view = value(session.backtrack(view.state, fork));
    noHidden(view);
    pick('equilateral-area');
    pick('equilateral-area');
    const replacement = view.history.at(-1)!;
    expect(replacement.kind === 'perform' && replacement.explanation.note).toContain('равносторонний');
    const completion = value(session.complete(view.state));
    expect(completion.automatic.filter((event) => event.kind === 'perform').every((event) => 'explanation' in event)).toBe(true);
  });
});
