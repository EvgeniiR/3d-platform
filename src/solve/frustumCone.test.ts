/** A frustum of a cone is measured by the school formulas over its exact radii; its section area is refused in words. */
import { describe, expect, it } from 'vitest';
import { resolveBodies } from '../model/bodies';
import { resolveScene } from '../model/resolveScene';
import { addPoint } from '../model/sceneObjects';
import type { PointDef, Scene } from '../model/types';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { templateScene } from '../test/scenes';
import { getMethodOptions } from './methods';
import { solve } from './solvers';

function measure(scene: Scene, kind: 'solid-volume' | 'solid-surface-area') {
  const bodies = resolveBodies(scene, resolveScene(scene)).flatMap((body) =>
    body.geometry ? [{ id: body.id, label: body.kind, geometry: body.geometry }] : [],
  );
  return solve(kind, { scene, slots: { body: [] }, targets: { [kind]: scene.bodies[0].id }, bodies });
}

describe('volume and surface of a frustum of a cone', () => {
  it('gives V = 112π/3 and S = (20 + 12√5)π for the radii 4 and 2 and the height 4', () => {
    const scene = templateScene('frustum-cone', { r: '4', r2: '2', h: '4' });
    const volume = measure(scene, 'solid-volume');
    expect(volume.ok).toBe(true);
    if (volume.ok) expect(volume.solution.answerTex).toMatch(/^V = \\dfrac\{112\}\{3\}\\pi/);
    const surface = measure(scene, 'solid-surface-area');
    expect(surface.ok).toBe(true);
    if (surface.ok) {
      expect(surface.solution.answerTex).toContain('12\\sqrt{5}');
      expect(surface.solution.answerTex).toContain('\\pi');
      expect(surface.solution.steps[0].lines[0]).toBe('r=4,\\quad r_2=2,\\quad h=4');
      // l = 2√5 is a step of its own: it is the one length the formula needs and the statement does not give.
      expect(surface.solution.steps.some((step) => step.lines.some((line) => line.includes('2\\sqrt{5}')))).toBe(true);
    }
  });

  it('agrees with the textbook formulas over a grid of whole sizes', () => {
    for (const r of [3, 5, 8])
      for (const r2 of [1, 2]) {
        for (const h of [2, 3, 6]) {
          const scene = templateScene('frustum-cone', { r: String(r), r2: String(r2), h: String(h) });
          const volume = measure(scene, 'solid-volume');
          expect(volume.ok, `${r} ${r2} ${h}`).toBe(true);
          if (!volume.ok) continue;
          // The factor before π, a whole number or \dfrac{n}{d}: h(r² + rr₂ + r₂²)/3 in lowest terms.
          const numerator = h * (r * r + r * r2 + r2 * r2);
          const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
          const divisor = gcd(numerator, 3);
          const factor = numerator / divisor;
          const denominator = 3 / divisor;
          const expected = denominator === 1 ? `V = ${factor}\\pi` : `V = \\dfrac{${factor}}{${denominator}}\\pi`;
          expect(volume.solution.answerTex.startsWith(expected), `${r} ${r2} ${h}: ${volume.solution.answerTex}`).toBe(true);
        }
      }
  });

  it('answers by body formulas only, and refuses the area of a section in words', () => {
    const base = templateScene('frustum-cone', { r: '4', r2: '2', h: '4' });
    const defs: PointDef[] = [
      { kind: 'rim-angle', bodyId: 'body-1', cap: 'base', angle: '0' },
      { kind: 'rim-angle', bodyId: 'body-1', cap: 'base', angle: '90' },
      { kind: 'rim-angle', bodyId: 'body-1', cap: 'top', angle: '0' },
    ];
    const scene = defs.reduce((current, def, index) => addPoint(current, { name: ['M', 'N', 'K'][index], role: 'aux', def }).scene, base);
    const data = assembleSolveInput({ scene, taskKind: 'section', slots: { plane: ['M', 'N', 'K'], target: ['body-1'] } });
    const result = solve('section', data);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('усечённого конуса');
    // The methods list offers the body-formula route only: no school proof exists for it.
    const options = getMethodOptions('solid-volume', {
      ...data,
      targets: { 'solid-volume': 'body-1' },
      bodies: resolveBodies(scene, resolveScene(scene)).flatMap((body) =>
        body.geometry ? [{ id: body.id, label: body.kind, geometry: body.geometry }] : [],
      ),
    });
    expect(options.filter((option) => option.available).map((option) => option.method)).toEqual(['coordinate']);
  });
});
