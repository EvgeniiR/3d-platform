/** Points a proof builds are drawn where the printed step draws them, once the step that builds them is performed. */
import { describe, expect, it } from 'vitest';
import { vEq, type V3 } from '../math/vec3';
import { toSolvePoints } from '../model/figure';
import { LIBRARY } from '../tasks/library';
import { libraryInput } from '../tasks/libraryCorpus.testSupport';
import { expectOk, libraryRequest, openSession } from '../solve/exploration/schoolProofExploration.testSupport';
import { explorationCues, explorationStepCues } from '../ui/exploration/presentation';

describe('auxiliary points on the scene', () => {
  it('draws a constructed point, named, only after the step that builds it, and keeps it for the rest of the path', () => {
    const request = libraryRequest('cube-section-hexagon');
    const scene = toSolvePoints(libraryInput(LIBRARY.find((task) => task.id === 'cube-section-hexagon')!).geometry);
    const { session, view } = openSession(request);
    let current = view;
    let built: { id: string; name: string; position: V3 } | undefined;
    for (let turn = 0; turn < 120 && !built; turn++) {
      const choice = current.choices[0];
      const constructing = choice.kind === 'perform' && choice.presentation?.operation === 'construct';
      const before = current;
      current = expectOk(session.choose(current.state, choice.ref));
      const drawing = current.history.at(-1)?.kind === 'perform' && constructing ? current.history.at(-1) : undefined;
      if (drawing?.kind === 'perform') built = drawing.explanation.drawing?.points[0];
      else {
        // Before the step is performed no point of it is on the board.
        const names = explorationCues(before, scene).flatMap((cue) => (cue.kind === 'point' ? [cue.label] : []));
        expect(names.every((name) => name === undefined || scene.some((point) => point.name === name))).toBe(true);
      }
    }
    expect(scene.length).toBeGreaterThan(4);
    expect(built).toBeDefined();
    expect(scene.some((point) => point.id === built!.id)).toBe(false);
    const cues = explorationCues(current, scene);
    expect(cues.some((cue) => cue.kind === 'point' && cue.label === built!.name && vEq(cue.at, built!.position))).toBe(true);
    // The step just written draws it too, so the camera can fit it.
    expect(explorationStepCues(current, scene).some((cue) => cue.kind === 'point' && vEq(cue.at, built!.position))).toBe(true);
    // Later steps still see it.
    const later = expectOk(session.view(current.state));
    expect(explorationCues(later, scene).some((cue) => cue.kind === 'point' && cue.label === built!.name)).toBe(true);
  }, 120_000);
});
