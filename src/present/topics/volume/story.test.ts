import { describe, expect, it } from 'vitest';
import { cross, dist, dot, length, mid, sub } from '../../../geometry/vec';
import {
  advance,
  choose,
  closeBranch,
  compileShow,
  goToPart,
  openBranch,
  opening,
  pressNext,
  settle,
  shellOf,
  stateOf,
} from '../../engine/player';
import { compile, stateAt } from '../../engine/timeline';
import { viewCamera } from '../../stage/diagramGeometry';
import type { DiagramHand, DiagramView } from '../../stage/diagram';
import { cutNumbers } from './cut';
import { volumeFrame } from './frame';
import {
  BASE_HALF,
  HALF_VOLUME,
  HEIGHT,
  PRISM,
  PRISM_HEIGHT,
  QUARTER_VOLUME,
  SHEAR_LIMIT,
  TETRA_FACES,
  pyramid,
  snapCut,
  snapShear,
} from './model';
import { topic } from './topic';

const show = compileShow(topic);
const openRest = advance(show, pressNext(show, opening(show)), 10);
const index = (step: string) => topic.steps.findIndex(({ id }) => id === step);
const rest = (step: string) => show.timelines[index(step)].end;
const hand = (delta: number): DiagramHand => ({ dx: 0, dy: 0, along: () => delta, deltaAlong: () => delta, onPlane: () => null });
const fractionValue = (s: string) => Number(s.replace(/[≈\s]/g, '').replace(',', '.'));

describe('the classroom sequence', () => {
  it('checks the teacher’s actual opening cut and returns to its original handle and unmarked state', () => {
    const start = openRest;
    const base = stateOf(show, start);
    const open = volumeFrame(base, 'opening-cut');
    expect(open.rows).toEqual({});
    expect(base.cut).not.toBe(0.5);
    const grip = open.views[0].handles![0];
    const moved = grip.move(hand(0.63 - base.cut), base);
    const landed = grip.settle!({ ...base, ...moved });
    const chosen = settle(show, start, landed.held, landed.answer);
    const branch = openBranch(show, chosen, 'check-cut');
    expect(stateOf(show, branch)).toEqual(stateOf(show, chosen));
    const checked = advance(show, branch, 100);
    const actual = stateOf(show, checked);
    expect(actual.cut).toBe(0.63);
    const rows = volumeFrame(actual, 'opening-cut').rows!;
    expect(fractionValue(String(rows.upper))).toBeCloseTo(0.63 ** 3, 3);
    expect(fractionValue(String(rows.lower))).toBeCloseTo(1 - 0.63 ** 3, 3);
    expect(rows.upper).toMatch(/≈/);
    expect(rows.area).toBeUndefined();
    const returned = stateOf(show, advance(show, closeBranch(show, checked), 100));
    expect(returned).toEqual(stateOf(show, chosen));
    const restored = volumeFrame(returned, 'opening-cut');
    expect(restored.rows).toEqual({});
    expect(restored.views[0].handles![0].at).toEqual(pyramid(0.63, 0).section[1]);
  });

  it('keeps answers and proof marks beyond the prediction stop', () => {
    for (const [step, key] of [
      ['half-height', 'heightRow'],
      ['four-squares', 'tiles'],
      ['split-volumes', 'volumeRows'],
      ['similar-volumes', 'layerInk'],
      ['move-apex', 'shear'],
      ['equal-layers', 'layerInk'],
      ['whole-prism', 'prismTargetInk'],
      ['quarter-cut', 'volumeRows'],
      ['three-pieces', 'cells'],
      ['first-pair', 'proof'],
      ['second-pair', 'proof'],
    ]) {
      const timeline = show.timelines[index(step)];
      const { at } = timeline.holds[0];
      expect(stateAt(timeline, at)[key], step).toBe(0);
      expect(
        timeline.answers.every((answer) => answer.time > at),
        step,
      ).toBe(true);
    }
    const proof = show.timelines[index('half-proof')];
    expect(stateAt(proof, proof.holds[0].at).cut).not.toBe(HALF_VOLUME);
    expect(proof.end.cut).toBe(HALF_VOLUME);
  });

  it('reveals the volume fractions after the area and lets the class find equal shares before proving the scale law', () => {
    const area = classroomRest('four-squares');
    const question = advance(show, pressNext(show, area), 10);
    expect(shellOf(show, question)).toMatchObject({ stepId: 'split-volumes', holding: true, answer: null });
    expect(volumeFrame(stateOf(show, question), 'split-volumes').rows).toEqual({ height: '1/2', area: '1/4' });

    const observation = advance(show, pressNext(show, advance(show, question, 1)), 10);
    const midpoint = stateOf(show, observation);
    const pictured = volumeFrame(midpoint, 'split-volumes');
    expect(pictured.rows).toEqual({ upper: '1/8', lower: '7/8' });

    const grip = pictured.views[0].handles![0];
    const moved = grip.move(hand(HALF_VOLUME - midpoint.cut), midpoint);
    const landed = grip.settle!({ ...midpoint, ...moved });
    const balanced = settle(show, observation, landed.held, landed.answer);
    expect(volumeFrame(stateOf(show, balanced), 'split-volumes').rows).toEqual({ upper: '1/2', lower: '1/2' });
    expect(shellOf(show, balanced).answer).not.toContain('∛');

    const layerQuestion = advance(show, pressNext(show, balanced), 10);
    expect(shellOf(show, layerQuestion)).toMatchObject({ stepId: 'bound-layer', holding: true });
    expect(stateOf(show, layerQuestion)).toMatchObject({ enclosing: 0, bandFocus: 1, layerInk: 1, gapInk: 0 });
    const checked = advance(show, pressNext(show, advance(show, layerQuestion, 1)), 10);
    expect(shellOf(show, checked).holding).toBe(true);
    expect(stateOf(show, checked)).toMatchObject({ enclosing: 1, gapInk: 0 });
    const bounds = advance(show, pressNext(show, advance(show, checked, 1)), 10);
    expect(volumeFrame(stateOf(show, bounds), 'bound-layer').rows).toEqual({ volumeGap: 'Sh/3' });
    const prismQuestion = advance(show, pressNext(show, bounds), 10);
    expect(shellOf(show, prismQuestion)).toMatchObject({ stepId: 'similar-volumes', holding: true, answer: null });
    expect(volumeFrame(stateOf(show, prismQuestion), 'similar-volumes').rows).toEqual({ height: '1/2' });
  });

  it('renders special cuts exactly, distinguishes close readings and measures the complementary height from the base', () => {
    expect(cutNumbers(0.5)).toEqual({ height: '1/2', area: '1/4', upper: '1/8', lower: '7/8' });
    expect(cutNumbers(HALF_VOLUME)).toEqual({ height: '∛(1/2)', area: '∛(1/4)', upper: '1/2', lower: '1/2' });
    expect(cutNumbers(0.04).upper).toMatch(/^</);
    expect(cutNumbers(0.04).lower).toMatch(/^>/);
    expect(cutNumbers(0).upper).toBe('0');
    expect(cutNumbers(1).lower).toBe('0');
    for (const cut of [0, 1]) {
      const view = volumeFrame({ ...rest('split-volumes'), cut }, 'split-volumes').views[0];
      expect(view.solids).toHaveLength(1);
      expect(view.labels!.find((label) => label.text === 'P')!.at).toEqual(pyramid(cut, 0).apex);
    }
    expect(snapCut(HALF_VOLUME - 0.01)).toBe(HALF_VOLUME);
    expect(snapCut(HALF_VOLUME + 0.02)).toBe(HALF_VOLUME + 0.02);
    const whole = rest('half-proof');
    const marked = compile(topic.branches['from-base'].actions, whole).end;
    const bracket = volumeFrame(marked, 'half-proof').views[0].lines!.find((line) => line.tone === 'gold' && line.width === 3)!;
    expect(Math.abs(sub(bracket.points[0], bracket.points[1])[2])).toBeCloseTo((1 - HALF_VOLUME) * HEIGHT, 12);
    expect(bracket.points[1][2]).toBe(0);
  });

  it('keeps the cut and apex controls meaningful across their ranges, including an external altitude foot', () => {
    const shiftState = rest('move-apex');
    const shiftGrip = volumeFrame(shiftState, 'move-apex').views[0].handles![0];
    expect(shiftGrip.move(hand(100), shiftState).shear).toBe(SHEAR_LIMIT);
    expect(shiftGrip.move(hand(-100), shiftState).shear).toBe(-SHEAR_LIMIT);
    expect(snapShear(BASE_HALF + 0.02)).toBe(BASE_HALF);
    expect(pyramid(0.5, -SHEAR_LIMIT).foot[0]).toBeLessThan(-BASE_HALF);
    const initial = { ...rest('compare-slices'), cut: 0, shear: 0.87 };
    const [straight, shifted] = volumeFrame(initial, 'compare-slices').views;
    expect(straight.handles).toEqual([]);
    const [cut] = shifted.handles!;
    expect(cut.move(hand(-10), initial)).toEqual({ cut: 0 });
    expect(cut.move(hand(10), initial)).toEqual({ cut: 1 });
    expect(shiftGrip.move(hand(0.1), initial).shear).toBeCloseTo(0.97, 12);
  });

  it.each(['first-pair', 'second-pair'])('places the common apex above the base in the spatial view of %s', (id) => {
    const [spatial, inset] = volumeFrame(rest(id), id).views;
    const camera = viewCamera({ x: 0, y: 0, width: 960, height: 560 }, spatial);
    const [apex, foot] = spatial.points!.map((point) => camera.project(point.at));
    const basePoints = spatial.faces!.flatMap((face) => face.points);
    const highest = Math.min(...basePoints.map((point) => camera.project(point)[1]));
    expect(highest - apex[1]).toBeGreaterThan(60);
    expect(foot[0]).toBeCloseTo(apex[0], 8);
    expect(foot[1] - apex[1]).toBeGreaterThan(170);
    for (const vertex of basePoints) {
      const [x] = camera.project(vertex);
      expect(x).toBeGreaterThan(camera.rect.x + 8);
      expect(x).toBeLessThan(camera.rect.x + camera.rect.width - 8);
    }
    expect(inset.faces?.map((face) => face.points)).toEqual(spatial.faces?.map((face) => face.points));
  });

  it('separates all three projected tetrahedra and keeps each of their faces legible as a triangle', () => {
    const fullyOpen = rest('three-pieces');
    const view = volumeFrame(fullyOpen, 'three-pieces').views[0];
    expect(volumeFrame({ ...fullyOpen, spread: 0 }, 'three-pieces').views[0].radius).toBe(view.radius);
    const camera = viewCamera({ x: 0, y: 0, width: 960, height: 620 }, view);
    const boxes = view
      .solids!.map((solid) => {
        const pixels = solid.vertices.map(camera.project);
        const visible = TETRA_FACES.filter(([i, j, k]) => {
          const [a, b, c] = [solid.vertices[i], solid.vertices[j], solid.vertices[k]];
          const opposite = solid.vertices[6 - i - j - k];
          const normal = cross(sub(b, a), sub(c, a));
          return dot(normal, sub(opposite, a)) * dot(normal, camera.eye) < 0;
        });
        expect(visible.length).toBeGreaterThanOrEqual(2);
        const areas = TETRA_FACES.map(([i, j, k]) => {
          const [a, b, c] = [pixels[i], pixels[j], pixels[k]];
          return Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
        });
        expect(Math.min(...areas) / Math.max(...areas)).toBeGreaterThan(0.25);
        const x = pixels.map((p) => p[0]);
        return [Math.min(...x), Math.max(...x)];
      })
      .sort(([left], [right]) => left - right);
    expect(boxes[1][0] - boxes[0][1]).toBeGreaterThan(20);
    expect(boxes[2][0] - boxes[1][1]).toBeGreaterThan(20);
    const assembled = rest('prism-third');
    expect(assembled.spread).toBe(0);
    expect(volumeFrame(assembled, 'prism-third').views[0].solids?.filter((solid) => solid.opacity! > 0)).toHaveLength(1);
  });

  it('reassembles the polygonal base and its single common apex before adding the two volumes', () => {
    const timeline = show.timelines[index('any-base')];
    const cuts = timeline.segments.filter((seg) => 'key' in seg && seg.key === 'baseSplit');
    expect(cuts.some((seg) => 'to' in seg && seg.to === 1)).toBe(true);
    expect(timeline.end.baseSplit).toBe(0);
    const frame = volumeFrame(timeline.end, 'any-base');
    const [first, second] = frame.views[0].solids!;
    expect(first.vertices[3]).toEqual(second.vertices[3]);
    const altitude = frame.views[0].lines!.find((l) => l.dashed && l.tone === 'gold')!;
    expect(altitude.points[0]).toEqual(first.vertices[3]);
    expect(sub(altitude.points[0], altitude.points[1])).toEqual([0, 0, HEIGHT]);
    expect(frame.rows).toEqual({ sum: '(S₁ + S₂)h/3', onePart: 'Sh/3' });
  });
});

const point = (view: DiagramView, name: string) => {
  const label = view.labels!.find((item) => item.text === name);
  if (!label) throw new Error(`Missing geometric point ${name}`);
  return label.at;
};

describe('the geometric evidence visible to the class', () => {
  it('keeps the same axial section, height and parallel sides while the pyramid turns to a plane view', () => {
    const branch = compile(topic.branches.profile.actions, rest('half-height'));
    const stop = stateAt(branch, branch.holds[0].at);
    expect(stop.profileInk).toBe(1);
    expect(stop.profileTurn).toBe(0);
    expect(branch.end.profileTurn).toBe(1);
    for (const k of [0.28, 0.5, 0.78])
      for (let i = 0; i <= 24; i++) {
        const [v] = volumeFrame({ ...branch.end, cut: k, profileTurn: i / 24 }, 'half-height').views;
        const [a, b, p, m, n, h] = ['A', 'B', 'P', 'M', 'N', 'H'].map((name) => point(v, name));
        expect(mid(a, b)).toEqual(h);
        expect(dot(sub(p, h), sub(b, a))).toBeCloseTo(0);
        expect(length(cross(sub(m, p), sub(a, p)))).toBeCloseTo(0);
        expect(length(cross(sub(n, p), sub(b, p)))).toBeCloseTo(0);
        expect(dist(m, n) / dist(a, b)).toBeCloseTo(k, 12);
        expect(dist(p, mid(m, n)) / dist(p, h)).toBeCloseTo(k, 12);
        const solid = v.solids![0];
        expect(solid.opacity).toBeCloseTo(i === 24 ? 0 : 0.82 * (1 - i / 24));
        expect(v.labels!.map((l) => l.text)).toEqual(expect.arrayContaining(['h', 'kh']));
      }
  });

  it('shows a clean direct entry for the apex move and aligns levels in the synchronized pictures', () => {
    const shift = show.timelines[index('move-apex')];
    const entry = goToPart(show, openRest, 1);
    expect(shellOf(show, entry)).toMatchObject({ stepId: 'move-apex', entering: true, answer: null });
    expect(stateOf(show, entry)).toEqual(shift.holds[0].state);
    expect(volumeFrame(stateOf(show, entry), 'move-apex').rows).toEqual({});
    const plate = { x: 0, y: 0, width: 940, height: 610 };
    for (const shear of [-SHEAR_LIMIT, 0.84, SHEAR_LIMIT])
      for (let i = 0; i <= 25; i++) {
        const cut = i / 25;
        const vs = volumeFrame({ ...rest('compare-slices'), shear, cut }, 'compare-slices').views;
        const ys = vs.map((v, id) => {
          const camera = viewCamera(plate, v);
          const model = pyramid(cut, id === 0 ? 0 : shear);
          const height = v.lines!.find((l) => l.tone === 'gold' && l.dashed && l.points[0][2] === HEIGHT && l.points[1][2] === 0)!;
          expect(dist(height.points[0], height.points[1])).toBeCloseTo(HEIGHT, 12);
          return [camera.project(model.apex)[1], camera.project(model.foot)[1], ...model.section.map((p) => camera.project(p)[1])];
        });
        ys[0].forEach((y, i) => expect(y).toBeCloseTo(ys[1][i], 9));
      }
  });

  it('only writes half height after the plane from the actual opening trial reaches the midpoint', () => {
    for (const cut of [0, 0.25, 0.6, 0.9, 1]) {
      const parent = settle(show, openRest, { cut }, null);
      const transition = pressNext(show, parent);
      for (let i = 0; i < 95; i++) {
        const real = stateOf(show, advance(show, transition, i / 70));
        const labels = volumeFrame(real, 'half-height')
          .views[0].labels!.filter((l) => (l.opacity ?? 1) > 0.015)
          .map((l) => l.text);
        if (real.cut === 0.5 && real.heightMark > 0.015) expect(labels).toContain('h/2');
        else expect(labels).not.toContain('h/2');
      }
    }
  });

  it('poses the opposite-vertex question without marking the answer and carries the same two bases through the turn', () => {
    const timeline = show.timelines[index('second-pair')];
    const held = stateAt(timeline, timeline.holds[0].at);
    const panels = volumeFrame(held, 'second-pair').views;
    expect(panels).toHaveLength(1);
    const [question] = panels;
    const label = question.labels!.find((l) => l.text === 'C′')!;
    expect(label.tone).toBe('ink');
    expect(question.labels!.filter((l) => (l.opacity ?? 1) > 0).map((l) => l.text)).toEqual(
      expect.arrayContaining(['II', 'III', 'A', 'B', 'A′', 'B′', 'C′']),
    );
    expect(question.lines!.some((l) => l.tone === 'gold' && (l.opacity ?? 1) > 0)).toBe(false);
    expect(label.size).toBeGreaterThanOrEqual(30);
    const triangles = question.faces!.map((f) => f.points);
    for (let i = 0; i <= 40; i++) {
      const [view] = volumeFrame({ ...held, pairTurn: i / 40 }, 'second-pair').views;
      expect(view.faces!.map((f) => f.points)).toEqual(triangles);
      expect(length(cross(view.up!, view.eye!))).toBeGreaterThan(0.15);
    }
    const [proof] = volumeFrame(timeline.end, 'second-pair').views;
    const [tip, foot] = proof.points!.map((p) => p.at);
    expect(tip).toEqual(PRISM[5]);
    expect(foot[2]).toBeCloseTo(PRISM_HEIGHT);
    expect(foot[1]).toBeCloseTo(PRISM[0][1]);
    for (const tri of triangles) expect(dot(sub(tip, foot), sub(tri[1], tri[0]))).toBeCloseTo(0, 11);
    expect(proof.lines!.some((l) => l.tone === 'muted' && l.dashed && (l.opacity ?? 1) > 0)).toBe(true);
  });

  it('shows a moving perpendicular to ABC throughout the last triangular pyramid experiment', () => {
    const original = volumeFrame(rest('prism-third'), 'prism-third').views[0];
    for (let i = 0; i <= 30; i++) {
      const [v] = volumeFrame({ ...rest('same-base'), shear: i / 20 }, 'same-base').views;
      expect(v.eye).toEqual(original.eye);
      expect(v.solids![0].vertices.slice(0, 3)).toEqual(PRISM.slice(0, 3));
      const line = v.lines!.find((l) => l.tone === 'gold' && l.dashed)!;
      expect(line.points[0]).toEqual(v.solids![0].vertices[3]);
      expect(sub(line.points[0], line.points[1])).toEqual([0, 0, PRISM_HEIGHT]);
      expect(line.points[1][2]).toBe(0);
    }
    const branch = compile(topic.branches['through-apex'].actions, rest('any-base')).end;
    const v = volumeFrame(branch, 'any-base').views[0];
    expect(v.labels!.filter((l) => l.text === 'S/2')).toHaveLength(2);
    expect(branch.baseSplit).toBe(0);
  });
});

function classroomRest(step: string) {
  const i = index(step);
  return { ...openRest, step: i, time: show.timelines[i].duration };
}

describe('reasoning with prism bounds', () => {
  it('links the first cubic result to prisms with the same scale as the two displayed pyramids', () => {
    const start = classroomRest('similar-volumes');
    for (const [k, area, volume] of [
      [0.5, '1/4', '1/8'],
      [0.75, '9/16', '27/64'],
    ] as const) {
      const selected = choose(show, start, { scaleFactor: k });
      const frame = volumeFrame(stateOf(show, selected), 'similar-volumes');
      expect(frame.rows).toMatchObject({ area, volumeLaw: `k³ = ${volume}`, wholeGap: 'Sh/3' });
      const bands = frame.views.map((v) => v.solids!.find((solid) => solid.tone === 'gold')!);
      expect(bands[0].vertices).toHaveLength(8);
      bands[0].vertices.forEach((p, i) =>
        p.forEach((coordinate, axis) => {
          expect(bands[1].vertices[i][axis]).toBeCloseTo(k * coordinate, 12);
        }),
      );
      const inspection = advance(show, openBranch(show, selected, 'scale-bounds'), 10);
      const chosen = choose(show, inspection, { layers: 12, enclosing: 0 });
      expect(volumeFrame(stateOf(show, chosen), 'similar-volumes').views[0].solids).toHaveLength(11);
      expect(volumeFrame(stateOf(show, chosen), 'similar-volumes').rows).toEqual({});
      expect(closeBranch(show, chosen)).toEqual(selected);
    }
  });

  it('compares tetrahedra I and II within the bounding proof when the dissection is entered directly', () => {
    const visit = goToPart(show, opening(show), 2);
    let position = visit;
    for (const step of ['whole-prism', 'three-pieces', 'first-pair']) {
      position = advance(show, pressNext(show, position), 10);
      expect(shellOf(show, position)).toMatchObject({ stepId: step, holding: true, answer: null });
      position = advance(show, pressNext(show, advance(show, position, 1)), 10);
      if (step === 'first-pair') {
        expect(shellOf(show, position)).toMatchObject({ holding: true, answer: null });
        expect(stateOf(show, position)).toMatchObject({ pairTurn: 1, proof: 0 });
        position = advance(show, pressNext(show, advance(show, position, 1)), 10);
      }
      expect(shellOf(show, position)).toMatchObject({ stepId: step, atRest: true });
    }
    expect(shellOf(show, position).branches).toEqual(['tetrahedron-bounds']);
    const opened = advance(show, openBranch(show, position, 'tetrahedron-bounds'), 10);
    const waiting = volumeFrame(stateOf(show, opened), 'first-pair');
    expect(waiting.rows).toEqual({});
    expect(waiting.views[0].labels?.map(({ text }) => text)).toEqual(expect.arrayContaining(['A', 'B', 'C', 'C′', 'h₁/n']));
    const selected = choose(show, opened, { layers: 12, enclosing: 0, boundTetrahedron: 1 });
    const precheck = volumeFrame(stateOf(show, selected), 'first-pair');
    expect(precheck.rows).toEqual({});
    expect(precheck.views[0].solids).toHaveLength(11);
    expect(precheck.views[0].labels?.map(({ text }) => text)).toEqual(expect.arrayContaining(['A', 'B', 'B′', 'C′', 'h₁/n']));
    const answered = advance(show, pressNext(show, advance(show, selected, 1)), 10);
    expect(stateOf(show, answered)).toMatchObject({ layers: 12, enclosing: 0, gapInk: 1, boundTetrahedron: 1 });
    const proof = volumeFrame(stateOf(show, answered), 'first-pair');
    expect(proof.rows).toEqual({ volumeGap: 'S₁h₁/12' });
    expect(proof.views[0].solids).toHaveLength(11);
    expect(proof.views[0].solids?.every(({ vertices }) => vertices.length === 6)).toBe(true);
    expect(proof.views[1].faces).toHaveLength(36);
    const bottom = choose(show, answered, { bandFocus: 2 });
    const switched = choose(show, bottom, { boundTetrahedron: 0 });
    const second = volumeFrame(stateOf(show, bottom), 'first-pair');
    const first = volumeFrame(stateOf(show, switched), 'first-pair');
    expect(stateOf(show, switched)).toMatchObject({ layers: 12, enclosing: 0, gapInk: 1, bandFocus: 2 });
    expect(first.rows).toEqual(second.rows);
    expect(first.views[0]).toMatchObject({ eye: second.views[0].eye, target: second.views[0].target, radius: second.views[0].radius });
    expect(first.views[0].solids).not.toEqual(second.views[0].solids);
    expect(closeBranch(show, switched)).toEqual(position);
  });

  it('partitions the base into exactly the differences of the end-section areas at every offered refinement', () => {
    const opened = openBranch(show, classroomRest('equal-layers'), 'shear-bounds');
    const ready = advance(show, advance(show, opened, 10), 1);
    const explanation = advance(show, pressNext(show, ready), 10);
    for (const layers of [3, 6, 12]) {
      const refined = choose(show, explanation, { layers });
      const frame = volumeFrame(stateOf(show, refined), 'equal-layers');
      expect(frame.rows).toEqual({ volumeGap: `Sh/${layers}` });
      const faces = frame.views[1].faces!;
      expect(faces).toHaveLength(4 * layers);
      const measures = faces.map(
        ({ points }) =>
          Math.abs(
            points.reduce((area, [x, y], i) => {
              const [x2, y2] = points[(i + 1) % points.length];
              return area + x * y2 - y * x2;
            }, 0),
          ) / 2,
      );
      expect(measures.reduce((a, b) => a + b, 0)).toBeCloseTo((2 * BASE_HALF) ** 2, 12);
      for (let i = 0; i < layers; i++) {
        expect(measures.slice(4 * i, 4 * i + 4).reduce((a, b) => a + b, 0)).toBeCloseTo(
          (2 * BASE_HALF) ** 2 * ((2 * i + 1) / layers ** 2),
          12,
        );
      }
    }
  });

  it('links the chosen area difference and both spatial end sections throughout refinement and shear', () => {
    const opened = openBranch(show, classroomRest('equal-layers'), 'shear-bounds');
    const ready = advance(show, advance(show, opened, 10), 1);
    const answer = advance(show, pressNext(show, ready), 10);
    const offeredBands = [
      [0, 1, 2],
      [0, 3, 5],
      [0, 6, 11],
    ];
    const differences = [
      ['S/9 − 0 = S/9', '4S/9 − S/9 = 3S/9', 'S − 4S/9 = 5S/9'],
      ['S/36 − 0 = S/36', '16S/36 − 9S/36 = 7S/36', 'S − 25S/36 = 11S/36'],
      ['S/144 − 0 = S/144', '49S/144 − 36S/144 = 13S/144', 'S − 121S/144 = 23S/144'],
    ];
    for (const [level, layers] of [3, 6, 12].entries()) {
      const selected = choose(show, answer, { layers });
      for (const [bandFocus, band] of offeredBands[level].entries()) {
        const state = stateOf(show, choose(show, selected, { bandFocus }));
        for (const enclosing of [0, 1]) {
          for (let i = -10; i <= 10; i++) {
            const shear = (SHEAR_LIMIT * i) / 10;
            const [body, plan] = volumeFrame({ ...state, enclosing, shear }, 'equal-layers').views;
            const ends = [pyramid(band / layers, shear), pyramid((band + 1) / layers, shear)].filter(
              ({ sectionCentre }) => sectionCentre[2] < HEIGHT,
            );
            const rings = body.lines!.filter((line) => line.tone === 'gold' && line.points.length === 5);
            expect(rings.map((line) => line.points.slice(0, 4))).toEqual(ends.map(({ section }) => section));
            const outline = body.lines!.filter((line) => line.tone === 'ink');
            expect(outline).toHaveLength(8);
            expect(outline.some((line) => line.opacity === 1 && !line.dashed)).toBe(true);
            const goldBand = body.solids!.filter((solid) => solid.tone === 'gold');
            expect(goldBand).toHaveLength(enclosing || band > 0 ? 1 : 0);
            if (goldBand[0]) {
              const z = goldBand[0].vertices.map((point) => point[2]);
              expect(Math.max(...z) - Math.min(...z)).toBeCloseTo(HEIGHT / layers, 12);
            }
            expect(plan.labels?.map(({ text }) => text)).toContain(`ΔS = ${differences[level][bandFocus]}`);
            const goldArea = plan.faces!.filter((face) => face.tone === 'gold');
            expect(goldArea).toEqual(plan.faces!.slice(4 * band, 4 * (band + 1)));
            expect(plan.lines!.filter((line) => line.tone === 'gold')).toHaveLength(ends.length);
          }
        }
      }
    }
  });
});

describe('transfer from a prescribed volume to a height from the base', () => {
  it('shows the proposed quarter-height cut before checking and then places the exact quarter-volume cut', () => {
    const i = index('quarter-cut');
    const timeline = show.timelines[i];
    const prediction = timeline.holds[0].state;
    expect(prediction.cut).toBe(0.75);
    expect(volumeFrame(prediction, 'quarter-cut').rows).toEqual({});
    expect(timeline.end.cut).toBe(QUARTER_VOLUME);
    const [body, bar] = volumeFrame(timeline.end, 'quarter-cut').views;
    const bracket = body.lines!.find((line) => line.tone === 'gold' && line.width === 3)!;
    expect(bracket.points[0][2]).toBeCloseTo(HEIGHT * (1 - QUARTER_VOLUME), 12);
    expect(bracket.points[1][2]).toBe(0);
    expect(bar.faces![0].points[0][1]).toBeCloseTo(0.5, 12);
    expect(volumeFrame(timeline.end, 'quarter-cut').rows).toEqual({ upper: '1/4', lower: '3/4', baseHeight: '1 − ∛(1/4)' });
    expect(shellOf(show, classroomRest('quarter-cut')).canGoNext).toBe(false);
    expect(shellOf(show, goToPart(show, classroomRest('quarter-cut'), 2))).toMatchObject({
      stepId: 'whole-prism',
      entering: true,
      answer: null,
    });
  });
});
