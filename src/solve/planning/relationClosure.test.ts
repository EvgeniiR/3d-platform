import { expect, it } from 'vitest';
import type { RuleSpec } from '../claim/types';
import { templateScene } from '../../test/scenes';
import { createExtensibleInferenceWorkspace } from '../claim/inferenceWorkspace';
import { planeId } from '../claim/identity';
import { proofContext } from '../claim/policy';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { sourceAdmit } from '../rules/pilotSources';
import { incidenceDefinition, incidenceAffine, incidenceLineInPlane } from '../rules/pilotIncidence';
import { incidenceNoncollinear } from '../rules/sectionIncidence';
import { definitionBox } from '../rules/definitionBoxPrism';
import { createIncrementalSearch } from './incrementalSearch';

function relationSession(affine = true) {
  const scene = templateScene('box', { a: '6', b: '4', c: '3' });
  scene.points.push({ id: 'M', name: 'Teacher M', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'B' } });
  const triple = ['A', 'B', 'C'] as const,
    plane = planeId(triple);
  const snapshot = createFigureSnapshot(scene, ['M'], { [plane]: { triple } }, {}, 'definition-arena-v1')!;
  const context = proofContext({ chapter: 'perpendicularity', method: 'synthetic', allowBeyondSyllabus: false });
  const registry = [sourceAdmit, definitionBox, incidenceDefinition, incidenceLineInPlane, ...(affine ? [incidenceAffine] : [])];
  const workspace = createExtensibleInferenceWorkspace(snapshot, context, registry, FIGURE_AUTHORITY);
  const search = createIncrementalSearch({
    workspace,
    context,
    registry,
    authority: FIGURE_AUTHORITY,
    roots: [
      { kind: 'in-plane', point: 'M', plane },
      { kind: 'line-in-plane', line: ['A', 'B'], plane },
    ],
    *discover() {},
  });
  while (search.state() === 'running') search.resume(16);
  return { workspace, search };
}

it('closes authored division and plane membership once without compiling metric prerequisites', () => {
  const { workspace, search } = relationSession();
  expect(search.state()).toBe('closed');
  expect(search.roots()).toHaveLength(2);
  expect(search.diagnostics().sourceIndexes).toBe(0);
  expect(workspace.edges.some((edge) => edge.rule === 'incidence.affine')).toBe(true);
  const before = search.diagnostics();
  search.resume(16);
  expect(search.diagnostics()).toEqual(before);
  expect(new Set(workspace.edges.map((edge) => edge.key)).size).toBe(workspace.edges.length);
});

it('never replaces the missing affine theorem with structural truth', () => {
  const { workspace, search } = relationSession(false);
  expect(search.roots().map((fact) => workspace.facts[fact].kind)).toEqual(['line-in-plane']);
});

it.each(['inverse', 'backward'] as const)('opens declared early relational %s roles before broad geometric discovery', (kind) => {
  const snapshot = createFigureSnapshot(templateScene('cube', { a: '2' }), [], { base: { triple: ['A', 'B', 'C'] } }, {})!;
  const context = proofContext({ chapter: 'perpendicularity', method: 'synthetic', allowBeyondSyllabus: false });
  const order: string[] = [];
  const early: RuleSpec = {
    ...definitionBox,
    theorem: {
      ...definitionBox.theorem,
      backwardEarly: true,
      outputKinds: ['in-plane'],
      ...(kind === 'inverse'
        ? {
            *inverse() {
              order.push('early');
            },
          }
        : {}),
    },
    ...(kind === 'backward'
      ? {
          *backward(view) {
            if (view.early) order.push('early');
          },
        }
      : {}),
  };
  const registry = [sourceAdmit, early];
  const workspace = createExtensibleInferenceWorkspace(snapshot, context, registry, FIGURE_AUTHORITY);
  const agenda = createIncrementalSearch({
    workspace,
    context,
    registry,
    authority: FIGURE_AUTHORITY,
    roots: [{ kind: 'in-plane', point: 'A', plane: 'base' }],
    *discover() {
      order.push('generic');
    },
  });
  while (agenda.state() === 'running') agenda.resume(16);
  expect(order.slice(0, 2)).toEqual(['early', 'generic']);
  expect(agenda.diagnostics().sourceIndexes).toBe(0);
});

it('retains yielded inverse rows and cooperative checkpoints across every short work stop', () => {
  const run = (work: number) => {
    const snapshot = createFigureSnapshot(templateScene('cube', { a: '2' }), [], {}, {})!;
    const context = proofContext({ chapter: 'perpendicularity', method: 'synthetic', allowBeyondSyllabus: false });
    const registry = [incidenceDefinition],
      workspace = createExtensibleInferenceWorkspace(snapshot, context, registry, FIGURE_AUTHORITY);
    let entered = 0;
    const agenda = createIncrementalSearch({
      workspace,
      context,
      registry,
      authority: FIGURE_AUTHORITY,
      inheritedDiscovery: false,
      limits: { work },
      roots: [{ kind: 'on-line', point: 'A', line: ['A', 'B'] }],
      *discover(view) {
        if (entered++) return;
        for (let at = 0; at < 3; at++) while (!view.spend()) yield { kind: 'checkpoint' as const };
        // A ready original row remains a proposal even if the final accounting check pauses its delivery.
        view.spend();
        yield {
          kind: 'row' as const,
          obligation: {
            binding: { kind: 'incidence.definition' as const, point: 'A', carrier: { kind: 'line' as const, line: ['A', 'B'] as const } },
            premises: [],
            conditions: [],
          },
        };
      },
    });
    while (agenda.state() === 'running') agenda.resume(1);
    agenda.widenLimits({ work: 1024 });
    while (agenda.state() === 'running') agenda.resume(1);
    expect(agenda.roots()).toHaveLength(1);
    return workspace.edges.map((edge) => edge.key);
  };
  const control = run(1024);
  for (let work = 0; work <= 24; work++) expect(run(work), `work ${work}`).toEqual(control);
});

it('checks a native noncollinearity guard before opening any structural search', () => {
  const snapshot = createFigureSnapshot(templateScene('cube', { a: '2' }), [], {}, {})!;
  const context = proofContext({ chapter: 'perpendicularity', method: 'synthetic', allowBeyondSyllabus: false });
  const registry = [incidenceNoncollinear],
    workspace = createExtensibleInferenceWorkspace(snapshot, context, registry, FIGURE_AUTHORITY);
  let broadScans = 0;
  const agenda = createIncrementalSearch({
    workspace,
    context,
    registry,
    authority: FIGURE_AUTHORITY,
    roots: [{ kind: 'noncollinear', triangle: ['C', 'B', 'C1'] }],
    *discover() {
      broadScans++;
    },
  });
  while (agenda.state() === 'running') agenda.resume(16);
  expect(agenda.roots()).toHaveLength(1);
  expect(workspace.edges.some((edge) => edge.rule === 'incidence.noncollinear')).toBe(true);
  expect(broadScans).toBe(0);
  expect(agenda.diagnostics().sourceIndexes).toBe(0);
});
