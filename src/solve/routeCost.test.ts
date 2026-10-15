import { describe, expect, it } from 'vitest';
import {
  STEP_WEIGHT,
  argumentShape,
  auxiliaryObjects,
  chooseRoute,
  compareShapes,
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

function option(code: RouteCode, shape: StepKind[], steps = shape.length, cost = routeCost(shape)): RouteOption {
  const solution: Solution = {
    question: 'q',
    answerTex: '1',
    cues: [],
    warnings: [],
    steps: Array.from({ length: steps }, (_, i) => ({ id: `s${i}`, title: 't', lines: [], cues: [] })),
  };
  return { code, label: routeKey(code), cost, shape, solution };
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
    const cheap = option(face, ['trace', 'trace', 'trace', 'lemma']);
    const dear = option(section, ['diagonal-section', 'lemma', 'lemma']);
    expect(pickRoute([dear, cheap])).toBe(cheap);
  });

  it('ties on cost: fewer auxiliary objects win over fewer steps', () => {
    const fewSteps = option(section, ['diagonal-section', 'lemma'], 2, 3);
    const fewAux = option(face, ['trace', 'trace', 'lemma'], 5, 3);
    expect(pickRoute([fewSteps, fewAux])).toBe(fewAux);
  });

  it('ties on cost and auxiliaries: fewer steps win', () => {
    const short = option(face, ['trace', 'lemma'], 3, 2);
    const long = option(section, ['trace', 'lemma'], 6, 2);
    expect(pickRoute([long, short])).toBe(short);
  });

  it('ties on everything: face < diagonal section < parallel plane < projection', () => {
    const shape: StepKind[] = ['lemma'];
    const at = (code: RouteCode, withSection = false) => option(code, withSection ? ['diagonal-section', 'lemma'] : shape, 3, 2);
    // Equal cost, auxiliaries and steps: the carrier order alone decides.
    expect(pickRoute([at(projection), at(parallel)]).code).toEqual(parallel);
    expect(pickRoute([at(projection), at(face)]).code).toEqual(face);
    // Same shape, one route carried by a diagonal section: it ranks after the face and before the plane.
    expect(pickRoute([at(section, true), at(parallel, true), at(projection, true)]).code).toEqual(section);
    expect(pickRoute([at(parallel, true), at(projection, true)]).code).toEqual(parallel);
    const faces = option({ kind: 'traces', sections: [] }, shape, 3, 2);
    const viaSection = option({ kind: 'traces', sections: [['B', 'D', 'E', 'F']] }, shape, 3, 2);
    expect(pickRoute([viaSection, faces])).toBe(faces);
  });

  it('is independent of the order of the options', () => {
    const a = option({ kind: 'traces', sections: [] }, ['trace'], 2, 1);
    const b = option({ kind: 'traces', sections: [['B', 'D', 'E', 'F']] }, ['trace'], 2, 1);
    expect(pickRoute([a, b])).toBe(a);
    expect(pickRoute([b, a])).toBe(a);
    const c = option({ kind: 'plane', points: ['A', 'B'] }, ['trace'], 2, 1);
    const d = option({ kind: 'plane', points: ['A', 'C'] }, ['trace'], 2, 1);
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
    expect(solution.warnings).toEqual([]);
    expect(solution.routes?.map((r) => r.code)).toEqual([face, projection]);
  });

  it('honours a valid request', () => {
    const solution = chooseRoute([dear, cheap], projection);
    expect(solution.route).toEqual(projection);
    expect(solution.warnings).toEqual([]);
  });

  it('falls back to the default and flags it, without a warning line, for an unknown code', () => {
    const solution = chooseRoute([dear, cheap], parallel);
    expect(solution.route).toEqual(face);
    expect(solution.routeFallback).toBe(true);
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
  });
});

/**
 * The §4.2 table, pinned on the task book: each textbook example's default route and cost, and
 * whether the default is the textbook's own route. Every package adds the rows it decides.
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
    // §7 пр. 5 by the geometric method: the ratio is found in the section that holds BC. The textbook draws the trace
    // in ABC₁D₁ and argues in the base (a point beyond B); BCD₁A₁ is cheaper and holds the segment itself.
    {
      id: 'supplement1-cube-plane-c1m-bd1',
      method: 'synthetic',
      route: { kind: 'plane', points: ['B', 'C', 'D1', 'A1'] },
      cost: 6,
      textbook: false,
      why: 'the trace meets BC inside the figure in BCD₁A₁, and one hourglass there beats the textbook detour through ABC₁D₁ and the base',
    },
    // §8 пр. 4 by the geometric method: BD₁ lies in three diagonal sections and each gives the same five steps and cost,
    // so the tie falls to the canonical order of the route codes. The textbook's projection onto AA₁D₁D along A₁C₁
    // (B → E, «пристроим такой же параллелепипед») costs 8 and is offered as a route (`segmentPlaneSchool.test.ts`).
    {
      id: 'supplement1-box-plane-a1dc1',
      method: 'synthetic',
      route: { kind: 'plane', points: ['A', 'B', 'C1', 'D1'] },
      cost: 6,
      textbook: false,
      why: 'a section plus one hourglass beats the §8 projection set-up; the three sections tie by symmetry, and the textbook introduces projection on this very example',
    },
    // §10 пр. 1: the trace through D parallel to AN in ABD and two midlines cost 5; the textbook's plane through AN
    // parallel to DM (8) and a projection onto BCD along AN (7) are routes too.
    {
      id: 'supplement1-tetrahedron-plane-dm-parallel-an',
      method: 'synthetic',
      route: { kind: 'plane', points: ['A', 'B', 'C'] },
      cost: 5,
      textbook: false,
      why: 'the trace of α in ABD is already the parallel to AN through D, so the auxiliary plane of the textbook adds a plane and a trace for the same ratio',
    },
    // Exercise 7.1: the diagonal section SAC plus similarity.
    {
      id: 'supplement1-pyramid-plane-bn-ac',
      method: 'synthetic',
      route: { kind: 'plane', points: ['S', 'A', 'C'] },
      cost: 4,
      textbook: true,
    },
  ];
  // One answering route: the solution carries no route field, and the step it opens with is pinned instead.
  // §9 пр. 4 projects along KC (the textbook's D₁P is parallel to it) onto the base, where B₁ lands two edges beyond B
  // («замощение»), and costs 13; no plane of the figure that holds DB₁ gives the ratio. Exercise 10.2 projects along NK.
  // §8 пр. 5 projects along Q's line BL onto ABC, the face of CM, as the textbook does, and costs 15 (`projectionRatioSchool.test.ts`);
  // exercise 8.2 projects along CN.
  it.each([
    ['supplement1-cube-plane-d1-parallel-cek', 'Проектируем на грань ABCD вдоль KC'],
    ['supplement1-prism-plane-bm-parallel-nk', 'Проектируем на грань AA₁B₁B вдоль NK'],
    ['supplement1-tetrahedron-pq-parallel-cm', 'Проектируем на грань ABC вдоль BL'],
    ['supplement1-tetrahedron-pq-parallel-ck', 'Проектируем на грань ABC вдоль CN'],
  ])('%s: the projection is the only route', (id, first) => {
    const task = LIBRARY.find((candidate) => candidate.id === id)!;
    const solved = solve(task.kind, { ...libraryInput(task).input, method: 'synthetic' });
    expect(solved.ok, solved.ok ? '' : solved.error).toBe(true);
    if (!solved.ok) return;
    expect(solved.solution.routes).toBeUndefined();
    expect(solved.solution.steps[0].title).toBe(first);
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

describe('the order of two arguments that are not selectable routes', () => {
  /*
   * A shorter school proof of an angle or a distance is chosen by the order of routes without
   * its carrier: cost, then fewer constructed objects, then fewer steps. Each printed step is one
   * theorem and each point the argument builds is an auxiliary object.
   */
  it('shapes an argument by its printed steps and the points it builds', () => {
    expect(argumentShape(3, 0)).toEqual(['lemma', 'lemma', 'lemma']);
    expect(routeCost(argumentShape(3, 1))).toBe(5);
    expect(auxiliaryObjects(argumentShape(3, 2))).toBe(2);
  });
  it('prefers fewer steps, and between equal costs the argument that builds fewer points', () => {
    expect(compareShapes(argumentShape(5, 0), argumentShape(7, 0))).toBeLessThan(0);
    // A construction costs two theorems: five steps and a built point cost what seven steps do, and the tie goes to the one that builds nothing.
    expect(routeCost(argumentShape(5, 1))).toBe(routeCost(argumentShape(7, 0)));
    expect(compareShapes(argumentShape(5, 1), argumentShape(7, 0))).toBeGreaterThan(0);
    expect(compareShapes(argumentShape(4, 1), argumentShape(6, 0), 4, 6)).toBeGreaterThan(0);
    expect(compareShapes(argumentShape(6, 0), argumentShape(4, 1), 6, 4)).toBeLessThan(0);
  });
});
