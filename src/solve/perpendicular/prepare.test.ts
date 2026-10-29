import { describe, expect, it } from 'vitest';
import { RAD_ZERO } from '../../math/rad';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { PERPENDICULAR_REFERENCES } from '../bench/references.perpendicular';
import { stableKey } from '../claim/identity';
import { preparePerpendicular } from './prepare';
import { readyReference, originalSceneInput } from './reference.testSupport';
import { PERPENDICULAR_FIXTURES } from '../bench/references.phase4-fixtures';

describe('native perpendicular preparation boundary', () => {
  it.each(PERPENDICULAR_REFERENCES)('retains authored source and ordered fields without selecting theorem plans: $task', (reference) => {
    const { input, task } = readyReference(reference.fixture, reference.question);
    expect(Object.isFrozen(task)).toBe(true);
    expect(task.context).toEqual({ chapter: 'perpendicularity', method: 'synthetic', allowBeyondSyllabus: false });
    expect(task.plans).toEqual([]);
    expect(task.source.admission!.scene).toEqual(input.scene);
    expect(task.source.admission!.scene).not.toBe(input.scene);
    expect(Object.values(task.source.points).every((point) => point.origin === 'given')).toBe(true);
    expect(Object.values(task.source.planes).every((record) => 'triple' in record)).toBe(true);
    expect(task.goal.kind).toBe(
      reference.question.kind === 'prove-lines-perpendicular'
        ? 'orthogonal-directions'
        : reference.question.kind === 'prove-line-plane-perpendicular'
          ? 'line-perp-plane'
          : 'planes-perpendicular',
    );
    const before = stableKey(task);
    input.scene!.points[0].name = 'Changed after preparation';
    expect(stableKey(task)).toBe(before);
  });

  it('refuses unsupported native forms, coordinates without a declaration and stale supplied points', () => {
    const reference = PERPENDICULAR_REFERENCES[0];
    const fresh = () => originalSceneInput(PERPENDICULAR_FIXTURES[0], reference.question);
    expect(preparePerpendicular(reference.question.kind, { ...fresh(), method: 'coordinate' })).toMatchObject({
      status: 'outside-framework',
      reason: 'method',
    });
    const noSource = { ...fresh(), scene: undefined };
    expect(preparePerpendicular(reference.question.kind, noSource)).toMatchObject({ status: 'outside-framework', reason: 'source-mode' });
    const coordinateOnly = fresh();
    coordinateOnly.scene!.template = null;
    expect(preparePerpendicular(reference.question.kind, coordinateOnly)).toMatchObject({
      status: 'outside-framework',
      reason: 'source-mode',
    });
    const stale = fresh();
    stale.scene!.template!.params.a = '7';
    expect(preparePerpendicular(reference.question.kind, stale).status).toBe('outside-framework');
    const mismatch = fresh();
    mismatch.slots.l1[1] = { ...mismatch.slots.l1[1], position: { ...mismatch.slots.l1[1].position, x: RAD_ZERO } };
    expect(preparePerpendicular(reference.question.kind, mismatch).status).toBe('invalid-input');
    const staleName = fresh();
    staleName.slots.l1[1] = { ...staleName.slots.l1[1], name: 'Stale label' };
    expect(preparePerpendicular(reference.question.kind, staleName)).toMatchObject({ status: 'invalid-input', reason: 'point-mismatch' });
    const degenerate = fresh();
    degenerate.slots.l1 = [degenerate.slots.l1[0], degenerate.slots.l1[0]];
    expect(preparePerpendicular(reference.question.kind, degenerate)).toMatchObject({ status: 'invalid-input', reason: 'geometry' });
    const scene = templateScene('box', { a: '6', b: '8', c: '10' });
    const otherPlane = assembleSolveInput({ scene, slots: { line: ['A', 'A1'], plane: ['A', 'B', 'C'] } });
    expect(
      preparePerpendicular('prove-line-plane-perpendicular', { ...otherPlane, planes: { plane: 'Unsupported native plane definition' } }),
    ).toMatchObject({ status: 'outside-framework', reason: 'plane-form' });
    for (const [kind, slots] of [
      ['prove-lines-perpendicular', { l1: ['A', 'C'], l2: ['B', 'D'] }],
      ['prove-line-plane-perpendicular', { line: ['A', 'B'], plane: ['A', 'B', 'C'] }],
      ['prove-planes-perpendicular', { plane1: ['A', 'B', 'C'], plane2: ['A1', 'B1', 'C1'] }],
    ] as const)
      expect(
        preparePerpendicular(
          kind,
          assembleSolveInput({ scene, slots: Object.fromEntries(Object.entries(slots).map(([key, ids]) => [key, [...ids]])) }),
        ),
      ).toMatchObject({ status: 'outside-framework', reason: 'configuration' });
    const impostor = templateScene('cube', { a: '6' });
    impostor.points.push({ ...impostor.points[0], id: 'Impostor', name: 'Impostor', role: 'aux' });
    expect(
      preparePerpendicular(
        'prove-lines-perpendicular',
        assembleSolveInput({ scene: impostor, slots: { l1: ['Impostor', 'B'], l2: ['A', 'A1'] } }),
      ),
    ).toMatchObject({ status: 'outside-framework', reason: 'closure' });
    expect(
      preparePerpendicular(
        'prove-lines-perpendicular',
        assembleSolveInput({ scene: templateScene('prism', { n: '4' }), slots: { l1: ['A', 'B'], l2: ['A', 'A1'] } }),
      ),
    ).toMatchObject({ status: 'ready' });
  });

  it('keeps the original chapter and refuses a requested route before preparation', () => {
    const reference = PERPENDICULAR_REFERENCES[0];
    for (const chapter of ['parallelism', 'perpendicularity', 'volumes'] as const) {
      const input = { ...originalSceneInput(PERPENDICULAR_FIXTURES[0], reference.question), chapter };
      expect(preparePerpendicular(reference.question.kind, input)).toMatchObject({ status: 'ready', context: { chapter } });
      expect(preparePerpendicular(reference.question.kind, { ...input, route: { kind: 'plane', points: ['A', 'B', 'C'] } })).toMatchObject({
        status: 'outside-framework',
        reason: 'route',
      });
    }
  });
});
