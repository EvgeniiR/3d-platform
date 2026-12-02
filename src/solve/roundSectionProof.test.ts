import { describe, expect, it } from 'vitest';
import { SYMBOL_SCALE } from '../math/dimension';
import { parseExact } from '../math/parse';
import { radIsZero } from '../math/rad';
import { vCross, vDot, vEq, vSub } from '../math/vec3';
import { displayName } from '../math/format';
import { addPoint } from '../model/sceneObjects';
import { resolveScene } from '../model/resolveScene';
import type { PointDef, Scene } from '../model/types';
import { solve } from './solvers';
import type { SolveInput } from './types';
import { planeFromPoints } from '../geometry/section';
import { solidSection } from '../model/solidSection';
import { roundSectionRoute, sectionCenterName } from './roundSectionProof';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { templateScene } from '../test/scenes';

function cylinder(r: string, h: string, tilted = false): Scene {
  const scene = templateScene('cylinder', { r, h });
  if (!tilted) return scene;
  return {
    ...scene,
    points: scene.points.map((point) =>
      point.id === 'O'
        ? { ...point, def: { kind: 'coords', x: '7', y: '-3', z: '2' } }
        : point.id === 'O1'
          ? { ...point, def: { kind: 'coords', x: `7+3*(${h})/5`, y: '-3', z: `2+4*(${h})/5` } }
          : point,
    ),
  };
}
function withLevels(scene: Scene, t: string, shift: number, angles: boolean): Scene {
  for (const [index, name] of ['M', 'N', 'K'].entries()) {
    const def: PointDef = angles
      ? { kind: 'side-angle', bodyId: 'body-1', angle: String(shift * 15 + [0, 30, 120][index]), t }
      : { kind: 'on-body', bodyId: 'body-1', surface: 'side', chart: 'positive', u: String(index + shift), v: '0', t };
    scene = addPoint(scene, { name, role: 'aux', def }).scene;
  }
  return scene;
}
function input(scene: Scene): SolveInput {
  expect(resolveScene(scene).errors).toEqual([]);
  return assembleSolveInput({ scene, taskKind: 'section', slots: { plane: ['M', 'N', 'K'], target: ['body-1'] } });
}
function solved(data: SolveInput) {
  const result = solve('section', data);
  expect(result.ok, result.ok ? '' : result.error).toBe(true);
  if (!result.ok) throw new Error(result.error);
  return result.solution;
}

describe('invariant elementary cylinder sections', () => {
  it.each(['0', '1/3', '1/2', '1'])('derives the common level without angular premises at t=%s', (t) => {
    for (const tilted of [false, true])
      for (const angles of [false, true]) {
        const proofs = [];
        for (const shift of [0, 1, 3]) {
          const result = solved(input(withLevels(cylinder('2', '5', tilted), t, shift, angles)));
          expect(result.answerTex).toBe('S = 4\\pi \\approx 12,5664');
          expect(result.steps.map((step) => step.id)).toEqual([
            'body-section-level',
            'body-section-parallel',
            'body-section-circle',
            'body-section-area',
          ]);
          expect(result.steps.some((step) => step.id === 'coords')).toBe(false);
          const plane = result.steps.find((step) => step.id === 'body-section-parallel')!;
          expect(plane.lines.join('')).toContain(t === '0' || t === '1' ? '=' : '\\parallel');
          if (t === '0' || t === '1') expect(plane.lines.join('')).not.toContain('\\parallel');
          const context = plane.cues.filter((cue) => cue.kind === 'plane');
          expect(context).toHaveLength(t === '0' || t === '1' ? 1 : 2);
          const section = context.find((cue) => cue.label?.startsWith('(MNK)'))!;
          const data = input(withLevels(cylinder('2', '5', tilted), t, shift, angles));
          for (const point of data.slots.plane) {
            expect(radIsZero(vDot(section.plane.normal, vSub(point.position, section.plane.point)))).toBe(true);
            expect(plane.cues.some((cue) => cue.kind === 'point' && cue.label === point.name && vEq(cue.at, point.position))).toBe(true);
          }
          if (context.length === 2) {
            expect(context[0].label).toBe('α');
            expect(
              radIsZero(vDot(vCross(context[0].plane.normal, section.plane.normal), vCross(context[0].plane.normal, section.plane.normal))),
            ).toBe(true);
            expect(radIsZero(vDot(section.plane.normal, vSub(section.plane.point, context[0].plane.point)))).toBe(false);
          }
          expect(plane.cues.some((cue) => cue.kind === 'circle' || cue.color === 'result')).toBe(false);
          proofs.push(result.steps.map((step) => [step.title, step.lines, step.note]));
        }
        expect(proofs[1]).toEqual(proofs[0]);
        expect(proofs[2]).toEqual(proofs[0]);
      }
  });

  it.each(['1/3', '√2', '7'])('uses the radius independently of height and axis position: r=%s', (r) => {
    const answers = [];
    for (const h of ['1/2', '√3', '11'])
      for (const tilted of [false, true]) {
        const result = solved(input(withLevels(cylinder(r, h, tilted), '1/2', 1, false)));
        answers.push(result.answerTex);
        expect(result.steps.find((step) => step.id === 'body-section-level')!.lines).toEqual(['h_{M}=h_{N}=h_{K}=\\dfrac{1}{2}h']);
      }
    expect(new Set(answers).size).toBe(1);
  });

  it('keeps given names and gives the section centre a distinct label after renaming', () => {
    let scene = withLevels(cylinder('2', '5'), '1/2', 0, false);
    scene = addPoint(scene, { name: 'O2', role: 'aux', def: { kind: 'coords', x: '10', y: '0', z: '0' } }).scene;
    scene = { ...scene, points: scene.points.map((point) => (point.id === 'M' ? { ...point, name: 'L1' } : point)) };
    const data = input(scene),
      result = solved(data);
    expect(result.steps[0].lines.join('')).toContain('h_{L_{1}}');
    const step = result.steps.find((step) => step.id === 'body-section-circle')!;
    expect(step.note).toContain('середину O₃ отрезка OO₁');
    expect(step.definedPoints).toEqual(['O₃']);
    expect(step.cues.some((cue) => cue.kind === 'circle' && cue.color === 'result')).toBe(true);
    expect(step.cues.some((cue) => cue.kind === 'point' && cue.label === 'O₃')).toBe(true);
    expect(sectionCenterName(data.allPoints!, scene)).toBe('O3');
    expect(new Set(scene.points.map((point) => displayName(point.name))).has('O₃')).toBe(false);
  });

  it('does not treat raw coordinates or inconsistent semantic geometry as level premises', () => {
    const data = input(withLevels(cylinder('2', '5'), '1/2', 0, false));
    const body = data.bodies![0];
    // The section is the genuine one throughout: only the premises (definitions, positions) are damaged.
    const [a, b, c] = data.slots.plane;
    const plane = planeFromPoints(a.position, b.position, c.position)!;
    const cut = solidSection(body.geometry, plane);
    if (!cut.ok) throw new Error(cut.reason);
    const route = (scene: Scene | undefined, selected: typeof data.slots.plane) =>
      roundSectionRoute(scene, body, selected, cut.section, { kind: 'plane', plane, color: 'a' });
    expect(route(data.scene, data.slots.plane)).not.toBeNull();
    expect(route(undefined, data.slots.plane)).toBeNull();
    const raw = {
      ...data.scene!,
      points: data.scene!.points.map((point) =>
        point.id === 'M' ? { ...point, def: { kind: 'coords' as const, x: '0', y: '2', z: '5/2' } } : point,
      ),
    };
    expect(route(raw, data.slots.plane)).toBeNull();
    const wrong = data.slots.plane.map((point, index) =>
      index === 0 ? { ...point, position: { ...point.position, z: parseExact('1') } } : point,
    );
    expect(route(data.scene, wrong)).toBeNull();
    const unequal = {
      ...data.scene!,
      points: data.scene!.points.map((point) =>
        point.id === 'M' && point.def.kind === 'on-body' ? { ...point, def: { ...point.def, t: '1/3' } } : point,
      ),
    };
    expect(route(unequal, data.slots.plane)).toBeNull();
  });

  it('refuses a collapsed plane before using the three-point plane premise', () => {
    const data = input(withLevels(cylinder('2', '5'), '1/2', 0, false));
    const result = solve('section', { ...data, slots: { plane: [data.slots.plane[0], data.slots.plane[0], data.slots.plane[2]] } });
    expect(result.ok).toBe(false);
  });

  it('keeps squared scale and ordinary units in the section answer', () => {
    const data = input(withLevels(cylinder('2', '5'), '1/2', 0, false));
    expect(solved({ ...data, scale: SYMBOL_SCALE }).answerTex).toContain('a^{2}');
    for (const unit of ['mm', 'cm', 'dm', 'm'] as const) {
      expect(solved({ ...data, scale: { kind: 'unit', unit } }).answerTex).toContain('^{2}');
    }
  });
});
