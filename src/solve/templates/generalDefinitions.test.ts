import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { escapeName, radToTex } from '../../math/format';
import { templateScene } from '../../test/scenes';
import { application, candidate, ref } from '../claim/core.testSupport';
import { auxiliaryId } from '../claim/identity';
import { planeReference, requirePlaneTriple } from '../claim/planes';
import { buildRenderPlan } from '../claim/render';
import { replay } from '../claim/replay';
import type { Application, EvidenceRef, NamingContext, RuleBinding, RuleSpec } from '../claim/types';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import {
  definitionGeneralBase,
  definitionGeneralExtrusion,
  definitionGeneralHeight,
  GENERAL_DEFINITION_RULES,
} from '../rules/generalDefinitions';
import { incidenceAffine, incidenceDefinition } from '../rules/pilotIncidence';
import { constructionMidpoint } from '../rules/pilotSquarePyramid';
import { sectionDiagonalMidpoints } from '../rules/sectionShapes';
import { createMathTemplate, consumedSlots } from './math';
import { generalDefinitionsNoteProfile, generalDefinitionsProfile, renderGeneralDefinitions } from './generalDefinitions';

const rules = [...GENERAL_DEFINITION_RULES, incidenceDefinition, incidenceAffine, constructionMidpoint, sectionDiagonalMidpoints];
const context = { chapter: 'polyhedra', method: 'synthetic', allowBeyondSyllabus: false } as const;
function fixture(kind: string, leafKind: 'base' | 'extrusion' | 'height', scale = '1', slot = 0) {
  const centre = kind === 'parallelogram-pyramid' && leafKind === 'height';
  const scene = templateScene(kind, {
    a: `5*(${scale})`,
    b: `7*(${scale})`,
    h: `3*(${scale})`,
    angle: '60',
    foot: kind === 'parallelogram-pyramid' ? 'center' : 'A',
  });
  const definition = { kind: 'midpoint', a: 'A', b: 'C' } as const,
    foot = centre ? auxiliaryId(definition) : 'A';
  scene.points.forEach((p) => {
    p.name = `${p.id}7`;
  });
  const snapshot = createFigureSnapshot(
    scene,
    [],
    { base: { triple: ['A', 'B', 'C'], displayOrder: ['C', 'A', 'B'] } },
    centre ? { [foot]: { origin: 'auxiliary', definition, preferredName: 'O8' } } : {},
  )!;
  const source = snapshot.figure;
  if (!source || (source.kind !== 'general-prism' && source.kind !== 'general-pyramid')) throw new Error('General source required');
  const apps: Application[] = [];
  const add = (rule: RuleSpec, binding: RuleBinding, premises: EvidenceRef[] = []) => {
    const result = rule.check(
      snapshot,
      binding,
      premises.map((p) => apps.find((a) => a.id === p.app)!.outputs[p.output]),
    );
    if (!result) throw new Error(`Rejected template fixture ${rule.id}`);
    const app = application(snapshot, binding, premises, result.outputs, result.introduces);
    apps.push(app);
    return app;
  };
  const member = (point: string) =>
    add(incidenceDefinition, { kind: 'incidence.definition', point, carrier: { kind: 'plane', plane: source.basePlane } });
  let leaf: Application;
  if (leafKind === 'base') leaf = add(definitionGeneralBase, { kind: 'definition.general-base', source: 'figure' });
  else if (leafKind === 'extrusion') leaf = add(definitionGeneralExtrusion, { kind: 'definition.general-extrusion', source: 'figure' });
  else {
    let premises: EvidenceRef[];
    if (centre) {
      const shape = add(definitionGeneralBase, { kind: 'definition.general-base', source: 'figure' });
      const mid = add(constructionMidpoint, { kind: 'construction.midpoint', point: foot, a: 'A', b: 'C' });
      const other = add(sectionDiagonalMidpoints, { kind: 'section.diagonal-midpoints', cycle: ['A', 'B', 'C', 'D'], point: foot }, [
        ref(shape),
        ref(mid),
      ]);
      const a = member('A'),
        c = member('C');
      const incidence = add(
        incidenceAffine,
        { kind: 'incidence.affine', point: foot, carrier: { kind: 'plane', plane: source.basePlane } },
        [ref(mid), ref(a), ref(c)],
      );
      premises = [ref(shape), ref(mid), ref(other), ref(incidence)];
    } else premises = [ref(member(foot))];
    leaf = add(
      definitionGeneralHeight,
      {
        kind: 'definition.general-height',
        apex: source.kind === 'general-prism' ? source.top[0] : source.apex,
        foot,
        base: source.basePlane,
      },
      premises,
    );
  }
  const graph = candidate(apps);
  graph.candidate = { ...graph.candidate, root: ref(leaf, slot) };
  const checked = replay(snapshot, graph.candidate, graph.store, rules, undefined, FIGURE_AUTHORITY, { context });
  if (!checked.ok) throw new Error(checked.error);
  const proof = checked.proof,
    actual = proof.applications.find((a) => a.id === leaf.id)!;
  const naming: NamingContext = {
    names: Object.fromEntries(Object.entries(snapshot.points).map(([id, r]) => [id, r.name ?? r.preferredName ?? id])),
    point: (id) => ({ id, name: naming.names[id], position: proof.points[id] }),
    planeRef: (id) => planeReference(snapshot.planes[id]),
    plane: (id) => requirePlaneTriple(snapshot, id).map((p) => naming.point(p)),
    forApplication: () => naming,
  };
  const plan = buildRenderPlan(snapshot, proof, rules),
    block = plan.blocks.find((b) => b.applications.some((a) => a.id === leaf.id))!;
  const math = createMathTemplate(snapshot, proof);
  return {
    snapshot,
    proof,
    actual,
    foot,
    math,
    render: renderGeneralDefinitions(snapshot, proof, math),
    renderContext: { naming, block },
    plan,
  };
}
afterEach(() => setAppLocale('ru'));
describe('paired source-authorized general definition fragments', () => {
  it('prints every consumed directed output pair with its native objects and nine or fewer rows', () => {
    for (const [kind, leafKind] of [
      ['parallelepiped', 'base'],
      ['parallelogram-pyramid', 'base'],
      ['general-prism', 'extrusion'],
      ['parallelepiped', 'extrusion'],
    ] as const) {
      const f = fixture(kind, leafKind),
        paired: string[][] = [];
      for (const locale of ['ru', 'en'] as const) {
        setAppLocale(locale);
        const fragment = f.render(f.actual, f.renderContext)!;
        paired.push([...fragment.lines]);
        expect(fragment.lines.length).toBe(generalDefinitionsProfile(f.actual, consumedSlots(f.proof)));
        expect(fragment.lines.reduce((n, row) => n + row.split('\\\\').length, 0)).toBeLessThanOrEqual(9);
        expect(fragment.notes.join(' ').length).toBeLessThanOrEqual(generalDefinitionsNoteProfile(f.actual, f.snapshot)!);
        expect(fragment.notes.join(' ').length).toBeLessThanOrEqual(340);
        expect(fragment.lines.every((row) => !/[+−]|undefined|NaN/.test(row))).toBe(true);
        for (const [at, output] of f.actual.outputs.entries()) {
          if (
            f.actual.binding.kind === 'definition.general-extrusion' &&
            !consumedSlots(f.proof).get(f.actual.id)?.has(at) &&
            !consumedSlots(f.proof)
              .get(f.actual.id)
              ?.has(at + 1)
          )
            continue;
          if (output.kind === 'shape') for (const id of output.cycle) expect(fragment.uses).toContain(id);
          if (output.kind === 'equal-directed-segments') {
            const named = (ids: readonly string[]) => ids.map((id) => escapeName(f.renderContext.naming.names[id])).join('');
            expect(fragment.lines.join(' ')).toContain(
              `\\overrightarrow{${named(output.first)}}=\\overrightarrow{${named(output.second)}}`,
            );
            for (const id of [...output.first, ...output.second]) expect(fragment.uses).toContain(id);
          }
        }
        expect(fragment.segments.every(([a, b]) => a !== b && f.proof.points[a] && f.proof.points[b])).toBe(true);
        if (locale === 'en') expect(`${fragment.title} ${fragment.notes.join(' ')}`).not.toMatch(/[А-Яа-яЁё]/);
        expect(fragment.notes.join(' ')).not.toMatch(/rectangle|rhombus|perpendicular|прямоугольник|ромб|перпендикуляр/);
      }
      expect(paired[0]).toEqual(paired[1]);
    }
  });
  it('renders the actual foot, semantic base plane and given height for both independent output slots', () => {
    for (const kind of ['parallelepiped', 'general-prism', 'general-tetrahedron', 'parallelogram-pyramid'])
      for (const scale of ['1/3', 'sqrt(2)', '1+sqrt(3)'])
        for (const slot of [0, 1]) {
          const f = fixture(kind, 'height', scale, slot);
          for (const locale of ['ru', 'en'] as const) {
            setAppLocale(locale);
            const fragment = f.render(f.actual, f.renderContext)!;
            expect(fragment.lines.length).toBe(generalDefinitionsProfile(f.actual, consumedSlots(f.proof)));
            expect(fragment.lines).toHaveLength(3);
            expect(fragment.lines[0]).toContain('\\perp');
            expect(fragment.lines[0]).toContain('C_{7}A_{7}B_{7}');
            const output = f.actual.outputs[1];
            if (output.kind !== 'length-sq') throw new Error('Height metric required');
            expect(fragment.lines[2]).toContain(radToTex(output.value));
            expect(fragment.uses).toContain(f.foot);
            expect(fragment.planes).toEqual(['base']);
            expect(fragment.notes.join(' ').length).toBeLessThanOrEqual(340);
            expect(fragment.notes.join(' ')).not.toMatch(/source|snapshot|vertical|descriptor|источник|дескриптор/);
            if (locale === 'en') expect(`${fragment.title} ${fragment.notes.join(' ')}`).not.toMatch(/[А-Яа-яЁё]/);
            if (kind === 'parallelogram-pyramid') {
              expect(fragment.title).toContain('O₈');
              expect(fragment.notes.join(' ')).toContain('O₈');
              expect(fragment.segments).toContainEqual(['A', 'C']);
              expect(fragment.segments).toContainEqual(['B', 'D']);
              const construction = f.proof.applications.find((a) => a.rule === 'construction.midpoint')!;
              expect(construction.introduces).toEqual([f.foot]);
              const block = f.plan.blocks.find((b) => b.applications.some((a) => a.id === construction.id))!;
              expect(f.math.renderApplication(construction, { ...f.renderContext, block })!.uses).toContain(f.foot);
            }
          }
        }
  });
  it('requires checked proof identity and preserves independent fragment and title contracts', () => {
    const f = fixture('general-prism', 'height');
    const unrelated = f.proof.applications.find((a) => a.rule === 'incidence.definition')!;
    expect(f.render(unrelated, f.renderContext)).toBeNull();
    expect(generalDefinitionsProfile(unrelated, new Map())).toBeNull();
    expect(generalDefinitionsNoteProfile(unrelated, f.snapshot)).toBeNull();
    expect(f.render(f.actual, { ...f.renderContext, title: 'Teacher title' })!.title).toBe('Teacher title');
    expect(() => f.render({ ...f.actual }, f.renderContext)).toThrow('outside its checked proof');
    expect(() => renderGeneralDefinitions({ ...f.snapshot, id: 'wrong' }, f.proof, f.math)).toThrow('checked snapshot');
  });
});
