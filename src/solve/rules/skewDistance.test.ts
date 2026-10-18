import { describe, expect, it } from 'vitest';
import { parseExact as q } from '../../math/parse';
import { radSquare } from '../../math/rad';
import { templateScene } from '../../test/scenes';
import { application, candidate, ref } from '../claim/core.testSupport';
import { factKey, freezeSnapshot, stableKey } from '../claim/identity';
import { replay } from '../claim/replay';
import { holds } from '../claim/truth';
import type { Application, Claim, EvidenceRef, LineRef, RuleBinding, RuleSpec } from '../claim/types';
import { angleLines, angleLinesDirections, angleCosine, parallelOnLine } from './angleMetric';
import { definitionBox } from './definitionBoxPrism';
import { distanceToLine, projectionFootLine } from './distanceReadings';
import { createFigureSnapshot, FIGURE_AUTHORITY } from './figureSources';
import { parallelPerpendicularTransfer } from './parallelTransport';
import { incidenceDefinition, incidenceLineInPlane, orthogonal, sameLine } from './pilotIncidence';
import { distancePerpendicular, metricPythagoras } from './pilotMetric';
import { sourceAdmit } from './pilotSources';
import { sectionParallelogram } from './sectionShapes';
import { volumeBaseHeight } from './tetraVolume';
import { areaRightTriangle } from './triangleArea';
import { SKEW_DISTANCE_RULES } from './skewDistance';

type Mode = 'common' | 'parallel' | 'coplanar' | 'plane' | 'volume' | 'zero';
const context = { chapter: 'volumes', method: 'synthetic', allowBeyondSyllabus: false } as const;
/** Real native admission and theorem ancestry; no source for an answer, angle or volume. */
function fixture(
  mode: Mode,
  options: { a?: string; b?: string; c?: string; reverse?: boolean; exchange?: boolean; renamed?: boolean; oblique?: boolean } = {},
) {
  const { a = '2', b = '3', c = '5', reverse = false, exchange = false, renamed = false, oblique = false } = options;
  const scene = templateScene('box', { a, b, c });
  const ids = Object.fromEntries(scene.points.map((point, i) => [point.id, renamed ? `native-${i}` : point.id]));
  if (renamed) scene.points = scene.points.map((point) => ({ ...point, id: ids[point.id], name: `Q${point.id}` })).reverse();
  const id = (name: string) => ids[name],
    edge = (a: string, b: string): LineRef => [id(a), id(b)];
  const planes = {
    base: { triple: [id('A'), id('B'), id('D')] as const },
    top: { triple: [id('A1'), id('B1'), id('D1')] as const },
    side: { triple: [id('A'), id('B'), id('A1')] as const },
  };
  const snapshot = createFigureSnapshot(scene, [], planes, {})!;
  const apps: Application[] = [],
    rules: RuleSpec[] = [];
  function add(rule: RuleSpec, binding: RuleBinding, parents: readonly EvidenceRef[] = []) {
    const inputs = parents.map((entry) => apps.find((app) => app.id === entry.app)!.outputs[entry.output]);
    const checked = rule.check(snapshot, binding, inputs);
    if (!checked) throw new Error(`Rejected native skew fixture ${binding.kind}: ${stableKey(inputs)}`);
    const app = application(snapshot, binding, parents, checked.outputs, checked.introduces);
    if (!apps.some((existing) => existing.id === app.id)) apps.push(app);
    if (!rules.some((existing) => existing.id === rule.id)) rules.push(rule);
    return app;
  }
  const get = (claim: Claim) => {
    for (const app of apps) {
      const at = app.outputs.findIndex((output) => factKey(output) === factKey(claim));
      if (at >= 0) return ref(app, at);
    }
    throw new Error(`Missing native proof ${factKey(claim)}`);
  };
  add(definitionBox, { kind: 'definition.box', source: 'figure' });
  const length = (line: LineRef) => {
    const existing = apps.flatMap((app) => app.outputs).find((claim) => claim.kind === 'length-sq' && sameLine(claim.segment, line));
    if (existing) return get(existing);
    const source = Object.entries(snapshot.sources).find(
      ([, entry]) => entry.claim.kind === 'length-sq' && sameLine(entry.claim.segment, line),
    )![0];
    return ref(add(sourceAdmit, { kind: 'source.admit', source }));
  };
  const on = (point: string, line: LineRef) =>
    ref(add(incidenceDefinition, { kind: 'incidence.definition', point, carrier: { kind: 'line', line } }));
  const inPlane = (point: string, plane: string) =>
    ref(add(incidenceDefinition, { kind: 'incidence.definition', point, carrier: { kind: 'plane', plane } }));
  const inside = (line: LineRef, plane: string) =>
    ref(
      add(
        incidenceLineInPlane,
        { kind: 'incidence.line-in-plane', line, plane },
        line.map((point) => inPlane(point, plane)),
      ),
    );
  let first = edge('A', 'B'),
    second =
      mode === 'parallel'
        ? edge('A1', 'B1')
        : mode === 'zero'
          ? edge('A', 'B')
          : mode === 'coplanar'
            ? edge('A', 'D')
            : edge('A1', oblique ? 'C1' : 'D1');
  if (reverse) {
    first = [first[1], first[0]];
    second = [second[1], second[0]];
  }
  if (exchange) [first, second] = [second, first];
  const directionAngle = () => {
    if (mode !== 'coplanar') {
      add(
        parallelPerpendicularTransfer,
        { kind: 'parallel.perpendicular-transfer', first: edge('A', 'D'), second: edge('A1', 'D1'), normal: edge('A', 'B') },
        [
          get({ kind: 'parallel-directions', first: edge('A', 'D'), second: edge('A1', 'D1') }),
          get(orthogonal(edge('A', 'D'), edge('A', 'B'))),
        ],
      );
    }
    return ref(add(angleLinesDirections, { kind: 'angle.lines-directions', first, second }, [get(orthogonal(first, second))]));
  };
  let binding: RuleBinding, parents: EvidenceRef[];
  if (mode === 'common') {
    const p = id(exchange ? 'A1' : 'A'),
      q = id(exchange ? 'A' : 'A1');
    binding = { kind: 'distance.lines-common-perpendicular', first, second, p, q };
    parents = [on(p, first), on(q, second), length([p, q]), get(orthogonal([p, q], first)), get(orthogonal([p, q], second))];
  } else if (mode === 'parallel' || mode === 'zero') {
    const point = id(mode === 'zero' || exchange ? 'A' : 'A1'),
      foot = id(exchange ? 'A1' : 'A');
    if (mode === 'zero') {
      add(
        parallelOnLine,
        { kind: 'parallel.on-line', first, second },
        first.map((point) => on(point, second)),
      );
      add(distanceToLine, { kind: 'distance.to-line', point, line: first, foot: point }, [on(point, first)]);
    } else {
      const f = add(projectionFootLine, { kind: 'projection.foot-line', point, line: first, foot }, [
        on(foot, first),
        get(orthogonal([point, foot], first)),
      ]);
      add(distanceToLine, { kind: 'distance.to-line', point, line: first, foot }, [ref(f), length([point, foot])]);
    }
    binding = { kind: 'distance.lines-parallel', first, second, point };
    parents = [
      get({ kind: 'parallel-directions', first, second }),
      on(point, second),
      get({ kind: 'distance-to-line-sq', point, line: first, value: mode === 'zero' ? q('0') : radSquare(q(c)) }),
    ];
  } else if (mode === 'coplanar') {
    binding = { kind: 'distance.lines-coplanar', first, second, plane: 'base' };
    parents = [inside(first, 'base'), inside(second, 'base'), directionAngle()];
  } else if (mode === 'plane') {
    const plane = exchange ? 'top' : 'base',
      carrier = exchange ? edge('A1', 'B1') : edge('A', 'D'),
      point = id(exchange ? 'A' : 'A1'),
      foot = id(exchange ? 'A1' : 'A');
    const metric = add(distancePerpendicular, { kind: 'distance.perpendicular', point, foot, plane }, [
      inPlane(foot, plane),
      get({ kind: 'line-perp-plane', line: [point, foot], plane }),
      length([point, foot]),
    ]);
    binding = { kind: 'distance.lines-plane', first, second, plane, carrier, point };
    parents = [
      inside(first, plane),
      inside(carrier, plane),
      get({ kind: 'parallel-directions', first: second, second: carrier }),
      on(point, second),
      directionAngle(),
      ref(metric),
    ];
  } else {
    const base = [id('A'), id('B'), id('A1')] as const;
    const area = add(areaRightTriangle, { kind: 'area.right-triangle', triangle: base, rightVertex: id('A') }, [
      get(orthogonal(edge('A', 'B'), edge('A', 'A1'))),
      length(edge('A', 'B')),
      length(edge('A', 'A1')),
    ]);
    const apex = id(oblique ? 'C1' : 'D1'),
      foot = id(oblique ? 'B1' : 'A1');
    const footMember = oblique ? get({ kind: 'in-plane', point: foot, plane: 'side' }) : inPlane(foot, 'side');
    const volume = add(volumeBaseHeight, { kind: 'volume.base-height', tetra: [apex, ...base], apex, base, basePlane: 'side', foot }, [
      ref(area),
      ...base.map((point) => inPlane(point, 'side')),
      footMember,
      get({ kind: 'line-perp-plane', line: [apex, foot], plane: 'side' }),
      length([apex, foot]),
    ]);
    let angle: EvidenceRef;
    if (oblique) {
      const diagonal = (at: string, a: string, b: string) =>
        ref(
          add(metricPythagoras, { kind: 'metric.pythagoras', at: id(at), a: id(a), b: id(b) }, [
            get(orthogonal(edge(at, a), edge(at, b))),
            length(edge(at, a)),
            length(edge(at, b)),
          ]),
        );
      const ac = diagonal('B', 'A', 'C');
      diagonal('B1', 'A1', 'C1');
      const rays = add(angleCosine, { kind: 'angle.cosine', at: id('A'), a: id('B'), b: id('C') }, [
        length(edge('A', 'B')),
        ac,
        length(edge('B', 'C')),
      ]);
      const parallel = add(sectionParallelogram, { kind: 'section.parallelogram', cycle: [id('A'), id('A1'), id('C1'), id('C')] }, [
        get({ kind: 'equal-directed-segments', first: edge('A', 'A1'), second: edge('C', 'C1') }),
      ]);
      const relation = ref(
        parallel,
        parallel.outputs.findIndex((claim) => claim.kind === 'equal-directed-segments' && sameLine(claim.first, edge('A', 'C'))),
      );
      angle = ref(
        add(angleLines, { kind: 'angle.lines', first, second, at: id('A'), a: id(exchange ? 'C' : 'B'), b: id(exchange ? 'B' : 'C') }, [
          relation,
          ref(rays),
        ]),
      );
    } else angle = directionAngle();
    binding = { kind: 'distance.lines-volume', first, second };
    parents = [ref(volume), length(first), length(second), angle];
  }
  const rule = SKEW_DISTANCE_RULES.find((rule) => rule.id === binding.kind)!;
  const root = add(rule, binding, parents),
    visited = new Set<string>();
  function visit(app: Application) {
    if (visited.has(app.id)) return;
    visited.add(app.id);
    app.premises.forEach((p) => visit(apps.find((a) => a.id === p.app)!));
  }
  visit(root);
  const graph = candidate(
    apps.filter((app) => visited.has(app.id)),
    root,
  );
  const checked = replay(snapshot, graph.candidate, graph.store, rules, undefined, FIGURE_AUTHORITY, { context });
  if (!checked.ok) throw new Error(checked.error);
  const premises = parents.map((p) => graph.store[p.app].outputs[p.output]);
  return {
    snapshot,
    root,
    rule,
    binding,
    premises,
    graph,
    proof: checked.proof,
    rules,
    expected: mode === 'zero' || mode === 'coplanar' ? q('0') : radSquare(q(c)),
  };
}

describe('typed line-pair distance readings', () => {
  it('replays each reading through native incidence, direction, metric and independent volume producers', () => {
    for (const mode of ['common', 'parallel', 'coplanar', 'plane', 'volume', 'zero'] as const) {
      const f = fixture(mode);
      expect(f.root.outputs).toEqual([
        { kind: 'distance-between-lines-sq', first: f.binding.first, second: f.binding.second, value: f.expected },
      ]);
      expect(f.root.introduces).toEqual([]);
      expect(holds(f.snapshot, f.root.outputs[0])).toBe(true);
      for (const app of f.proof.applications.filter((app) => app.id !== f.root.id)) {
        const store = { ...f.graph.store };
        delete store[app.id];
        expect(replay(f.snapshot, f.graph.candidate, store, f.rules, undefined, FIGURE_AUTHORITY, { context }).ok, app.rule).toBe(false);
      }
      for (let at = 0; at < f.premises.length; at++) {
        expect(
          f.rule.check(
            f.snapshot,
            f.binding,
            f.premises.filter((_, i) => i !== at),
          ),
          `${mode} missing ${at}`,
        ).toBeNull();
        const facts = f.premises.filter((_, i) => i !== at).map((claim) => ({ claim, key: factKey(claim) }));
        expect([
          ...f.rule.propose({ snapshot: f.snapshot, facts, requestedLines: [f.binding.first, f.binding.second], spend: () => true }),
        ]).toEqual([]);
      }
      expect(replay(f.snapshot, f.graph.candidate, f.graph.store, f.rules, undefined, { validate: () => false }, { context }).ok).toBe(
        false,
      );
    }
  });
  it('preserves endpoint reversal, line exchange and native IDs over positive exact scales', () => {
    for (const mode of ['common', 'parallel', 'coplanar', 'plane', 'volume'] as const)
      for (const c of ['1/3', 'sqrt(2)'])
        for (const reverse of [false, true])
          for (const exchange of [false, true]) {
            const f = fixture(mode, { a: '3/2', b: '4/3', c, reverse, exchange, renamed: true });
            expect(holds(f.snapshot, f.root.outputs[0])).toBe(true);
            expect(f.root.outputs[0]).toMatchObject({ value: f.expected });
            expect(factKey(f.root.outputs[0])).toBe(
              factKey({
                kind: 'distance-between-lines-sq',
                first: [f.binding.second[1], f.binding.second[0]],
                second: [f.binding.first[1], f.binding.first[0]],
                value: f.expected,
              }),
            );
          }
  });
  it('uses a proved nonright angle and the actual endpoint tetrahedron in the volume identity', () => {
    for (const exchange of [false, true]) {
      const f = fixture('volume', { a: '2', b: '3', c: '5/3', oblique: true, exchange });
      expect(f.premises.at(-1)).toMatchObject({ kind: 'angle', value: { cosSquared: q('4/13') } });
      expect(f.root.outputs[0]).toMatchObject({ value: q('25/9') });
      expect(f.proof.applications.some((app) => app.rule === 'volume.base-height')).toBe(true);
      expect(f.proof.applications.some((app) => app.rule === 'angle.cosine')).toBe(true);
    }
  });
  it('rejects zero rays, wrong semantic witnesses and unsupported incidence-only variants', () => {
    const common = fixture('common');
    expect(
      common.rule.check(
        common.snapshot,
        { ...common.binding, p: common.binding.first[0], q: common.binding.first[0] } as RuleBinding,
        common.premises,
      ),
    ).toBeNull();
    const copied = freezeSnapshot({ ...common.snapshot, points: { ...common.snapshot.points, Copy: common.snapshot.points.A } });
    expect(common.rule.check(copied, { ...common.binding, p: 'Copy' } as RuleBinding, common.premises)).toBeNull();
    for (const mode of ['coplanar', 'plane', 'volume'] as const) {
      const f = fixture(mode);
      const noAngle = f.premises.map((claim): Claim =>
        claim.kind === 'angle' ? { kind: 'not-parallel-directions', first: f.binding.first, second: f.binding.second } : claim,
      );
      if (mode === 'plane') expect(f.rule.check(f.snapshot, f.binding, noAngle)).not.toBeNull();
      else expect(f.rule.check(f.snapshot, f.binding, noAngle)).toBeNull();
      const parallel = f.premises.map((claim) =>
        claim.kind === 'angle' ? { ...claim, value: { cosSquared: q('1'), cosSign: 1 as const } } : claim,
      );
      expect(f.rule.check(f.snapshot, f.binding, parallel)).toBeNull();
      expect(f.rule.check(f.snapshot, { ...f.binding, first: ['A', 'A'] } as RuleBinding, f.premises)).toBeNull();
    }
    const v = fixture('volume');
    for (const value of ['0', '-1', '37'])
      expect(
        v.rule.check(
          v.snapshot,
          v.binding,
          v.premises.map((claim) => (claim.kind === 'tetra-volume-sq' ? { ...claim, value: q(value) } : claim)),
        ),
      ).toBeNull();
    expect(
      v.rule.check(
        v.snapshot,
        v.binding,
        v.premises.map((claim): Claim => (claim.kind === 'tetra-volume-sq' ? { ...claim, tetra: ['A', 'B', 'A1', 'B1'] } : claim)),
      ),
    ).toBeNull();
  });
  it('charges deterministic finite joins, honors requested carriers and preserves frozen metadata', () => {
    const expected = [
      [0, 'definition', 'perpendicularity'],
      [1, 'stereometry', 'parallelism'],
      [0, 'definition', 'perpendicularity'],
      [1, 'stereometry', 'parallelism'],
      [1, 'formula', 'volumes'],
    ];
    SKEW_DISTANCE_RULES.forEach((rule, at) => expect([rule.cost, rule.family, rule.chapter]).toEqual(expected[at]));
    for (const mode of ['common', 'parallel', 'coplanar', 'plane', 'volume'] as const) {
      const f = fixture(mode),
        carriers = [f.binding.first, f.binding.second];
      const propose = (reverse: boolean, budget: number, requestedLines: readonly LineRef[] = carriers) => {
        let spent = 0;
        const facts = (reverse ? [...f.premises].reverse() : f.premises).map((claim) => ({ claim, key: factKey(claim) }));
        const proposals = [...f.rule.propose({ snapshot: f.snapshot, facts, requestedLines, spend: () => ++spent <= budget })];
        expect(spent).toBeLessThanOrEqual(budget + 1);
        return proposals;
      };
      expect(propose(false, 1000).length).toBeGreaterThan(0);
      expect(propose(false, 1000)).toEqual(propose(true, 1000));
      expect(propose(false, 1000, [['A', 'A1']])).toEqual([]);
      for (const budget of [0, 1, 4, 8]) propose(false, budget);
    }
  });
});
