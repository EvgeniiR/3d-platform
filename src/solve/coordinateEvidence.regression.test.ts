import { describe, expect, it } from 'vitest';
import { escapeName, lengthAnswer, vecToTex } from '../math/format';
import katex from 'katex';
import { radIsZero, radSign, radToNumber } from '../math/rad';
import { parseExact } from '../math/parse';
import { printedArithmetic } from '../math/printedArithmetic.testSupport';
import { SYMBOL_SCALE } from '../math/dimension';
import { computeFigure, toSolvePoints } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
import { addPoint } from '../model/sceneObjects';
import type { PointDef } from '../model/types';
import { coordinateSteps } from './constructedPoints';
import { applyMeasureScale } from './dimensions';
import { crossSection, planeFromPoints, polygonArea } from '../geometry/section';
import { sectionCoordinateSteps } from './sectionCoordinates';
import { sectionLabels } from './helpers';
import { world } from './worlds.testSupport';
import { solveSection } from './coordinateSections';
import { replayCoordinateOperations } from './coordinateOperations';
import { sectionProjectionAreaSteps } from './sectionProjectionArea';
import { v3int, vDot, vSub, type V3 } from '../math/vec3';
import { physicalRows, STEP_ROW_LIMIT } from './claim/stepRows';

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
        if (def.kind === 'foot-plane') {
          expect(derived!.note).toContain('выражение для основания перпендикуляра');
          expect(derived!.note).not.toContain('отражении');
        } else if (def.kind === 'reflect-plane') {
          expect(derived!.note).toContain('при отражении');
        }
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

  it('draws and names the centered frame independently of auxiliary point names', () => {
    const { w, id, scene } = prepared('pyramid', { n: '4', a: '6', h: '4', origin: 'center' });
    const added = addPoint(scene, {
      name: 'O',
      role: 'aux',
      def: { kind: 'ratio', a: id('A'), b: id('C'), m: '1', n: '2' },
    });
    const points = toSolvePoints(computeFigure(added.scene, resolveScene(added.scene)));
    const steps = coordinateSteps({ ...w.input, scene: added.scene, allPoints: points }, points);
    const frame = steps.find((step) => step.id === 'coordinate-frame')!;
    expect(frame.defines).toBe('Q');
    expect(frame.note).toContain('центр основания Q');
    expect(frame.note).not.toContain('Oxy');
    expect(frame.lines.join(' ')).toContain('Qx');
    expect(frame.cues).toContainEqual({
      kind: 'point',
      at: { x: parseExact('0'), y: parseExact('0'), z: parseExact('0') },
      color: 'aux',
      label: 'Q',
    });
  });

  it('explains template geometry across base sizes, origins and general projection choices', () => {
    for (const n of ['3', '4', '6', '8', '12'])
      for (const origin of ['vertex', 'center'])
        for (const shape of ['prism', 'pyramid']) {
          const { w } = prepared(shape, { n, a: '7/3', h: '5', origin });
          const steps = coordinateSteps(w.input, w.points);
          expect(steps[0].id).toBe('coordinate-frame');
          expect(steps[0].cues).toContainEqual({ kind: 'coordinate-frame', color: 'aux' });
          if (origin === 'center') {
            const positiveY = w.points.slice(0, Number(n)).find((point) => radSign(point.position.y) > 0)!;
            expect(steps[0].note).toContain(`у ${positiveY.name} координата y положительна`);
            expect(steps[0].cues).toContainEqual({ kind: 'point', at: positiveY.position, color: 'aux', label: positiveY.name });
          }
          const baseStep = steps.find((step) => step.id === 'coordinate-base')!;
          const baseLines = baseStep.lines.join('');
          if (n === '3') {
            expect(baseLines).toContain('\\sin 60^\\circ');
            expect(baseLines).not.toContain('120^\\circ');
            if (origin === 'center') expect(baseLines).toContain('-t/3');
            expect(baseStep.cues.some((cue) => cue.kind === 'angle' && cue.label === '60°')).toBe(true);
          } else if (n === '4') {
            expect(baseLines).not.toMatch(/cos|sin|tg/);
            if (origin === 'center') expect(baseLines).toContain('-\\ell/2');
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

describe('an oblique six-sided cut of an irregular octahedron', () => {
  const corners = [
    ['A', v3int(4, 0, 0)],
    ['B', v3int(0, 2, 0)],
    ['C', v3int(-4, 0, 0)],
    ['D', v3int(0, -2, 0)],
    ['S', v3int(0, 0, 3)],
    ['T', v3int(0, 0, -3)],
  ] as const;
  const [a, b, c, d, s, t] = corners.map(([, position]) => position);
  const faces = [
    [a, b, s],
    [b, c, s],
    [c, d, s],
    [d, a, s],
    [b, a, t],
    [c, b, t],
    [d, c, t],
    [a, d, t],
  ];
  const allPoints = corners.map(([name, position]) => ({ id: name, name, position }));
  const plane = [
    { id: 'K', name: 'K', position: v3int(2, 1, 0) },
    { id: 'L', name: 'L', position: { ...v3int(0, 0, 1), x: parseExact('8/3') } },
    { id: 'M', name: 'M', position: v3int(-2, 1, 0) },
  ];

  it('identifies all six crossings and the face supporting each side, then measures the cut with four scalar determinants', () => {
    for (const slots of [plane, [...plane].reverse()]) {
      const result = solveSection({ slots: { plane: slots }, faces, allPoints: [...allPoints, ...plane] });
      if (!result.ok) throw Error(result.error);
      const { steps, answerTex } = result.solution;
      expect(answerTex).toBe('S = 8\\sqrt{2} \\approx 11,3137');
      const hull = steps.find(({ id }) => id === 'section-axis-hull')!;
      expect(hull.lines.at(-1)).toContain('F\\leq 2V-4=8');
      expect(steps.indexOf(hull)).toBeLessThan(steps.findIndex(({ id }) => id === 'section-signs'));
      const crossing = steps.find(({ id }) => id === 'section-intersection-rule')!;
      const listed = crossing.lines.slice(0, -2).flatMap((line) => line.split(',\\;'));
      expect(listed.map((name) => [...name].sort().join('')).sort()).toEqual(['AB', 'AS', 'BC', 'BT', 'CS', 'DS']);
      expect(crossing.cues.filter(({ kind }) => kind === 'segment')).toHaveLength(6);
      const contour = steps.find(({ id }) => id === 'section-polygon')!;
      const supportingFaces = contour.lines.slice(1).map((line) => line.split('\\subset ').at(-1)!);
      expect(supportingFaces.map((name) => [...name].sort().join('')).sort()).toEqual(['ABS', 'ABT', 'ADS', 'BCS', 'BCT', 'CDS']);
      expect(contour.cues.filter((cue) => cue.kind === 'segment' && cue.label)).toHaveLength(6);
      const projected = steps.find(({ id }) => id === 'section-area-projection')!;
      expect(projected.lines.filter((line) => line.includes('\\begin{vmatrix}'))).toHaveLength(4);
      expect(physicalRows(projected.lines)).toBeLessThanOrEqual(STEP_ROW_LIMIT);
      expect(projected.lines.at(-1)).toMatch(/^S_\{xy\}=.*=8$/);
      expect(projected.cues.some((cue) => cue.kind === 'point' && cue.label === 'K')).toBe(true);
      expect(projected.cues.filter((cue) => cue.kind === 'segment' && cue.label)).toHaveLength(3);
      expect(projected.cues).toContainEqual(expect.objectContaining({ kind: 'plane', label: 'Oxy' }));
      expect(projected.cues.find((cue) => cue.kind === 'polygon')?.points.every(({ z }) => radIsZero(z))).toBe(true);
      expect(projected.cues.some((cue) => cue.kind === 'point' && cue.label === 'L′' && radIsZero(cue.at.z))).toBe(true);
      expect(projected.view).toMatchObject({ trueShape: true, plane: { short: '(Oxy)' } });
      expect(projected.view?.aim).toBeUndefined();
      expect(projected.note).toContain('L → L′');
      expect(projected.definedPoints).toContain('L′');
      const [normalization] = applyMeasureScale(result.solution, 'section', SYMBOL_SCALE).steps;
      expect(normalization.id).toBe('scale-normalization');
      expect(normalization.cues.some((cue) => cue.kind === 'point' && cue.label?.includes('′'))).toBe(false);
      const correction = steps.at(-1)!;
      expect(correction.cues).toContainEqual(expect.objectContaining({ kind: 'vector', label: 'n' }));
      expect(correction.cues).toContainEqual(expect.objectContaining({ kind: 'vector', label: '∥ Oz' }));
      const angle = correction.cues.find((cue) => cue.kind === 'angle');
      expect(angle?.label).toBe('φ');
      expect(radSign(vDot(vSub(angle!.toward1, angle!.at), vSub(angle!.toward2, angle!.at)))).toBe(1);
      expect(correction.view).toMatchObject({ trueShape: true, plane: { short: '(n, Oz)' } });
      for (const line of [...hull.lines, ...crossing.lines, ...contour.lines, ...projected.lines, ...correction.lines])
        expect(() => katex.renderToString(line, { throwOnError: true })).not.toThrow();
    }
  });

  it('keeps a projected label distinct from an authored point with an apostrophe', () => {
    const original = { id: 'other', name: "L'", position: v3int(3, 3, 0) };
    const result = solveSection({ slots: { plane }, faces, allPoints: [...allPoints, ...plane, original] });
    if (!result.ok) throw Error(result.error);
    const projection = result.solution.steps.find(({ id }) => id === 'section-area-projection');
    expect(projection?.definedPoints).toContain('L′′');
    expect(projection?.definedPoints).not.toContain('L′');
  });

  it('uses a nonzero normal component in a vertical plane and declines an inconsistent contour', () => {
    const polygon = [v3int(0, 0, 0), v3int(0, 2, 0), v3int(0, 3, 1), v3int(0, 1, 2), v3int(0, 0, 1)];
    const label = (points: V3[]) => sectionLabels(points, allPoints);
    for (const contour of [polygon, [...polygon].reverse()]) {
      const proof = sectionProjectionAreaSteps(label(contour), contour, v3int(-1, 0, 0), 'projection');
      expect(proof?.[0].lines.at(-1)).toMatch(/^S_\{yz\}=/);
      expect(proof?.[1].lines.at(-1)).toContain(`=${lengthAnswer(polygonArea(contour)).split(' \\approx')[0]}`);
    }
    const inconsistent = [...polygon.slice(0, -1), v3int(1, 0, 1)];
    expect(sectionProjectionAreaSteps(label(inconsistent), inconsistent, v3int(-1, 0, 0), 'projection')).toBeNull();
  });
});

describe('coordinate sections across many faces', () => {
  it('names every supporting face of a heptagon and recovers its area from two bounded projection cards', () => {
    const bottom = [v3int(0, 0, 0), v3int(6, 0, 0), v3int(6, 4, 0), v3int(4, 6, 0), v3int(0, 6, 0)];
    const top = bottom.map((point) => ({ ...point, z: parseExact('6') }));
    const corners = [...bottom, ...top].map((position, index) => ({
      id: String(index),
      name: 'ABCDE'[index % 5] + (index < 5 ? '' : '1'),
      position,
    }));
    const fractions = (x: string, y: string, z: string) => ({ x: parseExact(x), y: parseExact(y), z: parseExact(z) });
    const plane = [
      { id: 'k', name: 'K', position: v3int(3, 0, 0) },
      { id: 'l', name: 'L', position: fractions('0', '3/2', '0') },
      { id: 'm', name: 'M', position: fractions('6', '0', '3/2') },
    ];
    const faces = [
      bottom,
      top,
      ...bottom.map((point, index) => {
        const next = (index + 1) % bottom.length;
        return [point, bottom[next], top[next], top[index]];
      }),
    ];
    const result = solveSection({ slots: { plane }, faces, allPoints: [...corners, ...plane] });
    if (!result.ok) throw Error(result.error);
    const { answerTex, steps } = result.solution;
    expect(answerTex).toMatch(/^S = \\dfrac\{375\}\{8\}/);
    const boundary = steps.find(({ id }) => id === 'section-polygon')!;
    expect(boundary.lines[0].split('\\to ')).toHaveLength(7);
    expect(boundary.lines.slice(1)).toHaveLength(7);
    expect(boundary.lines.slice(1).every((line) => line.includes('\\subset'))).toBe(true);
    expect(boundary.cues.filter((cue) => cue.kind === 'segment' && cue.label)).toHaveLength(7);
    const projected = steps.filter(({ id }) => id.startsWith('section-area-projection'));
    expect(projected).toHaveLength(2);
    expect(projected.flatMap(({ lines }) => lines).filter((line) => line.includes('\\begin{vmatrix}'))).toHaveLength(5);
    expect(projected.at(-1)?.lines.at(-1)).toMatch(/^S_\{xy\}=.*=\\dfrac\{125\}\{4\}$/);
    expect(steps.some(({ id }) => id.startsWith('section-area-triangle'))).toBe(false);
    for (const step of [...projected, boundary]) {
      expect(physicalRows(step.lines)).toBeLessThanOrEqual(STEP_ROW_LIMIT);
      for (const line of step.lines) expect(() => katex.renderToString(line, { throwOnError: true })).not.toThrow();
    }
  });

  it('derives both frustum rings and reuses the plane product for a non-axis trapezoid', () => {
    for (const origin of ['center', 'vertex']) {
      const w = world('frustum-pyramid', { n: '6', a: '8', b: '4', h: '8', origin }, []);
      const point = (name: string) => w.input.allPoints!.find((point) => point.name === name)!;
      for (const names of [
        ['A', 'C', 'D1'],
        ['A', 'D1', 'C'],
        ['D1', 'F1', 'C'],
      ]) {
        const input = { ...w.input, slots: { plane: names.map(point) } };
        const result = solveSection(input);
        if (!result.ok) throw Error(result.error);
        const { steps, answerTex, coordinateOperations } = result.solution;
        expect(answerTex).toMatch(/^S = 60\\sqrt\{3\}/);
        expect(steps[0].cues).toContainEqual({ kind: 'coordinate-frame', color: 'aux' });
        const top = steps.filter(({ id }) => id.startsWith('coordinate-height'));
        expect(top[0].lines.join(' ')).toContain('\\mathbf r');
        expect(top.flatMap(({ lines }) => lines).some((line) => line.includes(vecToTex(point('D1').position)))).toBe(true);
        for (const step of top) expect(physicalRows(step.lines)).toBeLessThanOrEqual(STEP_ROW_LIMIT);
        expect(steps.find(({ id }) => id === 'section-on-plane')?.note).toMatch(/opposite signs|противоположных знаков/);
        expect(steps.map(({ id }) => id)).not.toContain('section-intersection-rule');
        const area = steps.find(({ id }) => id === 'section-area')!;
        expect(area.lines.at(-1)).toMatch(/^S=.*=60\\sqrt\{3\}$/);
        expect(coordinateOperations?.operations).toHaveLength(1);
        expect(coordinateOperations?.uses).toEqual([
          expect.objectContaining({ step: 'cutting-plane-normal', establishes: true }),
          expect.objectContaining({ step: 'section-area', establishes: false }),
        ]);
        expect(
          replayCoordinateOperations(
            coordinateOperations!,
            steps.map(({ id }) => id),
            input,
          ),
        ).toBe(true);
      }
    }
  });
});
