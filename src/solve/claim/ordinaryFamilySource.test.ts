import { expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { METRIC_RULES } from '../rules/metricRegistry';
import { ordinaryConstructorFrame } from '../planning/ordinaryConstructorFrame';
import { createExtensibleInferenceWorkspace } from './inferenceWorkspace';
import { freezeSnapshot, planeId } from './identity';
import { proofContext } from './policy';

it('treats a rejecting original family extension policy as authoritative for independently valid figure domains', () => {
  const first = ordinaryConstructorFrame(createFigureSnapshot(templateScene('cube', { a: '6' }), [], {}, {}, 'definition-arena-v1')!)!;
  const { id: _id, ...data } = first;
  const triple = ['A', 'B', 'D'] as const;
  const next = freezeSnapshot({ ...data, planes: { ...data.planes, [planeId(triple)]: { triple } } });
  expect(FIGURE_AUTHORITY.validate(first)).toBe(true);
  expect(FIGURE_AUTHORITY.validate(next)).toBe(true);
  const authority = { ...FIGURE_AUTHORITY, compatibleExtension: () => false };
  const workspace = createExtensibleInferenceWorkspace(
    first,
    proofContext({ chapter: 'perpendicularity', method: 'synthetic', allowBeyondSyllabus: false }),
    METRIC_RULES,
    authority,
  );
  expect(workspace.extend(next)).toMatchObject({ ok: false, reason: 'Family source extension policy rejected the domain' });
});
