import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { parseExact as q } from '../../math/parse';
import { templateScene } from '../../test/scenes';
import { application, candidate, ref } from '../claim/core.testSupport';
import { auxiliaryId, factKey } from '../claim/identity';
import { buildRenderPlan } from '../claim/render';
import { planeReference, requirePlaneTriple } from '../claim/planes';
import { replay } from '../claim/replay';
import type { Application, Claim, EvidenceRef, NamingContext, RuleBinding, Square } from '../claim/types';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { sourceAdmit } from '../rules/pilotSources';
import { definitionBox } from '../rules/definitionBoxPrism';
import { definitionRegularBase, pyramidHeightDirection, pyramidStatedHeight } from '../rules/definitionRegular';
import { constructionMidpoint } from '../rules/pilotSquarePyramid';
import { regularCentre } from '../rules/regularMetric';
import { incidenceAffine } from '../rules/pilotIncidence';
import { sectionNativeFace } from '../rules/sectionIncidence';
import { areaRightTriangle } from '../rules/triangleArea';
import { sectionAreaFan, sectionAreaRectangle } from '../rules/sectionAreas';
import { SOLID_RULES } from '../rules/solids';
import { createMathTemplate } from './math';
import { createSolidTemplate, solidFormulaProfile } from './solids';
import { physicalRows } from '../claim/stepRows';

const base: Square = ['A', 'B', 'C', 'D'];
const context = { chapter: 'volumes' as const, method: 'synthetic' as const, allowBeyondSyllabus: false as const };
const rules = [
  sourceAdmit,
  definitionBox,
  definitionRegularBase,
  pyramidHeightDirection,
  pyramidStatedHeight,
  constructionMidpoint,
  regularCentre,
  incidenceAffine,
  sectionNativeFace,
  areaRightTriangle,
  sectionAreaFan,
  sectionAreaRectangle,
  ...SOLID_RULES,
];
/** A prescribed real theorem DAG: no search, injected rule, or manufactured source fact. */
function fixture(kind = 'pyramid', side = '3', height = '5') {
  const pyramid = kind === 'pyramid';
  const scene = templateScene(kind, { n: '4', a: side, b: side, c: height, h: height });
  const definition = { kind: 'midpoint' as const, a: 'A', b: 'C' };
  const foot = pyramid ? auxiliaryId(definition) : 'A';
  const snapshot = createFigureSnapshot(
    scene,
    [],
    { base: { triple: ['A', 'B', 'C'] } },
    pyramid ? { [foot]: { origin: 'auxiliary', definition, preferredName: 'O' } } : {},
  )!;
  const apps: Application[] = [],
    facts = new Map<string, { claim: Claim; ref: EvidenceRef }>();
  const ruleFor = (binding: RuleBinding) => rules.find((rule) => rule.id === binding.kind)!;
  const add = (binding: RuleBinding, claims: readonly Claim[] = []) => {
    const inputs = claims.map((claim) => {
      const found = facts.get(factKey(claim));
      if (!found) throw new Error(`Missing prescribed premise ${claim.kind} for ${binding.kind}`);
      return found;
    });
    const checked = ruleFor(binding).check(
      snapshot,
      binding,
      inputs.map(({ claim }) => claim),
    );
    if (!checked) throw new Error(`Rejected prescribed theorem ${binding.kind}`);
    const app = application(
      snapshot,
      binding,
      inputs.map(({ ref }) => ref),
      checked.outputs,
      checked.introduces,
    );
    apps.push(app);
    app.outputs.forEach((claim, at) => {
      if (!facts.has(factKey(claim))) facts.set(factKey(claim), { claim, ref: ref(app, at) });
    });
    return app;
  };
  const measured = (a: string, b: string) =>
    [...facts.values()].find(({ claim }) => claim.kind === 'length-sq' && claim.segment.includes(a) && claim.segment.includes(b))!.claim;
  // The figure names its base plane by its triple; the facts of the definitions carry that identity.
  const basePlane = (snapshot.figure as { basePlane?: string } | undefined)?.basePlane ?? 'base';
  const membership = (point: string): Claim => ({ kind: 'in-plane', point, plane: basePlane });
  const apex = pyramid ? 'S' : 'A1';
  for (const source of Object.keys(snapshot.sources)) add({ kind: 'source.admit', source });
  let areaApp: Application;
  if (pyramid) {
    add({ kind: 'construction.midpoint', point: foot, a: 'A', b: 'C' });
    const division: Claim = { kind: 'division', point: foot, a: 'A', b: 'C', t: q('1/2') };
    add({ kind: 'definition.regular-base', source: 'figure', cycle: base });
    add({ kind: 'regular.centre', cycle: base, centre: foot }, [{ kind: 'regular-polygon', cycle: base }, division]);
    const centre: Claim = { kind: 'polygon-centre', point: foot, cycle: base };
    add({ kind: 'pyramid.height-direction', apex, centre: foot, base: basePlane }, [centre]);
    add({ kind: 'pyramid.stated-height', apex, centre: foot, base: basePlane }, [centre]);
    add({ kind: 'incidence.affine', point: foot, carrier: { kind: 'plane', plane: basePlane } }, [
      division,
      membership('A'),
      membership('C'),
    ]);
    areaApp = add({ kind: 'section.area-rectangle', cycle: base }, [
      { kind: 'square', cycle: base },
      measured('A', 'B'),
      measured('B', 'C'),
    ]);
  } else {
    add({ kind: 'definition.box', source: 'figure' });
    add({ kind: 'section.native-face', cycle: base, plane: basePlane });
    const first = add({ kind: 'area.right-triangle', triangle: ['A', 'B', 'C'], rightVertex: 'B' }, [
      { kind: 'orthogonal-directions', first: ['A', 'B'], second: ['B', 'C'] },
      measured('A', 'B'),
      measured('B', 'C'),
    ]);
    const second = add({ kind: 'area.right-triangle', triangle: ['A', 'C', 'D'], rightVertex: 'D' }, [
      { kind: 'orthogonal-directions', first: ['A', 'D'], second: ['C', 'D'] },
      measured('A', 'D'),
      measured('C', 'D'),
    ]);
    areaApp = add(
      {
        kind: 'section.area-fan',
        cycle: base,
        triangles: [
          ['A', 'B', 'C'],
          ['A', 'C', 'D'],
        ],
      },
      [{ kind: 'convex-polygon', cycle: base }, first.outputs[0], second.outputs[0]],
    );
  }
  const vertices = scene.points.map((point) => point.id);
  const root = add({ kind: pyramid ? 'solid.pyramid-volume' : 'solid.prism-volume', vertices, base, basePlane: basePlane, apex, foot }, [
    areaApp.outputs[0],
    ...[...new Set([...base, foot])].map(membership),
    { kind: 'line-perp-plane', line: [apex, foot].sort() as [string, string], plane: basePlane },
    measured(apex, foot),
  ]);
  const reachable = new Set<string>();
  const visit = (app: Application) => {
    if (reachable.has(app.id)) return;
    reachable.add(app.id);
    app.premises.forEach((edge) => visit(apps.find((a) => a.id === edge.app)!));
  };
  visit(root);
  const graph = candidate(
    apps.filter((app) => reachable.has(app.id)),
    root,
  );
  const checked = replay(snapshot, graph.candidate, graph.store, rules, undefined, FIGURE_AUTHORITY, { context });
  if (!checked.ok) throw new Error(checked.error);
  const proof = checked.proof,
    actual = proof.applications.find((app) => app.id === root.id)!;
  const render = createSolidTemplate(snapshot, proof, createMathTemplate(snapshot, proof));
  const plan = buildRenderPlan(snapshot, proof, rules);
  const naming: NamingContext = {
    names: Object.fromEntries(Object.entries(snapshot.points).map(([id, record]) => [id, record.name ?? record.preferredName ?? id])),
    point: (id) => ({ id, name: naming.names[id], position: proof.points[id] }),
    planeRef: (id) => planeReference(snapshot.planes[id]),
    plane: (id) => requirePlaneTriple(snapshot, id).map((point) => naming.point(point)),
    forApplication: () => naming,
  };
  const block = plan.blocks.find((block) => block.applications.some((app) => app.id === root.id))!;
  const renderContext = { block, naming };
  const fragment = render(actual, renderContext)!;
  return { snapshot, graph, proof, actual, fragment, render, renderContext };
}
afterEach(() => setAppLocale('ru'));

describe('native whole-solid formula fragments', () => {
  it('renders independently replayed cube, box and pyramid proofs with retained source ancestry', () => {
    for (const kind of ['cube', 'box', 'pyramid']) {
      const f = fixture(kind);
      expect(f.proof.applications.some((app) => app.rule === 'source.admit')).toBe(true);
      expect(f.proof.applications.at(-1)!.rule).toBe(kind === 'pyramid' ? 'solid.pyramid-volume' : 'solid.prism-volume');
      expect(f.fragment.lines).toHaveLength(5);
      expect(f.fragment.lines.at(-1)).toBe(kind === 'cube' ? 'V=27' : kind === 'box' ? 'V=45' : 'V=15');
      expect(f.fragment.segments.length).toBeGreaterThan(4);
      expect(f.fragment.planes).toEqual([(f.snapshot.figure as { basePlane?: string } | undefined)?.basePlane ?? 'base']);
      expect(f.fragment.uses).toEqual(
        expect.arrayContaining(
          f.actual.binding.kind === 'solid.prism-volume' || f.actual.binding.kind === 'solid.pyramid-volume'
            ? [...f.actual.binding.vertices]
            : [],
        ),
      );
      expect(f.fragment.segments.every(([a, b]) => f.proof.points[a] && f.proof.points[b])).toBe(true);
      expect(() => f.render({ ...f.actual }, f.renderContext)).toThrow('outside its checked proof');
      const damaged = { ...f.actual, premises: f.actual.premises.slice(1) };
      expect(
        replay(f.snapshot, f.graph.candidate, { ...f.graph.store, [f.actual.id]: damaged }, rules, undefined, FIGURE_AUTHORITY, { context })
          .ok,
      ).toBe(false);
    }
  });
  it('keeps exact substitution and physical rows within budget at rational and radical scales', () => {
    for (const locale of ['ru', 'en'] as const)
      for (const [side, height] of [
        ['1/3', '2/7'],
        ['sqrt(2)', 'sqrt(3)'],
        ['2+sqrt(2)', '1/2'],
      ]) {
        setAppLocale(locale);
        const f = fixture('pyramid', side, height);
        if (locale === 'en') expect(`${f.fragment.title} ${f.fragment.notes.join(' ')}`).not.toMatch(/[А-Яа-яЁё]/);
        const rows = physicalRows(f.fragment.lines);
        expect(rows).toBeLessThanOrEqual(solidFormulaProfile(f.actual, new Map())!);
        expect(rows).toBeLessThanOrEqual(9);
        expect(f.fragment.notes.join(' ').length).toBeLessThanOrEqual(340);
        expect(f.fragment.lines[3]).toMatch(/^V=/);
        expect(f.fragment.lines[3]).not.toMatch(/\\dfrac\{[^}]*\\dfrac/);
        expect(f.fragment.lines.some((line) => line.includes('NaN') || line.includes('undefined'))).toBe(false);
      }
  });
});
