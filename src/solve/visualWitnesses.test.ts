import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../i18n/locale';
import { parseExact as q } from '../math/parse';
import { RAD_ZERO, radAdd, radEq, radIsZero, radMul } from '../math/rad';
import { vAdd, vCross, vDot, vEq, vIsZero, vLenSq, vScale, vSub, type V3 } from '../math/vec3';
import { findLibraryTask, loadLibraryTask } from '../tasks/library';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { circleRadiusWitness, coneRadiusWitnessCues, sphereRadiusWitnessCues } from './roundSectionWitnesses';
import { solve } from './solvers';
import type { Cue, SolutionStep } from './types';

afterEach(() => setAppLocale('ru'));

function publicProof(id: string, method: 'coordinate' | 'synthetic') {
  const task = findLibraryTask(id)!;
  const loaded = loadLibraryTask(task);
  if (!loaded.ok) throw Error(loaded.error);
  const input = { ...assembleSolveInput({ scene: loaded.loaded.scene, taskKind: task.kind, slots: loaded.loaded.slots }), method };
  const result = solve(task.kind, input);
  if (!result.ok) throw Error(result.error);
  return { input, solution: result.solution };
}
const segment = (cues: readonly Cue[], a: V3, b: V3) =>
  cues.find((cue) => cue.kind === 'segment' && ((vEq(cue.from, a) && vEq(cue.to, b)) || (vEq(cue.from, b) && vEq(cue.to, a))));
function rightAngle(cues: readonly Cue[], at: V3) {
  const angle = cues.find((cue) => cue.kind === 'angle' && vEq(cue.at, at));
  expect(angle?.kind).toBe('angle');
  if (angle?.kind !== 'angle') throw Error('Missing right-angle witness');
  expect(vIsZero(vSub(angle.toward1, at))).toBe(false);
  expect(vIsZero(vSub(angle.toward2, at))).toBe(false);
  expect(radIsZero(vDot(vSub(angle.toward1, at), vSub(angle.toward2, at)))).toBe(true);
}
function trueTriangleView(step: SolutionStep, points: readonly V3[]) {
  expect(step.view?.trueShape).toBe(true);
  if (!step.view?.trueShape) throw Error('Missing triangle view');
  for (const point of points) expect(radIsZero(vDot(vSub(point, step.view.plane.through), step.view.direction))).toBe(true);
}

describe('independent public mathematical witnesses', () => {
  it('draws the latitude Pythagorean triangle on the actual section circle', () => {
    const { input, solution } = publicProof('school-sphere-latitude-section', 'coordinate');
    const body = input.bodies![0].geometry;
    if (body.kind !== 'sphere') throw Error('Expected sphere');
    const step = solution.steps.find((step) => step.id === 'body-section-circle')!;
    const circle = solution.cues.find((cue) => cue.kind === 'circle')!;
    const x = input.slots.plane[0].position;
    expect(radEq(vLenSq(vSub(x, body.center)), body.radiusSq)).toBe(true);
    expect(radEq(vLenSq(vSub(x, circle.center)), circle.radiusSq)).toBe(true);
    for (const [a, b] of [
      [body.center, x],
      [circle.center, x],
      [body.center, circle.center],
    ])
      expect(segment(step.cues, a, b)).toBeDefined();
    const area = solution.steps.find((card) => card.id === 'body-section-area')!;
    expect(segment(area.cues, circle.center, x)).toMatchObject({ label: 'R' });
    expect(area.cues.some((cue) => cue.kind === 'point' && cue.label === step.defines && vEq(cue.at, circle.center))).toBe(true);
    rightAngle(step.cues, circle.center);
    trueTriangleView(step, [body.center, circle.center, x]);
    expect(step.cues.some((cue) => cue.kind === 'point' && cue.label === input.slots.plane[0].name && vEq(cue.at, x))).toBe(true);
  });

  it('draws the corresponding cone radii and then the radius in the section plane', () => {
    const { input, solution } = publicProof('school-cone-half-height-section', 'coordinate');
    const body = input.bodies![0].geometry;
    if (body.kind !== 'cone') throw Error('Expected cone');
    const radius = solution.steps.find((step) => step.id === 'body-section-circle')!;
    const area = solution.steps.find((step) => step.id === 'body-section-area')!;
    const circle = solution.cues.find((cue) => cue.kind === 'circle')!;
    const [large, small] = radius.cues.filter((cue) => cue.kind === 'polygon');
    const [s, o, x] = large.points,
      [s1, o1, x1] = small.points;
    expect(vEq(s, body.apex)).toBe(true);
    expect(vEq(o, body.base)).toBe(true);
    expect(vEq(s, s1)).toBe(true);
    expect(vEq(o1, circle.center)).toBe(true);
    expect(vEq(x1, input.slots.plane[0].position)).toBe(true);
    expect(vEq(vSub(o1, s), vScale(vSub(o, s), q('1/2')))).toBe(true);
    expect(vEq(vSub(x1, s), vScale(vSub(x, s), q('1/2')))).toBe(true);
    expect(radius.definedPoints).toHaveLength(2);
    for (const [index, at] of [x, o1].entries())
      expect(radius.cues.some((cue) => cue.kind === 'point' && cue.label === radius.definedPoints?.[index] && vEq(cue.at, at))).toBe(true);

    expect(radEq(vLenSq(vSub(o, x)), body.radiusSq)).toBe(true);
    expect(radEq(vLenSq(vSub(o1, x1)), circle.radiusSq)).toBe(true);
    expect(segment(radius.cues, o, x)?.color).toBe('a');
    expect(segment(radius.cues, o1, x1)?.color).toBe('b');
    expect(segment(area.cues, o1, x1)).toMatchObject({ label: 'R' });

    const points = [...large.points, ...small.points];
    trueTriangleView(radius, points);
    const meridian = radius.cues.find((cue) => cue.kind === 'plane')!;
    for (const at of points) expect(radIsZero(vDot(meridian.plane.normal, vSub(at, meridian.plane.point)))).toBe(true);
  });

  it('shows both skew lines with their normal direction and localizes its precise title', () => {
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const { input, solution } = publicProof('cube-distance-skew', 'coordinate');
      const step = solution.steps.find((step) => step.id === 'common-perpendicular')!;
      expect(step.title).toBe(locale === 'en' ? 'Direction of the common perpendicular' : 'Направление общего перпендикуляра');
      const lines = step.cues.filter((cue) => cue.kind === 'line');
      const vector = step.cues.find((cue) => cue.kind === 'vector')!;
      expect(lines.map((cue) => cue.color)).toEqual(['a', 'b']);
      for (const [index, slot] of [input.slots.l1, input.slots.l2].entries()) {
        expect(vEq(lines[index].through, slot[0].position)).toBe(true);
        expect(vIsZero(vCross(lines[index].direction, vSub(slot[1].position, slot[0].position)))).toBe(true);
        expect(radIsZero(vDot(vSub(vector.to, vector.from), lines[index].direction))).toBe(true);
      }
      expect(step.cues.some((cue) => cue.kind === 'segment')).toBe(false);
    }
  });
});

describe('exact circle constructions over dimensions and orientations', () => {
  it('reuses only a verified circle point and reserves distinct names after renaming', () => {
    const center = { x: RAD_ZERO, y: RAD_ZERO, z: RAD_ZERO };
    const section = { kind: 'circle' as const, center, normal: { ...center, z: q('1') }, radiusSq: q('4') };
    const point = { id: 'renamed', name: 'X', position: { ...center, x: q('2') } };
    const reused = circleRadiusWitness(section, [point], [])!;
    expect(reused.point).toBe(point);
    expect(reused.introduced).toBe(false);
    expect(reused.basePointName).toBe('X1');
    for (const position of [
      { ...center, x: q('3') },
      { ...center, x: q('2'), z: q('1') },
    ]) {
      const rebuilt = circleRadiusWitness(section, [{ ...point, position }], [])!;
      expect(rebuilt.introduced).toBe(true);
      expect(radEq(vLenSq(vSub(rebuilt.point.position, center)), section.radiusSq)).toBe(true);
      expect(radIsZero(vDot(rebuilt.point.position, section.normal))).toBe(true);
      expect(rebuilt.point.name).not.toBe(point.name);
    }
    expect(circleRadiusWitness({ ...section, normal: center }, [], [])).toBeNull();
    expect(circleRadiusWitness({ ...section, radiusSq: RAD_ZERO }, [], [])).toBeNull();
  });

  it('keeps sphere radii and cone similarity exact under rational rotations and translations', () => {
    const orientations = [
      { x: q('0'), y: q('0'), z: q('1') },
      { x: q('3/5'), y: q('0'), z: q('4/5') },
      { x: q('1/3'), y: q('2/3'), z: q('2/3') },
    ];
    for (const normal of orientations)
      for (const r of ['1/3', '2', '7'])
        for (const share of ['1/4', '1/2', '2/3']) {
          const origin = { x: q('7'), y: q('-3'), z: q('2') };
          const radiusSq = radMul(q(r), q(r)),
            k = q(share);
          const center = vAdd(origin, vScale(normal, k));
          const section = { kind: 'circle' as const, center, normal, radiusSq };
          const witness = circleRadiusWitness(section, [], [{ name: 'X' }])!;
          expect(witness.introduced).toBe(true);
          expect(witness.point.name).not.toBe('X');
          const arm = vSub(witness.point.position, center);
          expect(radIsZero(vDot(arm, normal))).toBe(true);
          expect(radEq(vLenSq(arm), radiusSq)).toBe(true);
          const sphere = { kind: 'sphere' as const, center: origin, radiusSq: radAdd(radiusSq, radMul(k, k)) };
          const sphereCues = sphereRadiusWitnessCues(sphere, center, 'O1', witness, 'O');
          expect(radEq(vLenSq(vSub(witness.point.position, origin)), sphere.radiusSq)).toBe(true);
          rightAngle(sphereCues, center);
          const cone = { kind: 'cone' as const, base: origin, apex: vAdd(origin, vScale(normal, q('5'))), radiusSq };
          const coneCenter = vAdd(cone.apex, vScale(vSub(cone.base, cone.apex), k));
          const coneSection = { ...section, center: coneCenter, radiusSq: radMul(radiusSq, radMul(k, k)) };
          const coneWitness = circleRadiusWitness(coneSection, [], [])!;
          const cues = coneRadiusWitnessCues(cone, coneCenter, 'O1', k, coneWitness)!;
          const [big, small] = cues.filter((cue) => cue.kind === 'polygon');
          expect(radEq(vLenSq(vSub(big.points[2], cone.base)), radiusSq)).toBe(true);
          expect(radEq(vLenSq(vSub(small.points[2], coneCenter)), coneSection.radiusSq)).toBe(true);
          expect(vIsZero(vCross(vSub(big.points[2], cone.apex), vSub(small.points[2], cone.apex)))).toBe(true);
          rightAngle(cues, cone.base);
          rightAngle(cues, coneCenter);
        }
  });

  it('rejects an unrepresentable radius rather than substituting an approximate point', () => {
    const center = { x: RAD_ZERO, y: RAD_ZERO, z: RAD_ZERO };
    expect(
      circleRadiusWitness({ kind: 'circle', center, normal: { ...center, z: q('1') }, radiusSq: q('1+sqrt(2)+sqrt(3)') }, [], []),
    ).toBeNull();
    expect(
      coneRadiusWitnessCues({ kind: 'cone', base: center, apex: { ...center, z: q('1') }, radiusSq: q('1') }, center, 'O1', RAD_ZERO, {
        point: { id: 'M', name: 'M', position: { ...center, x: q('1') } },
        introduced: false,
        basePointName: 'X',
      }),
    ).toBeNull();
  });
});
