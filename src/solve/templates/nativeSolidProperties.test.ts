import { afterEach, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { parseExact as q } from '../../math/parse';
import { templateScene } from '../../test/scenes';
import { application, candidate, ref } from '../claim/core.testSupport';
import { auxiliaryId, factKey, stableKey } from '../claim/identity';
import { planeReference, requirePlaneTriple } from '../claim/planes';
import { buildRenderPlan } from '../claim/render';
import { replay } from '../claim/replay';
import { resolvePoint } from '../claim/truth';
import type { Application, Claim, EvidenceRef, NamingContext, ProofSnapshot, ReplayedProof, RuleBinding, RuleSpec } from '../claim/types';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { definitionOctahedron } from '../rules/definitionOctahedron';
import { constructionMidpoint } from '../rules/pilotSquarePyramid';
import { sourceAdmit } from '../rules/pilotSources';
import { sectionPlaneDefinition } from '../rules/sectionIncidence';
import { definitionNativeRectangle, octahedronCentralAxes, NATIVE_SOLID_PROPERTY_RULES } from '../rules/nativeSolidProperties';
import { createMathNames, createMathTemplate } from './math';
import {
  createNativeSolidPropertiesTemplate,
  nativeSolidPropertiesNoteProfile,
  nativeSolidPropertiesProfile,
} from './nativeSolidProperties';

afterEach(() => setAppLocale('ru'));
const context = { chapter: 'volumes', method: 'synthetic', allowBeyondSyllabus: false } as const;
const rules = [definitionOctahedron, constructionMidpoint, sourceAdmit, sectionPlaneDefinition, ...NATIVE_SOLID_PROPERTY_RULES];
function builder(snapshot: ProofSnapshot) {
  const apps: Application[] = [],
    evidence = new Map<string, EvidenceRef>();
  const add = (rule: RuleSpec, binding: RuleBinding, inputs: readonly Claim[] = []) => {
    const checked = rule.check(snapshot, binding, inputs);
    if (!checked) throw Error(`Invalid render fixture ${binding.kind}`);
    const refs = inputs.map((claim) => {
      const found = evidence.get(factKey(claim));
      if (!found) throw Error('Missing actual producer');
      return found;
    });
    const app = application(snapshot, binding, refs, checked.outputs, checked.introduces);
    apps.push(app);
    app.outputs.forEach((claim, slot) => evidence.set(factKey(claim), ref(app, slot)));
    return app;
  };
  return { apps, add };
}
function renderFixture(snapshot: ProofSnapshot, proof: ReplayedProof) {
  const app = proof.applications.find((a) => a.id === proof.root.app)!;
  const naming: NamingContext = {
    names: Object.fromEntries(Object.entries(snapshot.points).map(([id, record]) => [id, record.name ?? record.preferredName ?? id])),
    point: (id) => ({ id, name: naming.names[id], position: proof.points[id] }),
    planeRef: (id) => planeReference(snapshot.planes[id]),
    plane: (id) => requirePlaneTriple(snapshot, id).map((point) => naming.point(point)),
    forApplication: () => naming,
  };
  const block = buildRenderPlan(snapshot, proof, rules).blocks.find((block) => block.applications.includes(app))!,
    math = createMathTemplate(snapshot, proof);
  return { snapshot, proof, app, naming, block, math, render: createNativeSolidPropertiesTemplate(snapshot, proof, math) };
}
function checked(snapshot: ProofSnapshot, apps: Application[]) {
  const graph = candidate(apps),
    replayed = replay(snapshot, graph.candidate, graph.store, rules, undefined, FIGURE_AUTHORITY, { context });
  if (!replayed.ok) throw Error(replayed.error);
  return renderFixture(snapshot, replayed.proof);
}
function rectangle(kind: 'box' | 'prism') {
  const scene = templateScene(kind, { n: '6', a: '2', b: '3', c: '5', h: '5' });
  scene.points.forEach((point) => {
    point.name = `Teacher ${point.name}`;
  });
  const snapshot = createFigureSnapshot(scene, [], {}, {})!,
    p = builder(snapshot);
  p.add(definitionNativeRectangle, {
    kind: 'definition.native-rectangle',
    cycle: kind === 'box' ? ['A', 'B', 'C', 'D'] : ['A', 'B', 'B1', 'A1'],
  });
  return checked(snapshot, p.apps);
}
function axes(authored: boolean) {
  const scene = templateScene('octahedron', { a: '3' }),
    definition = { kind: 'midpoint' as const, a: 'C', b: 'A' },
    centre = authored ? 'GivenO' : auxiliaryId(definition);
  if (authored) scene.points.push({ id: centre, name: 'Teacher O', role: 'aux', def: { kind: 'on-line', a: 'C', b: 'A', t: '1/2' } });
  const snapshot = createFigureSnapshot(
      scene,
      authored ? [centre] : [],
      { equator: { triple: ['A', 'B', 'C'] } },
      authored ? {} : { [centre]: { origin: 'auxiliary', definition, preferredName: 'O' } },
    )!,
    p = builder(snapshot);
  const native = p.add(definitionOctahedron, { kind: 'definition.octahedron', source: 'figure' });
  const midpoint = authored
    ? p.add(sourceAdmit, { kind: 'source.admit', source: `definition.${centre}` })
    : p.add(constructionMidpoint, { kind: 'construction.midpoint', point: centre, a: 'C', b: 'A' });
  p.add(sectionPlaneDefinition, { kind: 'section.plane-definition', plane: 'equator' });
  const inputs: Claim[] = [
    ...native.outputs.filter((claim) => claim.kind === 'square'),
    midpoint.outputs[0],
    ...['A', 'B', 'C', 'D'].map((point): Claim => ({ kind: 'in-plane', point, plane: 'equator' })),
  ];
  p.add(
    octahedronCentralAxes,
    { kind: 'octahedron.central-axes', equator: ['A', 'B', 'C', 'D'], poles: ['S', 'S1'], centre, plane: 'equator' },
    inputs,
  );
  return checked(snapshot, p.apps);
}

it('renders both source-authorized leaves in RU and EN with bounded rows, reasons and semantic cues', () => {
  for (const f of [rectangle('box'), rectangle('prism'), axes(false), axes(true)]) {
    const before = stableKey([f.snapshot, f.proof]);
    let rows: readonly string[] | undefined;
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const used: string[] = [],
        fragment = f.render(f.app, { block: f.block, naming: f.naming, onUse: (id) => used.push(id) })!;
      expect(fragment.lines.flatMap((row) => row.split('\\\\')).length).toBeLessThanOrEqual(
        nativeSolidPropertiesProfile(f.app, new Map())!,
      );
      expect(fragment.lines.every((row) => !row.includes('+'))).toBe(true);
      expect(fragment.notes.join(' ').length).toBeLessThanOrEqual(nativeSolidPropertiesNoteProfile(f.app)!);
      expect(fragment.notes.join(' ').length).toBeLessThanOrEqual(340);
      expect(fragment.segments.length).toBeGreaterThan(0);
      expect(new Set(fragment.uses)).toEqual(new Set(used));
      if (f.app.binding.kind === 'definition.native-rectangle') {
        expect(fragment.uses).toEqual(expect.arrayContaining([...f.app.binding.cycle]));
        expect(fragment.lines).toHaveLength(1);
        expect(fragment.lines[0]).toContain('90^\\circ');
        expect(fragment.notes.join(' ')).toMatch(locale === 'ru' ? /прямоугольниками/ : /rectangles/);
      } else if (f.app.binding.kind === 'octahedron.central-axes') {
        expect(fragment.uses).toEqual(expect.arrayContaining([...f.app.binding.equator, ...f.app.binding.poles, f.app.binding.centre]));
        expect(fragment.planes).toEqual(['equator']);
        expect(fragment.lines).toHaveLength(7);
        expect(fragment.lines.filter((row) => row.includes('\\perp'))).toHaveLength(4);
        expect(f.math.premises(f.app)[3]).toEqual({ kind: 'division', point: f.app.binding.centre, a: 'C', b: 'A', t: q('1/2') });
        expect(fragment.notes.join(' ')).toMatch(locale === 'ru' ? /двум пересекающимся/ : /two intersecting/);
      }
      if (locale === 'en') {
        expect(fragment.title + fragment.notes.join(' ')).not.toMatch(/[А-Яа-яЁё]/);
        expect(fragment.lines).toEqual(rows);
      } else rows = fragment.lines;
    }
    expect(stableKey([f.snapshot, f.proof])).toBe(before);
    expect(() => f.render({ ...f.app }, { block: f.block, naming: f.naming })).toThrow('outside its checked proof');
  }
});

it('preserves an explicitly checked semantic plane without substituting a point triple', () => {
  // Isolated typed-premise rendering fixture; production ancestry is covered by the fixtures above.
  const scene = templateScene('octahedron', { a: '3' });
  scene.points.push({ id: 'O', name: 'Teacher O', role: 'aux', def: { kind: 'midpoint', a: 'C', b: 'A' } });
  ['A', 'B', 'C'].forEach((point, i) =>
    scene.points.push({ id: `H${i}`, name: `H${i}`, role: 'aux', def: { kind: 'midpoint', a: 'S', b: point } }),
  );
  const snapshot = createFigureSnapshot(
    scene,
    ['O', 'H0', 'H1', 'H2'],
    { equator: { definition: { form: 'parallel-plane', point: 'A', reference: ['H0', 'H1', 'H2'] } } },
    {},
  )!;
  const binding: Extract<RuleBinding, { kind: 'octahedron.central-axes' }> = {
    kind: 'octahedron.central-axes',
    equator: ['A', 'B', 'C', 'D'],
    poles: ['S', 'S1'],
    centre: 'O',
    plane: 'equator',
  };
  const native = definitionOctahedron.check(snapshot, { kind: 'definition.octahedron', source: 'figure' }, [])!;
  const inputs: Claim[] = [
    ...native.outputs.filter((claim) => claim.kind === 'square'),
    { kind: 'division', point: 'O', a: 'C', b: 'A', t: q('1/2') },
    ...binding.equator.map((point): Claim => ({ kind: 'in-plane', point, plane: 'equator' })),
  ];
  const result = octahedronCentralAxes.check(snapshot, binding, inputs)!;
  expect(result).not.toBeNull();
  const app = application(snapshot, binding, [], result.outputs),
    proof: ReplayedProof = {
      snapshot: snapshot.id,
      root: ref(app),
      applications: [app],
      cost: 2,
      context,
      points: Object.fromEntries(Object.keys(snapshot.points).map((point) => [point, resolvePoint(snapshot, point)!])),
    };
  const f = renderFixture(snapshot, proof),
    render = createNativeSolidPropertiesTemplate(snapshot, proof, { ...f.math, premises: () => inputs }),
    names = createMathNames(f.naming);
  for (const locale of ['ru', 'en'] as const) {
    setAppLocale(locale);
    const fragment = render(app, { block: f.block, naming: f.naming })!;
    expect(fragment.planes).toEqual(['equator']);
    expect(fragment.lines.at(-1)).toContain(names.plane('equator'));
    expect(fragment.lines.at(-1)).toContain('\\parallel');
  }
});

it('returns unknown profiles for unrelated applications and retains the original construction', () => {
  const f = axes(false),
    construction = f.proof.applications.find((app) => app.rule === 'construction.midpoint')!;
  expect(f.proof.applications.flatMap((app) => app.introduces)).toHaveLength(1);
  expect(f.app.introduces).toEqual([]);
  expect(nativeSolidPropertiesProfile(construction, new Map())).toBeNull();
  expect(nativeSolidPropertiesNoteProfile(construction)).toBeNull();
  expect(f.render(construction, { block: f.block, naming: f.naming })).toBeNull();
});
