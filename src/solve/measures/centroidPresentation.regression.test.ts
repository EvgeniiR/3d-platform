/** A compact school stage accepts only its closed, checked producer roles. */
import { expect, it } from 'vitest';
import { loadLibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { GENERAL_BOOK_FIXTURES } from '../bench/references.general-source-fixtures';
import { application, ref } from '../claim/core.testSupport';
import { factKey } from '../claim/identity';
import { replay } from '../claim/replay';
import type { Application, RuleBinding } from '../claim/types';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { MEASURE_RULES } from './registry';
import { measureGoalPolicy, solveMeasure } from './solve';
import { centroidStages } from './centroidPresentation';
import { measureBlockRows } from './renderPolicy';

it('keeps a legitimate alternative metric ancestor visible instead of compacting it as an unstated given', () => {
  const loaded = loadLibraryTask(GENERAL_BOOK_FIXTURES[4]);
  if (!loaded.ok) throw Error(loaded.error);
  const input = {
      ...assembleSolveInput({ scene: loaded.loaded.scene, taskKind: 'tetrahedron-volume', slots: loaded.loaded.slots }),
      method: 'synthetic' as const,
    },
    found = solveMeasure('tetrahedron-volume', input);
  if (found.status !== 'proved') throw Error(found.status);
  expect(centroidStages(found.proof)).toHaveLength(4);
  const centroidSource = found.proof.applications.find(
    (app) => app.rule === 'source.admit' && app.outputs[0].kind === 'triangle-centroid',
  )!;
  const sourceWithUnexpectedRole = {
    ...centroidSource,
    outputs: [
      ...centroidSource.outputs,
      ...found.proof.applications.find((app) => app.rule === 'source.admit' && app.outputs[0].kind === 'orthogonal-directions')!.outputs,
    ],
  };
  expect(
    centroidStages({
      ...found.proof,
      applications: found.proof.applications.map((app) => (app === centroidSource ? sourceWithUnexpectedRole : app)),
    }),
  ).toBeNull();

  const medianApp = found.proof.applications.find((app) => app.binding.kind === 'centre.triangle-median')!;
  expect(centroidStages({ ...found.proof, applications: found.proof.applications.filter((app) => app.id !== medianApp.id) })).toBeNull();
  if (medianApp.binding.kind !== 'centre.triangle-median') throw Error('Median required');
  const [a, b, c] = medianApp.binding.triangle;
  const reordered = { ...medianApp, binding: { ...medianApp.binding, triangle: [b, a, c] as const } };
  expect(
    centroidStages({ ...found.proof, applications: found.proof.applications.map((app) => (app === medianApp ? reordered : app)) }),
  ).toBeNull();

  const snapshot = found.snapshot,
    archive = new Map(found.proof.applications.map((app) => [app.id, app]));
  const native = (a: string, b: string) =>
    found.proof.applications.find(
      (app) =>
        app.rule === 'source.admit' &&
        app.outputs[0].kind === 'length-sq' &&
        app.outputs[0].segment.includes(a) &&
        app.outputs[0].segment.includes(b),
    )!;
  const ab = native('A', 'B'),
    ac = native('A', 'C'),
    right = found.proof.applications.find((app) => app.rule === 'source.admit' && app.outputs[0].kind === 'orthogonal-directions')!;
  const add = (binding: RuleBinding, parents: readonly ReturnType<typeof ref>[]): Application => {
    const rule = MEASURE_RULES.find((rule) => rule.id === binding.kind)!,
      claims = parents.map((p) => archive.get(p.app)!.outputs[p.output]);
    const checked = rule.check(snapshot, binding, claims);
    if (!checked) throw Error(`Invalid test theorem ${rule.id}`);
    const app = application(snapshot, binding, [...parents], checked.outputs, checked.introduces);
    archive.set(app.id, app);
    return app;
  };
  const metric = (a: string, b: string) => {
    for (const app of archive.values()) {
      const at = app.outputs.findIndex((c) => c.kind === 'length-sq' && c.segment.includes(a) && c.segment.includes(b));
      if (at >= 0) return ref(app, at);
    }
    throw Error(`Missing ${a}${b}`);
  };
  const normal = (a: string, b: string) => {
    for (const app of archive.values()) {
      const at = app.outputs.findIndex(
        (c) =>
          c.kind === 'orthogonal-directions' &&
          c.first.includes('A') &&
          c.second.includes('A') &&
          [c.first, c.second].some((l) => l.includes(a)) &&
          [c.first, c.second].some((l) => l.includes(b)),
      );
      if (at >= 0) return ref(app, at);
    }
    throw Error('Missing original right angle');
  };
  const eApp = found.proof.applications.find(
    (app) => app.binding.kind === 'construction.midpoint' && app.binding.a === 'C' && app.binding.b === 'D',
  )!;
  if (eApp.binding.kind !== 'construction.midpoint') throw Error('Midpoint required');
  const e = eApp.binding.point;
  const median = (centre: string, vertex: string) =>
    found.proof.applications.find(
      (app) =>
        app.binding.kind === 'centre.triangle-median' &&
        app.binding.centre === centre &&
        app.binding.triangle[0] === vertex &&
        app.binding.midpoint === e,
    )!;
  const bc = add({ kind: 'metric.pythagoras', at: 'A', a: 'B', b: 'C' }, [ref(right), ref(ab), ref(ac)]);
  const bd = add({ kind: 'metric.pythagoras', at: 'A', a: 'B', b: 'D' }, [normal('B', 'D'), metric('A', 'B'), metric('A', 'D')]);
  const cd = add({ kind: 'metric.pythagoras', at: 'A', a: 'C', b: 'D' }, [normal('C', 'D'), metric('A', 'C'), metric('A', 'D')]);
  const ae = add({ kind: 'metric.affine-length', point: e, a: 'C', b: 'D', vertex: 'A' }, [
    ref(eApp),
    metric('A', 'C'),
    metric('A', 'D'),
    ref(cd),
  ]);
  const be = add({ kind: 'metric.affine-length', point: e, a: 'C', b: 'D', vertex: 'B' }, [ref(eApp), ref(bc), ref(bd), ref(cd)]);
  const division = add({ kind: 'metric.division-length', point: 'L', a: 'A', b: e }, [ref(median('L', 'A')), ref(ae)]);
  const le = ref(
    division,
    division.outputs.findIndex((c) => c.kind === 'length-sq' && c.segment.includes(e)),
  );
  const bl = add({ kind: 'metric.affine-length', point: 'L', a: 'A', b: e, vertex: 'B' }, [
    ref(median('L', 'A')),
    ref(ab),
    ref(be),
    ref(ae),
  ]);
  const alternative = add({ kind: 'metric.affine-length', point: 'K', a: 'B', b: e, vertex: 'L' }, [
    ref(median('K', 'B')),
    ref(bl),
    le,
    ref(be),
  ]);
  const scale = found.proof.applications.find(
    (app) => app.binding.kind === 'section.scale-length' && app.premises.some((p) => p.app === ab.id),
  )!;
  const oldRoot = archive.get(found.proof.root.app)!,
    root = add(
      oldRoot.binding,
      oldRoot.premises.map((p) => (p.app === scale.id ? ref(alternative) : p)),
    );
  archive.delete(scale.id);
  archive.delete(oldRoot.id);
  const checked = replay(
    snapshot,
    { root: ref(root), applications: [...archive.keys()] },
    Object.fromEntries(archive),
    MEASURE_RULES,
    undefined,
    FIGURE_AUTHORITY,
    { context: found.proof.context, goalPolicy: measureGoalPolicy(snapshot, { kind: 'tetrahedron-volume', tetra: ['K', 'L', 'M', 'N'] }) },
  );
  expect(checked.ok, !checked.ok ? checked.error : '').toBe(true);
  if (!checked.ok) return;
  expect(centroidStages(checked.proof)).toBeNull();
  const retainedAlternative = { ...checked.proof, applications: [...checked.proof.applications, scale] };
  expect(retainedAlternative.applications.filter((app) => app.rule === 'section.scale-length')).toHaveLength(3);
  expect(centroidStages(retainedAlternative)).toBeNull();

  expect(measureBlockRows([checked.proof.applications.find((app) => app.id === alternative.id)!], checked.proof)).toBeGreaterThan(0);
  // The alternate branch is a real replayed ancestor, not an unreachable test appendage.
  expect(checked.proof.applications.some((app) => app.id === alternative.id)).toBe(true);
  expect(factKey(root.outputs[0])).toBe(factKey(oldRoot.outputs[0]));
});
