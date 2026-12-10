import { describe, expect, it } from 'vitest';
import katex from 'katex';
import { SYMBOL_SCALE, PLAIN_SCALE, unitScale } from '../math/dimension';
import { radFromInt, radIsZero } from '../math/rad';
import { vDot, vLenSq, vSub } from '../math/vec3';
import { resolveBodies } from '../model/bodies';
import { givenRoundBodyHeight, roundBodyGivens, roundTemplateGivens } from '../model/roundBodyGivens';
import { resolveScene } from '../model/resolveScene';
import { addPoint } from '../model/sceneObjects';
import type { Scene } from '../model/types';
import { statementBodyText } from '../tasks/bodyStatement';
import { coordinateSteps } from './constructedPoints';
import { roundDimensionEvidence } from './roundDimensions';
import { solve } from './solvers';
import { templateCoordinateSteps } from './templateCoordinates';
import { NOTE_BUDGET, type SolveInput } from './types';
import { templateScene } from '../test/scenes';

function data(scene: Scene): SolveInput {
  const resolved = resolveScene(scene);
  expect(resolved.errors).toEqual([]);
  const bodies = resolveBodies(scene, resolved).flatMap((body) =>
    body.geometry ? [{ id: body.id, label: body.kind, geometry: body.geometry }] : [],
  );
  return {
    scene,
    allPoints: resolved.valid,
    slots: { body: [] },
    bodies,
    targets: { 'solid-volume': scene.bodies[0].id, 'solid-surface-area': scene.bodies[0].id },
  };
}

const CASES: [Scene['bodies'][number]['kind'], Record<string, string>, string, string][] = [
  ['cone', { radiusMode: 'diameter', diameter: '6', heightMode: 'slant', slantHeight: '5' }, 'V = 12\\pi', 'S_{\\mathrm{tot}} = 24\\pi'],
  ['cone', { r: '3', heightMode: 'inclination', slantInclination: '45' }, 'V = 9\\pi', ''],
  ['cylinder', { radiusMode: 'diameter', diameter: '6', heightMode: 'axial-diagonal', axialDiagonal: '10' }, 'V = 72\\pi', 'S = 66\\pi'],
  ['sphere', { radiusMode: 'diameter', diameter: '6' }, 'V = 36\\pi', 'S = 36\\pi'],
];

describe('round-solid proofs retain their selected givens', () => {
  it('states original diameters, slants and angles without supplying derived radius, height or coordinates', () => {
    for (const [kind, params] of CASES)
      for (const scale of [PLAIN_SCALE, SYMBOL_SCALE, unitScale('cm')]) {
        const built = templateScene(kind, params),
          body = built.bodies[0];
        const text = statementBodyText(built, body, scale);
        expect(text).not.toContain('высота равна');
        expect(text).not.toContain('системе координат');
        if (params.radiusMode === 'diameter') {
          expect(text).toMatch(/диамет/iu);
          expect(text).not.toContain('радиус');
        }
        if (params.heightMode === 'slant') expect(text).toContain('образующая равна 5');
        if (params.heightMode === 'inclination') expect(text).toContain('угол образующей с плоскостью основания равен 45°');
        if (params.heightMode === 'axial-diagonal') expect(text).toContain('Диагональ осевого сечения равна 10');
        expect(givenRoundBodyHeight(built, body)).toBeNull();
        expect(roundBodyGivens(built, body)).toEqual({ coordinatePoints: [], missing: [] });
      }
  });

  it('derives needed canonical dimensions before substituting volume and surface formulas', () => {
    for (const [kind, params, volume, surface] of CASES) {
      const built = templateScene(kind, params),
        input = data(built);
      for (const task of ['solid-volume', 'solid-surface-area'] as const) {
        const result = solve(task, input);
        expect(result.ok).toBe(true);
        if (!result.ok) throw new Error(result.error);
        if (task === 'solid-volume' || surface)
          expect(result.solution.answerTex.split(' \\approx')[0]).toBe(task === 'solid-volume' ? volume : surface);
        const ids = result.solution.steps.map((step) => step.id);
        if (params.radiusMode === 'diameter') expect(ids.indexOf('solid-r-diameter')).toBeGreaterThanOrEqual(0);
        // A cone's total surface reads the slant height: when it is the given, no height is derived.
        const readsHeight = kind !== 'sphere' && !(kind === 'cone' && params.heightMode === 'slant' && task === 'solid-surface-area');
        expect(ids.includes('solid-h-template')).toBe(readsHeight);
        expect(ids).not.toContain('solid-coordinate-givens');
        expect(ids).not.toContain('solid-h-coordinate-distance');
        expect(result.solution.steps.map((step) => step.note).join(' ')).not.toContain('Высота задана в условии');
        if (params.radiusMode === 'diameter')
          expect(result.solution.steps.map((step) => step.note).join(' ')).not.toContain('Радиус задан в условии');
        if (params.heightMode === 'slant')
          expect(result.solution.steps.flatMap((step) => step.lines).join(' ')).not.toContain('l^2=r^2+h^2=');
        expect(result.solution.warnings).toEqual([]);
        for (const step of result.solution.steps) {
          expect(step.note?.length ?? 0).toBeLessThanOrEqual(NOTE_BUDGET);
          for (const line of step.lines) expect(() => katex.renderToString(line, { throwOnError: true })).not.toThrow();
        }
      }
    }
  });

  it('retains slant givens and sphere volume without disclosing derived radii in the condition', () => {
    const examples = [
      {
        kind: 'cone',
        params: { heightMode: 'slant-angle', slantHeight: '2', slantInclination: '30' },
        task: 'solid-volume',
        given: 'Образующая равна 2 и наклонена к плоскости основания под углом 30°',
        evidence: ['solid-r-slant', 'solid-h-template'],
        answer: 'V = \\pi',
      },
      {
        kind: 'cone',
        params: { heightMode: 'height-slant', h: '6', slantHeight: '10' },
        task: 'solid-volume',
        given: 'Высота равна 6, образующая равна 10',
        evidence: ['solid-r-slant'],
        answer: 'V = 128\\pi',
      },
      {
        kind: 'sphere',
        params: { radiusMode: 'volume', volumeFactor: '288' },
        task: 'solid-surface-area',
        given: 'Объём шара равен 288π',
        evidence: ['solid-r-volume'],
        answer: 'S = 144\\pi',
      },
    ] as const;
    for (const { kind, params, task, given, evidence, answer } of examples) {
      const built = templateScene(kind, params);
      expect(built.template!.params).not.toHaveProperty('r');
      const text = statementBodyText(built, built.bodies[0], PLAIN_SCALE, true);
      expect(text).toContain(given);
      expect(text).not.toContain('радиус');
      expect(roundBodyGivens(built, built.bodies[0])).toEqual({ coordinatePoints: [], missing: [] });
      const result = solve(task, data(built));
      if (!result.ok) throw new Error(result.error);
      expect(result.solution.answerTex.split(' \\approx')[0]).toBe(answer);
      expect(result.solution.steps.slice(0, -1).map((step) => step.id)).toEqual(evidence);
      for (const { lines } of result.solution.steps)
        for (const line of lines) expect(() => katex.renderToString(line, { throwOnError: true })).not.toThrow();
    }
  });

  it('keeps diameter and axial diagonal distinct and derives the radius needed by a height-only request', () => {
    for (const [kind, params] of CASES.filter(([kind, params]) => kind !== 'sphere' && params.radiusMode === 'diameter')) {
      const built = templateScene(kind, params),
        input = data(built);
      const evidence = roundDimensionEvidence(built, built.bodies[0], input.bodies![0].geometry, { radius: false, height: true });
      expect(evidence.steps[0].id).toBe('solid-r-diameter');
      expect(evidence.steps[0].lines).toEqual(['D=6', 'r=\\dfrac{D}{2}=3']);
      expect(evidence.steps[1].id).toBe('solid-h-template');
      if (kind === 'cylinder') {
        const [diameter, height] = evidence.steps;
        const squaredSegments = (step: typeof diameter) =>
          step.cues.filter((cue) => cue.kind === 'segment').map((cue) => [cue.label, vLenSq(vSub(cue.to, cue.from))]);
        expect(diameter.view?.trueShape).toBe(true);
        expect(squaredSegments(diameter)).toEqual([
          ['D', radFromInt(36)],
          ['r', radFromInt(9)],
        ]);
        expect(height.view?.trueShape).toBe(true);
        expect(height.cues.find((cue) => cue.kind === 'polygon')?.points).toHaveLength(4);
        expect(squaredSegments(height)).toEqual([
          ['2r', radFromInt(36)],
          ['d', radFromInt(100)],
          ['h', radFromInt(64)],
        ]);
        const angle = height.cues.find((cue) => cue.kind === 'angle')!;
        expect(radIsZero(vDot(vSub(angle.toward1, angle.at), vSub(angle.toward2, angle.at)))).toBe(true);
        expect(height.lines).toContain('d=10');
        expect(evidence.steps.flatMap((step) => step.lines).join(' ')).not.toContain('d=6');
      }
    }
  });

  it('derives a native round axis frame and surface point without reclassifying generated coordinates as givens', () => {
    for (const [kind, params] of CASES) {
      const built = templateScene(kind, params),
        input = data(built);
      const evidence = templateCoordinateSteps(input, input.allPoints!);
      expect(evidence.steps.some((step) => step.id === 'coordinate-round-axis')).toBe(true);
      expect(evidence.derivedIds.size).toBe(built.points.length);
      const definition =
        kind === 'sphere'
          ? { kind: 'sphere-angle' as const, bodyId: built.bodies[0].id, latitude: '30', longitude: '45' }
          : { kind: 'side-angle' as const, bodyId: built.bodies[0].id, angle: '30', t: '1/2' };
      const added = addPoint(built, { name: 'M', role: 'aux', def: definition });
      const derivedInput = data(added.scene);
      const point = derivedInput.allPoints!.find((candidate) => candidate.id === added.id)!;
      const steps = coordinateSteps(derivedInput, [point]);
      expect(steps.some((step) => step.id === 'coordinate-round-axis')).toBe(true);
      expect(
        steps
          .filter((step) => step.id === 'coords')
          .flatMap((step) => step.cues)
          .some((cue) => cue.kind === 'point' && ['O', 'S', 'O₁'].includes(cue.label ?? '')),
      ).toBe(false);
      if (params.radiusMode === 'diameter')
        expect(steps.find((step) => step.id === `round-radius-${built.bodies[0].id}`)?.note).toContain('половине заданного диаметра');
      for (const step of steps)
        for (const line of step.lines) expect(() => katex.renderToString(line, { throwOnError: true })).not.toThrow();
    }
  });

  it('withdraws original slant or diagonal premises after axis or radius changes and preserves independent diameter data', () => {
    for (const [kind, params] of CASES.filter(([kind]) => kind !== 'sphere')) {
      const built = templateScene(kind, params),
        body = built.bodies[0];
      if (body.kind === 'sphere') throw new Error('Expected an axis');
      const far = body.kind === 'cone' ? body.apex : body.top;
      const moved: Scene = {
        ...built,
        points: built.points.map((point) => (point.id === far ? { ...point, def: { kind: 'coords', x: '0', y: '0', z: '7' } } : point)),
      };
      expect(givenRoundBodyHeight(moved, moved.bodies[0])).toBeNull();
      const text = statementBodyText(moved, moved.bodies[0], PLAIN_SCALE);
      expect(text).toContain('(0; 0; 7)');
      expect(text).not.toContain('образующая равна');
      expect(text).not.toContain('угол образующей');
      expect(text).not.toContain('Диагональ осевого сечения равна');
      expect(templateCoordinateSteps(data(moved), data(moved).allPoints!).steps).toEqual([]);
      if (params.radiusMode === 'diameter') expect(text).toMatch(/диамет/iu);
      const changedRadius: Scene = {
        ...built,
        bodies: built.bodies.map((candidate) => ({ ...candidate, radius: { kind: 'expr', value: '4' } })),
      };
      const certificate = roundTemplateGivens(changedRadius, changedRadius.bodies[0]);
      expect(certificate?.heightMatches).toBe(false);
      expect(certificate?.radiusMatches).toBe(false);
      expect(statementBodyText(changedRadius, changedRadius.bodies[0], PLAIN_SCALE)).not.toMatch(/диамет/iu);
      const geometry = data(changedRadius).bodies![0].geometry;
      expect(
        roundDimensionEvidence(changedRadius, changedRadius.bodies[0], geometry).steps.some(
          (step) => step.id === 'solid-h-coordinate-distance',
        ),
      ).toBe(true);
    }
  });

  it('does not certify a dependent axis merely because it resolves to the template position', () => {
    const built = templateScene('cone', { r: '3', heightMode: 'slant', slantHeight: '5' });
    const dependent: Scene = {
      ...built,
      points: [
        ...built.points.map((point) => (point.id === 'S' ? { ...point, def: { kind: 'midpoint' as const, a: 'O', b: 'T' } } : point)),
        { id: 'T', name: 'T', role: 'aux', def: { kind: 'coords', x: '0', y: '0', z: '8' } },
      ],
    };
    expect(roundTemplateGivens(dependent, dependent.bodies[0])?.heightMatches).toBe(false);
    expect(roundBodyGivens(dependent, dependent.bodies[0]).missing).toContain('axis');
    const text = statementBodyText(dependent, dependent.bodies[0], PLAIN_SCALE);
    expect(text).not.toContain('высота равна');
    expect(text).not.toContain('образующая равна');
    expect(text).not.toContain('S(0; 0; 4)');
    expect(templateCoordinateSteps(data(dependent), data(dependent).allPoints!).steps).toEqual([]);
  });
});
