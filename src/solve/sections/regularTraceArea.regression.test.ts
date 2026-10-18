/** The compact regular-fan candidate proves its complete contour, centre and decomposition. */
import { describe, expect, it } from 'vitest';
import { radDiv, radEq, radFromInt, radMul, radSquare } from '../../math/rad';
import { LIBRARY, loadLibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { replay } from '../claim/replay';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { sectionGoalPolicy } from './goalPolicy';
import { prepareSection } from './prepare';
import { regularMidpointSectionAreaPlanner } from './regularSectionAreaStrategies';
import { SECTION_RULES } from './registry';
import { solvePreparedSection } from './solve';
import { sectionTraceCertificate } from './traceCertificate';
import { structuralMidpointTeachingModel } from './structuralMidpointTeaching';
describe('regular midpoint trace area', () => {
  it.each(['4', '7'])('derives the regular hexagon area and actual central fan for cube edge %s', (edge) => {
    const original = LIBRARY.find((t) => t.id === 'cube-section-hexagon')!;
    const loaded = loadLibraryTask({ ...original, template: { ...original.template, params: { a: edge } } });
    if (!loaded.ok) throw Error(loaded.error);
    if (edge === '7')
      loaded.loaded.scene.points.forEach((p, i) => {
        p.name = `W${i}`;
      });
    const input = {
      ...assembleSolveInput({ scene: loaded.loaded.scene, taskKind: 'section', slots: loaded.loaded.slots }),
      method: 'traces' as const,
    };
    const prepared = prepareSection(input, 'section', [regularMidpointSectionAreaPlanner]);
    expect(prepared.status).toBe('ready');
    if (prepared.status !== 'ready') throw Error(prepared.reason);
    const focused = { ...prepared, plans: prepared.plans.filter((p) => p.recipe.id.endsWith('.regular-fan')) };
    const result = solvePreparedSection(focused, { candidateBudget: 1 });
    expect(result.status).toBe('proved');
    if (result.status !== 'proved' || result.kind !== 'section') throw Error(result.status);
    const expected = radDiv(radMul(radFromInt(27), radSquare(radSquare(radFromInt(Number(edge))))), radFromInt(16))!;
    expect(radEq(result.squaredArea, expected)).toBe(true);
    expect(result.proof.applications.filter((a) => a.rule === 'area.equilateral')).toHaveLength(1);
    expect(result.proof.applications.some((a) => a.rule === 'area.heron')).toBe(false);
    expect(result.proof.applications.filter((a) => a.rule === 'angle.scaled-rays')).toHaveLength(6);
    const centre = result.proof.applications.find((a) => a.binding.kind === 'regular.centre')!;
    expect(centre).toBeDefined();
    expect(result.proof.applications.some((a) => a.rule === 'area.regular-fan')).toBe(true);
    expect(sectionTraceCertificate(result.snapshot, focused.plans[0].recipe, result.proof)?.events).toHaveLength(6);
    expect(
      replay(result.snapshot, result.candidate, result.store, SECTION_RULES, { auxiliaries: 8, goalCorners: 3 }, SECTION_AUTHORITY, {
        context: result.proof.context,
        goalPolicy: sectionGoalPolicy(result.snapshot, result.proof.context),
      }).ok,
    ).toBe(true);
    const model = structuralMidpointTeachingModel(result.snapshot, result.proof);
    expect(model?.stages.some((s) => s.id === 'structural-midpoint-centre')).toBe(true);
    expect(model?.stages.some((s) => s.id === 'structural-midpoint-area')).toBe(true);
    expect(result.visibleSteps).toBeLessThanOrEqual(11);
    const stage = model!.stages.find((s) => s.id === 'structural-midpoint-area')!;
    expect(stage.witnesses?.segments).toHaveLength(6);
    const names = { tex: (id: string) => id } as Parameters<(typeof stage.rows)[number]['emit']>[0];
    const formulas = stage.rows.map((row) => row.emit(names));
    expect(formulas[0]).toContain(String.raw`\dfrac{\sqrt3}{4}\cdot`);
  });
});
