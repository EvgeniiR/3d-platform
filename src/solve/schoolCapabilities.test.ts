import { describe, expect, it } from 'vitest';
import { crossSection } from '../geometry/section';
import { classifyPolygon, polygonKindLabel } from '../geometry/polygonKind';
import { radDiv, radFromInt } from '../math/rad';
import { vDot, vEq, vLenSq, vSub } from '../math/vec3';
import { computeFigure, slotsToPoints, toSolvePoints } from '../model/figure';
import { resolveScene, sceneFromTemplate } from '../model/scene';
import { LIBRARY, loadLibraryTask } from '../tasks/library';
import { givenPlanes } from '../tasks/libraryCorpus.testSupport';
import { planeOfSlot } from './givenPlane';
import { octahedronVolumeSolution } from './regularOctahedronSchool';
import { SchoolProof } from './schoolProof';
import { solve, type SolveInput } from './solvers';
import { syntheticSectionKind } from './syntheticSectionKind';
import { NOTE_BUDGET, type Pt } from './types';

/** Provide genuine edge-division definitions for all corners, as a section engine does. */
function provedCorners(proof: SchoolProof, input: SolveInput): Pt[] {
  const given = planeOfSlot(input, 'plane');
  if (typeof given === 'string') throw new Error(given);
  const result = crossSection(input.faces!, given.plane);
  if (!result.ok || result.section.kind !== 'polygon') throw new Error('A polygon section is required');
  const section = result.section;
  return section.polygon.map((position, index) => {
    const named = proof.points.find(point => vEq(point.position, position));
    if (named && proof.provedPoint(named)) return named;
    const support = section.supports[index];
    if (support.kind !== 'edge') throw new Error('An unnamed corner must belong to an edge');
    const a = proof.vertices.find(point => vEq(point.position, support.from))!, b = proof.vertices.find(point => vEq(point.position, support.to))!;
    const direction = vSub(b.position, a.position);
    const t = radDiv(vDot(vSub(position, a.position), direction), vLenSq(direction))!;
    return proof.divide(a, b, t, 'P');
  });
}

describe('school capability arguments', () => {
  it('derives octahedron volumes across rational and radical scales', () => {
    for (const a of ['1/7', '1', '3/2', '√2', '2√3', '1+√2', '1/2+√3', '9']) {
      const built = sceneFromTemplate('octahedron', { a });
      if (!built.ok) throw new Error(built.error);
      const scene = built.scene, figure = computeFigure(scene, resolveScene(scene)), points = toSolvePoints(figure);
      const input: SolveInput = { scene, slots: {}, allPoints: points, faces: figure.faces.map(face => face.positions) };
      const actual = octahedronVolumeSolution(new SchoolProof(scene, points), input), reference = solve('solid-volume', input);
      expect(reference.ok).toBe(true);
      if (!reference.ok) continue;
      expect(actual.answerTex).toBe(reference.solution.answerTex);
      const complete = solve('solid-volume', { ...input, method: 'synthetic' });
      expect(complete.ok, complete.ok ? '' : complete.error).toBe(true);
      if (complete.ok) expect(complete.solution.answerTex).toBe(reference.solution.answerTex);
      const notes = actual.steps.map(step => step.note).join(' ');
      expect(notes).toContain('двух равных пирамид');
      expect(notes).toContain('обеим диагоналям');
      expect(notes).toContain('Пифагора');
      expect(actual.steps.every(step => step.lines.length > 0 && step.cues.length > 0 && (step.note?.length ?? 0) <= NOTE_BUDGET)).toBe(true);
      expect(actual.steps.flatMap(step => step.lines).join(' ')).not.toMatch(/\\vec|\\overrightarrow|\\begin\{vmatrix\}/);
      const heightStep = actual.steps.findIndex(step => step.title === 'Длина высоты пирамиды');
      expect(heightStep).toBeGreaterThan(actual.steps.findIndex(step => step.title === 'Высоты двух пирамид'));
      if (a.includes('+')) expect(actual.steps[heightStep].lines.join(' ')).toMatch(/-(?:\\left\(|\\dfrac\{)/);
    }
  });

  for (const id of ['supplement1-cube-kind-a1bc1', 'supplement1-cube-kind-abc1', 'supplement1-cube-kind-klm', 'supplement1-box-kind-a1d1k', 'supplement1-prism-kind-parallel-bcc1', 'school-tetrahedron-midpoint-square-section', 'school-octahedron-equatorial-section', 'school-prism6-long-diagonal-section', 'school-prism6-short-diagonal-section']) {
    it(`proves standard section properties for ${id} across dimensions`, () => {
      const task = LIBRARY.find(candidate => candidate.id === id)!;
      for (const a of ['1/3', '2', '√2', '7']) {
        const loaded = loadLibraryTask({ ...task, template: { ...task.template!, params: { ...task.template!.params, a } } });
        if (!loaded.ok) throw new Error(loaded.error);
        const scene = loaded.loaded.scene, figure = computeFigure(scene, resolveScene(scene)), points = toSolvePoints(figure);
        const slots = slotsToPoints(loaded.loaded.slots, points);
        const input: SolveInput = { scene, slots: slots.slots, planes: givenPlanes(slots.planes), allPoints: points, faces: figure.faces.map(face => face.positions) };
        const proof = new SchoolProof(scene, points), corners = provedCorners(proof, input);
        const actual = syntheticSectionKind(proof, corners, input), kind = classifyPolygon(corners.map(point => point.position));
        expect(actual.answerText).toContain(polygonKindLabel(kind));
        const complete = solve('section-kind', { ...input, method: 'synthetic' });
        expect(complete.ok, complete.ok ? '' : complete.error).toBe(true);
        if (complete.ok) {
          expect(complete.solution.answerText).toContain(polygonKindLabel(kind));
          expect(complete.solution.steps.flatMap(step => step.lines).join(' ')).not.toMatch(/\\vec|\\overrightarrow|\\begin\{vmatrix\}/);
        }
        expect(actual.steps.every(step => step.lines.length > 0 && step.cues.length > 0 && (step.note?.length ?? 0) <= NOTE_BUDGET)).toBe(true);
        expect(actual.steps.flatMap(step => step.lines).join(' ')).not.toMatch(/\\vec|\\overrightarrow|\\begin\{vmatrix\}/);
        if (corners.length === 6) {
          expect(actual.steps.map(step => step.note).join(' ')).toContain('720°');
          expect(actual.steps.some(step => /Стюарта|медиане/.test(step.title))).toBe(false);
          expect(actual.steps.length).toBeLessThanOrEqual(34);
          expect(actual.steps.find(step => step.title === 'Направления сторон при каждой вершине сечения')?.lines).toHaveLength(6);
          expect(actual.steps.filter(step => step.title.startsWith('Угол при вершине'))).toHaveLength(0);
        }
        if (corners.length === 4 && !id.includes('tetrahedron') && !id.includes('octahedron')) expect(actual.steps.some(step => /Параллельные стороны и прямой угол/.test(step.title))).toBe(true);
      }
    });
  }

  it('uses one homothety for triangular, square and hexagonal pyramid sections', () => {
    for (const n of [3, 4, 6]) for (const a of ['1/3', '√3', '5']) for (const h of ['2/5', '7']) {
      const built = sceneFromTemplate('pyramid', { n: String(n), a, h, origin: 'center' });
      if (!built.ok) throw new Error(built.error);
      const scene = built.scene, figure = computeFigure(scene, resolveScene(scene)), points = toSolvePoints(figure), proof = new SchoolProof(scene, points);
      const corners = proof.vertices.slice(0, n).map(vertex => proof.divide(proof.vertices[n], vertex, radDiv(radFromInt(1), radFromInt(2))!, 'P'));
      const input: SolveInput = { scene, slots: {}, allPoints: points, faces: figure.faces.map(face => face.positions) };
      const actual = syntheticSectionKind(proof, corners, input);
      expect(actual.steps.filter(step => step.title === 'Сечение подобно правильному основанию')).toHaveLength(1);
      expect(actual.steps.some(step => step.title.includes('медиан'))).toBe(false);
      expect(actual.steps.length).toBeLessThanOrEqual(n + 2);
    }
  });

  it('refuses a nonstandard polygon instead of promoting a coordinate name to a school proof', () => {
    const task = LIBRARY.find(candidate => candidate.id === 'supplement1-cube-kind-klc1')!;
    const loaded = loadLibraryTask(task);
    if (!loaded.ok) throw new Error(loaded.error);
    const scene = loaded.loaded.scene, figure = computeFigure(scene, resolveScene(scene)), points = toSolvePoints(figure), slots = slotsToPoints(loaded.loaded.slots, points);
    const input: SolveInput = { scene, slots: slots.slots, planes: givenPlanes(slots.planes), allPoints: points, faces: figure.faces.map(face => face.positions) };
    const proof = new SchoolProof(scene, points);
    expect(() => syntheticSectionKind(proof, provedCorners(proof, input), input)).toThrow('Для этого сечения выберите');
  });
});
