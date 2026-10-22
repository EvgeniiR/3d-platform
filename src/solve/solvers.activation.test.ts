import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SYMBOL_SCALE } from '../math/dimension';
import { v3int } from '../math/vec3';
import { radToPlain } from '../math/format';
import { addPoint } from '../model/sceneObjects';
import { LIBRARY } from '../tasks/library';
import { libraryInput } from '../tasks/libraryCorpus.testSupport';
import * as lettering from './cueLabels';
import * as views from './stepViews';
import * as questions from './question';
import * as dimensions from './dimensions';
import * as preparation from './pointPlane/solve';
import * as coordinate from './coordinate';
import { solvePointPlane } from './pointPlane/solve';
import { POINT_PLANE_RULES } from './rules/pointPlaneRegistry';
import { retainedEvidence } from './claim/presentationFinalize';
import { solve } from './solvers';
import type { Solution, SolveInput } from './types';

const activation = vi.hoisted(() => ({ enabled: false, production: false }));
vi.mock('./rules/pointPlaneRegistry', async (original) => {
  const actual = await original<typeof import('./rules/pointPlaneRegistry')>();
  activation.production = actual.POINT_PLANE_ACTIVATION_ENABLED;
  activation.enabled = activation.production;
  return {
    ...actual,
    get POINT_PLANE_ACTIVATION_ENABLED() {
      return activation.enabled;
    },
  };
});

function fixture(): SolveInput {
  const task = LIBRARY.find((entry) => entry.id === 'school-pyramid4-far-vertex-face-distance')!;
  return { ...libraryInput(task).input, slots: { ...libraryInput(task).input.slots }, method: 'synthetic' };
}

beforeEach(() => {
  activation.enabled = true;
});
afterEach(() => {
  activation.enabled = activation.production;
  vi.restoreAllMocks();
});

describe('semantic proof finishing', () => {
  it('preserves checked provenance, definitions and coincident semantic names while finishing exactly once', () => {
    const input = fixture();
    const result = solvePointPlane({ ...input, scale: null }, { rules: POINT_PLANE_RULES });
    expect(result.status).toBe('proved');
    if (result.status !== 'proved') throw new Error('The independently replayed fixture failed');
    const diagnostics = retainedEvidence(result.checkedProof, result.rendered, result.snapshot, result.derivation);
    const solution = result.solution;
    vi.spyOn(preparation, 'solvePreparedPointPlane').mockReturnValue(result);
    const letter = vi.spyOn(lettering, 'letterBuiltPoints');
    const view = vi.spyOn(views, 'withStepViews');
    const question = vi.spyOn(questions, 'solutionQuestion');
    const scale = vi.spyOn(dimensions, 'applyMeasureScale');
    const authoredNames = solution.steps.flatMap((step) => step.cues.filter((cue) => cue.kind === 'point'));
    const coincident = solution.steps.flatMap((step) => step.cues).find((cue) => cue.kind === 'point');
    expect(coincident?.kind).toBe('point');
    const allPoints = [...(input.allPoints ?? [])];
    let scene = input.scene!;
    if (coincident?.kind === 'point') {
      const authored = addPoint(scene, {
        name: 'Q',
        role: 'aux',
        def: { kind: 'coords', x: radToPlain(coincident.at.x), y: radToPlain(coincident.at.y), z: radToPlain(coincident.at.z) },
      });
      scene = authored.scene;
      allPoints.push({ id: authored.id, name: 'Q', position: coincident.at });
    }
    const outcome = solve('distance-point-plane', { ...input, scene, allPoints, scale: SYMBOL_SCALE });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) throw new Error(outcome.error);
    expect(outcome.diagnostics).toEqual(diagnostics);
    expect(outcome).not.toHaveProperty('finish');
    expect(letter).not.toHaveBeenCalled();
    expect(view).toHaveBeenCalledTimes(1);
    expect(question).toHaveBeenCalledTimes(1);
    expect(scale).toHaveBeenCalledTimes(1);
    expect(view.mock.calls[0][3].steps.every((step) => !step.view)).toBe(true);
    expect(scale.mock.calls[0][0].answerTex).toBe(solution.answerTex);
    expect(outcome.solution.steps.filter((step) => step.id === 'scale-normalization')).toHaveLength(1);
    expect(outcome.solution.steps.filter((step) => step.id === 'scale-restore')).toHaveLength(1);
    const semanticSteps = outcome.solution.steps.filter((step) => diagnostics.blocks[step.id]);
    expect(semanticSteps.map((step) => ({ id: step.id, defines: step.defines, dependsOn: step.dependsOn }))).toEqual(
      solution.steps.map((step) => ({ id: step.id, defines: step.defines, dependsOn: step.dependsOn })),
    );
    expect(semanticSteps.flatMap((step) => step.cues.filter((cue) => cue.kind === 'point'))).toEqual(authoredNames);
    const checked = new Map(diagnostics.proof.applications.map((application) => [application.id, application]));
    expect(
      Object.values(diagnostics.blocks)
        .flat()
        .every((id) => checked.has(id)),
    ).toBe(true);
    expect(diagnostics.proof.cost).toBeGreaterThan(0);

    // Diagnostic data alone never grants the legacy path semantic certification.
    vi.spyOn(coordinate, 'solveCoordinate').mockReturnValue({ ok: true, solution, diagnostics });
    const unmarked = solve('distance-point-plane', { ...input, method: 'coordinate', slots: { ...input.slots } });
    expect(unmarked.ok).toBe(true);
    expect(unmarked).not.toHaveProperty('diagnostics');
    expect(letter).toHaveBeenCalledTimes(1);
  });

  it('does not infer semantic finishing from a step ID', () => {
    const input = fixture();
    const position = v3int(1, 2, 3);
    const solution: Solution = {
      question: 'Fixture',
      answerTex: 'd = 1',
      warnings: [],
      cues: [],
      steps: [
        {
          id: 'semantic-proof',
          title: 'Construction',
          lines: ['H'],
          note: 'Fixture',
          defines: 'H',
          cues: [{ kind: 'point', at: position, label: 'H', color: 'aux' }],
        },
        {
          id: 'reading',
          title: 'Distance',
          lines: ['d=1'],
          note: 'Fixture',
          cues: [{ kind: 'segment', from: position, to: v3int(0, 0, 0), color: 'result' }],
        },
      ],
    };
    vi.spyOn(coordinate, 'solveCoordinate').mockReturnValue({ ok: true, solution });
    const letter = vi.spyOn(lettering, 'letterBuiltPoints');
    const outcome = solve('distance-point-plane', { ...input, method: 'coordinate' });
    expect(outcome.ok).toBe(true);
    expect(letter).toHaveBeenCalledTimes(1);
    expect(outcome).not.toHaveProperty('diagnostics');
  });
});
