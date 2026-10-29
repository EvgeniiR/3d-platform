import { expect, it } from 'vitest';
import { prepareAngle } from '../angles/prepare';
import { ANGLE_RULES } from '../angles/registry';
import { angleMethodPolicy } from '../angles/methodPolicy';
import { incrementalGeometryFixtures } from '../planning/incrementalGeometryFixtures.testSupport';
import { createIncrementalSearch } from '../planning/incrementalSearch';
import { ORDINARY_CONSTRUCTOR_FRAME } from '../planning/ordinaryConstructorFrame';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { createExtensibleInferenceWorkspace } from './inferenceWorkspace';
import { createLiveInferenceExtraction } from './liveInferenceExtraction';
import { replayOrdinaryAcyclicProgram } from './replay';

it.each(incrementalGeometryFixtures)(
  'continues packed concrete extraction for the production $id graph without restarting root work',
  (fixture) => {
    const task = prepareAngle('angle-planes', fixture.input());
    if (task.status !== 'ready' || !task.incremental) throw Error('Missing incremental source');
    const stable = new Set([
      'source.admit',
      'definition.box',
      'definition.regular-base',
      'pyramid.height-direction',
      'pyramid.stated-height',
    ]);
    const workspace = createExtensibleInferenceWorkspace(
      task.incremental.source,
      task.context,
      ANGLE_RULES,
      FIGURE_AUTHORITY,
      undefined,
      ANGLE_RULES.filter((rule) => stable.has(rule.id)).map((rule) => rule.check),
    );
    const search = createIncrementalSearch({
      workspace,
      roots: [{ kind: 'angle', target: task.question.target }],
      registry: ANGLE_RULES,
      authority: FIGURE_AUTHORITY,
      context: task.context,
      limits: { auxiliaries: ORDINARY_CONSTRUCTOR_FRAME.auxiliaries, constructionDepth: ORDINARY_CONSTRUCTOR_FRAME.depth },
    });
    while (!search.roots().length && search.diagnostics().state === 'running') search.resume(64);
    expect(search.roots().length).toBeGreaterThan(0);
    const cursor = createLiveInferenceExtraction(workspace, () => search.roots(), { depth: 32 });
    let accepted = 0;
    for (let at = 0; at < 4096; at++) {
      const next = cursor.advance(1);
      if (next.support) {
        const materialized = workspace.materialize(next.support);
        const replay = replayOrdinaryAcyclicProgram(
          workspace.snapshot,
          materialized.candidate,
          materialized.store,
          ANGLE_RULES,
          {},
          FIGURE_AUTHORITY,
          { context: task.context, goalPolicy: angleMethodPolicy(workspace.snapshot, task.question, 'geometry') },
        );
        if (replay.ok) {
          accepted++;
          break;
        }
      }
      if (next.status !== 'running') break;
    }
    expect(accepted).toBeGreaterThan(0);
    const bounded = createLiveInferenceExtraction(workspace, () => search.roots(), { depth: 32, limits: { work: 1 } });
    expect(bounded.diagnostics()).toMatchObject({ status: 'resource', stats: { work: 1, caps: ['work'] } });
    bounded.widenWork(4096);
    let continued = false;
    for (let at = 0; at < 4096; at++) {
      const next = bounded.advance(1);
      if (next.support) {
        const materialized = workspace.materialize(next.support);
        continued = replayOrdinaryAcyclicProgram(
          workspace.snapshot,
          materialized.candidate,
          materialized.store,
          ANGLE_RULES,
          {},
          FIGURE_AUTHORITY,
          { context: task.context, goalPolicy: angleMethodPolicy(workspace.snapshot, task.question, 'geometry') },
        ).ok;
        if (continued) break;
      }
      if (next.status !== 'running') break;
    }
    expect(continued).toBe(true);
    expect(bounded.diagnostics().stats.work).toBeLessThanOrEqual(4096);
  },
);
