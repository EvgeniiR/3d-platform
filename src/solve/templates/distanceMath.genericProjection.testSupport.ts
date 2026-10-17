/** Replayed distance-presentation regressions; no searched or asserted metric values. */
import type { Scene } from '../../model/types';
import type { DistanceQuestion } from '../planning/distanceTypes';
import { templateScene } from '../../test/scenes';
import { auxiliaryId, planeId } from '../claim/identity';
import { application, candidate, ref } from '../claim/core.testSupport';
import { replay } from '../claim/replay';
import type { Application, PointDefinition, PointRecord, PlaneRecord, RuleBinding, Triple } from '../claim/types';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { POINT_LINE_RULES } from '../pointLine/registry';

const archived = {
  selected: ['A', 'B1', 'C', 'D1'],
  planes: {
    '@plane0': { triple: ['C', 'B1', 'D1'], displayOrder: ['C', 'B1', 'D1'] },
    '@plane1': { triple: ['C', 'D', 'C1'] },
    '@plane2': { triple: ['B', 'C', 'B1'] },
    '@plane3': { triple: ['A', '@1', '@0'] },
  },
  auxiliaries: {
    '@0': { origin: 'auxiliary', definition: { kind: 'translation', origin: '@1', from: '@2', to: 'D1' }, preferredName: 'K' },
    '@1': { origin: 'auxiliary', definition: { kind: 'foot-line', point: 'A', line: ['B1', 'C'] }, preferredName: 'H' },
    '@2': { origin: 'auxiliary', definition: { kind: 'foot-line', point: 'D1', line: ['B1', 'C'] }, preferredName: 'H' },
    '@3': { origin: 'auxiliary', definition: { kind: 'foot-line', point: 'A', line: ['@0', '@1'] }, preferredName: 'H' },
  },
  applications: [
    { binding: { kind: 'definition.box', source: 'figure' }, premises: [] },
    { binding: { kind: 'source.admit', source: 'figure.edge.["C","C1"]' }, premises: [] },
    { binding: { kind: 'source.admit', source: 'figure.edge.["C1","D1"]' }, premises: [] },
    {
      binding: { kind: 'metric.pythagoras', at: 'C1', a: 'D1', b: 'C' },
      premises: [
        [0, 55],
        [2, 0],
        [1, 0],
      ],
    },
    { binding: { kind: 'source.admit', source: 'figure.edge.["B1","C1"]' }, premises: [] },
    {
      binding: { kind: 'metric.pythagoras', at: 'C1', a: 'D1', b: 'B1' },
      premises: [
        [0, 54],
        [2, 0],
        [4, 0],
      ],
    },
    { binding: { kind: 'construction.foot-line', point: 'D1', line: ['B1', 'C'], foot: '@2' }, premises: [] },
    {
      binding: { kind: 'metric.pythagoras', at: 'C1', a: 'B1', b: 'C' },
      premises: [
        [0, 56],
        [4, 0],
        [1, 0],
      ],
    },
    {
      binding: { kind: 'metric.foot-line-lengths', point: 'D1', a: 'B1', b: 'C', foot: '@2' },
      premises: [
        [6, 0],
        [7, 0],
        [5, 0],
        [3, 0],
      ],
    },
    { binding: { kind: 'construction.foot-line', point: 'A', line: ['B1', 'C'], foot: '@1' }, premises: [] },
    {
      binding: { kind: 'construction.translation', point: '@0', origin: '@1', from: '@2', to: 'D1' },
      premises: [
        [9, 0],
        [6, 0],
      ],
    },
    {
      binding: { kind: 'metric.equal-segment', first: ['D1', '@2'], second: ['@0', '@1'] },
      premises: [
        [10, 0],
        [8, 1],
      ],
    },
    { binding: { kind: 'source.admit', source: 'figure.edge.["A","D"]' }, premises: [] },
    { binding: { kind: 'source.admit', source: 'figure.edge.["D","D1"]' }, premises: [] },
    {
      binding: { kind: 'metric.pythagoras', at: 'D', a: 'A', b: 'D1' },
      premises: [
        [0, 47],
        [12, 0],
        [13, 0],
      ],
    },
    {
      binding: { kind: 'parallel.on-line', first: ['@1', '@2'], second: ['B1', 'C'] },
      premises: [
        [9, 1],
        [6, 1],
      ],
    },
    {
      binding: { kind: 'incidence.definition', point: '@0', carrier: { kind: 'plane', plane: '@plane3' } },
      premises: [
        [9, 0],
        [10, 0],
      ],
    },
    {
      binding: { kind: 'incidence.definition', point: '@1', carrier: { kind: 'plane', plane: '@plane3' } },
      premises: [
        [9, 0],
        [10, 0],
      ],
    },
    {
      binding: { kind: 'incidence.line-in-plane', line: ['@0', '@1'], plane: '@plane3' },
      premises: [
        [16, 0],
        [17, 0],
      ],
    },
    { binding: { kind: 'incidence.definition', point: '@1', carrier: { kind: 'line', line: ['A', '@1'] } }, premises: [[9, 0]] },
    {
      binding: { kind: 'incidence.definition', point: 'A', carrier: { kind: 'plane', plane: '@plane3' } },
      premises: [
        [9, 0],
        [10, 0],
      ],
    },
    {
      binding: { kind: 'incidence.line-in-plane', line: ['A', '@1'], plane: '@plane3' },
      premises: [
        [20, 0],
        [17, 0],
      ],
    },
    {
      binding: { kind: 'parallel.perpendicular-transfer', first: ['D1', '@2'], second: ['@0', '@1'], normal: ['B1', 'C'] },
      premises: [
        [10, 0],
        [6, 2],
      ],
    },
    {
      binding: { kind: 'incidence.definition', point: '@1', carrier: { kind: 'line', line: ['@0', '@1'] } },
      premises: [
        [10, 0],
        [9, 0],
      ],
    },
    {
      binding: {
        kind: 'perpendicular.two-directions',
        line: ['B1', 'C'],
        first: ['A', '@1'],
        second: ['@0', '@1'],
        plane: '@plane3',
        intersection: '@1',
      },
      premises: [
        [9, 2],
        [22, 0],
        [21, 0],
        [18, 0],
        [19, 0],
        [23, 0],
      ],
    },
    {
      binding: { kind: 'incidence.line-in-plane', line: ['A', '@0'], plane: '@plane3' },
      premises: [
        [20, 0],
        [16, 0],
      ],
    },
    {
      binding: { kind: 'perpendicular.plane-direction', normal: ['B1', 'C'], line: ['A', '@0'], plane: '@plane3' },
      premises: [
        [24, 0],
        [25, 0],
      ],
    },
    {
      binding: { kind: 'parallel.perpendicular-transfer', first: ['B1', 'C'], second: ['@1', '@2'], normal: ['A', '@0'] },
      premises: [
        [15, 0],
        [26, 0],
      ],
    },
    {
      binding: { kind: 'parallel.perpendicular-transfer', first: ['@1', '@2'], second: ['D1', '@0'], normal: ['A', '@0'] },
      premises: [
        [10, 2],
        [27, 0],
      ],
    },
    { binding: { kind: 'source.admit', source: 'figure.edge.["B","C"]' }, premises: [] },
    { binding: { kind: 'source.admit', source: 'figure.edge.["A","B"]' }, premises: [] },
    {
      binding: { kind: 'metric.pythagoras', at: 'B', a: 'A', b: 'C' },
      premises: [
        [0, 39],
        [30, 0],
        [29, 0],
      ],
    },
    { binding: { kind: 'source.admit', source: 'figure.edge.["B","B1"]' }, premises: [] },
    {
      binding: { kind: 'metric.pythagoras', at: 'B', a: 'A', b: 'B1' },
      premises: [
        [0, 40],
        [30, 0],
        [32, 0],
      ],
    },
    {
      binding: { kind: 'metric.foot-line-lengths', point: 'A', a: 'B1', b: 'C', foot: '@1' },
      premises: [
        [9, 0],
        [7, 0],
        [33, 0],
        [31, 0],
      ],
    },
    {
      binding: { kind: 'metric.division-pair', first: '@1', second: '@2', a: 'B1', b: 'C' },
      premises: [
        [34, 0],
        [8, 0],
        [7, 0],
      ],
    },
    {
      binding: { kind: 'metric.equal-segment', first: ['@1', '@2'], second: ['D1', '@0'] },
      premises: [
        [10, 2],
        [35, 0],
      ],
    },
    {
      binding: { kind: 'metric.pythagoras-leg', at: '@0', a: 'D1', b: 'A' },
      premises: [
        [28, 0],
        [36, 0],
        [14, 0],
      ],
    },
    {
      binding: { kind: 'construction.foot-line', point: 'A', line: ['@0', '@1'], foot: '@3' },
      premises: [
        [10, 0],
        [9, 0],
      ],
    },
    {
      binding: { kind: 'metric.foot-line-lengths', point: 'A', a: '@0', b: '@1', foot: '@3' },
      premises: [
        [38, 0],
        [11, 0],
        [37, 0],
        [34, 1],
      ],
    },
    {
      binding: { kind: 'incidence.point-on-contained-line', point: '@3', line: ['@0', '@1'], plane: '@plane3' },
      premises: [
        [38, 1],
        [18, 0],
      ],
    },
    {
      binding: { kind: 'incidence.line-in-plane', line: ['A', '@3'], plane: '@plane3' },
      premises: [
        [20, 0],
        [40, 0],
      ],
    },
    { binding: { kind: 'incidence.definition', point: 'B1', carrier: { kind: 'plane', plane: '@plane0' } }, premises: [] },
    { binding: { kind: 'incidence.definition', point: 'C', carrier: { kind: 'plane', plane: '@plane0' } }, premises: [] },
    {
      binding: { kind: 'incidence.line-in-plane', line: ['B1', 'C'], plane: '@plane0' },
      premises: [
        [42, 0],
        [43, 0],
      ],
    },
    {
      binding: { kind: 'perpendicular.planes', first: '@plane0', second: '@plane3', line: ['B1', 'C'] },
      premises: [
        [44, 0],
        [24, 0],
      ],
    },
    {
      binding: { kind: 'incidence.point-on-contained-line', point: '@1', line: ['B1', 'C'], plane: '@plane0' },
      premises: [
        [9, 1],
        [44, 0],
      ],
    },
    { binding: { kind: 'incidence.definition', point: 'D1', carrier: { kind: 'plane', plane: '@plane0' } }, premises: [] },
    {
      binding: { kind: 'incidence.point-on-contained-line', point: '@2', line: ['B1', 'C'], plane: '@plane0' },
      premises: [
        [6, 1],
        [44, 0],
      ],
    },
    {
      binding: { kind: 'incidence.translation', point: '@0', origin: '@1', from: '@2', to: 'D1', plane: '@plane0' },
      premises: [
        [10, 0],
        [46, 0],
        [48, 0],
        [47, 0],
      ],
    },
    {
      binding: { kind: 'incidence.line-in-plane', line: ['@0', '@1'], plane: '@plane0' },
      premises: [
        [49, 0],
        [46, 0],
      ],
    },
    { binding: { kind: 'incidence.definition', point: '@3', carrier: { kind: 'line', line: ['A', '@3'] } }, premises: [[38, 0]] },
    {
      binding: {
        kind: 'perpendicular.plane-section',
        first: '@plane3',
        second: '@plane0',
        edge: ['@0', '@1'],
        line: ['A', '@3'],
        at: '@3',
      },
      premises: [
        [45, 0],
        [18, 0],
        [50, 0],
        [41, 0],
        [38, 2],
        [38, 1],
        [51, 0],
      ],
    },
    {
      binding: { kind: 'incidence.point-on-contained-line', point: '@3', line: ['@0', '@1'], plane: '@plane0' },
      premises: [
        [38, 1],
        [50, 0],
      ],
    },
    {
      binding: { kind: 'projection.foot-plane', point: 'A', foot: '@3', plane: '@plane0' },
      premises: [
        [53, 0],
        [52, 0],
      ],
    },
    {
      binding: { kind: 'distance.from-foot', point: 'A', foot: '@3', plane: '@plane0' },
      premises: [
        [54, 0],
        [39, 1],
      ],
    },
  ],
  root: [55, 0],
} as const;

const boxVolumeArchive = {
  selected: ['A', 'B1', 'C', 'D1'],
  planes: {
    '@plane0': { triple: ['C', 'B1', 'D1'], displayOrder: ['C', 'B1', 'D1'] },
    '@plane1': { triple: ['A', 'B', 'A1'] },
    '@plane2': { triple: ['A', 'D', 'A1'] },
  },
  auxiliaries: {},
  applications: [
    { binding: { kind: 'source.admit', source: 'figure.edge.["B","B1"]' }, premises: [] },
    { binding: { kind: 'source.admit', source: 'figure.edge.["B","C"]' }, premises: [] },
    { binding: { kind: 'definition.box', source: 'figure' }, premises: [] },
    {
      binding: { kind: 'metric.pythagoras', at: 'B', a: 'C', b: 'B1' },
      premises: [
        [2, 41],
        [1, 0],
        [0, 0],
      ],
    },
    { binding: { kind: 'source.admit', source: 'figure.edge.["A1","D1"]' }, premises: [] },
    { binding: { kind: 'source.admit', source: 'figure.edge.["A1","B1"]' }, premises: [] },
    {
      binding: { kind: 'metric.pythagoras', at: 'A1', a: 'B1', b: 'D1' },
      premises: [
        [2, 48],
        [5, 0],
        [4, 0],
      ],
    },
    { binding: { kind: 'source.admit', source: 'figure.edge.["D","D1"]' }, premises: [] },
    { binding: { kind: 'source.admit', source: 'figure.edge.["C","D"]' }, premises: [] },
    {
      binding: { kind: 'metric.pythagoras', at: 'D', a: 'C', b: 'D1' },
      premises: [
        [2, 46],
        [8, 0],
        [7, 0],
      ],
    },
    {
      binding: { kind: 'area.heron', triangle: ['C', 'B1', 'D1'] },
      premises: [
        [3, 0],
        [6, 0],
        [9, 0],
      ],
    },
    { binding: { kind: 'source.admit', source: 'figure.edge.["A","D"]' }, premises: [] },
    { binding: { kind: 'source.admit', source: 'figure.edge.["A","A1"]' }, premises: [] },
    { binding: { kind: 'source.admit', source: 'figure.edge.["A","B"]' }, premises: [] },
    {
      binding: { kind: 'volume.box-corners', tetra: ['A', 'C', 'B1', 'D1'] },
      premises: [
        [2, 36],
        [2, 37],
        [2, 38],
        [13, 0],
        [11, 0],
        [12, 0],
      ],
    },
    { binding: { kind: 'incidence.definition', point: 'B1', carrier: { kind: 'plane', plane: '@plane0' } }, premises: [] },
    { binding: { kind: 'incidence.definition', point: 'C', carrier: { kind: 'plane', plane: '@plane0' } }, premises: [] },
    { binding: { kind: 'incidence.definition', point: 'D1', carrier: { kind: 'plane', plane: '@plane0' } }, premises: [] },
    {
      binding: { kind: 'distance.from-volume', point: 'A', base: ['C', 'B1', 'D1'], plane: '@plane0' },
      premises: [
        [14, 0],
        [10, 0],
        [16, 0],
        [15, 0],
        [17, 0],
      ],
    },
  ],
  root: [18, 0],
} as const;

const hexLineArchive = {
  selected: ['A', 'C', 'F1'],
  planes: { '@plane0': { triple: ['A', 'B', 'C'] }, '@plane1': { triple: ['A1', 'B1', 'C1'] } },
  auxiliaries: {
    '@0': { origin: 'auxiliary', definition: { kind: 'midpoint', a: 'A', b: 'D' }, preferredName: 'O' },
    '@1': { origin: 'auxiliary', definition: { kind: 'midpoint', a: 'A1', b: 'D1' }, preferredName: 'O' },
    '@2': { origin: 'auxiliary', definition: { kind: 'foot-line', point: 'A', line: ['C', 'F1'] }, preferredName: 'H' },
  },
  applications: [
    { binding: { kind: 'source.admit', source: 'figure.edge.["A","B"]' }, premises: [] },
    { binding: { kind: 'construction.midpoint', point: '@0', a: 'A', b: 'D' }, premises: [] },
    { binding: { kind: 'definition.regular-base', source: 'figure', cycle: ['A', 'B', 'C', 'D', 'E', 'F'] }, premises: [] },
    {
      binding: { kind: 'regular.centre', cycle: ['A', 'B', 'C', 'D', 'E', 'F'], centre: '@0' },
      premises: [
        [2, 0],
        [1, 0],
      ],
    },
    {
      binding: { kind: 'regular.radius', cycle: ['A', 'B', 'C', 'D', 'E', 'F'], centre: '@0', vertex: 'A' },
      premises: [
        [2, 0],
        [3, 0],
        [0, 0],
      ],
    },
    {
      binding: { kind: 'regular.central-angle', cycle: ['A', 'B', 'C', 'D', 'E', 'F'], centre: '@0', first: 'A', second: 'C' },
      premises: [
        [2, 0],
        [3, 0],
      ],
    },
    {
      binding: { kind: 'regular.chord', cycle: ['A', 'B', 'C', 'D', 'E', 'F'], centre: '@0', first: 'A', second: 'C' },
      premises: [
        [2, 0],
        [3, 0],
        [5, 0],
        [4, 0],
      ],
    },
    { binding: { kind: 'source.admit', source: 'figure.edge.["C","C1"]' }, premises: [] },
    { binding: { kind: 'definition.prism', source: 'figure' }, premises: [] },
    { binding: { kind: 'definition.regular-base', source: 'figure', cycle: ['A1', 'B1', 'C1', 'D1', 'E1', 'F1'] }, premises: [] },
    { binding: { kind: 'incidence.definition', point: 'C1', carrier: { kind: 'plane', plane: '@plane1' } }, premises: [] },
    {
      binding: { kind: 'incidence.line-in-plane', line: ['C1', 'F1'], plane: '@plane1' },
      premises: [
        [10, 0],
        [9, 3],
      ],
    },
    {
      binding: { kind: 'perpendicular.plane-direction', normal: ['C', 'C1'], line: ['C1', 'F1'], plane: '@plane1' },
      premises: [
        [8, 50],
        [11, 0],
      ],
    },
    { binding: { kind: 'construction.midpoint', point: '@1', a: 'A1', b: 'D1' }, premises: [] },
    {
      binding: { kind: 'regular.centre', cycle: ['A1', 'B1', 'C1', 'D1', 'E1', 'F1'], centre: '@1' },
      premises: [
        [9, 0],
        [13, 0],
      ],
    },
    { binding: { kind: 'source.admit', source: 'figure.edge.["A1","B1"]' }, premises: [] },
    {
      binding: { kind: 'regular.radius', cycle: ['A1', 'B1', 'C1', 'D1', 'E1', 'F1'], centre: '@1', vertex: 'C1' },
      premises: [
        [9, 0],
        [14, 0],
        [15, 0],
      ],
    },
    {
      binding: { kind: 'regular.central-angle', cycle: ['A1', 'B1', 'C1', 'D1', 'E1', 'F1'], centre: '@1', first: 'C1', second: 'F1' },
      premises: [
        [9, 0],
        [14, 0],
      ],
    },
    {
      binding: { kind: 'regular.chord', cycle: ['A1', 'B1', 'C1', 'D1', 'E1', 'F1'], centre: '@1', first: 'C1', second: 'F1' },
      premises: [
        [9, 0],
        [14, 0],
        [17, 0],
        [16, 0],
      ],
    },
    {
      binding: { kind: 'metric.pythagoras', at: 'C1', a: 'C', b: 'F1' },
      premises: [
        [12, 0],
        [7, 0],
        [18, 0],
      ],
    },
    { binding: { kind: 'source.admit', source: 'figure.edge.["A","A1"]' }, premises: [] },
    { binding: { kind: 'incidence.definition', point: 'A1', carrier: { kind: 'plane', plane: '@plane1' } }, premises: [] },
    {
      binding: { kind: 'incidence.line-in-plane', line: ['A1', 'F1'], plane: '@plane1' },
      premises: [
        [21, 0],
        [9, 3],
      ],
    },
    {
      binding: { kind: 'perpendicular.plane-direction', normal: ['A', 'A1'], line: ['A1', 'F1'], plane: '@plane1' },
      premises: [
        [8, 48],
        [22, 0],
      ],
    },
    { binding: { kind: 'source.admit', source: 'figure.edge.["A1","F1"]' }, premises: [] },
    {
      binding: { kind: 'metric.pythagoras', at: 'A1', a: 'A', b: 'F1' },
      premises: [
        [23, 0],
        [20, 0],
        [24, 0],
      ],
    },
    { binding: { kind: 'construction.foot-line', point: 'A', line: ['C', 'F1'], foot: '@2' }, premises: [] },
    {
      binding: { kind: 'metric.foot-line-lengths', point: 'A', a: 'C', b: 'F1', foot: '@2' },
      premises: [
        [26, 0],
        [19, 0],
        [6, 0],
        [25, 0],
      ],
    },
    {
      binding: { kind: 'distance.to-line', point: 'A', line: ['C', 'F1'], foot: '@2' },
      premises: [
        [26, 0],
        [27, 1],
      ],
    },
  ],
  root: [28, 0],
} as const;

interface RenderingArchive {
  readonly selected: readonly string[];
  readonly planes: Readonly<Record<string, PlaneRecord>>;
  readonly auxiliaries: Readonly<Record<string, PointRecord>>;
  readonly applications: readonly { readonly binding: RuleBinding; readonly premises: readonly (readonly [number, number])[] }[];
  readonly root: readonly [number, number];
}

/** Alias labels keep the regression readable; admission regenerates the canonical semantic IDs. */
function renderingFixture(archived: RenderingArchive, scene: Scene, auxiliaryLimit: 3 | 4) {
  const ids = new Map<string, string>();
  const auxiliaries: Record<string, PointRecord> = {};
  const planes: Record<string, PlaneRecord> = {};
  const pointRecords: Readonly<Record<string, PointRecord>> = archived.auxiliaries;
  const planeRecords: Readonly<Record<string, PlaneRecord>> = archived.planes;
  const map = (value: unknown): unknown => {
    if (typeof value === 'string' && value.startsWith('@')) return identify(value);
    if (Array.isArray(value)) return value.map(map);
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, map(item)]));
    return value;
  };
  function identify(label: string): string {
    const previous = ids.get(label);
    if (previous) return previous;
    const point = pointRecords[label];
    if (point) {
      const definition = map(point.definition) as PointDefinition;
      const id = auxiliaryId(definition);
      ids.set(label, id);
      auxiliaries[id] = { ...point, definition };
      return id;
    }
    const plane = planeRecords[label];
    if (!plane || !('triple' in plane)) throw new Error('Unknown archived through-points plane');
    const triple = map(plane.triple) as Triple;
    const id = planeId(triple);
    ids.set(label, id);
    planes[id] = { triple };
    return id;
  }
  Object.keys(pointRecords).forEach(identify);
  Object.keys(planeRecords).forEach(identify);
  const snapshot = createFigureSnapshot(scene, archived.selected, planes, auxiliaries);
  if (!snapshot) throw new Error('Archived projection has no admitted original source');
  const apps: Application[] = [];
  for (const entry of archived.applications) {
    const binding = map(entry.binding) as RuleBinding;
    const premises = entry.premises.map(([app, output]) => ref(apps[app], output));
    const claims = entry.premises.map(([app, output]) => apps[app].outputs[output]);
    const rule = POINT_LINE_RULES.find((rule) => rule.id === binding.kind)!;
    const checked = rule.check(snapshot, binding, claims);
    if (!checked) throw new Error(`Archived rendering theorem rejected: ${binding.kind}`);
    apps.push(application(snapshot, binding, premises, checked.outputs, checked.introduces));
  }
  const input = candidate(apps, apps[archived.root[0]]);
  const checked = replay(snapshot, input.candidate, input.store, POINT_LINE_RULES, { auxiliaries: auxiliaryLimit }, FIGURE_AUTHORITY, {
    context: { method: 'synthetic', chapter: 'perpendicularity', allowBeyondSyllabus: false },
  });
  if (!checked.ok) throw new Error(checked.error);
  const root = checked.proof.applications.find((app) => app.id === checked.proof.root.app)!.outputs[checked.proof.root.output];
  if (root.kind !== 'distance-sq' && root.kind !== 'distance-to-line-sq') throw new Error('Archived distance has the wrong root');
  const question: DistanceQuestion =
    root.kind === 'distance-sq'
      ? { kind: 'distance-point-plane', point: root.point, plane: root.plane }
      : { kind: 'distance-point-line', point: root.point, line: root.line };
  return {
    snapshot,
    proof: checked.proof,
    rules: POINT_LINE_RULES,
    question,
  };
}

export function genericProjectionRenderingFixture() {
  return renderingFixture(archived, templateScene('box', { a: '2', b: '3', c: '5' }), 4);
}
export function boxCornerVolumeRenderingFixture() {
  return renderingFixture(boxVolumeArchive, templateScene('box', { a: '2', b: '3', c: '5' }), 3);
}
export function hexagonalPrismDistanceRenderingFixture() {
  return renderingFixture(hexLineArchive, templateScene('prism', { n: '6', a: '4', h: '3', origin: 'vertex' }), 3);
}
