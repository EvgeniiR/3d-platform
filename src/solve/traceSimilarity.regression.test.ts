/**
 * The lemma that places a point a trace meets (`traceSimilarity.ts`), over the worked examples of the textbook and over
 * a grid of figures, planes and shares: every claim a lemma prints is true of the exact positions, a point gets one
 * step, no letter is written before a step introduces it, and the share a lemma derives is the exact one.
 */
import { sweepSize } from '../test/deep.testSupport';
import { describe, expect, it } from 'vitest';
import { crossSection, planeFromPoints } from '../geometry/section';
import { plainName } from '../math/format';
import { radDiv, radEq, radFromRat, radIsZero, radSign } from '../math/rad';
import { rat } from '../math/rational';
import { v3int, vAdd, vDot, vEq, vScale, vSub, type V3 } from '../math/vec3';
import { addPoint } from '../model/sceneObjects';
import { LIBRARY } from '../tasks/library';
import { libraryInput } from '../tasks/libraryCorpus.testSupport';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { templateScene } from '../test/scenes';
import { readFigure } from './figureParallels';
import { lettersBeforeIntroduction } from './tracePrimitives';
import { constructionRatios } from './sectionVertexRatios';
import { claimFailure } from './traceSimilarity';
import { fixture, input, parallelPlanes, triples, type Fixture } from './traces.testSupport';
import { traceConstruction, solveTraces } from './traces';
import { measureTraceSection, proveTraceVertices } from './traceMeasurement';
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

  it('retains the cube hexagon construction and recovers its area from one projection factor', () => {
    const input = { ...task('supplement1-cube-hexagon'), method: 'traces' as const };
    const first = solveTraces('section', input, measureTraceSection, proveTraceVertices);
    if (!first.ok) throw new Error(first.error);
    expect(first.solution.route).toBeDefined();
    const saved = solveTraces('section', { ...input, route: first.solution.route }, measureTraceSection, proveTraceVertices);
    if (!saved.ok) throw new Error(saved.error);
    expect(saved.solution.route).toEqual(first.solution.route);
    expect(saved.solution.answerTex?.split(' \\approx')[0]).toBe('S = \\dfrac{649}{14}');
    const steps = saved.solution.steps;
    expect(steps).toHaveLength(8);
    const transfer = steps.find((step) => step.definedPoints?.includes('X'));
    expect(transfer?.definedPoints).toEqual(expect.arrayContaining(['P₃', 'X']));
    expect(transfer?.lines).toContain('\\dfrac{D_{1}X}{D_{1}D}=\\dfrac{1}{2},\\quad D_{1}\\in [DX]');
    const landing = steps.find((step) => step.definedPoints?.includes('P₂'));
    expect(landing?.lines).toContain('\\overleftrightarrow{LX}\\cap[A_{1}D_{1}]=P_{2}');
    expect(landing?.lines).toContain('\\triangle P_{2}A_{1}L\\sim\\triangle P_{2}D_{1}X');
    expect(landing?.lines).toContain('\\dfrac{A_{1}P_{2}}{P_{2}D_{1}}=\\dfrac{A_{1}L}{D_{1}X}=\\dfrac{4}{3}');
    const projection = steps.find((step) => step.id === 'traces-section-projected-area');
    expect(projection?.definedPoints).toEqual(['P₂′', 'M′']);
    expect(projection?.lines.slice(0, 2)).toEqual(["\\pi(L)=A,\\quad \\pi(P_{2})=P_{2}'", "\\pi(M)=M',\\quad \\pi(P_{3})=C"]);
    expect(projection?.lines.at(-2)).toBe("S_0=S_{ABCD}-S_{BKP_{1}}-S_{DM'P_{2}'}=\\dfrac{59}{84}S_{ABCD}");
    expect(projection?.lines.at(-1)).toContain('\\dfrac{177}{7}');
    expect(steps.at(-1)?.lines).toContain('\\cos\\varphi=\\frac{|n_z|}{|\\vec n|}=\\frac{6}{11}');
    const normalStep = steps.find((step) => step.id === 'traces-projection-normal');
    const [a, b, c] = input.slots.plane!;
    const normal = normalStep?.cues.find((cue) => cue.kind === 'vector' && cue.label === 'n');
    const angle = steps.at(-1)?.cues.find((cue) => cue.kind === 'angle' && cue.label === 'φ');
    if (normal?.kind !== 'vector' || angle?.kind !== 'angle') throw Error('Missing projection angle witnesses');
    const direction = vSub(normal.to, normal.from),
      vertical = vSub(angle.toward2, angle.at);
    expect(radIsZero(vDot(direction, vSub(a.position, b.position)))).toBe(true);
    expect(radIsZero(vDot(direction, vSub(a.position, c.position)))).toBe(true);
    expect(vEq(angle.toward1, normal.to)).toBe(true);
    expect(radIsZero(vertical.x) && radIsZero(vertical.y)).toBe(true);
    expect(radSign(vDot(direction, vertical))).toBeGreaterThan(0);
    expect(steps.at(-1)?.cues).toContainEqual(expect.objectContaining({ kind: 'vector', label: 'n₀', to: angle.toward2 }));
    expect(steps.filter((step) => step.id.startsWith('traces-coordinate-'))).toHaveLength(0);
  });

  it('shares one opposite-face trace across an edge and its extension in a renamed box of unequal dimensions', () => {
    const box = templateScene('box', { a: '8', b: '6', c: '10' });
    const renamed = { ...box, points: box.points.map((point, index) => ({ ...point, name: `V${index + 1}` })) };
    const first = addPoint(renamed, { name: 'U', role: 'aux', def: { kind: 'ratio', a: 'A', b: 'B', m: '1', n: '3' } });
    const second = addPoint(first.scene, { name: 'W', role: 'aux', def: { kind: 'ratio', a: 'A', b: 'A1', m: '2', n: '3' } });
    const third = addPoint(second.scene, { name: 'Y', role: 'aux', def: { kind: 'midpoint', a: 'D1', b: 'C1' } });
    const taskKind = 'section';
    const view = assembleSolveInput({ scene: third.scene, taskKind, slots: { plane: [first.id, second.id, third.id] } });
    const result = solveTraces(taskKind, { ...view, method: 'traces' }, measureTraceSection, proveTraceVertices);
    if (!result.ok) throw Error(result.error);
    expect(result.solution.answerTex?.split(' \\approx')[0]).toBe('S = \\dfrac{60\\sqrt{94}}{7}');
    const stages = result.solution.steps;
    const transfer = stages.find((step) => step.definedPoints?.length === 2 && step.id.endsWith('-placement'));
    expect(transfer).toBeDefined();
    expect(transfer?.lines.filter((row) => row.includes('\\sim'))).toHaveLength(2);
    const projection = stages.find((step) => step.id === 'traces-section-projected-area');
    expect(projection?.lines.at(-1)).toContain('\\dfrac{180}{7}');
    expect(stages.at(-1)?.lines).toContain('\\cos\\varphi=\\frac{|n_z|}{|\\vec n|}=\\frac{3}{\\sqrt{94}}');
  });

  it('cube D₁ ∥ CEK: the parallelogram KCP₃D₁, the auxiliary X, the apex lemma at X and the moved triangle T P₁ P₂', () => {
    const lemma = lemmas('supplement1-cube-parallel-d1cek', 'traces');
    expect(lemma.map((step) => step.title)).toEqual([
      'Параллелограмм KCP₃D₁',
      'Подобие треугольников C₁D₁X и BEC',
      'Подобие треугольников XC₁P₃ и XB₁P₁',
      'Равные треугольники TP₁P₂ и DCK',
    ]);
    expect(lemma[1].lines).toContain(
      '\\overrightarrow{C_{1}D_{1}}=2\\,\\overrightarrow{BE},\\quad \\overrightarrow{C_{1}X}=2\\,\\overrightarrow{BC}',
    );
    expect(lemma[1].lines.some((line) => line.includes('C_{1}\\in[B_{1}X]'))).toBe(true);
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
    expect(claimFailure({ kind: 'inside-segment', point: at('M', 1, 0, 0), ends: [a, b] })).toBeNull();
    for (const point of [a, b, at('M', 3, 0, 0), at('M', 1, 1, 0)]) {
      expect(claimFailure({ kind: 'inside-segment', point, ends: [a, b] })).not.toBeNull();
    }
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
