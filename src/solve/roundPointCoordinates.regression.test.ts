import { describe, expect, it } from 'vitest';
import katex from 'katex';
import { SYMBOL_SCALE } from '../math/dimension';
import { vecToTex } from '../math/format';
import { parseExact } from '../math/parse';
import { printedArithmetic } from '../math/printedArithmetic.testSupport';
import { radToNumber } from '../math/rad';
import { v3int } from '../math/vec3';
import { computeFigure, toSolvePoints } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
import { addPoint } from '../model/sceneObjects';
import { sceneFromTemplate } from '../model/sceneTemplate';
import type { Scene } from '../model/types';
import type { BodySurfaceDef } from '../model/bodySurface';
import { LIBRARY } from '../tasks/library';
import { libraryInput } from '../tasks/libraryCorpus.testSupport';
import { coordinateSteps } from './constructedPoints';
import { roundPointCoordinates } from './roundPointCoordinates';
import type { SolveInput } from './types';
import { templateScene } from '../test/scenes';

function template(kind: string, r: string, h = '5'): Scene {
  return templateScene(kind, { r, h });
}
function data(scene: Scene): SolveInput {
  const resolved = resolveScene(scene);
  expect(resolved.errors).toEqual([]);
  const points = toSolvePoints(computeFigure(scene, resolved));
  return { scene, allPoints: points, slots: {} };
}
function shifted(scene: Scene, h: string, tilted: boolean): Scene {
  return {
    ...scene,
    points: scene.points.map((point) =>
      point.id === 'O'
        ? { ...point, def: { kind: 'coords', x: '7/3', y: '-2', z: '5' } }
        : point.id === 'O1' || point.id === 'S'
          ? { ...point, def: { kind: 'coords', x: tilted ? `7/3+3*(${h})/5` : '7/3', y: '-2', z: tilted ? `5+4*(${h})/5` : `5+(${h})` } }
          : point,
    ),
  };
}
function derived(scene: Scene, def: BodySurfaceDef, renamed = false) {
  const added = addPoint(scene, { name: 'M', role: 'aux', def });
  const actualScene = renamed
    ? { ...added.scene, points: [...added.scene.points].reverse().map((point, index) => ({ ...point, name: `Q${index + 1}` })) }
    : added.scene;
  const input = data(actualScene),
    point = input.allPoints!.find((candidate) => candidate.id === added.id)!;
  const steps = coordinateSteps(input, [point]);
  const step = steps.find((candidate) => candidate.id === `derive-${point.id}`);
  expect(step, JSON.stringify(def)).toBeDefined();
  expect(step!.lines.at(-1)).toContain(vecToTex(point.position));
  expect(
    steps
      .filter((candidate) => candidate.id === 'coords')
      .flatMap((candidate) => candidate.cues)
      .some((cue) => cue.kind === 'point' && cue.label === point.name),
  ).toBe(false);
  const ids = new Map(steps.map((candidate, index) => [candidate.id, index]));
  expect(ids.size).toBe(steps.length);
  for (const [index, candidate] of steps.entries()) {
    for (const dependency of candidate.dependsOn ?? []) expect(ids.get(dependency), `${candidate.id}/${dependency}`).toBeLessThan(index);
    for (const line of candidate.lines) expect(() => katex.renderToString(line, { throwOnError: true })).not.toThrow();
  }
  for (const line of step!.lines.filter((line) => /^[xyz]_/.test(line))) {
    const clauses = line.split('=');
    const numeric = clauses.at(-2)!,
      answer = clauses.at(-1)!;
    expect(printedArithmetic(numeric)).toBeCloseTo(printedArithmetic(answer), 10);
  }
  return { input, point, steps, step: step! };
}

describe('coordinate evidence for points on round solids', () => {
  it('derives sphere latitude and longitude over radii, positions, poles and names', () => {
    for (const r of ['1/3', '4', '3√2'])
      for (const latitude of ['-90', '-45', '0', '30', '75', '90'])
        for (const longitude of ['-30', '0', '90', '195', '360'])
          for (const renamed of [false, true]) {
            const { point, step } = derived(
              shifted(template('sphere', r), '5', false),
              { kind: 'sphere-angle', bodyId: 'body-1', latitude, longitude },
              renamed,
            );
            const radius = radToNumber(parseExact(r)),
              phi = (Number(latitude) * Math.PI) / 180,
              lambda = (Number(longitude) * Math.PI) / 180;
            expect(radToNumber(point.position.x)).toBeCloseTo(7 / 3 + radius * Math.cos(phi) * Math.cos(lambda), 10);
            expect(radToNumber(point.position.y)).toBeCloseTo(-2 + radius * Math.cos(phi) * Math.sin(lambda), 10);
            expect(radToNumber(point.position.z)).toBeCloseTo(5 + radius * Math.sin(phi), 10);
            expect(step.lines.join('')).toContain('\\cos\\varphi');
            expect(step.lines.join('')).toContain('\\sin\\varphi');
            expect(step.lines.join('')).toContain('\\lambda');
          }
  });

  it('uses the actual frame for angle and chart points on translated and tilted cones and cylinders', () => {
    for (const kind of ['cone', 'cylinder'])
      for (const r of ['2/3', '3√2'])
        for (const h of ['5/2', '7'])
          for (const tilted of [false, true])
            for (const renamed of [false, true]) {
              const scene = shifted(template(kind, r, h), h, tilted);
              const definitions: BodySurfaceDef[] = [
                ...['0', '30', '135', '-45'].map((angle) => ({
                  kind: 'rim-angle' as const,
                  bodyId: 'body-1',
                  cap: 'base' as const,
                  angle,
                })),
                ...['0', '1/3', '1/2', '1'].map((t) => ({ kind: 'side-angle' as const, bodyId: 'body-1', angle: '75', t })),
                ...['positive', 'negative'].map((chart) => ({
                  kind: 'on-body' as const,
                  bodyId: 'body-1',
                  surface: 'side' as const,
                  chart: chart as 'positive' | 'negative',
                  u: '2/3',
                  v: '0',
                  t: '1/2',
                })),
                { kind: 'on-body', bodyId: 'body-1', surface: 'base', u: '1/3', v: '-1/2' },
                ...(kind === 'cylinder'
                  ? [
                      { kind: 'rim-angle' as const, bodyId: 'body-1', cap: 'top' as const, angle: '90' },
                      { kind: 'on-body' as const, bodyId: 'body-1', surface: 'top' as const, u: '0', v: '1/2' },
                    ]
                  : []),
              ];
              for (const def of definitions) {
                const { steps, point } = derived(scene, def, renamed);
                const offsets = steps.find((step) => step.id === `round-offset-${point.id}`)!;
                expect(offsets.lines.some((line) => line.startsWith('t='))).toBe(true);
                if (def.kind === 'side-angle' && def.t === '1/2') {
                  expect(offsets.lines.join('')).toContain(`\\dfrac{1}{2}`);
                  expect(offsets.lines.join('')).toContain('h_{');
                  if (kind === 'cone') expect(offsets.lines.join('')).toContain('(1-t)r');
                }
              }
            }
  });

  it('derives both rational sphere charts and retains normalized coordinate symbols', () => {
    for (const chart of ['positive', 'negative'] as const)
      for (const u of ['0', '1/2', '-2'])
        for (const v of ['0', '2/3']) {
          const { input, point } = derived(shifted(template('sphere', '3'), '5', false), {
            kind: 'on-body',
            bodyId: 'body-1',
            surface: 'sphere',
            chart,
            u,
            v,
          });
          const steps = coordinateSteps({ ...input, scale: SYMBOL_SCALE }, [point]);
          expect(steps.find((step) => step.id === `derive-${point.id}`)!.lines.at(-1)).toContain(vecToTex(point.position));
          expect(steps.flatMap((step) => step.lines).join('')).toContain('e_X');
        }
  });

  it('qualifies shared radii and frames when a solution switches between bodies', () => {
    let scene = template('sphere', '3');
    const center = addPoint(scene, { name: 'C', role: 'aux', def: { kind: 'coords', x: '8', y: '2', z: '-1' } });
    scene = {
      ...center.scene,
      bodies: [...center.scene.bodies, { id: 'other-body', kind: 'sphere', center: center.id, radius: { kind: 'expr', value: '5' } }],
    };
    for (const [name, bodyId] of [
      ['M', 'body-1'],
      ['N', 'other-body'],
      ['K', 'body-1'],
    ])
      scene = addPoint(scene, { name, role: 'aux', def: { kind: 'sphere-angle', bodyId, latitude: '30', longitude: '45' } }).scene;
    const input = data(scene),
      points = ['M', 'N', 'K'].map((name) => input.allPoints!.find((point) => point.name === name)!);
    const steps = coordinateSteps(input, points);
    expect(new Set(steps.map((step) => step.id)).size).toBe(steps.length);
    expect(new Set(steps.map((step) => step.title)).size).toBe(steps.length);
    expect(steps.find((step) => step.id === 'round-radius-body-1')!.lines).toEqual(['r_{1}=3']);
    expect(steps.find((step) => step.id === 'round-radius-other-body')!.lines).toEqual(['r_{2}=5']);
    expect(steps.find((step) => step.id === 'derive-K')!.lines.join('')).toContain('r_{1}');
    expect(steps.find((step) => step.id === 'derive-N')!.lines.join('')).toContain('r_{2}');
  });

  it('refuses incorrect positions, missing bodies and unsupported exact angles without claiming a derivation', () => {
    const scene = template('sphere', '3'),
      input = data(scene),
      point = { id: 'M', name: 'M', position: v3int(1, 2, 3) };
    const at = (id: string) => input.allPoints!.find((candidate) => candidate.id === id);
    for (const def of [
      { kind: 'sphere-angle' as const, bodyId: 'body-1', latitude: '30', longitude: '0' },
      { kind: 'sphere-angle' as const, bodyId: 'missing', latitude: '30', longitude: '0' },
      { kind: 'sphere-angle' as const, bodyId: 'body-1', latitude: '20', longitude: '0' },
    ])
      expect(roundPointCoordinates(point, def, input, at)).toBeNull();
  });

  it('keeps distinct radial frames when switching between differently oriented solids', () => {
    let scene = template('cylinder', '3');
    const base = addPoint(scene, { name: 'C', role: 'aux', def: { kind: 'coords', x: '8', y: '2', z: '-1' } });
    const apex = addPoint(base.scene, { name: 'T', role: 'aux', def: { kind: 'coords', x: '11', y: '2', z: '3' } });
    scene = {
      ...apex.scene,
      bodies: [
        ...apex.scene.bodies,
        { id: 'tilted-cone', kind: 'cone', base: base.id, apex: apex.id, radius: { kind: 'expr', value: '5' } },
      ],
    };
    for (const [name, bodyId] of [
      ['M', 'body-1'],
      ['N', 'tilted-cone'],
      ['K', 'body-1'],
    ])
      scene = addPoint(scene, { name, role: 'aux', def: { kind: 'side-angle', bodyId, angle: '30', t: '1/2' } }).scene;
    const input = data(scene),
      points = ['M', 'N', 'K'].map((name) => input.allPoints!.find((point) => point.name === name)!);
    const steps = coordinateSteps(input, points);
    expect(new Set(steps.map((step) => step.title)).size).toBe(steps.length);
    expect(steps.find((step) => step.id === 'round-offset-K')!.lines.join('')).toContain('e_{1,1}');
    expect(steps.find((step) => step.id === 'round-offset-K')!.lines.join('')).not.toContain('e_{1,2}');
    expect(steps.find((step) => step.id === 'round-offset-N')!.lines.join('')).toContain('e_{1,2}');
    expect(steps.find((step) => step.id === 'derive-K')!.lines.at(-1)).toContain(vecToTex(points[2].position));
  });

  it('derives the published sphere latitude and cone midpoint examples point by point', () => {
    // The section solutions of these tasks argue from the construction (no coordinates); the
    // coordinate derivation of their points is what a plane not certified by it falls back to.
    for (const id of ['school-sphere-latitude-section', 'school-cone-half-height-section']) {
      const task = LIBRARY.find((task) => task.id === id)!,
        { input } = libraryInput(task);
      const steps = coordinateSteps(input, input.slots.plane);
      const m = steps.find((step) => step.title === 'Точка M')!;
      expect(m).toBeDefined();
      if (id.includes('sphere')) expect(m.lines.join('')).toContain('r\\sin\\varphi');
      else expect(steps.find((step) => step.id === 'round-offset-M')!.lines.join('')).toContain('r_{M}=(1-t)r');
    }
  });

  it('derives radii specified by a distance or a face circle from their defining vertices', () => {
    const built = sceneFromTemplate('cube', { a: '3' });
    if (!built.ok) throw Error(built.error);
    for (const radius of [
      { kind: 'to-point' as const, from: 'A', to: 'C' },
      { kind: 'face-circumcircle' as const, refs: ['A', 'B', 'C', 'D'] },
      { kind: 'face-incircle' as const, refs: ['A', 'B', 'C', 'D'] },
    ]) {
      const scene: Scene = { ...built.scene, bodies: [{ id: 'round', kind: 'sphere', center: 'A', radius }] };
      const { steps } = derived(scene, { kind: 'sphere-angle', bodyId: 'round', latitude: '30', longitude: '45' });
      const evidence = steps.find((step) => step.id === 'round-radius-round')!;
      expect(evidence.lines.join('')).toContain('r^2=');
      expect(evidence.lines.join('')).not.toContain('P_i');
      expect(steps.findIndex((step) => step.id === 'coordinate-frame')).toBeLessThan(steps.indexOf(evidence));
    }
  });
});
