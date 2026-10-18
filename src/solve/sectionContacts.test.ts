import { describe, expect, it } from 'vitest';
import { crossSection, planeFromPoints } from '../geometry/section';
import { escapeName } from '../math/format';
import { parseExact } from '../math/parse';
import { radFromInt, radSign } from '../math/rad';
import { vAdd, vCross, vDot, vEq, vIsZero, vScale, vSub, type V3 } from '../math/vec3';
import { computeFigure, toSolvePoints } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
import { sceneFromTemplate } from '../model/sceneTemplate';
import { setAppLocale } from '../i18n/locale';
import { solve } from './solvers';
import type { Pt } from './types';

const vec = (x: number, y: number, z: number): V3 => ({ x: radFromInt(x), y: radFromInt(y), z: radFromInt(z) });
const directions = [-1, 0, 1].flatMap((x) => [-1, 0, 1].flatMap((y) => [-1, 0, 1].map((z) => [x, y, z]))).filter((v) => v.some(Boolean));

function fixture(edge: string, shift: string) {
  const built = sceneFromTemplate('cube', { a: edge });
  if (!built.ok) throw Error(built.error);
  const figure = computeFigure(built.scene, resolveScene(built.scene));
  const translation = { x: parseExact(shift), y: parseExact(shift), z: parseExact(shift) };
  const points = toSolvePoints(figure).map((p) => ({ ...p, position: vAdd(p.position, translation) }));
  const faces = figure.faces.map((face) => face.positions.map((p) => vAdd(p, translation)));
  return { scene: built.scene, points, faces };
}

function selectedPlane(at: V3, normal: V3): Pt[] {
  let u = vCross(normal, vec(1, 0, 0));
  if (vIsZero(u)) u = vCross(normal, vec(0, 1, 0));
  const v = vCross(normal, u);
  return [at, vAdd(at, u), vAdd(at, v)].map((position, i) => ({ id: `cut-${i}`, name: ['U', 'V', 'W'][i], position }));
}

describe('exact polyhedron contact dimension', () => {
  it.each(['1', '3/2', 'sqrt(2)'])('classifies all supporting directions and nearby planes at edge %s', (edge) => {
    for (const shift of ['0', '-5/3']) {
      const { points, faces } = fixture(edge, shift);
      for (const components of directions) {
        const n = vec(...(components as [number, number, number]));
        const support = points.reduce((best, p) => (radSign(vDot(n, vSub(p.position, best.position))) < 0 ? p : best));
        const touching = points.filter((p) => radSign(vDot(n, vSub(p.position, support.position))) === 0);
        const expectedKind = touching.length === 1 ? 'point' : touching.length === 2 ? 'segment' : 'polygon';
        for (const orientation of [-1, 1]) {
          const selected = selectedPlane(support.position, vScale(n, radFromInt(orientation)));
          const cut = crossSection(faces, planeFromPoints(...(selected.map((p) => p.position) as [V3, V3, V3]))!);
          expect(cut.ok).toBe(true);
          if (!cut.ok) continue;
          expect(cut.section.kind).toBe(expectedKind);
          const actual =
            cut.section.kind === 'point'
              ? [cut.section.point]
              : cut.section.kind === 'segment'
                ? cut.section.endpoints
                : cut.section.polygon;
          expect(actual).toHaveLength(touching.length);
          expect(actual.every((p) => touching.some((q) => vEq(p, q.position)))).toBe(true);
          const result = solve('section', { slots: { plane: selected }, faces, allPoints: points });
          expect(result.ok).toBe(true);
          if (!result.ok) continue;
          expect(result.solution.warnings).toEqual([]);
          if (expectedKind !== 'polygon') {
            expect(cut.section.area.approx).toBe(0);
            expect(result.solution.answerTex).toBe('S = 0');
            expect(result.solution.steps.map((step) => step.id)).toContain('section-contact');
            expect(result.solution.steps.map((step) => step.id)).not.toContain('section-area');
            expect(result.solution.steps.flatMap((step) => step.cues).some((cue) => cue.kind === 'polygon')).toBe(false);
            expect(result.solution.cues.filter((cue) => cue.kind === 'point')).toHaveLength(touching.length);
            expect(result.solution.cues.filter((cue) => cue.kind === 'segment')).toHaveLength(expectedKind === 'segment' ? 1 : 0);
          } else {
            expect(cut.section.area.approx).toBeGreaterThan(0);
          }
        }
        const outside = crossSection(faces, { point: vSub(support.position, n), normal: n });
        expect(outside.ok).toBe(false);
        if (!outside.ok) expect(outside.error).toBe('Плоскость не пересекает фигуру');
        const center = vScale(vAdd(points[0].position, points.find((p) => p.id === 'C1')!.position), parseExact('1/2'));
        const inside = crossSection(faces, { point: center, normal: n });
        expect(inside.ok && inside.section.kind).toBe('polygon');
        expect(inside.ok && inside.section.area.approx).toBeGreaterThan(0);
      }
    }
  });

  it('keeps actual anchored dot products unambiguous across point names and contact types', () => {
    const { faces, points } = fixture('2', '0');
    const names = [...'EFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz', 'P1', 'P12', 'P₁', 'T42', 'Ω', 'Р'];
    for (const name of names)
      for (const edge of [false, true])
        for (const reverse of [false, true]) {
          const anchor: Pt = { id: 'anchor', name, position: vec(2, 2, 2) };
          const q: Pt = { id: 'cut-q', name: 'U999', position: vec(3, 1, 2) };
          const r: Pt = { id: 'cut-r', name: 'V999', position: edge ? vec(2, 2, 3) : vec(3, 2, 1) };
          const result = solve('section', {
            slots: { plane: reverse ? [anchor, r, q] : [anchor, q, r] },
            faces,
            allPoints: [...points, anchor, q, r],
          });
          expect(result.ok, name).toBe(true);
          if (!result.ok) continue;
          const contact = result.solution.steps.find((step) => step.id === 'section-contact')!;
          expect(contact.lines).toHaveLength(9);
          for (const vertex of points) {
            const coords = [vertex.position.x, vertex.position.y, vertex.position.z].map((value) => Number(value.terms[0]?.c.n ?? 0n));
            const expected = coords[0] + coords[1] + (edge ? 0 : coords[2]) - (edge ? 4 : 6);
            expect(contact.lines, name).toContain(
              `\\vec n\\cdot\\overrightarrow{${escapeName(name)}${escapeName(vertex.name)}}=${expected}`,
            );
          }
          expect(contact.lines.join(' ')).not.toContain('F(');
          expect(contact.note).toContain(
            `от точки ${name === 'P1' || name === 'P₁' ? 'P₁' : name === 'P12' ? 'P₁₂' : name === 'T42' ? 'T₄₂' : name} до вершины`,
          );
          expect(result.solution.answerTex).toBe('S = 0');
        }
  });

  it('lists selected native contact endpoints once while retaining all vertex coordinates', () => {
    const { faces, points } = fixture('4', '0');
    const a = points.find((p) => p.id === 'A')!,
      a1 = points.find((p) => p.id === 'A1')!;
    const x: Pt = { id: 'X', name: 'X', position: vec(1, -1, 0) };
    const y: Pt = { id: 'Y', name: 'Y', position: vec(1, 0, -1) };
    for (const selected of [
      [a, a1, x],
      [a, x, y],
    ]) {
      const result = solve('section', { slots: { plane: selected }, faces, allPoints: [...points, x, y] });
      expect(result.ok).toBe(true);
      if (!result.ok) continue;
      const coordinateSteps = result.solution.steps.filter((step) => /^coords(?:-|$)/.test(step.id));
      const coordinates = { lines: coordinateSteps.flatMap((step) => step.lines), cues: coordinateSteps.flatMap((step) => step.cues) };
      expect(coordinates.lines).toHaveLength(selected[1] === a1 ? 9 : 10);
      expect(new Set(coordinates.lines).size).toBe(coordinates.lines.length);
      const shownNames = coordinates.cues.flatMap((cue) => (cue.kind === 'point' && cue.label ? [cue.label] : []));
      for (const p of points) expect(coordinates.cues.some((cue) => cue.kind === 'point' && vEq(cue.at, p.position))).toBe(true);
      expect(shownNames.filter((name) => name === 'A')).toHaveLength(1);
      expect(shownNames.filter((name) => name === 'A₁')).toHaveLength(1);
    }
  });

  it('refuses point and edge contact by the school argument with an explained, owned refusal', () => {
    const { scene, faces, points } = fixture('4', '0');
    for (const n of [vec(1, 1, 1), vec(1, 1, 0)]) {
      const result = solve('section', {
        method: 'synthetic',
        scene,
        faces,
        allPoints: points,
        slots: { plane: selectedPlane(points[0].position, n) },
      });
      expect(result.ok).toBe(false);
      // The selected points are not scene points, so the section family owns the refusal; it names the method that explains the contact.
      if (!result.ok) expect(result.error).toContain('Выберите координатно-векторный метод');
      setAppLocale('en');
      try {
        const english = solve('section', {
          method: 'synthetic',
          scene,
          faces,
          allPoints: points,
          slots: { plane: selectedPlane(points[0].position, n) },
        });
        expect(english.ok).toBe(false);
        if (!english.ok) expect(english.error).toContain('Choose the coordinate and vector method');
      } finally {
        setAppLocale('ru');
      }
    }
  });

  it('keeps polyhedron point and segment contacts as context for a round target', () => {
    const { faces, points } = fixture('4', '0');
    for (const n of [vec(1, 1, 1), vec(1, 1, 0)]) {
      const result = solve('section', {
        faces,
        allPoints: points,
        slots: { plane: selectedPlane(vec(0, 0, 0), n) },
        targets: { section: 'sphere' },
        bodies: [{ id: 'sphere', label: 'sphere', geometry: { kind: 'sphere', center: vec(0, 0, 0), radiusSq: radFromInt(1) } }],
      });
      expect(result.ok).toBe(true);
      if (!result.ok) continue;
      const context = result.solution.cues.filter((cue) => cue.color === 'aux');
      expect(context.some((cue) => cue.kind === 'point')).toBe(true);
      expect(context.some((cue) => cue.kind === 'polygon')).toBe(false);
      expect(context.some((cue) => cue.kind === 'segment')).toBe(n.z.terms.length === 0);
    }
  });
});
