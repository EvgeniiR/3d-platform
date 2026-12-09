import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { parseExact as q } from '../../math/parse';
import { radDiv, radFromInt, radMul, radSquare } from '../../math/rad';
import { templateScene } from '../../test/scenes';
import { application, candidate, ref } from '../claim/core.testSupport';
import { auxiliaryId, factKey } from '../claim/identity';
import { figureFaces } from '../claim/sectionTruth';
import { planeReference, requirePlaneTriple } from '../claim/planes';
import { replay } from '../claim/replay';
import { buildRenderPlan } from '../claim/render';
import { holds, resolvePoint } from '../claim/truth';
import type {
  Application,
  Claim,
  EvidenceRef,
  NamingContext,
  ProofSnapshot,
  ReplayedProof,
  RuleBinding,
  Tetra,
  Triple,
} from '../claim/types';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { hasGeneralBase } from '../rules/figureCapabilities';
import { SOLID_MEASURE_RULES } from '../rules/solidMeasures';
import { sourceAdmit } from '../rules/pilotSources';
import { definitionBox } from '../rules/definitionBoxPrism';
import { sectionNativeFace } from '../rules/sectionIncidence';
import { sectionAreaFan } from '../rules/sectionAreas';
import { areaRightTriangle } from '../rules/triangleArea';
import { createMathTemplate, consumedSlots } from './math';
import {
  createSolidMeasuresTemplate,
  SolidMeasureRenderingLimit,
  solidMeasuresNoteProfile,
  solidMeasuresProfile,
  solidIdentityFold,
  solidEstablishedOctahedronHeights,
} from './solidMeasures';

const context = { chapter: 'volumes' as const, method: 'synthetic' as const, allowBeyondSyllabus: false as const };
function namingFor(snapshot: ProofSnapshot, proof: ReplayedProof): NamingContext {
  const naming: NamingContext = {
    names: Object.fromEntries(Object.entries(snapshot.points).map(([id, record]) => [id, record.name ?? record.preferredName ?? id])),
    point: (id) => ({ id, name: naming.names[id], position: proof.points[id] }),
    planeRef: (id) => planeReference(snapshot.planes[id]),
    plane: (id) => requirePlaneTriple(snapshot, id).map((point) => naming.point(point)),
    forApplication: () => naming,
  };
  return naming;
}
function native(kind: string, n = '4', scale = '1') {
  const scene = templateScene(kind, { n, a: `2*(${scale})`, b: `3*(${scale})`, c: `5*(${scale})`, h: `3*(${scale})` });
  const initial = createFigureSnapshot(scene, [], {}, {})!,
    figure = initial.figure!;
  if (hasGeneralBase(figure)) throw new Error('Expected a regular native fixture');
  const base =
    figure.kind === 'regular-prism' || figure.kind === 'box'
      ? figure.bottom
      : figure.kind === 'regular-pyramid'
        ? figure.base
        : figure.kind === 'regular-octahedron'
          ? figure.equator
          : figure.vertices.slice(0, 3);
  const definition = { kind: 'midpoint' as const, a: base[0], b: base[base.length / 2] ?? base[1] },
    centre = auxiliaryId(definition);
  const snapshot = createFigureSnapshot(
    scene,
    [],
    { base: { triple: [base[0], base[1], base[2]] } },
    { [centre]: { origin: 'auxiliary', definition, preferredName: 'O' } },
  )!;
  return {
    snapshot,
    figure,
    base,
    centre,
    faces: figureFaces(figure),
    vertices: [...new Set(figureFaces(figure).flat())].sort(),
    s4: radSquare(radSquare(q(scale))),
  };
}
/** Local fragment unit fixture: real theorem checks explicit inputs; it does not claim public-source replay. */
function unit(snapshot: ProofSnapshot, binding: RuleBinding, inputs: Claim[]) {
  expect(inputs.every((claim) => holds(snapshot, claim))).toBe(true);
  const rule = SOLID_MEASURE_RULES.find((rule) => rule.id === binding.kind)!;
  const checked = rule.check(snapshot, binding, inputs);
  if (!checked) throw new Error(`Rejected checked fragment fixture ${binding.kind}`);
  const app = application(snapshot, binding, [], checked.outputs, checked.introduces);
  const proof: ReplayedProof = {
    snapshot: snapshot.id,
    root: ref(app),
    applications: [app],
    cost: rule.cost,
    context,
    points: Object.fromEntries(Object.keys(snapshot.points).map((point) => [point, resolvePoint(snapshot, point)!])),
  };
  const math = { ...createMathTemplate(snapshot, proof), premises: () => inputs };
  const render = createSolidMeasuresTemplate(snapshot, proof, math),
    naming = namingFor(snapshot, proof);
  const renderContext = { naming, block: { id: 'unit', applications: [app], dependsOn: [] } };
  return { app, proof, snapshot, render, renderContext, fragment: () => render(app, renderContext)! };
}
function cube(scale = '1') {
  const f = native('cube', '4', scale),
    snapshot = f.snapshot;
  const rules = [sourceAdmit, definitionBox, sectionNativeFace, sectionAreaFan, areaRightTriangle, ...SOLID_MEASURE_RULES];
  const apps: Application[] = [],
    facts = new Map<string, EvidenceRef>();
  const add = (binding: RuleBinding, inputs: Claim[] = []) => {
    const edges = inputs.map((claim) => {
      const edge = facts.get(factKey(claim));
      if (!edge) throw new Error(`Missing actual producer ${claim.kind}`);
      return edge;
    });
    const checked = rules.find((rule) => rule.id === binding.kind)!.check(snapshot, binding, inputs);
    if (!checked) throw new Error(`Rejected native proof ${binding.kind}`);
    const app = application(snapshot, binding, edges, checked.outputs, checked.introduces);
    apps.push(app);
    app.outputs.forEach((claim, at) => {
      if (!facts.has(factKey(claim))) facts.set(factKey(claim), ref(app, at));
    });
    return app;
  };
  for (const source of Object.keys(snapshot.sources)) add({ kind: 'source.admit', source });
  add({ kind: 'definition.box', source: 'figure' });
  add({ kind: 'section.native-face', cycle: f.base, plane: 'base' });
  const length = (a: string, b: string): Claim => ({ kind: 'length-sq', segment: [a, b], value: radMul(q('4'), radSquare(q(scale))) });
  const first = add({ kind: 'area.right-triangle', triangle: ['A', 'B', 'C'], rightVertex: 'B' }, [
    { kind: 'orthogonal-directions', first: ['B', 'A'], second: ['B', 'C'] },
    length('B', 'A'),
    length('B', 'C'),
  ]);
  const second = add({ kind: 'area.right-triangle', triangle: ['A', 'C', 'D'], rightVertex: 'D' }, [
    { kind: 'orthogonal-directions', first: ['D', 'A'], second: ['D', 'C'] },
    length('D', 'A'),
    length('D', 'C'),
  ]);
  const representative = add(
    {
      kind: 'section.area-fan',
      cycle: f.base,
      triangles: [
        ['A', 'B', 'C'],
        ['A', 'C', 'D'],
      ],
    },
    [{ kind: 'convex-polygon', cycle: f.base }, first.outputs[0], second.outputs[0]],
  );
  const transferred = add({ kind: 'area.native-congruent-faces', representative: f.base, faces: f.faces }, [
    representative.outputs[0],
    length('A', 'B'),
    length('A', 'D'),
    length('A', 'A1'),
  ]);
  const root = add({ kind: 'solid.surface-sum', vertices: f.vertices, faces: f.faces }, [
    representative.outputs[0],
    ...transferred.outputs,
  ]);
  const reachable = new Set<string>();
  const visit = (app: Application) => {
    if (reachable.has(app.id)) return;
    reachable.add(app.id);
    app.premises.forEach((edge) => visit(apps.find((p) => p.id === edge.app)!));
  };
  visit(root);
  const graph = candidate(
    apps.filter((app) => reachable.has(app.id)),
    root,
  );
  const checked = replay(snapshot, graph.candidate, graph.store, rules, undefined, FIGURE_AUTHORITY, { context });
  if (!checked.ok) throw new Error(checked.error);
  const proof = checked.proof,
    app = proof.applications.find((app) => app.id === root.id)!;
  const render = createSolidMeasuresTemplate(snapshot, proof, createMathTemplate(snapshot, proof)),
    naming = namingFor(snapshot, proof),
    plan = buildRenderPlan(snapshot, proof, rules);
  const renderContext = { naming, block: plan.blocks.find((block) => block.applications.some((member) => member.id === app.id))! };
  return { snapshot, app, proof, graph, rules, render, renderContext, transferred, fragment: () => render(app, renderContext)! };
}
function budgets(f: Pick<ReturnType<typeof unit>, 'app' | 'proof' | 'snapshot' | 'fragment'>) {
  const fragment = f.fragment(),
    rows = fragment.lines.reduce((n, row) => n + row.split('\\\\').length, 0);
  expect(rows).toBeLessThanOrEqual(solidMeasuresProfile(f.app, consumedSlots(f.proof), f.proof)!);
  expect(rows).toBeLessThanOrEqual(9);
  expect(fragment.notes.join(' ').length).toBeLessThanOrEqual(solidMeasuresNoteProfile(f.app, f.snapshot)!);
  expect(fragment.notes.join(' ').length).toBeLessThanOrEqual(340);
  expect(fragment.segments.length).toBeGreaterThan(0);
  expect(fragment.segments.every(([a, b]) => a !== b && f.proof.points[a] && f.proof.points[b])).toBe(true);
  expect(`${fragment.title} ${fragment.notes.join(' ')}`).not.toMatch(/undefined|NaN/);
  return fragment;
}
afterEach(() => setAppLocale('ru'));
describe('native solid measure fragments', () => {
  it('replays a real source-derived cube surface and uses its checked congruence factor', () => {
    for (const scale of ['1/3', 'sqrt(2)', '2+sqrt(3)']) {
      const f = cube(scale);
      for (const locale of ['ru', 'en'] as const) {
        setAppLocale(locale);
        const fragment = budgets(f);
        expect(fragment.lines[0]).toContain('6\\cdot S_{ABCD}');
        expect(fragment.uses).toEqual(expect.arrayContaining(['A', 'B', 'C', 'D', 'A1', 'B1', 'C1', 'D1']));
        if (locale === 'en') expect(`${fragment.title} ${fragment.notes.join(' ')}`).not.toMatch(/[А-Яа-яЁё]/);
        const actualTransfer = f.proof.applications.find((app) => app.id === f.transferred.id)!;
        const transferredFragment = f.render(actualTransfer, {
          ...f.renderContext,
          block: { id: 'transfer', applications: [actualTransfer], dependsOn: [] },
        })!;
        expect(transferredFragment.lines).toHaveLength(4);
        expect(transferredFragment.lines[2]).toContain('i=1,\\ldots,5');
      }
      const broken = { ...f.graph.store };
      delete broken[f.transferred.id];
      expect(replay(f.snapshot, f.graph.candidate, broken, f.rules, undefined, FIGURE_AUTHORITY, { context }).ok).toBe(false);
      expect(() => f.render({ ...f.app }, f.renderContext)).toThrow('outside its checked proof');
    }
  });

  it('folds a triangle identity only into its actual earlier measured producer', () => {
    const f = cube(),
      parent = f.proof.applications.find((app) => app.rule === 'area.right-triangle')!;
    const input = parent.outputs[0];
    if (input.kind !== 'triangle-area-sq') throw Error('Expected measured triangle');
    const binding = { kind: 'area.triangle-polygon' as const, cycle: input.triangle },
      rule = SOLID_MEASURE_RULES.find((rule) => rule.id === binding.kind)!,
      checked = rule.check(f.snapshot, binding, [input])!;
    const lift = application(f.snapshot, binding, [ref(parent)], checked.outputs, checked.introduces);
    const archive = new Map([...f.proof.applications, lift].map((app) => [app.id, app])),
      reached = new Set<string>();
    const visit = (app: Application) => {
      if (reached.has(app.id)) return;
      reached.add(app.id);
      app.premises.forEach((edge) => visit(archive.get(edge.app)!));
    };
    visit(lift);
    const graph = candidate(
        [...archive.values()].filter((app) => reached.has(app.id)),
        lift,
      ),
      replayed = replay(f.snapshot, graph.candidate, graph.store, f.rules, undefined, FIGURE_AUTHORITY, { context });
    if (!replayed.ok) throw Error(replayed.error);
    const proof = replayed.proof,
      app = proof.applications.find((entry) => entry.id === lift.id)!,
      producer = proof.applications.find((entry) => entry.id === parent.id)!,
      block = { id: 'identity', applications: [producer, app], dependsOn: [] },
      render = createSolidMeasuresTemplate(f.snapshot, proof, createMathTemplate(f.snapshot, proof));
    expect(solidIdentityFold(app, proof, block.applications)).toBe(true);
    expect(solidIdentityFold(app, proof, [app, producer])).toBe(false);
    expect(solidIdentityFold(app, proof, [app])).toBe(false);
    // The other half of the square has the same numeric area, but is a different triangle.
    const other = f.proof.applications.find((entry) => entry.rule === 'area.right-triangle' && entry.id !== parent.id)!;
    const corrupt = { ...app, premises: [ref(other)] };
    expect(solidIdentityFold(corrupt, { ...proof, applications: [...proof.applications, other] }, [other, corrupt])).toBe(false);
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const fragment = render(app, { block, naming: namingFor(f.snapshot, proof) })!;
      expect(fragment.lines).toEqual([]);
      expect(fragment.notes).toEqual([]);
      expect(fragment.segments).toHaveLength(3);
      expect(fragment.uses).toEqual(expect.arrayContaining([...input.triangle]));
      expect(solidMeasuresProfile(app, consumedSlots(proof), proof, block.applications)).toBe(0);
      expect(solidMeasuresNoteProfile(app, f.snapshot, proof, block.applications)).toBe(0);
      expect(render(app, { block: { ...block, applications: [app] }, naming: namingFor(f.snapshot, proof) })!.lines).toHaveLength(1);
    }
  });

  it('names a single congruent opposite face without an ambiguous indexed family', () => {
    const f = native('box'),
      fixture = unit(f.snapshot, { kind: 'area.native-congruent-faces', representative: f.faces[0], faces: [f.faces[0], f.faces[1]] }, [
        { kind: 'polygon-area-sq', cycle: f.faces[0], value: q('36') },
      ]);
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const fragment = budgets(fixture);
      expect(fragment.lines.join(' ')).not.toMatch(/S_i|S_1/);
      expect(fragment.notes.join(' ')).not.toContain('S_i');
      expect(fragment.uses).toEqual(expect.arrayContaining([...f.faces[1]]));
    }
    expect(solidEstablishedOctahedronHeights(fixture.app, fixture.proof)).toBe(false);
  });

  it('renders all six checked leaf forms with exact rational, radical and nested-root data', () => {
    for (const scale of ['1/3', 'sqrt(2)']) {
      const fixtures: ReturnType<typeof unit>[] = [];
      const tetra = native('tetrahedron', '3', scale),
        triangle: Triple = [tetra.faces[0][0], tetra.faces[0][1], tetra.faces[0][2]],
        vertices = tetra.vertices as unknown as Tetra;
      fixtures.push(
        unit(tetra.snapshot, { kind: 'area.triangle-polygon', cycle: triangle }, [
          { kind: 'triangle-area-sq', triangle, value: radMul(q('3'), tetra.s4) },
        ]),
      );
      fixtures.push(
        unit(tetra.snapshot, { kind: 'solid.tetrahedron-volume', vertices }, [
          { kind: 'tetra-volume-sq', tetra: vertices, value: radMul(q('8/9'), radMul(tetra.s4, radSquare(q(scale)))) },
        ]),
      );
      for (const n of ['4', '6', '8', '12']) {
        const prism = native('prism', n, scale),
          area = radMul(q({ '4': '16', '6': '108', '8': '64*(3+2*sqrt(2))', '12': '144*(7+4*sqrt(3))' }[n]!), prism.s4);
        fixtures.push(
          unit(prism.snapshot, { kind: 'area.regular-fan', cycle: prism.base, centre: prism.centre }, [
            { kind: 'regular-polygon', cycle: prism.base },
            { kind: 'polygon-centre', point: prism.centre, cycle: prism.base },
            {
              kind: 'triangle-area-sq',
              triangle: [prism.centre, prism.base[0], prism.base[1]],
              value: radDiv(area, radFromInt(Number(n) ** 2))!,
            },
          ]),
        );
        const pyramid = native('pyramid', n, scale),
          lateral = radMul(q({ '4': '10', '6': '12', '8': '12+2*sqrt(2)', '12': '16+4*sqrt(3)' }[n]!), pyramid.s4);
        fixtures.push(
          unit(pyramid.snapshot, { kind: 'area.native-congruent-faces', representative: pyramid.faces[1], faces: pyramid.faces.slice(1) }, [
            { kind: 'polygon-area-sq', cycle: pyramid.faces[1], value: lateral },
          ]),
        );
        fixtures.push(
          unit(
            pyramid.snapshot,
            { kind: 'solid.surface-sum', vertices: pyramid.vertices, faces: pyramid.faces },
            pyramid.faces.map((cycle, i): Claim => ({ kind: 'polygon-area-sq', cycle, value: i ? lateral : area })),
          ),
        );
      }
      const octa = native('octahedron', '4', scale);
      if (octa.figure.kind !== 'regular-octahedron') throw new Error('Octahedron required');
      fixtures.push(
        unit(
          octa.snapshot,
          {
            kind: 'solid.octahedron-volume',
            vertices: octa.vertices,
            equator: octa.figure.equator,
            poles: octa.figure.poles,
            centre: octa.centre,
            plane: 'base',
          },
          [
            { kind: 'polygon-area-sq', cycle: octa.base, value: radMul(q('16'), octa.s4) },
            ...[...octa.base, octa.centre].map((point): Claim => ({ kind: 'in-plane', point, plane: 'base' })),
            ...octa.figure.poles.flatMap((pole): Claim[] => [
              { kind: 'line-perp-plane', line: [pole, octa.centre], plane: 'base' },
              { kind: 'length-sq', segment: [pole, octa.centre], value: radMul(q('2'), radSquare(q(scale))) },
            ]),
          ],
        ),
      );
      for (const f of fixtures)
        for (const longNames of [false, true])
          for (const locale of ['ru', 'en'] as const) {
            if (longNames)
              Object.assign(
                f.renderContext.naming.names,
                Object.fromEntries(Object.keys(f.snapshot.points).map((id, i) => [id, `TeacherAuthoredVertex${i}_123456789`])),
              );
            setAppLocale(locale);
            const fragment = budgets(f);
            if (locale === 'en') expect(`${fragment.title} ${fragment.notes.join(' ')}`).not.toMatch(/[А-Яа-яЁё]/);
            if (f.app.binding.kind === 'solid.surface-sum') {
              expect(fragment.lines[0]).toContain('\\sum_');
              expect(fragment.notes.join(' ')).not.toMatch(/congruen|равенства граней/);
            }
          }
    }
  });

  it('keeps three numeric surface groups on bounded rows and never invents a symbolic congruence factor', () => {
    const f = native('box');
    const values = ['36', '36', '100', '225', '100', '225'];
    const fixture = unit(
      f.snapshot,
      { kind: 'solid.surface-sum', vertices: f.vertices, faces: [...f.faces].reverse() },
      [...f.faces].reverse().map((cycle, i): Claim => ({ kind: 'polygon-area-sq', cycle, value: q([...values].reverse()[i]) })),
    );
    const fragment = budgets(fixture);
    expect(fragment.lines[0]).toBe('S=\\sum_{i=1}^{6}S_i');
    expect(
      fragment.lines.filter((line) => line.includes('+')).every((line) => line.split('+').length <= (line.startsWith('\\qquad') ? 3 : 2)),
    ).toBe(true);
    expect(fragment.lines.at(-1)).toBe('S=62');
    expect(solidMeasuresProfile({ ...fixture.app, binding: { kind: 'source.admit', source: 'figure' } }, new Map())).toBeNull();
  });
  it('keeps a many-radical surface certificate valid and reports the separate printing limit', () => {
    const scale = '1+sqrt(2)+sqrt(3)+sqrt(5)+sqrt(7)+sqrt(11)+sqrt(13)';
    const f = native('cube', '4', scale),
      area = radMul(q('16'), f.s4);
    const checked = unit(
      f.snapshot,
      { kind: 'solid.surface-sum', vertices: f.vertices, faces: f.faces },
      f.faces.map((cycle): Claim => ({ kind: 'polygon-area-sq', cycle, value: area })),
    );
    expect(checked.app.outputs[0].kind).toBe('solid-surface-area');
    expect(solidMeasuresProfile(checked.app, consumedSlots(checked.proof), checked.proof)).toBe(9);
    expect(holds(f.snapshot, checked.app.outputs[0])).toBe(true);
    expect(() => checked.fragment()).toThrow(SolidMeasureRenderingLimit);
    try {
      checked.fragment();
    } catch (error) {
      expect(error).toBeInstanceOf(SolidMeasureRenderingLimit);
      const diagnostic = error as SolidMeasureRenderingLimit;
      expect(diagnostic.code).toBe('solid-measure-rendering-limit');
      expect(diagnostic.summands).toBeGreaterThan(16);
      expect(diagnostic.requiredRows).toBeGreaterThan(9);
    }
  });
});
