import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../i18n/locale';
import { parseExact } from '../math/parse';
import { polyhedronId, withPolyhedron } from '../model/polyhedra';
import { templateScene } from '../test/scenes';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { solve } from './solvers';
import type { SlotValue } from './types';
import { solveSolid } from './solids/solve';
import { solvePartVolume, partGoalPolicy } from './parts/solve';
import { preparePartSource } from './parts/prepare';
import { partSourceAuthority } from './parts/authority';
import { PART_RULES } from './parts/registry';
import { pyramidPartVertices } from './rules/pyramidParts';
import { replay } from './claim/replay';
import type { Square } from './claim/types';
import { solvePreparedPerpendicular } from './perpendicular/solve';
import { PERPENDICULAR_RULES } from './perpendicular/registry';
import { preparePerpendicular } from './perpendicular/prepare';

function sceneFor(mode: 'height' | 'apothem' | 'lateral-edge') {
  const scene = templateScene('pyramid', { n: '4', a: '6', heightMode: mode, h: '4', apothem: '5', lateralEdge: 'sqrt(34)' });
  if (mode !== 'height') scene.template!.params.h = '999';
  return scene;
}
afterEach(() => setAppLocale('ru'));
describe('original inverse pyramid dimensions compose across theorem families', () => {
  it('derives whole and selected volumes from the original inverse source with independently replayed partition provenance', () => {
    for (const mode of ['height', 'apothem', 'lateral-edge'] as const) {
      let scene = sceneFor(mode);
      const whole = solveSolid('solid-volume', {
        ...assembleSolveInput({ scene, taskKind: 'solid-volume', slots: {} }),
        method: 'synthetic',
      });
      expect(whole.status, mode + ': ' + ('error' in whole ? whole.error : '')).toBe('proved');
      if (whole.status === 'proved') expect('squared' in whole.value && whole.value.squared).toEqual(parseExact('2304'));
      const base: Square = ['A', 'B', 'C', 'D'],
        cut: Square = ['E', 'F', 'G', 'H'];
      cut.forEach((id, at) => scene.points.push({ id, name: id, role: 'aux', def: { kind: 'on-line', a: 'S', b: base[at], t: '1/2' } }));
      const vertices = pyramidPartVertices('S', base, cut);
      for (const refs of Object.values(vertices)) scene = withPolyhedron(scene, refs);
      const input = { scene, slots: {}, method: 'synthetic' as const, targetSlots: { body: polyhedronId(vertices.remainder) } };
      const outcome = solvePartVolume('solid-volume', input);
      expect(outcome.status, mode + ': ' + ('error' in outcome ? outcome.error : 'reason' in outcome ? outcome.reason : '')).toBe('proved');
      if (outcome.status !== 'proved') continue;
      expect(outcome.solution.answerTex).toContain('42');
      expect(outcome.solution.steps.length).toBeLessThanOrEqual(9);
      const directVolume = outcome.proof.applications.find((app) => app.rule === 'solid.pyramid-stated-height-volume');
      expect(!!directVolume).toBe(mode === 'height');
      if (directVolume) expect(directVolume.binding).toMatchObject({ base, apex: 'S' });
      if (mode !== 'height')
        expect(
          // Two opposite lateral edges make an isosceles triangle whose median to the diagonal is the height.
          outcome.proof.applications.some(
            (app) => app.rule === (mode === 'apothem' ? 'pyramid.apothem-height' : 'metric.isosceles-altitude'),
          ),
        ).toBe(true);
      const prep = preparePartSource('solid-volume', input);
      if (prep.status !== 'ready') throw Error(prep.status);
      const fresh = replay(outcome.snapshot, outcome.candidate, outcome.store, PART_RULES, undefined, partSourceAuthority(prep.question), {
        context: outcome.proof.context,
        goalPolicy: partGoalPolicy(outcome.snapshot, prep.question),
      });
      expect(fresh.ok, fresh.ok ? '' : fresh.error).toBe(true);
    }
  });
  it('proves square-pyramid structural perpendiculars without requiring any height metric', () => {
    for (const mode of ['apothem', 'lateral-edge'] as const) {
      const scene = sceneFor(mode);
      const input = assembleSolveInput({
        scene,
        taskKind: 'prove-planes-perpendicular',
        slots: { plane1: ['S', 'A', 'C'], plane2: ['A', 'B', 'C'] },
      });
      const prepared = preparePerpendicular('prove-planes-perpendicular', { ...input, method: 'synthetic' });
      expect(prepared.status).toBe('ready');
      if (prepared.status !== 'ready') continue;
      const outcome = solvePreparedPerpendicular(prepared, { rules: PERPENDICULAR_RULES });
      expect(outcome.status, 'error' in outcome ? outcome.error : '').toBe('proved');
      if (outcome.status === 'proved') expect(outcome.proof.applications.some((a) => a.rule === 'pyramid.stated-height')).toBe(false);
    }
  });
  it('keeps public neighbouring angle and point-line answers tied to a checked original-source proof', () => {
    for (const mode of ['apothem', 'lateral-edge'] as const) {
      const scene = sceneFor(mode);
      for (const kind of ['angle-line-plane', 'distance-point-line'] as const) {
        const slots: Record<string, SlotValue> =
          kind === 'angle-line-plane' ? { line: ['S', 'A'], plane: ['A', 'B', 'C'] } : { point: ['S'], line: ['A', 'B'] };
        const outcome = solve(kind, { ...assembleSolveInput({ scene, taskKind: kind, slots }), method: 'synthetic' });
        if (!outcome.ok) {
          expect(outcome.error.length).toBeGreaterThan(0);
          continue;
        }
        expect(outcome.diagnostics?.kind).toBe('semantic-proof');
        if (outcome.diagnostics?.kind === 'semantic-proof') {
          const proof = outcome.diagnostics.proof;
          expect(proof.applications.some((a) => a.rule === 'pyramid.stated-height')).toBe(false);
          expect(
            proof.applications.some(
              (a) =>
                a.rule === 'pyramid.stated-apothem' ||
                a.rule === 'pyramid.apothem-height' ||
                (a.rule === 'source.admit' && a.outputs.some((c) => c.kind === 'length-sq' && c.segment.includes('S'))),
            ),
          ).toBe(true);
        }
      }
    }
  });
});
