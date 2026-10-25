import { describe, expect, it } from 'vitest';
import { vecToTex } from '../math/format';
import { vEq } from '../math/vec3';
import { computeFigure, toSolvePoints } from '../model/figure';
import { polyhedronId, withPolyhedron } from '../model/polyhedra';
import { resolveScene } from '../model/resolveScene';
import { addPoint } from '../model/sceneObjects';
import type { OffsetLength, PointDef, Scene } from '../model/types';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { templateScene } from '../test/scenes';
import { solve } from './solvers';
import { NOTE_BUDGET, type SolveInput } from './types';

/**
 * The top of a cube or a cuboid is a point raised perpendicular to a plane. The coordinate method does
 * not list it among the givens: it derives it from the plane's normal, the length and the side.
 */

function inputOf(scene: Scene): SolveInput {
  const figure = computeFigure(scene, resolveScene(scene));
  return { scene, allPoints: toSolvePoints(figure), faces: figure.faces.map((face) => face.positions), slots: {} };
}

describe('the derivation of a point raised perpendicular to a plane, over a spread of planes, lengths and sides', () => {
  const failures: string[] = [];
  let derived = 0;

  for (const template of [
    { id: 'cube', params: { a: '6' } },
    { id: 'tetrahedron', params: { a: '6' } },
  ]) {
    const scene = templateScene(template.id, template.params);
    const vertices = scene.points.filter((point) => point.role === 'vertex').map((point) => point.id);
    const faces = computeFigure(scene, resolveScene(scene)).faces;
    const lengths: OffsetLength[] = [
      { kind: 'expr', value: '2' },
      { kind: 'expr', value: '3/2' },
      { kind: 'to-point', from: vertices[0], to: vertices[1] },
    ];
    faces.forEach((face, faceIndex) => {
      const refs = face.ids.slice(0, 3);
      const toward = vertices.find((id) => !face.ids.includes(id));
      if (!toward) return;
      lengths.forEach((length, lengthIndex) => {
        for (const opposite of [false, true]) {
          const def: PointDef = {
            kind: 'normal-offset',
            point: face.ids[faceIndex % face.ids.length],
            refs,
            length,
            toward,
            ...(opposite ? { opposite: true as const } : {}),
          };
          const added = addPoint(scene, { name: 'X', role: 'aux', def });
          const position = resolveScene(added.scene).byId.get(added.id)?.position;
          if (!position) {
            failures.push(`${template.id} #${faceIndex}/${lengthIndex}: not resolved`);
            continue;
          }
          const input = inputOf(added.scene);
          const point = input.allPoints!.find((candidate) => candidate.id === added.id)!;
          const vertex = input.allPoints!.find((candidate) => candidate.id === vertices[0])!;
          if (vEq(point.position, vertex.position)) continue;
          const where = `${template.id} face ${faceIndex} length ${lengthIndex} ${opposite ? 'opposite' : 'same'}`;
          const outcome = solve('segment-length', { ...input, slots: { segment: [vertex, point] } });
          if (!outcome.ok) {
            failures.push(`${where}: refused «${outcome.error}»`);
            continue;
          }
          const steps = outcome.solution.steps;
          const step = steps.find((candidate) => candidate.id === `derive-${added.id}`);
          if (!step) {
            failures.push(`${where}: no derive step`);
            continue;
          }
          derived += 1;
          if (!step.lines.at(-1)!.endsWith(vecToTex(point.position))) failures.push(`${where}: last line «${step.lines.at(-1)}»`);
          if ((step.note ?? '').length === 0 || (step.note ?? '').length > NOTE_BUDGET) failures.push(`${where}: note`);
          if (/[а-яё]/i.test(step.lines.join(''))) failures.push(`${where}: Cyrillic in a formula`);
          if (step.cues.length === 0) failures.push(`${where}: empty cues`);
          const coords = steps.find((candidate) => candidate.id === 'coords');
          if (coords?.lines.some((line) => line.startsWith('X\\left('))) failures.push(`${where}: X listed with the given`);
          if (coords && steps.indexOf(step) <= steps.indexOf(coords)) failures.push(`${where}: derivation before dependencies`);
        }
      });
    });
  }

  it("finds the point in a step of its own, with the scene's coordinates", () => {
    expect(failures.slice(0, 10)).toEqual([]);
  });

  it('reaches every plane, length and side', () => {
    expect(derived).toBeGreaterThan(40);
  });
});

describe('the volume of a cube built on a face of a cube', () => {
  it('derives the new points the measure needs, and does not list any of them among the givens', () => {
    let scene = templateScene('cube', { a: '4' });
    const base = ['A', 'B', 'C', 'D'];
    const tops: string[] = [];
    for (const name of base) {
      const added = addPoint(scene, {
        name: `${name}'`,
        role: 'aux',
        def: {
          kind: 'normal-offset',
          point: name,
          refs: ['A', 'B', 'C'],
          length: { kind: 'to-point', from: 'A', to: 'B' },
          toward: 'A1',
          opposite: true,
        },
      });
      scene = added.scene;
      tops.push(added.id);
    }
    const refs = [...base, ...tops];
    scene = withPolyhedron(scene, refs);
    const id = polyhedronId(refs);
    const input = assembleSolveInput({ scene, taskKind: 'solid-volume', slots: { body: [id] } });
    const outcome = solve('solid-volume', { ...input, method: 'coordinate' });
    if (!outcome.ok) throw new Error(outcome.error);
    const stepIds = outcome.solution.steps.map((step) => step.id);
    // A prism is measured by its base and its height: the one top vertex it needs is derived, not given.
    expect(tops.some((top) => stepIds.includes(`derive-${top}`))).toBe(true);
    const coords = outcome.solution.steps.find((step) => step.id === 'coordinate-box' || step.id === 'coords');
    for (const top of tops) {
      const name = scene.points.find((point) => point.id === top)!.name;
      expect(coords?.lines.some((line) => line.startsWith(`${name}\\left(`)) ?? false).toBe(false);
    }
    expect(outcome.solution.answerTex).toMatch(/64/);
  });
});
