import { afterEach, expect, it, vi } from 'vitest';
import { templateScene } from '../../test/scenes';
import { proofContext } from '../claim/policy';
import { createFigureSnapshot } from '../rules/figureSources';
import { MEASURE_RULES } from '../measures/registry';
import { createMetricGoalGraphJob } from './metricGoalGraph';
import * as sources from './metricSourcePrerequisites';

afterEach(() => vi.restoreAllMocks());

it('retains a catalogue resource stop reached during demanded normalization after job acquisition', () => {
  const scene = templateScene('box', { a: '6', b: '5', c: '7' });
  scene.points.push(
    { id: 'P', name: 'P', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'B', t: '1/3' } },
    { id: 'Q', name: 'Q', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'B', t: '2/3' } },
    { id: 'R', name: 'R', role: 'aux', def: { kind: 'midpoint', a: 'P', b: 'Q' } },
  );
  const snapshot = createFigureSnapshot(scene, ['R', 'A'], {}, {})!;
  const context = proofContext({ chapter: 'perpendicularity', method: 'synthetic', allowBeyondSyllabus: false });
  const original = sources.metricSourcePrerequisites;
  const baseline = original(snapshot, context, MEASURE_RULES).program!;
  const outputs = baseline.generation.generated + baseline.sourceGeneration.generated + 1;
  vi.spyOn(sources, 'metricSourcePrerequisites').mockImplementation((source, policy, rules, _limits, unboundedWork) =>
    original(source, policy, rules, { work: 4096, outputs }, unboundedWork),
  );
  const compiled = createMetricGoalGraphJob(
    snapshot,
    context,
    {
      roots: [{ kind: 'length-sq', segment: ['A', 'R'] }],
      publisher: { id: 'catalogue-resources', goalPolicy: 'measure-root', presentation: 'measure', requiredChapters: [] },
      domain: { id: 'selected-definitions', expansionDepth: 3 },
    },
    MEASURE_RULES,
  );
  expect(compiled.job.resourcePause).toEqual([]);
  expect(compiled.prerequisiteGeneration?.capHit).toBe(false);
  for (let turn = 0; turn < 100 && !compiled.job.resourcePause.length; turn++) if (compiled.job.resume(256)) break;
  expect(compiled.prerequisiteGeneration?.capHit).toBe(true);
  expect(compiled.job.resourcePause).toContain('metric-prerequisites-limit');
  expect(compiled.prerequisiteGeneration!.generated + compiled.sourceCatalogueGeneration!.generated).toBeLessThanOrEqual(outputs);
});
