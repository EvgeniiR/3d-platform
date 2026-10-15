import { describe, expect, it } from 'vitest';
import { SYMBOL_SCALE, type MeasureScale } from '../math/dimension';
import { resolveBodies } from '../model/bodies';
import { resolveScene } from '../model/resolveScene';
import { sceneFromTemplate } from '../model/sceneTemplate';
import type { Scene } from '../model/types';
import { solve } from './solvers';
import { templateScene } from '../test/scenes';

function template(kind: 'cylinder' | 'cone' | 'sphere'): Scene {
  return templateScene(kind, { r: '2', h: '5' });
}
function measure(scene: Scene, kind: 'solid-volume' | 'solid-surface-area' = 'solid-volume', scale?: MeasureScale) {
  const resolved = resolveScene(scene);
  expect(resolved.errors).toEqual([]);
  const bodies = resolveBodies(scene, resolved).flatMap((body) =>
    body.geometry ? [{ id: body.id, label: body.kind, geometry: body.geometry }] : [],
  );
  const result = solve(kind, { scene, slots: { body: [] }, targets: { [kind]: scene.bodies[0].id }, bodies, scale });
  expect(result.ok, result.ok ? '' : result.error).toBe(true);
  if (!result.ok) throw new Error(result.error);
  return result.solution;
}

describe('round dimensions from authored coordinate givens', () => {
  it.each(['cylinder', 'cone'] as const)('derives a translated and reoriented %s height without calling it given', (kind) => {
    for (const d of [
      [3, 4, 0],
      [3, 0, 4],
      [4, 3, 0],
      [4, 0, 3],
      [0, 3, 4],
      [0, 4, 3],
    ]) {
      for (const sign of [-1, 1])
        for (const shift of [0, 7]) {
          const source = template(kind),
            body = source.bodies[0];
          if (body.kind === 'sphere') throw new Error('Expected an axis');
          const far = body.kind === 'cylinder' ? body.top : body.apex;
          const scene: Scene = {
            ...source,
            points: source.points.map((point) =>
              point.id === body.base
                ? { ...point, def: { kind: 'coords', x: String(shift), y: String(-shift), z: '2' } }
                : point.id === far
                  ? {
                      ...point,
                      name: 'T',
                      def: { kind: 'coords', x: String(shift + sign * d[0]), y: String(-shift + d[1]), z: String(2 + d[2]) },
                    }
                  : point,
            ),
          };
          const result = measure(scene);
          expect(result.answerTex).toMatch(kind === 'cylinder' ? /^V = 20\\pi / : /^V = \\dfrac\{20\}\{3\}\\pi /);
          const coordinates = result.steps.find((step) => step.id === 'solid-coordinate-givens');
          const height = result.steps.find((step) => step.id === 'solid-h-coordinate-distance');
          expect(coordinates?.lines).toHaveLength(2);
          expect(height?.lines[0]).toBe('h=OT');
          expect(height?.lines[1]).toMatch(/^h\^2=.*\^2\+.*\^2\+.*\^2$/);
          expect(height?.lines[2]).toBe('h^2=25,\\qquad h=5');
          expect(result.steps.map((step) => step.note).join(' ')).not.toContain('Высота задана');
          expect(result.steps.flatMap((step) => step.lines).join(' ')).not.toMatch(/l\^2|O_\{?1/);
          expect(result.warnings).toEqual([]);
        }
    }
  });

  it.each(['cylinder', 'cone', 'sphere'] as const)('derives the %s radius from two authored endpoints', (kind) => {
    const source = template(kind);
    const scene: Scene = {
      ...source,
      points: [
        ...source.points,
        { id: 'P', name: 'P', role: 'aux', def: { kind: 'coords', x: '-2', y: '7', z: '1' } },
        { id: 'Q', name: 'Q', role: 'aux', def: { kind: 'coords', x: '1', y: '3', z: '1' } },
      ],
      bodies: source.bodies.map((body) => ({ ...body, radius: { kind: 'to-point', from: 'P', to: 'Q' } })),
    };
    const result = measure(scene, 'solid-surface-area');
    const radius = result.steps.find((step) => step.id === 'solid-r-coordinate-distance');
    expect(radius?.lines[0]).toBe('r=PQ');
    expect(radius?.lines[2]).toBe('r^2=25,\\qquad r=5');
    expect(result.steps.find((step) => step.id === 'solid-coordinate-givens')?.lines).toHaveLength(2);
    expect(result.steps.map((step) => step.note).join(' ')).not.toContain('Радиус задан в условии');
    if (kind === 'cylinder') expect(result.answerTex).toMatch(/^S = 100\\pi /);
    if (kind === 'sphere') expect(result.answerTex).toMatch(/^S = 100\\pi /);
    expect(result.warnings).toEqual([]);
  });

  /*
   * A dimension the statement fixes is substituted into the formula and never restated in a step
   * of its own; only a quantity the formula needs and nobody gave is derived. The sweep covers
   * every size, both formulas and all three bodies.
   */
  it.each(['cylinder', 'cone', 'sphere'] as const)('does not restate given %s dimensions across sizes and formulas', (kind) => {
    for (const r of ['1', '2', '3/2'])
      for (const h of ['1', '5', '7/2']) {
        const built = sceneFromTemplate(kind, { r, h });
        if (!built.ok) throw new Error(built.error);
        for (const task of ['solid-volume', 'solid-surface-area'] as const) {
          const result = measure(built.scene, task);
          const dimensions = result.steps.find((step) => step.id === `solid-dimensions-${kind}`);
          const derivesSlant = kind === 'cone' && task === 'solid-surface-area';
          if (derivesSlant) {
            // The slant is the one quantity nobody gave; the title says so and the lines compute it.
            expect(dimensions!.title).toBe('Образующая конуса');
            expect(dimensions!.lines).toHaveLength(1);
            expect(dimensions!.lines[0]).toMatch(/^l\^2=r\^2\+h\^2=/);
          } else expect(dimensions).toBeUndefined();
          for (const step of result.steps) {
            for (const line of step.lines) expect(line).not.toMatch(/^[rh]=[^^]+$/);
            expect(step.title).not.toBe('Размеры тела');
          }
          expect(result.steps.some((step) => step.id.includes('coordinate-distance'))).toBe(false);
          if (task === 'solid-surface-area') {
            const surface = result.steps.find((step) => step.id === `solid-surface-${kind}`)!;
            if (kind === 'sphere') {
              expect(surface.title).toBe('Площадь сферы');
              expect(surface.note).not.toMatch(/основан|боков/);
              expect(surface.lines[0]).toBe('S=4\\pi r^2');
            } else expect(surface.note).toContain('основани');
          }
        }
      }
  });

  it('measures the surface of a cone given by its slant height without deriving a height', () => {
    for (const [r, l] of [
      ['3', '5'],
      ['1', '2'],
      ['3/2', '5/2'],
      ['2', '7'],
      ['5', '13'],
    ])
      for (const radiusMode of ['radius', 'diameter']) {
        const built = sceneFromTemplate(
          'cone',
          radiusMode === 'radius'
            ? { r, heightMode: 'slant', slantHeight: l }
            : { radiusMode, diameter: `2*(${r})`, heightMode: 'slant', slantHeight: l },
        );
        if (!built.ok) throw new Error(built.error);
        const surface = measure(built.scene, 'solid-surface-area');
        expect(
          surface.steps.map((step) => step.id),
          `${r}/${l}/${radiusMode}`,
        ).toEqual(radiusMode === 'radius' ? ['solid-surface-cone'] : ['solid-r-diameter', 'solid-surface-cone']);
        expect(surface.steps.flatMap((step) => step.lines).join(' ')).not.toMatch(/h\^2|\bh=/);
        // The volume does need the height, and derives it from the slant.
        expect(measure(built.scene, 'solid-volume').steps.some((step) => step.id === 'solid-h-template')).toBe(true);
      }
  });

  it('keeps original radius and verified height concise and applies ordinary units and one scale', () => {
    const scene = template('cylinder');
    const native = measure(scene);
    expect(native.steps.map((step) => step.id)).toEqual(['solid-volume-cylinder']);
    expect(native.steps[0].lines[1]).toContain('4');
    expect(native.steps[0].note).toContain('Объём цилиндра');
    const moved: Scene = {
      ...scene,
      points: scene.points.map((point) => (point.id === 'O1' ? { ...point, def: { kind: 'coords', x: '3', y: '0', z: '4' } } : point)),
    };
    expect(measure(moved, 'solid-volume', SYMBOL_SCALE).answerTex).toContain('a^{3}');
    const centimetres = measure(moved, 'solid-surface-area', { kind: 'unit', unit: 'cm' });
    expect(centimetres.answerTex).toContain('28\\pi');
    expect(centimetres.answerTex).toContain('см');
  });

  it('does not promote a dependent axis to authored coordinates or silently claim a full derivation', () => {
    const source = template('cylinder');
    const scene: Scene = {
      ...source,
      points: [
        ...source.points.filter((point) => point.id !== 'O1'),
        { id: 'T', name: 'T', role: 'aux', def: { kind: 'coords', x: '6', y: '0', z: '8' } },
        { id: 'O1', name: 'O1', role: 'aux', def: { kind: 'midpoint', a: 'O', b: 'T' } },
      ],
    };
    const result = measure(scene);
    expect(result.answerTex).toMatch(/^V = 20\\pi /);
    expect(result.steps.some((step) => step.id === 'solid-coordinate-givens')).toBe(false);
    expect(result.steps.map((step) => step.note).join(' ')).not.toContain('Высота задана');
    expect(result.warnings.join(' ')).toContain('из зависимого построения здесь не расписано');
  });
});

function section(scene: Scene, axial = false, scale?: MeasureScale, level = '0') {
  const coordinates = axial
    ? [
        ['0', '0', '0'],
        ['1', '0', '0'],
        ['0', '0', '1'],
      ]
    : [
        ['0', '0', level],
        ['1', '0', level],
        ['0', '1', level],
      ];
  const withPlane: Scene = {
    ...scene,
    points: [
      ...scene.points,
      ...coordinates.map(([x, y, z], index) => ({
        id: `cut-${index}`,
        name: `K${index}`,
        role: 'aux' as const,
        def: { kind: 'coords' as const, x, y, z },
      })),
    ],
  };
  const resolved = resolveScene(withPlane);
  expect(resolved.errors).toEqual([]);
  const points = withPlane.points.flatMap((point) => {
    const value = resolved.points.find((candidate) => candidate.id === point.id);
    return value?.position ? [{ id: point.id, name: point.name, position: value.position }] : [];
  });
  const result = solve('section', {
    scene: withPlane,
    allPoints: points,
    slots: { plane: coordinates.map((_, index) => points.find((point) => point.id === `cut-${index}`)!) },
    targets: { section: scene.bodies[0].id },
    scale,
    bodies: resolveBodies(withPlane, resolved).flatMap((body) =>
      body.geometry ? [{ id: body.id, label: body.kind, geometry: body.geometry }] : [],
    ),
  });
  expect(result.ok, result.ok ? '' : result.error).toBe(true);
  if (!result.ok) throw new Error(result.error);
  return result.solution;
}

describe('dimension provenance across existing round section consumers', () => {
  it.each([
    ['cylinder', false],
    ['cylinder', true],
    ['cone', false],
    ['cone', true],
    ['sphere', false],
  ] as const)('carries radius evidence and limitations into %s axial=%s', (kind, axial) => {
    for (const delta of [
      [0, 6, 8],
      [6, 8, 0],
      [8, 0, 6],
    ])
      for (const shift of [0, 3]) {
        for (const dependent of [false, true]) {
          const source = template(kind);
          const scene: Scene = {
            ...source,
            points: [
              ...source.points,
              { id: 'I', name: 'I', role: 'aux', def: { kind: 'coords', x: String(shift), y: '0', z: '0' } },
              {
                id: 'J',
                name: 'J',
                role: 'aux',
                def: { kind: 'coords', x: String(shift + delta[0]), y: String(delta[1]), z: String(delta[2]) },
              },
              { id: 'T', name: 'T', role: 'aux', def: { kind: 'midpoint', a: 'I', b: 'J' } },
            ],
            bodies: source.bodies.map((body) => ({ ...body, radius: { kind: 'to-point', from: 'I', to: dependent ? 'T' : 'J' } })),
          };
          const proof = section(scene, axial);
          if (dependent) {
            expect(proof.steps.some((step) => step.id === 'solid-r-coordinate-distance')).toBe(false);
            expect(proof.warnings.join(' ')).toContain('Вычисление радиуса из зависимого построения здесь не расписано');
            expect(proof.steps.find((step) => step.id === 'solid-coordinate-givens')?.lines.join(' ') ?? '').not.toContain('T\\left');
          } else {
            const radiusIndex = proof.steps.findIndex((step) => step.id === 'solid-r-coordinate-distance');
            const sectionIndex = proof.steps.findIndex((step) => step.id === (axial ? 'body-section-polygon' : 'body-section-circle'));
            expect(radiusIndex).toBeGreaterThanOrEqual(0);
            expect(radiusIndex).toBeLessThan(sectionIndex);
            expect(proof.steps[radiusIndex].lines[0]).toBe('r=IJ');
            expect(proof.steps[radiusIndex].lines[2]).toBe('r^2=100,\\qquad r=10');
            expect(proof.warnings.join(' ')).not.toContain('здесь не расписано');
          }
          const expected = axial
            ? kind === 'cylinder'
              ? dependent
                ? '50'
                : '100'
              : dependent
                ? '25'
                : '50'
            : dependent
              ? '25\\pi'
              : '100\\pi';
          expect(proof.answerTex).toContain(`S = ${expected}`);
        }
      }
  });

  it.each(['cylinder', 'cone'] as const)('uses height evidence only when the %s section consumes height', (kind) => {
    for (const dependent of [false, true]) {
      const source = template(kind),
        body = source.bodies[0];
      if (body.kind === 'sphere') throw new Error('Expected axis');
      const far = body.kind === 'cylinder' ? body.top : body.apex;
      const scene: Scene = {
        ...source,
        points: [
          ...source.points.map((point) =>
            point.id === far
              ? {
                  ...point,
                  name: 'Z',
                  def: dependent
                    ? { kind: 'midpoint' as const, a: body.base, b: 'U' }
                    : { kind: 'coords' as const, x: '0', y: '0', z: '6' },
                }
              : point,
          ),
          { id: 'U', name: 'U', role: 'aux', def: { kind: 'coords', x: '0', y: '0', z: '12' } },
        ],
      };
      const axial = section(scene, true);
      expect(axial.answerTex).toContain(kind === 'cylinder' ? 'S = 24' : 'S = 12');
      if (dependent) expect(axial.warnings.join(' ')).toContain('Вычисление высоты из зависимого построения здесь не расписано');
      else expect(axial.steps.find((step) => step.id === 'solid-h-coordinate-distance')?.lines[2]).toBe('h^2=36,\\qquad h=6');
      if (kind === 'cylinder') {
        const transverse = section(scene);
        expect(transverse.answerTex).toContain('S = 4\\pi');
        expect(transverse.steps.some((step) => step.id === 'solid-h-coordinate-distance')).toBe(false);
        expect(transverse.warnings.join(' ')).not.toContain('Вычисление высоты');
        expect(transverse.steps.some((step) => step.id === 'solid-coordinate-givens')).toBe(false);
      } else {
        const transverse = section(scene, false, undefined, '3');
        expect(transverse.answerTex).toContain('S = \\pi');
        if (dependent) expect(transverse.warnings.join(' ')).toContain('Вычисление высоты из зависимого построения здесь не расписано');
        else expect(transverse.steps.find((step) => step.id === 'solid-h-coordinate-distance')?.lines[2]).toBe('h^2=36,\\qquad h=6');
        expect(section(scene).warnings.join(' ')).not.toContain('Вычисление высоты');
      }
    }
  });

  it('retains the exact area scale in section dimension derivations', () => {
    const source = template('cylinder');
    expect(section(source, false, SYMBOL_SCALE).answerTex).toContain('a^{2}');
    expect(section(source, true, { kind: 'unit', unit: 'cm' }).answerTex).toContain('см');
  });
});

describe('printed round substitutions preserve exact-expression grouping', () => {
  it.each(['cylinder', 'cone'] as const)('groups additive radius and height factors in %s axial areas', (kind) => {
    for (const [r, h, grouped] of [
      ['1+sqrt(2)', '3', '1+\\sqrt{2}'],
      ['3', '1+sqrt(2)', '1+\\sqrt{2}'],
      ['sqrt(2)+sqrt(3)', '2', '\\sqrt{2}+\\sqrt{3}'],
    ]) {
      const built = sceneFromTemplate(kind, { r, h });
      if (!built.ok) throw new Error(built.error);
      for (const scale of [undefined, SYMBOL_SCALE, { kind: 'unit' as const, unit: 'cm' as const }]) {
        const result = section(built.scene, true, scale);
        const printed = result.steps.find((step) => step.id === 'body-section-area')!.lines[1];
        expect(printed).toContain(`\\left(${grouped}\\right)`);
        expect(printed).not.toContain(kind === 'cylinder' ? 'S=2\\cdot 1+\\sqrt{2}' : 'S=1+\\sqrt{2}');
      }
    }
  });

  it('multiplies the entire cone base radius square by the similarity coefficient square', () => {
    const built = sceneFromTemplate('cone', { r: '1+sqrt(2)', h: '6' });
    if (!built.ok) throw new Error(built.error);
    const result = section(built.scene, false, undefined, '2');
    const printed = result.steps.find((step) => step.id === 'body-section-circle')!.lines;
    expect(printed).toContain('R^2=\\left(3+2\\sqrt{2}\\right)\\cdot \\left(\\dfrac{2}{3}\\right)^2=\\dfrac{12+8\\sqrt{2}}{9}');
    expect(result.answerTex).toContain('\\dfrac{12+8\\sqrt{2}}{9}');
    expect(result.answerTex).toContain('\\pi');
  });
});
