import { PLAIN_SCALE, SYMBOL_SCALE, unitScale, dimensionalPlain } from '../../math/dimension';
import { describe, expect, it } from 'vitest';
import { projectCues } from '../../ui/projectionCues';
import { project, hitAt } from '../../geometry/project';
import { v3int, vCross, vSub } from '../../math/vec3';
import { run } from '../../test/storeHarness';
import { radFromInt, radFromRat } from '../../math/rad';
import { rat } from '../../math/rational';
import { v3 } from '../../math/vec3';
import { createInitialState } from '../store';
import { modelOf } from './model.testSupport';
import { buildStepFigure, frameStepFigure, stepFigureMeasurements } from './stepFigure';
import { drawingBaseOf, stepPlaneOf, type StepPlane } from './projectionView';
import type { Cue, Solution } from '../../solve/types';

const model = modelOf(createInitialState());
const p = (id: string) => model.resolved.byId.get(id)!.position!;
const plane = (cues: readonly Cue[], through = p('A'), direction = v3int(0, 0, 1)): StepPlane => ({
  number: 1,
  cues,
  view: { trueShape: true, direction, along: 'plane', plane: { through, name: 'witness', short: 'ABC' } },
});

describe('the exact step figure', () => {
  it('keeps only the witness, excluding unrelated coplanar and coincident projected vertices', () => {
    const witness = plane([{ kind: 'polygon', points: [p('A'), p('B'), p('C')], color: 'result' }]);
    const subject = buildStepFigure(model.figure, model.resolved, model.sections, witness)!;
    expect(subject.figure.points.map((point) => point.id).sort()).toEqual(['A', 'B', 'C']);
    expect(subject.figure.segments).toHaveLength(2);
    expect(subject.figure.faces).toHaveLength(0);
    expect(subject.figure.bodies).toHaveLength(0);
    const projection = frameStepFigure(project(subject.figure, drawingBaseOf(witness, null)!), subject);
    expect(projection.points.map((point) => point.id).sort()).toEqual(['A', 'B', 'C']);
    expect(projection.edges).toHaveLength(2);
    expect(hitAt(projection, [1, 1])).toBeNull();
    expect(projection.solids).toEqual([]);
    expect(projection.shells).toEqual([]);
  });

  it('retains a genuine planar auxiliary triangle without fabricating scene identities', () => {
    const a = v3int(1, 1, 1),
      b = v3int(3, 1, 2),
      c = v3int(1, 4, 2);
    const witness = plane(
      [
        { kind: 'polygon', points: [a, b, c], color: 'result' },
        { kind: 'point', at: a, label: 'O', color: 'aux' },
        { kind: 'point', at: b, label: 'H', color: 'aux' },
        { kind: 'point', at: c, label: 'S', color: 'aux' },
        { kind: 'segment', from: p('A'), to: v3int(0, 0, 10), color: 'aux' },
      ],
      a,
      vCross(vSub(b, a), vSub(c, a)),
    );
    const subject = buildStepFigure(model.figure, model.resolved, model.sections, witness)!;
    expect(subject.cues).toHaveLength(4);
    expect(subject.figure.points).toEqual([]);
    const projection = frameStepFigure(project(subject.figure, drawingBaseOf(witness, null)!), subject);
    expect(projection.warning).toBeNull();
    expect(projection.faces).toEqual([]);
    expect(projection.points).toEqual([]);
    expect([...projection.bounds.min, ...projection.bounds.max, projection.radius, ...projection.centre].every(Number.isFinite)).toBe(true);
    expect(projection.bounds.max[0] - projection.bounds.min[0]).toBeGreaterThan(0);
  });

  it('rejects an out-of-plane polygon and falls back for a line alone', () => {
    const witness = plane([{ kind: 'polygon', points: [p('A'), p('B'), v3int(0, 0, 10)], color: 'result' }]);
    expect(buildStepFigure(model.figure, model.resolved, model.sections, witness)).toBeNull();
    const line = plane([{ kind: 'segment', from: p('A'), to: p('B'), color: 'result' }]);
    expect(buildStepFigure(model.figure, model.resolved, model.sections, line)).toBeNull();
    expect(
      buildStepFigure(
        model.figure,
        model.resolved,
        model.sections,
        plane(['A', 'B', 'C'].map((id) => ({ kind: 'point', at: p(id), color: 'aux' }))),
      ),
    ).toBeNull();
  });

  it('recognizes the exact section polygon and preserves its complete pickable boundary', () => {
    const state = run(createInitialState(), { type: 'add-section', plane: { refs: ['A', 'C', 'B1'] } });
    const cut = modelOf(state);
    const geometry = cut.sections[0].geometry!;
    if (geometry.kind !== 'polygon') throw new Error('Expected a polygon');
    const polygon = geometry.polygon;
    const witness = plane(
      [{ kind: 'polygon', points: polygon, color: 'result' }],
      polygon[0],
      vCross(vSub(polygon[1], polygon[0]), vSub(polygon[2], polygon[0])),
    );
    const subject = buildStepFigure(cut.figure, cut.resolved, cut.sections, witness)!;
    expect(subject.figure.sections.map((section) => section.id)).toEqual([cut.sections[0].id]);
    expect(subject.figure.sections[0].sides).toHaveLength(polygon.length);
    const projection = frameStepFigure(project(subject.figure, drawingBaseOf(witness, null)!), subject);
    expect(projection.sections[0].sides).toHaveLength(polygon.length);
    expect(projection.faces).toEqual([]);
  });

  it('does not admit nearby off-plane geometry at any positive offset', () => {
    for (const denominator of [1n, 100n, 1000000n, 1000000000000n]) {
      const near = v3(p('C').x, p('C').y, radFromRat(rat(1n, denominator)));
      const witness = plane([{ kind: 'polygon', points: [p('A'), p('B'), near], color: 'result' }]);
      expect(buildStepFigure(model.figure, model.resolved, model.sections, witness)).toBeNull();
    }
  });

  it('focuses circular section cues with analytic bounds and a visible outline, without inventing a face', () => {
    const center = v3int(1, 2, 3);
    const witness = plane(
      [{ kind: 'circle', center, normal: v3int(0, 0, 2), radiusSq: radFromInt(4), color: 'result' }],
      center,
      v3int(0, 0, 1),
    );
    const subject = buildStepFigure(model.figure, model.resolved, [], witness)!;
    const projection = frameStepFigure(project(subject.figure, drawingBaseOf(witness, null)!), subject);
    expect(projection.bounds.max[0] - projection.bounds.min[0]).toBeCloseTo(4);
    expect(projection.bounds.max[1] - projection.bounds.min[1]).toBeCloseTo(4);
    expect(projectCues(projection, subject.cues, [])).toContainEqual(expect.objectContaining({ kind: 'polygon', outlined: true }));
    expect(projection.faces).toEqual([]);
    expect(buildStepFigure(model.figure, model.resolved, [], plane(witness.cues, center, v3int(1, 0, 0)))).toBeNull();
  });

  it('draws an explicitly bounded planar cue as its actual outline without a fabricated scene face', () => {
    const outline = [p('A'), p('B'), p('C')];
    const witness = plane([{ kind: 'plane', plane: { point: p('A'), normal: v3int(0, 0, 1) }, outline, color: 'aux' }]);
    const subject = buildStepFigure(model.figure, model.resolved, [], witness)!;
    expect(subject.cues).toEqual([{ kind: 'polygon', points: outline, color: 'aux' }]);
    expect(subject.figure.faces).toEqual([]);
    // The patch's diagonal is no physical side, even though it has a drawing extent.
    expect(stepFigureMeasurements(subject, PLAIN_SCALE).map((measure) => measure.text)).toEqual(['4', '4']);
  });

  it('measures cube sides, a cue-only trapezoid height and a pyramid triangle exactly with units', () => {
    const cube = buildStepFigure(
      model.figure,
      model.resolved,
      [],
      plane([
        { kind: 'polygon', points: [p('A'), p('B'), p('C')], color: 'result' },
        { kind: 'segment', from: p('A'), to: p('B'), color: 'aux' },
      ]),
    )!;
    expect(
      stepFigureMeasurements(cube, PLAIN_SCALE)
        .map((measure) => measure.text)
        .sort(),
    ).toEqual(['4', '4', '4√2']);
    const trapezoid = [v3int(0, 0, 0), v3int(4, 0, 0), v3int(3, 3, 0), v3int(1, 3, 0)];
    const cut = buildStepFigure(
      model.figure,
      model.resolved,
      [],
      plane([
        { kind: 'polygon', points: trapezoid, color: 'result' },
        { kind: 'segment', from: trapezoid[3], to: v3int(1, 0, 0), color: 'aux' },
      ]),
    )!;
    expect(stepFigureMeasurements(cut, PLAIN_SCALE).map((measure) => measure.text)).toEqual(['4', '√10', '2', '√10', '3']);
    const triangle = [v3int(0, 0, 0), v3int(3, 0, 0), v3int(0, 0, 4)];
    const pyramid = buildStepFigure(
      model.figure,
      model.resolved,
      [],
      plane([{ kind: 'polygon', points: triangle, color: 'result' }], triangle[0], v3int(0, 1, 0)),
    )!;
    for (const scale of [PLAIN_SCALE, SYMBOL_SCALE, unitScale('cm')]) {
      expect(stepFigureMeasurements(pyramid, scale).map((measure) => measure.text)).toEqual(
        ['3', '5', '4'].map((text) => dimensionalPlain(text, 1, scale)),
      );
    }
    const measured = buildStepFigure(
      model.figure,
      model.resolved,
      [],
      plane(
        [
          { kind: 'polygon', points: triangle, color: 'result' },
          { kind: 'segment', from: triangle[0], to: triangle[1], color: 'aux', label: 'OH = 3', labelKind: 'measurement' },
        ],
        triangle[0],
        v3int(0, 1, 0),
      ),
    )!;
    expect(stepFigureMeasurements(measured, PLAIN_SCALE).map((measure) => measure.text)).toEqual(['5', '4']);
  });

  it('does not turn rescaled direction arrows or angle rays into physical lengths', () => {
    const origin = v3int(1, 1, 1);
    const right = v3int(11, 1, 1);
    const up = v3int(1, 8, 1);
    const vector: Cue = { kind: 'vector', from: origin, to: right, color: 'a' };
    const angle: Cue = { kind: 'angle', at: origin, toward1: right, toward2: up, color: 'result' };
    const directional = buildStepFigure(model.figure, model.resolved, [], plane([vector, angle], origin))!;
    expect(directional.cues).toEqual([vector, angle]);
    expect(stepFigureMeasurements(directional, PLAIN_SCALE)).toEqual([]);
    const finite = buildStepFigure(
      model.figure,
      model.resolved,
      [],
      plane(
        [
          vector,
          angle,
          { kind: 'segment', from: origin, to: right, color: 'aux' },
          { kind: 'polygon', points: [origin, right, up], color: 'result' },
        ],
        origin,
      ),
    )!;
    const lengths = stepFigureMeasurements(finite, PLAIN_SCALE).map((measure) => measure.text);
    expect(lengths).toEqual(['10', '7', '√149']);
    expect(lengths.filter((text) => text === '10')).toHaveLength(1);
    const actualEdge = buildStepFigure(
      model.figure,
      model.resolved,
      [],
      plane([
        { kind: 'vector', from: p('A'), to: p('B'), color: 'a' },
        { kind: 'angle', at: p('A'), toward1: p('B'), toward2: p('D'), color: 'result' },
      ]),
    )!;
    expect(stepFigureMeasurements(actualEdge, PLAIN_SCALE).map((measure) => measure.text)).toEqual(['4', '4']);
  });

  it('takes provenance from the step owning the requested plane, independently of another active step', () => {
    const first = plane([{ kind: 'polygon', points: [p('A'), p('B'), p('C')], color: 'result' }]);
    const solution = {
      steps: [
        { id: 'chosen', view: first.view, cues: first.cues },
        { id: 'active', view: first.view, cues: [{ kind: 'body', id: 'unrelated', color: 'a' }] },
      ],
    } as unknown as Solution;
    expect(stepPlaneOf(solution, 'chosen', 2)?.cues).toBe(first.cues);
  });
});
