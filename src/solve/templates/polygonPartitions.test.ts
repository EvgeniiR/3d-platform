import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { parseExact as q } from '../../math/parse';
import { v3int } from '../../math/vec3';
import { application } from '../claim/core.testSupport';
import { freezeSnapshot } from '../claim/identity';
import { PILOT_PROOF_CONTEXT } from '../claim/policy';
import type { Claim, Cycle, NamingContext, ReplayedProof, RuleBinding } from '../claim/types';
import { POLYGON_PARTITION_RULES, sectionPolygonPartition } from '../rules/polygonPartitions';
import { createMathTemplate } from './math';
import { createPolygonPartitionTemplate, polygonPartitionProfile } from './polygonPartitions';

function fixture() {
  const cycle = ['A', 'B', 'C', 'D', 'E', 'F'];
  const positions = [v3int(0, 0, 0), v3int(1, 1, 0), v3int(2, 4, 0), v3int(3, 9, 0), v3int(4, 16, 0), v3int(5, 25, 0)];
  const snapshot = freezeSnapshot({
    points: Object.fromEntries(
      cycle.map((id, i) => [id, { origin: 'given' as const, definition: { kind: 'fixed' as const, position: positions[i] } }]),
    ),
    planes: {},
    sources: {},
    reservedNames: [],
  });
  const parts = [
    ['A', 'B', 'C', 'D'],
    ['D', 'E', 'F', 'A'],
  ];
  const parent: Claim = { kind: 'convex-polygon', cycle };
  const partitionBinding: RuleBinding = { kind: 'section.polygon-partition', cycle, parts };
  const certificate = sectionPolygonPartition.check(snapshot, partitionBinding, [parent])!.outputs;
  const metric = (cycle: Cycle, value: string): Claim => ({ kind: 'polygon-area-sq', cycle, value: q(value) });
  const naming: NamingContext = {
    names: Object.fromEntries(cycle.map((id) => [id, id])),
    point: (id) => ({ id, name: id, position: positions[cycle.indexOf(id)] }),
    planeRef: () => {
      throw new Error('No planes');
    },
    plane: () => {
      throw new Error('No planes');
    },
    forApplication: () => {
      throw new Error('No grouped introductions');
    },
  };
  const render = (binding: RuleBinding, inputs: readonly Claim[]) => {
    const rule = POLYGON_PARTITION_RULES.find((r) => r.id === binding.kind)!;
    const checked = rule.check(snapshot, binding, inputs)!;
    const app = application(snapshot, binding, [], checked.outputs);
    const proof: ReplayedProof = {
      snapshot: snapshot.id,
      context: PILOT_PROOF_CONTEXT,
      root: { app: app.id, output: 0, fact: '' },
      applications: [app],
      cost: rule.cost,
      points: Object.fromEntries(cycle.map((id, i) => [id, positions[i]])),
    };
    const math = { ...createMathTemplate(snapshot, proof), premises: () => [...inputs] };
    const template = createPolygonPartitionTemplate(snapshot, proof, math);
    const context = { naming, block: { id: 'partition', applications: [app], dependsOn: [] } };
    return { app, template, context, fragment: () => template(app, context)! };
  };
  return { cycle, parts, parent, partitionBinding, certificate, metric, render };
}
afterEach(() => setAppLocale('ru'));

describe('checked polygon partition presentation', () => {
  it('prints the two proved quadrilateral areas as a named symbolic sum and exact substitution', () => {
    const f = fixture();
    const rendered = f.render({ kind: 'section.area-partition', cycle: f.cycle, parts: f.parts }, [
      f.certificate[0],
      f.metric(f.parts[0], '16'),
      f.metric(f.parts[1], '256'),
    ]);
    const ru = rendered.fragment();
    expect(ru.lines).toEqual(['S_{ABCDEF} = S_{ABCD}+S_{DEFA}', 'S_{ABCDEF} = 4+16', 'S_{ABCDEF} = 20']);
    expect(ru.segments).toEqual(
      expect.arrayContaining([
        ['D', 'A'],
        ['A', 'D'],
      ]),
    );
    expect(ru.uses).toEqual(expect.arrayContaining(f.cycle));
    expect(ru.lines.length).toBeLessThanOrEqual(polygonPartitionProfile(rendered.app, new Map())!);
    setAppLocale('en');
    const en = rendered.fragment();
    expect(en.lines).toEqual(ru.lines);
    expect(en.notes.join(' ')).not.toMatch(/[А-Яа-яЁё]/);
    expect(en.title).not.toMatch(/[А-Яа-яЁё]/);
    expect(() => rendered.template({ ...rendered.app }, rendered.context)).toThrow('outside its checked proof');
  });

  it('prints the certified subdivision even when no neighbouring theorem fits and reports wide sums honestly', () => {
    const f = fixture(),
      rendered = f.render(f.partitionBinding, [f.parent]);
    expect(rendered.fragment().lines).toEqual(['S_{ABCDEF} = S_{ABCD}+S_{DEFA}']);
    expect(rendered.fragment().segments.length).toBeGreaterThan(0);
    expect(polygonPartitionProfile(rendered.app, new Map())).toBe(1);
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const fragment = rendered.template(rendered.app, { ...rendered.context, title: '' })!;
      expect(fragment.title.trim()).not.toBe('');
      expect(fragment.lines).toEqual(['S_{ABCDEF} = S_{ABCD}+S_{DEFA}']);
      if (locale === 'en') expect([fragment.title, ...fragment.notes].join(' ')).not.toMatch(/[А-Яа-яЁё]/);
    }
    const threeParts = [f.cycle.slice(0, 3), [f.cycle[0], f.cycle[2], f.cycle[3]], [f.cycle[0], ...f.cycle.slice(3)]];
    const subdivision = f.render({ kind: 'section.polygon-partition', cycle: f.cycle, parts: threeParts }, [f.parent]);
    expect(subdivision.fragment().lines).toHaveLength(2);
    expect(polygonPartitionProfile(subdivision.app, new Map())).toBe(2);
    const wide = {
      ...rendered.app,
      binding: { kind: 'section.area-partition' as const, cycle: f.cycle, parts: Array.from({ length: 12 }, () => f.parts[0]) },
    };
    expect(polygonPartitionProfile(wide, new Map())).toBeGreaterThan(9);
    const unrelated = { ...rendered.app, binding: { kind: 'section.area-goal' as const, cycle: f.cycle, plane: 'cut' } };
    expect(polygonPartitionProfile(unrelated, new Map())).toBeNull();
    expect(rendered.template(unrelated, rendered.context)).toBeNull();
  });
});
