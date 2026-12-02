import { describe, expect, it } from 'vitest';
import { escapeName, vecToTex } from '../math/format';
import katex from 'katex';
import { radToNumber } from '../math/rad';
import { parseExact } from '../math/parse';
import { printedArithmetic } from '../math/printedArithmetic.testSupport';
import { SYMBOL_SCALE } from '../math/dimension';
import { computeFigure, toSolvePoints } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
import { addPoint } from '../model/sceneObjects';
import type { PointDef } from '../model/types';
import { coordinateSteps } from './constructedPoints';
import { crossSection, planeFromPoints } from '../geometry/section';
import { sectionCoordinateSteps } from './sectionCoordinates';
import { sectionLabels } from './helpers';
import { world } from './worlds.testSupport';

function prepared(template: string, params: Record<string, string>) {
  const w = world(template, params, []);
  const scene = w.input.scene!;
  const id = (name: string) => scene.points.find((point) => point.name === name)!.id;
  return { w, scene, id };
}

describe('coordinate evidence over dimensions and dependent constructions', () => {
  it('derives the resolved coordinates and orders each dependency before use', () => {
    for (const size of ['1', '7/3', '5√2']) {
      const { scene, id } = prepared('cube', { a: size });
      const definitions: PointDef[] = [
        { kind: 'midpoint', a: id('A'), b: id('B') },
        ...['0', '1/3', '-2', '4', '1+√2', '-1-√2', '(1+√2)/3'].map((t) => ({ kind: 'on-line' as const, a: id('A'), b: id('C1'), t })),
        { kind: 'ratio', a: id('A'), b: id('C1'), m: '2', n: '5' },
        { kind: 'face-center', refs: ['A', 'B', 'C', 'D'].map(id), definition: 'parallelogram-diagonals' },
        {
          kind: 'polyhedron-center',
          refs: scene.points.filter((point) => point.role === 'vertex').map((point) => point.id),
          definition: 'center-of-symmetry',
        },
        { kind: 'foot-line', point: id('C1'), a: id('A'), b: id('B1') },
        { kind: 'foot-plane', point: id('C1'), refs: ['A', 'B', 'D'].map(id) },
        { kind: 'reflect-plane', point: id('C1'), refs: ['A', 'B', 'D'].map(id) },
        { kind: 'reflect-point', point: id('C1'), center: id('A') },
        { kind: 'face-circumcenter', refs: ['A', 'B', 'C', 'D'].map(id) },
        { kind: 'face-incenter', refs: ['A', 'B', 'C', 'D'].map(id) },
        { kind: 'face-common-circle-center', refs: ['A', 'B', 'C', 'D'].map(id) },
      ];
      for (const def of definitions) {
        const added = addPoint(scene, { name: 'T', role: 'aux', def });
        const figure = computeFigure(added.scene, resolveScene(added.scene));
        const allPoints = toSolvePoints(figure);
        const point = allPoints.find((candidate) => candidate.id === added.id)!;
        expect(point, `${size}/${def.kind}`).toBeDefined();
        const steps = coordinateSteps({ scene: added.scene, slots: {}, allPoints, scale: SYMBOL_SCALE }, [point]);
        const derived = steps.find((step) => step.id === `derive-${point.id}`);
        expect(derived, `${size}/${def.kind}`).toBeDefined();
        expect(derived!.lines.at(-1)).toContain(vecToTex(point.position));
        expect(steps.findIndex((step) => step.id === 'coords')).toBeLessThan(steps.indexOf(derived!));
        expect(steps.find((step) => step.id === 'coords')?.lines.join('') ?? '').not.toContain('T\\left(');
      }
    }
  });

  it('keeps additive and negative parameters together when multiplying vectors', () => {
    const { scene, id } = prepared('cube', { a: '7' });
    const parameters = ['1+√2', '-1-√2', '(1+√2)/3', '-2', '3-√2'];
    for (const u of parameters)
      for (const v of parameters) {
        const added = addPoint(scene, { name: 'T', role: 'aux', def: { kind: 'on-face', refs: ['A', 'B', 'C', 'D'].map(id), u, v } });
        const points = toSolvePoints(computeFigure(added.scene, resolveScene(added.scene)));
        const point = points.find((candidate) => candidate.id === added.id)!;
        const step = coordinateSteps({ scene: added.scene, allPoints: points, slots: {} }, [point]).find(
          (candidate) => candidate.id === `derive-${point.id}`,
        )!;
        const factors = [...step.lines[0].matchAll(/\+(.+?)\\,\\overrightarrow\{[^}]+\}/g)].map((match) => match[1]);
        expect(factors).toHaveLength(2);
        for (const [index, factor] of factors.entries()) {
          expect(printedArithmetic(`${factor}\\cdot 7`)).toBeCloseTo(radToNumber(parseExact(index === 0 ? u : v)) * 7, 10);
        }
        expect(() => katex.renderToString(step.lines[0], { throwOnError: true })).not.toThrow();
      }
  });

  it('does not redefine a point named F while reflecting in a plane', () => {
    for (const [template, params, name] of [
      ['cube', { a: '3' }, 'F'],
      ['prism', { n: '6', a: '3', h: '4' }, 'T'],
    ] as const) {
      const { scene, id } = prepared(template, params);
      const added = addPoint(scene, { name, role: 'aux', def: { kind: 'reflect-plane', point: id('C1'), refs: ['A', 'B', 'D'].map(id) } });
      const points = toSolvePoints(computeFigure(added.scene, resolveScene(added.scene)));
      const point = points.find((candidate) => candidate.id === added.id)!;
      const step = coordinateSteps({ scene: added.scene, allPoints: points, slots: {} }, [point]).find(
        (candidate) => candidate.id === `derive-${point.id}`,
      )!;
      expect(step.lines.filter((line) => line.startsWith(`${name}=`))).toHaveLength(1);
      if (name !== 'F') expect(step.lines.some((line) => line.startsWith('F='))).toBe(false);
      expect(step.lines.at(-1)).toContain(vecToTex(point.position));
    }
  });

  it('identifies template vertices independently of their storage order and display names', () => {
    for (const template of ['cube', 'pyramid', 'prism', 'octahedron']) {
      const { w } = prepared(template, { n: '6', a: '3', h: '4', origin: 'center' });
      const baseline = coordinateSteps(w.input, w.points);
      const scene = {
        ...w.input.scene!,
        points: [...w.input.scene!.points].reverse().map((point, index) => ({ ...point, name: `Q${index + 1}` })),
      };
      const points = toSolvePoints(computeFigure(scene, resolveScene(scene)));
      const steps = coordinateSteps({ ...w.input, scene, allPoints: points }, points);
      expect(steps.map((step) => step.id)).toEqual(baseline.map((step) => step.id));
      for (const line of steps.flatMap((step) => step.lines))
        expect(() => katex.renderToString(line, { throwOnError: true })).not.toThrow();
    }
  });

  it('explains template geometry across base sizes, origins and general projection choices', () => {
    for (const n of ['3', '4', '6', '8', '12'])
      for (const origin of ['vertex', 'center'])
        for (const shape of ['prism', 'pyramid']) {
          const { w } = prepared(shape, { n, a: '7/3', h: '5', origin });
          const steps = coordinateSteps(w.input, w.points);
          expect(steps[0].id).toBe('coordinate-frame');
          const baseLines = steps.find((step) => step.id === 'coordinate-base')!.lines.join('');
          if (n === '3') {
            expect(baseLines).toContain('\\sin 60^\\circ');
            expect(baseLines).not.toContain('120^\\circ');
            if (origin === 'center') expect(baseLines).toContain('-t/3');
          } else expect(baseLines).toContain(`n=${n}`);
          expect(steps.find((step) => step.id === 'coordinate-height')).toBeDefined();
          // One base step holds every vertex the solution reads, with no step per vertex.
          expect(steps.some((step) => step.id.startsWith('coordinate-base-'))).toBe(false);
          for (const point of w.points.slice(origin === 'vertex' ? 1 : 0, Number(n))) {
            expect(steps.find((step) => step.id === 'coordinate-base')!.lines.join(' ')).toContain(vecToTex(point.position));
          }
          expect(steps.every((step) => step.cues.length > 0)).toBe(true);
        }
    for (const angle of ['30', '45', '60', '90', '120', '135', '150'])
      for (const foot of ['A', 'mid-AB', 'mid-AC', 'centroid', 'circumcenter']) {
        const { w } = prepared('general-tetrahedron', { a: '4', b: '3', h: '5', angle, foot });
        const steps = coordinateSteps(w.input, w.points);
        expect(steps.find((step) => step.id === 'coordinate-height')!.lines.join('')).toContain(vecToTex(w.points.at(-1)!.position));
      }
  });
});

describe('explicit section-edge intersections', () => {
  it('derives every corner for interior, vertex and whole-edge intersections', () => {
    for (const size of ['1', '5/2', '3√2']) {
      const { w } = prepared('cube', { a: size });
      const named = (name: string) => w.points.find((point) => point.name === name)!;
      for (const names of [
        ['A', 'B', 'C'],
        ['A', 'C', 'A1'],
        ['A', 'B1', 'D1'],
        ['B', 'D', 'A1'],
      ]) {
        const plane = planeFromPoints(
          ...(names.map((name) => named(name).position) as [
            (typeof w.points)[0]['position'],
            (typeof w.points)[0]['position'],
            (typeof w.points)[0]['position'],
          ]),
        )!;
        const section = crossSection(w.input.faces!, plane);
        expect(section.ok).toBe(true);
        if (!section.ok || section.section.kind !== 'polygon') throw new Error('Expected polygon');
        const polygon = section.section.polygon;
        const labels = sectionLabels(polygon, w.points);
        const steps = sectionCoordinateSteps(w.input, plane, polygon, labels);
        expect(new Set(steps.map((step) => step.id)).size).toBe(steps.length);
        expect(steps[0].id).toBe('section-signs');
        for (const [index, point] of polygon.entries()) {
          const existing = w.points.find((candidate) => vecToTex(candidate.position) === vecToTex(point));
          if (existing) expect(steps.find((step) => step.id === 'section-on-plane')!.lines.join('')).toContain(escapeName(existing.name));
          else {
            const step = steps.find((step) => step.id.startsWith('section-edge-') && step.lines.at(-1)!.endsWith(vecToTex(point)));
            expect(step, labels[index].display).toBeDefined();
            expect(step!.lines.join('')).toContain('0<t<1');
          }
        }
        if (names.join() === 'A,B,C')
          expect(steps.find((step) => step.id === 'section-on-plane')!.lines.join('')).toContain('\\subset\\alpha');
        const beta = sectionCoordinateSteps(w.input, plane, polygon, labels, { idPrefix: 'beta-', planeSymbol: '\\beta' });
        expect(beta.flatMap((step) => step.lines).join('')).not.toContain('\\alpha');
        expect(beta[0].lines[0]).toContain('g(');
      }
    }
  });
});
