import { describe, expect, it } from 'vitest';
import { slotsToPoints } from '../../model/figure';
import { addPoint } from '../../model/sceneObjects';
import { sceneFromTemplate } from '../../model/sceneTemplate';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { solve } from '../solvers';

/** M on SA at a share of the height: the textbook parallel to the height, not the affine scale. */
function perpendicularFrom(from: string, to: string, def: { m: string; n: string } | { t: string }, corners = '3') {
  const built = sceneFromTemplate('pyramid', { n: corners, a: '6', h: '4', origin: 'center' });
  if (!built.ok) throw new Error(built.error);
  const find = (name: string) => built.scene.points.find((point) => point.name === name)!.id;
  const scene = addPoint(built.scene, {
    name: 'M',
    role: 'aux',
    def: 'm' in def ? { kind: 'ratio', a: find(from), b: find(to), ...def } : { kind: 'on-line', a: find(from), b: find(to), ...def },
  }).scene;
  const data = assembleSolveInput({ scene, slots: {} });
  const slots = slotsToPoints({ point: ['M'], plane: ['A', 'B', 'C'] }, data.allPoints ?? []).slots;
  const result = solve('distance-point-plane', { ...data, scene, slots, method: 'synthetic' });
  if (!result.ok) throw new Error(result.error);
  return result.solution;
}

describe('the textbook perpendicular of a point of a lateral edge', () => {
  it('prints the parallel, the perpendicular and the similar triangles as one step, then reads the distance', () => {
    const solution = perpendicularFrom('S', 'A', { m: '1', n: '2' });
    const titles = solution.steps.map((step) => step.title);
    expect(titles.slice(-2)).toEqual(['Перпендикуляр из M', 'Расстояние до плоскости']);
    const step = solution.steps.at(-2)!;
    expect(step.lines).toEqual([
      'MH\\parallel SO,\\qquad MH\\perp (ABC)',
      'MH=\\dfrac{AM}{AS}\\cdot SO=\\dfrac{2}{3}\\cdot 4=\\dfrac{8}{3}',
    ]);
    expect(step.note).toContain('по общему углу при A');
    expect(solution.steps.at(-1)!.lines).toEqual(['d=MH=\\dfrac{8}{3}']);
    expect(solution.answerTex).toBe('d = \\dfrac{8}{3} \\approx 2,6667');
    expect(solution.steps.map((s) => s.note).join(' ')).not.toContain('косинус');
  });

  it('names the vertical angles when the point lies beyond the plane end of the edge', () => {
    const solution = perpendicularFrom('S', 'A', { t: '3/2' });
    const step = solution.steps.find((s) => s.title === 'Перпендикуляр из M')!;
    expect(step.note).toContain('по вертикальным углам при A');
    expect(step.lines[1]).toContain('\\dfrac{1}{2}\\cdot 4');
  });

  it('prints the same step for a square pyramid, whose target a native strategy plan owns', () => {
    const solution = perpendicularFrom('S', 'A', { m: '1', n: '2' }, '4');
    const titles = solution.steps.map((step) => step.title);
    expect(titles.slice(-2)).toEqual(['Перпендикуляр из M', 'Расстояние до плоскости']);
    expect(solution.steps.at(-2)!.lines[1]).toContain('\\dfrac{2}{3}\\cdot 4=\\dfrac{8}{3}');
  });
});
