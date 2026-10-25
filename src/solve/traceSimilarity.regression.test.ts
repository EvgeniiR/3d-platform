/**
 * The lemma that places a point a trace meets (`traceSimilarity.ts`), over the worked examples of the textbook and over
 * a grid of figures, planes and shares: every claim a lemma prints is true of the exact positions, a point gets one
 * step, no letter is written before a step introduces it, and the share a lemma derives is the exact one.
 */
import { sweepSize } from '../test/deep.testSupport';
import { describe, expect, it } from 'vitest';
import { crossSection, planeFromPoints } from '../geometry/section';
import { plainName, escapeName, radToTex } from '../math/format';
import { RAD_ONE, radDiv, radEq, radFromRat, radSub } from '../math/rad';
import { rat } from '../math/rational';
import { v3int, vAdd, vDot, vEq, vScale, vSub, type V3 } from '../math/vec3';
import { LIBRARY } from '../tasks/library';
import { libraryInput } from '../tasks/libraryCorpus.testSupport';
import { readFigure } from './figureParallels';
import { lettersBeforeIntroduction } from './tracePrimitives';
import { constructionRatios } from './sectionVertexRatios';
import { solve } from './solvers';
import { claimFailure } from './traceSimilarity';
import { fixture, input, parallelPlanes, triples, type Fixture } from './traces.testSupport';
import { traceConstruction, solveTraces } from './traces';
import { measureTraceSection, proveTraceVertices } from './traceMeasurement';
import { prepareSection } from './sections/prepare';
import { cubeSectionAreaPlanner } from './sections/registry';
import { cubeCornerInventory } from './sections/traceCertificate';
import type { Claim } from './claim/types';
import { givenPlane } from './givenPlane';
import type { Pt, SolveInput } from './types';

const task = (id: string): SolveInput => {
  const found = LIBRARY.find((candidate) => candidate.id === id);
  if (!found) throw new Error(id);
  return libraryInput(found).input;
};

const lemmas = (id: string, method: 'traces') => {
  const outcome = solveTraces('section', { ...task(id), method }, measureTraceSection, proveTraceVertices);
  if (!outcome.ok) throw new Error(`${id}: ${outcome.error}`);
  return outcome.solution.steps.filter((step) => step.id.startsWith('trace-similarity-') || step.id.startsWith('trace-vertex-'));
};

describe('the worked examples place each point by one lemma', () => {
  it('cube KLM: the corner P₁ of the trace MP₁ ∥ KL, by the triangles DMP₁ and D₁LK on parallel edges', () => {
    const [lemma] = lemmas('supplement1-cube-klm', 'traces');
    expect(lemma.title).toBe('Подобие треугольников DMP₁ и D₁LK');
    expect(lemma.lines).toContain('\\triangle DMP_{1}\\sim\\triangle D_{1}LK');
    expect(lemma.lines).toContain('DM=\\dfrac{1}{2}\\,CD=\\dfrac{3}{4}\\,D_{1}L');
    expect(lemma.lines.at(-1)).toBe('\\dfrac{AP_{1}}{P_{1}D}=3');
  });

  it('cube, plane through A₁ and M parallel to BC₁: the auxiliary X, the vertex C proved on the trace MX, and P₁ — three lemmas', () => {
    const lemma = lemmas('supplement1-cube-parallel-bc1', 'traces');
    expect(lemma.map((step) => step.title)).toEqual([
      'Равные треугольники D₁A₁X и CBC₁',
      'След MX проходит через вершину C',
      'Равные треугольники BCP₁ и D₁A₁M',
    ]);
    expect(lemma[1].lines.at(-1)).toMatch(/\\Rightarrow\\ C'=C$/);
  });

  it('prism: the vertex A is proved to lie on the trace P₁A, and the midline gives P₁ once', () => {
    const lemma = lemmas('supplement1-prism-parallel-a1n-mb', 'traces');
    expect(lemma.map((step) => step.title)).toEqual(['Средняя линия NP₁ треугольника CC₁B', 'След P₁A проходит через вершину A']);
    expect(lemma[1].lines.at(-1)).toMatch(/\\Rightarrow\\ A'=A$/);
  });

  it('cube A₁BC₁ retains five separate ratio lemmas in its saved construction walk', () => {
    const outcome = solveTraces(
      'section',
      { ...task('supplement1-cube-parallel-a1bc1'), method: 'traces' },
      measureTraceSection,
      proveTraceVertices,
    );
    if (!outcome.ok) throw new Error(outcome.error);
    expect(outcome.solution.steps.filter((step) => step.id.startsWith('trace-similarity-'))).toHaveLength(5);
    expect(outcome.solution.steps.length).toBeLessThanOrEqual(18);
  });

  it('cube A₁BC₁ publicly proves and prints all five directed shares inside the complete argument', () => {
    const input = { ...task('supplement1-cube-parallel-a1bc1'), method: 'traces' as const };
    const prepared = prepareSection(input, 'section', cubeSectionAreaPlanner);
    if (
      prepared.status !== 'ready' ||
      prepared.capability.family !== 'cube-parallel-triangle' ||
      prepared.plans[0].snapshot.figure?.kind !== 'box'
    )
      throw Error('Expected source-authorized cube');
    const { snapshot } = prepared.plans[0];
    if (snapshot.figure?.kind !== 'box') throw Error('Expected box source');
    const p = cubeCornerInventory(prepared.capability.roles, snapshot.figure).points;
    const outcome = solve('section', input);
    if (!outcome.ok || outcome.diagnostics?.kind !== 'semantic-proof') throw Error('Expected complete replayed school argument');
    expect(outcome.solution.steps.length).toBeLessThanOrEqual(28);
    const proof = outcome.diagnostics.proof,
      archive = new Map(proof.applications.map((app) => [app.id, app]));
    expect(proof.snapshot).toBe(snapshot.id);
    const boundary = proof.applications.find((app) => app.rule === 'section.boundary')!;
    const ancestors = new Set<string>();
    const visit = (id: string) => {
      if (ancestors.has(id)) return;
      ancestors.add(id);
      archive.get(id)!.premises.forEach((ref) => visit(ref.app));
    };
    visit(boundary.id);
    const thales = proof.applications.filter((app) => app.rule === 'section.thales');
    expect(thales).toHaveLength(5);
    const tex = (point: string) => {
      const cue = outcome.solution.steps
        .flatMap((step) => step.cues)
        .find((cue) => cue.kind === 'point' && vEq(cue.at, proof.points[point]));
      if (cue?.kind !== 'point' || !cue.label) throw Error('A proved corner needs its visible name');
      return escapeName(cue.label);
    };
    const lines = outcome.solution.steps.flatMap((step) => step.lines);
    for (const [point, a, b, numerator] of [
      [p.P, p.A, p.B, 1],
      [p.Q, p.B, p.C, 2],
      [p.R, p.C, p.C1, 1],
      [p.U, p.D1, p.C1, 1],
      [p.V, p.A1, p.D1, 2],
    ] as const) {
      const app = thales.find((app) => app.outputs.some((c) => c.kind === 'division' && c.point === point))!;
      expect(app).toBeDefined();
      expect(ancestors.has(app.id)).toBe(true);
      const division = app.outputs.find((c): c is Extract<Claim, { kind: 'division' }> => c.kind === 'division' && c.point === point)!;
      expect(new Set([division.a, division.b])).toEqual(new Set([a, b]));
      expect(radEq(division.a === a ? division.t : radSub(RAD_ONE, division.t), radFromRat(rat(numerator, 3)))).toBe(true);
      const constructor = proof.applications.find((app) => app.introduces.includes(point))!;
      expect(constructor.rule).toBe('construction.parallel-intersection');
      expect(ancestors.has(constructor.id)).toBe(true);
      expect(lines).toContain(
        `\\dfrac{\\overline{${tex(division.a)}${tex(point)}}}{\\overline{${tex(division.a)}${tex(division.b)}}}=${radToTex(division.t)}`,
      );
    }
    const source = proof.applications.find(
      (app) => app.rule === 'source.admit' && app.outputs.some((c) => c.kind === 'division' && c.point === p.K),
    )!;
    expect(ancestors.has(source.id)).toBe(true);
    const division = source.outputs.find((c): c is Extract<Claim, { kind: 'division' }> => c.kind === 'division' && c.point === p.K)!;
    expect(radEq(division.a === p.A ? division.t : radSub(RAD_ONE, division.t), radFromRat(rat(1, 3)))).toBe(true);
    expect(outcome.solution.steps.map((step) => step.note).join(' ')).toMatch(/Фалеса/);
    expect(outcome.solution.steps.map((step) => step.note).join(' ')).toMatch(/параллел/i);
  });

  it('cube D₁ ∥ CEK: the parallelogram KCP₃D₁, the auxiliary X, the apex lemma at X and the moved triangle T P₁ P₂', () => {
    const lemma = lemmas('supplement1-cube-parallel-d1cek', 'traces');
    expect(lemma.map((step) => step.title)).toEqual([
      'Параллелограмм KCP₃D₁',
      'Подобие треугольников C₁D₁X и BEC',
      'Подобие треугольников XC₁P₃ и XB₁P₁',
      'Равные треугольники TP₁P₂ и DCK',
    ]);
    expect(lemma[3].defines).toBe('T');
  });
});

describe('the claims a lemma prints are checked against the exact positions', () => {
  const at = (name: string, x: number, y: number, z: number): Pt => ({ id: name, name, position: v3int(x, y, z) });
  const [a, b, c, d] = [at('A', 0, 0, 0), at('B', 2, 0, 0), at('C', 0, 3, 0), at('D', 2, 3, 0)];

  it('accepts a true claim of each kind and rejects a false one', () => {
    expect(claimFailure({ kind: 'parallel', first: [a, b], second: [c, d] })).toBeNull();
    expect(claimFailure({ kind: 'parallel', first: [a, b], second: [a, c] })).not.toBeNull();
    expect(claimFailure({ kind: 'unit', first: [a, b], second: [c, d] })).toBeNull();
    expect(claimFailure({ kind: 'unit', first: [a, b], second: [a, c] })).not.toBeNull();
    expect(claimFailure({ kind: 'equal', first: [a, b], second: [c, d] })).toBeNull();
    expect(claimFailure({ kind: 'equal', first: [a, b], second: [a, c] })).not.toBeNull();
    expect(claimFailure({ kind: 'on-line', point: at('M', 1, 0, 0), line: [a, b] })).toBeNull();
    expect(claimFailure({ kind: 'on-line', point: at('M', 1, 1, 0), line: [a, b] })).not.toBeNull();
    // The same triangle at ratio 1 is a homothety; another triangle, or ratio 2, is not.
    const k = radFromRat(rat(1n, 1n));
    expect(claimFailure({ kind: 'homothetic', first: [a, b, c], second: [a, b, c], k })).toBeNull();
    expect(claimFailure({ kind: 'homothetic', first: [a, b, c], second: [a, b, d], k })).not.toBeNull();
    expect(claimFailure({ kind: 'homothetic', first: [a, b, c], second: [a, b, c], k: radFromRat(rat(2n, 1n)) })).not.toBeNull();
  });
});

/** The share of `point` on the edge `from to`, from the coordinates. */
const share = (point: V3, from: V3, to: V3) => radDiv(vDot(vSub(point, from), vSub(to, from)), vDot(vSub(to, from), vSub(to, from)));

/** The figure's grid with the points at a quarter and three quarters of each edge added: the shares 1:3 and 3:1 beside the thirds and halves. */
function withQuarters(base: Fixture): Fixture {
  const grid = [...base.grid];
  for (const face of base.faces) {
    face.forEach((from, index) => {
      const to = face[(index + 1) % face.length];
      for (const [m, n] of [
        [1n, 4n],
        [3n, 4n],
      ]) {
        const at = vAdd(from, vScale(vSub(to, from), radFromRat(rat(m, n))));
        if (!grid.some((point) => vEq(point.position, at)))
          grid.push({ id: `quarter-${grid.length}`, name: `Q${grid.length}`, position: at });
      }
    });
  }
  return { ...base, grid };
}

describe('over a grid of figures, planes and shares', () => {
  const FIGURES: [string, Record<string, string>][] = [
    ['cube', { a: '4' }],
    ['box', { a: '3', b: '4', c: '6' }],
    ['prism', { n: '3', a: '6', h: '4' }],
    ['prism', { n: '4', a: '3', h: '5' }],
    ['pyramid', { n: '4', a: '6', h: '4' }],
    ['tetrahedron', { a: '6' }],
  ];

  /** A cell of the grid solved by the trace construction and the lemmas: what each lemma printed, and the share it reached. */
  function check(data: SolveInput, label: string, tally: { corners: number; byLemma: number; cells: number }): void {
    const traced = traceConstruction(data);
    if (!traced.ok) return;
    const result = constructionRatios(
      data,
      { steps: traced.steps, known: traced.known, built: traced.built },
      { figure: readFigure(data.scene, data.faces ?? []), names: [] },
    );
    tally.cells += 1;
    const corners = traced.built.filter((point) => point.kind === 'corner' && (point.how.kind === 'join' || point.how.kind === 'parallel'));
    tally.corners += corners.length;
    const sceneNames = new Set((data.allPoints ?? []).map((point) => plainName(point.name)));
    for (const item of result.derived) {
      if (!item.claims) continue;
      // Every fact a lemma printed holds of the exact positions.
      for (const claim of item.claims)
        expect(claimFailure(claim), `${label}: ${item.point.name}: ${JSON.stringify(claim.kind)}`).toBeNull();
      // One step for a point placed by a lemma.
      expect(item.steps, `${label}: ${item.point.name}`).toHaveLength(1);
      if (traced.built.some((point) => point.kind === 'corner' && vEq(point.at, item.point.position))) tally.byLemma += 1;
    }
    // The share a lemma reached is the exact one (the engine certifies it, and the test reads the positions again).
    for (const ratio of result.ratios) {
      const exact = share(ratio.corner.position, ratio.edge[0].position, ratio.edge[1].position);
      expect(exact && radEq(exact, ratio.t), `${label}: ${ratio.corner.name}`).toBe(true);
    }
    // No letter before its introduction in the construction and what the lemmas add to it.
    const steps = [...traced.steps, ...result.derived.flatMap((item) => item.steps)];
    const early = lettersBeforeIntroduction(steps, sceneNames).filter((letter) => !letter.endsWith("'"));
    // The order of the final list puts each lemma after the step that introduces its point: the letters it writes are those of the route and the scene.
    expect(
      early.filter(
        (letter) =>
          !traced.built.some((point) => plainName(point.label.display) === letter) &&
          !data.slots.plane?.some((point) => plainName(point.name) === letter),
      ),
      `${label}`,
    ).toEqual([]);
  }

  it('prints only true facts, one step a point, and derives the exact share, on figures with points at 1:3, 1:2, 2:1 and 3:1', () => {
    const tally = { corners: 0, byLemma: 0, cells: 0 };
    for (const [id, params] of FIGURES) {
      const before = { ...tally };
      const fig = withQuarters(fixture(id, params));
      let seen = 0;
      for (const triple of triples(fig, sweepSize(60, 120))) {
        const names = ['M', 'N', 'K'].filter((name) => !fig.points.some((point) => plainName(point.name) === name));
        const plane = triple.map((point) =>
          fig.points.some((p) => p.id === point.id) ? point : { ...point, name: names.shift() ?? point.name },
        );
        const data = input(fig, plane);
        if (!planeFromPoints(plane[0].position, plane[1].position, plane[2].position)) continue;
        const polygon = (() => {
          const p = planeFromPoints(plane[0].position, plane[1].position, plane[2].position)!;
          const cut = crossSection(fig.faces, p);
          return cut.ok && cut.section.kind === 'polygon';
        })();
        if (!polygon) continue;
        check(
          { ...data, allPoints: [...fig.points, ...plane.filter((p) => !fig.points.some((q) => q.id === p.id))] },
          `${id} ${plane.map((p) => p.name).join('')}`,
          tally,
        );
        seen += 1;
      }
      expect(seen, id).toBeGreaterThan(0);
      if (id === 'cube' || id === 'box') {
        // Figures with parallel faces: the trace parallel to a reference is the common case, and the lemma reaches about half of the corners of arbitrary planes.
        expect((tally.byLemma - before.byLemma) / (tally.corners - before.corners), id).toBeGreaterThan(0.4);
      }
    }
    expect(tally.cells).toBeGreaterThan(200);
    // The ratchet: most corners of figures with parallel faces are placed by a lemma about their trace, not by a search.
    // A plane through three arbitrary points of a pyramid or a prism is mostly joins of points on edges (Menelaus), which a search reaches and a lemma about a trace does not.
    expect(tally.byLemma / tally.corners).toBeGreaterThan(0.2);
  }, 600_000);

  it('does the same for planes given by parallelism', () => {
    const tally = { corners: 0, byLemma: 0, cells: 0 };
    for (const [id, params] of FIGURES.slice(0, 4)) {
      const fig = fixture(id, params);
      for (const form of ['parallel-line', 'parallel-plane'] as const) {
        for (const cell of parallelPlanes(fig, sweepSize(30, 60), form)) {
          const spare = ['M', 'N'].filter((name) => !fig.points.some((point) => plainName(point.name) === name));
          const through = form === 'parallel-line' ? 2 : 1;
          const refs = cell.refs.map((point, index) =>
            index < through && !fig.points.some((p) => p.id === point.id) ? { ...point, name: spare.shift()! } : point,
          );
          const byId = new Map([...fig.points, ...refs].map((point) => [point.id, point]));
          const plane = givenPlane({ refs: refs.map((point) => point.id), form }, byId);
          if (typeof plane === 'string') continue;
          const cut = crossSection(fig.faces, plane.plane);
          if (!cut.ok || cut.section.kind !== 'polygon' || cut.section.coincidesWithFace) continue;
          const data: SolveInput = {
            scene: fig.scene,
            allPoints: [...byId.values()],
            faces: fig.faces,
            slots: { plane: plane.through },
            planes: { plane },
            targets: {},
          };
          check(data, `${id} ${form} ${refs.map((p: Pt) => p.name).join(',')}`, tally);
        }
      }
    }
    expect(tally.cells).toBeGreaterThan(40);
    expect(tally.byLemma / tally.corners).toBeGreaterThan(0.5);
  }, 600_000);
});
