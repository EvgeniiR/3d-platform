import { afterEach, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { parseExact as q } from '../../math/parse';
import { v3int } from '../../math/vec3';
import { application } from '../claim/core.testSupport';
import { freezeSnapshot } from '../claim/identity';
import { planeReference, requirePlaneTriple } from '../claim/planes';
import { PILOT_PROOF_CONTEXT } from '../claim/policy';
import { resolvePoint } from '../claim/truth';
import type { Claim, NamingContext, ReplayedProof, RuleBinding } from '../claim/types';
import { polygonProjectionConvex } from '../rules/polygonProjection';
import { createMathTemplate } from './math';
import { createPolygonProjectionTemplate, polygonProjectionProfile } from './polygonProjection';

afterEach(() => setAppLocale('ru'));
it('renders the projection convexity argument from a checked application in both locales', () => {
  const cycle = ['A', 'B', 'C'],
    projected = ['A', 'H', 'C'];
  const snapshot = freezeSnapshot({
    points: Object.fromEntries(
      (
        [
          ['A', v3int(0, 0, 0)],
          ['B', v3int(2, 0, 2)],
          ['C', v3int(0, 2, 0)],
          ['H', v3int(2, 0, 0)],
        ] as const
      ).map(([id, position]) => [id, { origin: 'given', definition: { kind: 'fixed', position } }]),
    ),
    planes: { source: { triple: ['A', 'B', 'C'] }, target: { triple: ['A', 'H', 'C'] } },
    sources: {},
    reservedNames: [],
  });
  const binding: RuleBinding = { kind: 'polygon.projection-convex', cycle, projected, first: 'source', second: 'target' };
  const inputs: Claim[] = [
    { kind: 'convex-polygon', cycle },
    ...cycle.flatMap((point, i): Claim[] => [
      { kind: 'in-plane', point, plane: 'source' },
      { kind: 'in-plane', point: projected[i], plane: 'target' },
    ]),
    { kind: 'foot-plane', point: 'B', plane: 'target', foot: 'H' },
    { kind: 'angle', target: { kind: 'planes', first: 'source', second: 'target' }, value: { cosSquared: q('1/2'), cosSign: 1 } },
  ];
  const checked = polygonProjectionConvex.check(snapshot, binding, inputs)!;
  expect(checked).not.toBeNull();
  const app = application(snapshot, binding, [], checked.outputs);
  const proof: ReplayedProof = {
    snapshot: snapshot.id,
    context: PILOT_PROOF_CONTEXT,
    root: { app: app.id, output: 0, fact: '' },
    applications: [app],
    cost: 1,
    points: Object.fromEntries(Object.keys(snapshot.points).map((id) => [id, resolvePoint(snapshot, id)!])),
  };
  const naming: NamingContext = {
    names: Object.fromEntries(Object.keys(snapshot.points).map((id) => [id, id])),
    point: (id) => ({ id, name: id, position: proof.points[id] }),
    planeRef: (id) => planeReference(snapshot.planes[id]),
    plane: (id) => requirePlaneTriple(snapshot, id).map((point) => ({ id: point, name: point, position: proof.points[point] })),
    forApplication: () => {
      throw new Error('No grouped introductions');
    },
  };
  const template = createPolygonProjectionTemplate(snapshot, proof, createMathTemplate(snapshot, proof));
  const context = { naming, block: { id: 'projection', applications: [app], dependsOn: [] } };
  setAppLocale('ru');
  const ru = template(app, context)!;
  setAppLocale('en');
  const en = template(app, context)!;
  expect(en.lines).toEqual([]);
  expect(en.segments).toEqual(ru.segments);
  expect(en.segments).toContainEqual(['B', 'H']);
  expect(en.planes).toEqual(['source', 'target']);
  expect(en.notes.join(' ')).not.toMatch(/[А-Яа-яЁё]/);
  expect(en.title).not.toMatch(/[А-Яа-яЁё]/);
  expect(en.notes.join(' ').length).toBeLessThanOrEqual(340);
  expect(en.uses).toEqual(expect.arrayContaining(['A', 'B', 'C', 'H']));
  expect(polygonProjectionProfile(app, new Map())).toBe(0);
  expect(() => template({ ...app }, context)).toThrow('outside its checked proof');
});
