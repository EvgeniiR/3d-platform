import { describe, expect, it } from 'vitest';
import {
  STEP_WEIGHT,
  auxiliaryObjects,
  chooseRoute,
  compareShapes,
  compareRoutes,
  pickRoute,
  routeCost,
  routeKey,
  type RouteCode,
  type RouteOption,
  type StepKind,
} from './routes';
import type { Solution, SolutionMethod } from './types';
import { solve } from './solvers';
import { LIBRARY } from '../tasks/library';
import { libraryInput } from '../tasks/libraryCorpus.testSupport';

function option(code: RouteCode, shape: StepKind[], steps = shape.length): RouteOption {
  const solution: Solution = {
    question: 'q',
    answerTex: '1',
    cues: [],
    warnings: [],
    steps: Array.from({ length: steps }, (_, i) => ({ id: `s${i}`, title: 't', lines: [], cues: [] })),
  };
  return { code, label: routeKey(code), cost: routeCost(shape), shape, solution };
}

const face: RouteCode = { kind: 'plane', points: ['A', 'B', 'C', 'D'] };
const section: RouteCode = { kind: 'plane', points: ['B', 'D', 'E', 'F'] };
const parallel: RouteCode = { kind: 'parallel-plane', along: ['A', 'N'] };
const projection: RouteCode = { kind: 'projection', points: ['A', 'D', 'E', 'H'], along: ['A', 'F'] };

describe('route cost (§4.2 table)', () => {
  it('pins every weight of the table', () => {
    expect(STEP_WEIGHT).toEqual({
      given: 0,
      listing: 0,
      closing: 0,
      trace: 1,
      lemma: 1,
      'outside-point': 1,
      'diagonal-section': 2,
      'aux-line': 2,
      'aux-plane': 3,
      projection: 3,
      'linear-equation': 2,
    });
  });

  it('sums the weights of a shape', () => {
    expect(routeCost([])).toBe(0);
    expect(routeCost(['given', 'listing', 'closing'])).toBe(0);
    // §7 пр. 5 shape: section, trace on base, parallelogram, hourglass, closing.
    expect(routeCost(['given', 'diagonal-section', 'trace', 'lemma', 'lemma', 'closing'])).toBe(5);
    expect(routeCost(['projection', 'trace', 'lemma', 'linear-equation'])).toBe(7);
  });

  it('counts only auxiliary objects for the first tie-break', () => {
    expect(auxiliaryObjects(['trace', 'lemma'])).toBe(0);
    expect(auxiliaryObjects(['trace', 'lemma', 'projection'])).toBe(1);
    expect(auxiliaryObjects(['diagonal-section', 'aux-line', 'aux-plane', 'outside-point', 'lemma'])).toBe(4);
  });
});

describe('route choice', () => {
  it('prefers the lower cost even with more steps', () => {
    const cheap = option(face, ['trace', 'trace', 'lemma']);
    const dear = option(section, ['diagonal-section', 'lemma', 'lemma']);
    expect(pickRoute([dear, cheap])).toBe(cheap);
  });

  it('ties on cost: fewer auxiliary objects win over fewer steps', () => {
    const fewSteps = option(section, ['diagonal-section', 'lemma'], 2);
    const fewAux = option(face, ['trace', 'trace', 'lemma'], 5);
    expect(pickRoute([fewSteps, fewAux])).toBe(fewAux);
  });

  it('keeps the same winner when mathematical events are regrouped into printed steps', () => {
    const first = option(face, ['trace', 'lemma'], 20);
    const second = option(section, ['trace', 'lemma'], 1);
    expect(pickRoute([second, first])).toBe(first);
    first.solution.steps.length = 1;
    second.solution.steps.length = 30;
    expect(pickRoute([first, second])).toBe(first);
    // A stale display cost cannot change the actual mathematical event ledger.
    first.cost = 999;
    second.cost = 0;
    expect(pickRoute([second, first])).toBe(first);
  });

  it('uses semantic route identity after equal work and auxiliary burden', () => {
    const options = [projection, parallel, face, section].map((code) => option(code, ['lemma']));
    const canonical = [...options].sort((a, b) => (routeKey(a.code) < routeKey(b.code) ? -1 : 1))[0];
    expect(pickRoute(options)).toBe(canonical);
    expect(pickRoute([...options].reverse())).toBe(canonical);
    expect(compareRoutes(options[0], options[1])).toBe(-compareRoutes(options[1], options[0]));
  });

  it('is independent of the order of the options', () => {
    const a = option({ kind: 'traces', sections: [] }, ['trace'], 2);
    const b = option({ kind: 'traces', sections: [['B', 'D', 'E', 'F']] }, ['trace'], 2);
    expect(pickRoute([a, b])).toBe(a);
    expect(pickRoute([b, a])).toBe(a);
    const c = option({ kind: 'plane', points: ['A', 'B'] }, ['trace'], 2);
    const d = option({ kind: 'plane', points: ['A', 'C'] }, ['trace'], 2);
    expect(pickRoute([d, c])).toBe(c);
  });

  it('gives canonical distinct keys', () => {
    const keys = [face, section, parallel, projection, { kind: 'traces', sections: [] } as RouteCode].map(routeKey);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe('chooseRoute', () => {
  const cheap = option(face, ['trace', 'lemma']);
  const dear = option(projection, ['projection', 'lemma']);

  it('shows the default silently when none is requested', () => {
    const solution = chooseRoute([dear, cheap]);
    expect(solution.route).toEqual(face);
    expect(solution.routeLabel).toBe(cheap.label);
    expect(solution.warnings).toEqual([]);
    expect(solution.routes?.map((r) => r.code)).toEqual([face, projection]);
  });

  it('honours a valid request', () => {
    const solution = chooseRoute([dear, cheap], projection);
    expect(solution.route).toEqual(projection);
    expect(solution.routeLabel).toBe(dear.label);
    expect(solution.warnings).toEqual([]);
  });

  it('falls back to the default and flags it, without a warning line, for an unknown code', () => {
    const solution = chooseRoute([dear, cheap], parallel);
    expect(solution.route).toEqual(face);
    expect(solution.routeFallback).toBe(true);
    expect(solution.routeLabel).toBe(cheap.label);
    expect(solution.warnings).toEqual([]);
  });

  it('flags a fallback only when one happened', () => {
    expect(chooseRoute([dear, cheap]).routeFallback).toBeUndefined();
    expect(chooseRoute([dear, cheap], projection).routeFallback).toBeUndefined();
  });

  it('lists routes only when there are two or more', () => {
    const solution = chooseRoute([cheap]);
    expect(solution.route).toEqual(face);
    expect(solution.routes).toBeUndefined();
    expect(solution.routeLabel).toBe(cheap.label);
  });
});

/**
 * The trace construction retains its reviewed route costs; unsupported geometric families refuse.
 * Catalogue entries keep their mathematical input independently of method support.
 */
describe('default routes of the textbook examples', () => {
  interface Pinned {
    id: string;
    method: SolutionMethod;
    route: RouteCode;
    cost: number;
    textbook: boolean;
    why?: string;
  }
  const ROWS: Pinned[] = [
    // §7 пр. 3: the trace through K parallel to BD₁ in BDD₁B₁, then ordinary traces.
    {
      id: 'supplement1-cube-kl-parallel-bd1',
      method: 'traces',
      route: { kind: 'traces', sections: [['B', 'D', 'D1', 'B1']] },
      cost: 7,
      textbook: true,
    },
    // §7 пр. 5 by traces: the trace C₁M meets the face diagonal CD₁ of BCD₁A₁, and in that section
    // the parallel to BD₁ reaches BC inside the figure — one point off the figure fewer than the
    // textbook's ABC₁D₁, whose parallel through C₁ meets AB beyond B. ABC₁D₁ stays a route.
    {
      id: 'supplement1-cube-mc1-parallel-bd1',
      method: 'traces',
      route: { kind: 'traces', sections: [['B', 'C', 'D1', 'A1']] },
      cost: 6,
      textbook: false,
      why: 'BCD₁A₁ reaches BC without a point outside the figure',
    },
  ];
  it.each(['supplement1-cube-plane-d1-parallel-cek', 'supplement1-tetrahedron-pq-parallel-ck'])(
    '%s: refuses the unsupported geometric route family without substituting a default',
    (id) => {
      const task = LIBRARY.find((candidate) => candidate.id === id)!;
      const solved = solve(task.kind, { ...libraryInput(task).input, method: 'synthetic' });
      expect(solved.ok).toBe(false);
      if (solved.ok) throw Error('This geometric projection proof is not supported');
      expect(solved.error).toContain('Выберите');
    },
  );
  it.each([
    'supplement1-box-plane-a1dc1',
    'supplement1-box-plane-nbm',
    'supplement1-cube-plane-c1m-bd1',
    'supplement1-tetrahedron-plane-dm-parallel-an',
    'supplement1-prism-plane-bm-parallel-nk',
    'supplement1-tetrahedron-pq-parallel-cm',
  ])('%s: completes its checked geometric argument', (id) => {
    const task = LIBRARY.find((candidate) => candidate.id === id)!;
    const solved = solve(task.kind, { ...libraryInput(task).input, method: 'synthetic' });
    expect(solved.ok, solved.ok ? '' : solved.error).toBe(true);
    if (solved.ok) {
      expect(solved.solution.method).toBe('synthetic');
      expect(solved.solution.answerTex).toBe(task.expected);
    }
  });
  it.each(ROWS.map((row) => [row.id, row] as const))('%s', (_id, row) => {
    const task = LIBRARY.find((candidate) => candidate.id === row.id)!;
    const solved = solve(task.kind, { ...libraryInput(task).input, method: row.method });
    expect(solved.ok, solved.ok ? '' : solved.error).toBe(true);
    if (!solved.ok) return;
    expect(solved.solution.route).toEqual(row.route);
    expect(solved.solution.routes?.[0].cost).toBe(row.cost);
    expect(row.textbook || row.why !== undefined).toBe(true);
  });
});

describe('mathematical route shape comparison', () => {
  it('prices semantic theorem events and auxiliary objects without a printed-step input', () => {
    expect(compareShapes(['lemma'], ['lemma', 'lemma'])).toBeLessThan(0);
    expect(compareShapes(['aux-line'], ['lemma', 'lemma'])).toBeGreaterThan(0);
    expect(compareShapes(['trace', 'lemma'], ['lemma', 'trace', 'listing'])).toBe(0);
  });
});
