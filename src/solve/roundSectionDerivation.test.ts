import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../i18n/locale';
import { parseExact } from '../math/parse';
import { radEq, radIsZero } from '../math/rad';
import { vDot, vSub } from '../math/vec3';
import { resolveBodies } from '../model/bodies';
import { resolveScene } from '../model/resolveScene';
import { sceneFromTemplate } from '../model/sceneTemplate';
import type { Scene } from '../model/types';
import { solve } from './solvers';
import { addPoint } from '../model/sceneObjects';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { templateScene } from '../test/scenes';

afterEach(() => setAppLocale('ru'));

function cut(
  kind: 'sphere' | 'cone' | 'cylinder',
  radius: number,
  height: number,
  level: number,
  axis: number,
  shift: number,
  axial = false,
) {
  const built = sceneFromTemplate(kind, { r: String(radius), h: String(height) });
  if (!built.ok) throw new Error(built.error);
  const transform = (a: number[]) => {
    const p = [a[axis % 3] + shift, a[(axis + 1) % 3] - shift, a[(axis + 2) % 3] + 2 * shift];
    return { x: String(p[0]), y: String(p[1]), z: String(p[2]) };
  };
  const coords = axial
    ? [
        [0, 0, 0],
        [1, 0, 0],
        [0, 0, 1],
      ]
    : [
        [0, 0, level],
        [1, 0, level],
        [0, 1, level],
      ];
  const scene: Scene = {
    ...built.scene,
    points: [
      ...built.scene.points.map((point) =>
        point.def.kind === 'coords'
          ? { ...point, def: { kind: 'coords' as const, ...transform([Number(point.def.x), Number(point.def.y), Number(point.def.z)]) } }
          : point,
      ),
      ...coords.map((position, index) => ({
        id: `cut${index}`,
        name: ['P', 'Q', 'R'][index],
        role: 'aux' as const,
        def: { kind: 'coords' as const, ...transform(position) },
      })),
      { id: 'reserved', name: 'O2', role: 'aux', def: { kind: 'coords', x: '22', y: '23', z: '24' } },
    ],
  };
  const resolved = resolveScene(scene);
  expect(resolved.errors).toEqual([]);
  const points = scene.points.flatMap((point) => {
    const position = resolved.byId.get(point.id)?.position;
    return position ? [{ id: point.id, name: point.name, position }] : [];
  });
  const result = solve('section', {
    scene,
    allPoints: points,
    slots: { plane: [0, 1, 2].map((index) => points.find((p) => p.id === `cut${index}`)!) },
    targets: { section: scene.bodies[0].id },
    bodies: resolveBodies(scene, resolved).flatMap((body) =>
      body.geometry ? [{ id: body.id, label: body.kind, geometry: body.geometry }] : [],
    ),
  });
  if (!result.ok) throw new Error(result.error);
  return { proof: result.solution, scene };
}

describe('complete existing round section arguments', () => {
  it.each(['ru', 'en'] as const)('proves the disk and its center for an oblique section in %s', (locale) => {
    setAppLocale(locale);
    let scene = templateScene('sphere', { r: '5' });
    for (const [name, x, y, z] of [
      ['P', '12/5', '3', '16/5'],
      ['Q', '12/5', '-3', '16/5'],
      ['T', '24/5', '0', '7/5'],
    ]) {
      scene = addPoint(scene, { name, role: 'aux', def: { kind: 'coords', x, y, z } }).scene;
    }
    const input = assembleSolveInput({ scene, taskKind: 'section', slots: { plane: ['P', 'Q', 'T'], target: ['body-1'] } });
    const result = solve('section', input);
    if (!result.ok) throw new Error(result.error);
    const { solution } = result;
    expect(solution.answerTex).toContain('S = 9\\pi');
    const plane = solution.steps.find((step) => step.id === 'body-section-plane')!;
    expect(plane.lines[2]).toBe('\\alpha:\\quad 3x+4z=20');
    expect(plane.cues.filter((cue) => cue.kind === 'vector').map((cue) => cue.label)).toEqual(['PQ', 'PT', 'n']);
    const distance = solution.steps.find((step) => step.id === 'body-section-distance')!;
    expect(distance.cues.filter((cue) => cue.kind === 'point').map((cue) => cue.label)).toEqual(['O₁', 'O']);
    expect(distance.lines.at(-1)).toBe('d=4');
    const radius = solution.steps.find((step) => step.id === 'body-section-circle')!;
    expect(radius.note).toContain(locale === 'ru' ? 'Для любой точки плоскости' : 'For any point in the plane');
    expect(radius.note).toContain('d < r');
    expect(radius.lines.at(-1)).toBe('R=3');
    expect(radius.cues.filter((cue) => cue.kind === 'segment').map((cue) => cue.label)).toEqual(['r', 'R', 'd']);
  });

  it('derives sphere radii from an actual perpendicular distance under axis permutations and translations', () => {
    for (const d of [-3, -1, 0, 1, 3])
      for (const axis of [0, 1, 2])
        for (const shift of [0, 7]) {
          const { proof, scene } = cut('sphere', 5, 6, d, axis, shift);
          expect(proof.answerTex).toContain(`S = ${25 - d * d}\\pi`);
          const distance = proof.steps.find((step) => step.id === 'body-section-distance')!;
          expect(distance.lines.join(' ')).toContain(`=${d * d}`);
          const radius = proof.steps.find((step) => step.id === 'body-section-circle')!;
          if (d === 0) {
            expect(radius.title).toBe('Большой круг');
            expect(radius.lines).toEqual(['R=r=5']);
            expect(radius.note).not.toContain('треугольник');
          } else {
            expect(radius.lines[0]).toBe('R^2=r^2-d^2');
            expect(radius.lines[1]).toContain(`=${25 - d * d}`);
          }
          const segment = distance.cues.find((cue) => cue.kind === 'segment')!;
          const plane = distance.cues.find((cue) => cue.kind === 'plane')!;
          expect(radIsZero(vDot(plane.plane.normal, vSub(segment.to, plane.plane.point)))).toBe(true);
          const center = distance.cues.find((cue) => cue.kind === 'point')!;
          expect(scene.points.map((point) => point.name)).not.toContain(center.label);
          expect(
            proof.steps
              .slice(0, -1)
              .flatMap((step) => step.cues)
              .some((cue) => cue.kind === 'circle'),
          ).toBe(false);
        }
  });

  it('uses axial triangle similarity for cone circles including the independently known 4 pi section', () => {
    for (const h of [3, 6, 12])
      for (const axis of [0, 1, 2])
        for (const shift of [0, 4]) {
          const { proof } = cut('cone', 3, h, h / 3, axis, shift);
          expect(proof.answerTex).toContain('S = 4\\pi');
          const ratio = proof.steps.find((step) => step.id === 'body-section-circle')!;
          expect(ratio.lines.join(' ')).toContain('\\dfrac{2}{3}');
          expect(ratio.lines.at(-1)).toBe('R=2');
          expect(ratio.note).toContain('подобны по двум углам');
          const actual = proof.cues.find((cue) => cue.kind === 'circle')!;
          expect(radEq(actual.radiusSq, parseExact('4'))).toBe(true);
          expect(proof.steps.find((step) => step.id === 'body-section-axis-intersection')!.lines.join(' ')).toContain('\\dfrac{1}{3}');
        }
  });

  it('distinguishes each cylinder base from strictly parallel interior sections', () => {
    for (const axis of [0, 1, 2])
      for (const level of [0, 3, 6]) {
        const { proof } = cut('cylinder', 3, 6, level, axis, 2);
        const radius = proof.steps.find((step) => step.id === 'body-section-circle')!;
        expect(radius.title).toBe(level === 3 ? 'Радиус параллельного сечения' : 'Сечение совпадает с основанием');
        expect(radius.note).toContain(level === 0 ? 'нижнего' : level === 6 ? 'верхнего' : '0 < t < 1');
        if (level !== 3) expect(radius.note).not.toContain('параллельн');
        expect(proof.answerTex).toContain('S = 9\\pi');
      }
  });

  it.each(['cylinder', 'cone'] as const)('explains the diameter, perpendicular height and elementary %s axial area', (kind) => {
    for (const r of [1, 3, 7])
      for (const h of [2, 6])
        for (const axis of [0, 1, 2]) {
          const { proof } = cut(kind, r, h, 0, axis, 3, true);
          const area = proof.steps.find((step) => step.id === 'body-section-area')!;
          expect(proof.answerTex).toContain(`S = ${(kind === 'cylinder' ? 2 : 1) * r * h}`);
          expect(area.lines[0]).toBe(kind === 'cylinder' ? 'S_{\\alpha}=(2r)h' : 'S_{\\alpha}=\\dfrac12(2r)h=rh');
          expect(area.note).toContain(kind === 'cylinder' ? 'длину образующей h' : 'высотой этого треугольника');
          const shape = proof.steps.find((step) => step.id === 'body-section-polygon')!;
          expect(shape.title).toBe('Осевое сечение');
          expect(shape.lines).toHaveLength(3);
          expect(shape.lines[2]).toBe('d=2r');
          expect(shape.note).toContain('перпендикулярна');
          expect(shape.note).toContain('Оба конца оси удовлетворяют');
          if (kind === 'cylinder') expect(shape.note).toContain('прямоугольник');
          expect(area.note).not.toContain('разбиением');
        }
  });
});
