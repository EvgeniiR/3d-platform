import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { radToTex } from '../../math/format';
import { templateScene } from '../../test/scenes';
import { application, candidate, ref } from '../claim/core.testSupport';
import { planeReference, requirePlaneTriple } from '../claim/planes';
import { buildRenderPlan } from '../claim/render';
import { replay } from '../claim/replay';
import type { Application, EvidenceRef, NamingContext, RuleBinding, RuleSpec } from '../claim/types';
import { auxiliaryId } from '../claim/identity';
import { definitionRegularBase } from '../rules/definitionRegular';
import { constructionMidpoint } from '../rules/pilotSquarePyramid';
import { regularCentre, regularRadius } from '../rules/regularMetric';
import { regularCentralAngle } from '../rules/regularPolygon';
import { lengthCosine } from '../rules/cosineLength';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { sourceAdmit } from '../rules/pilotSources';
import { consumedSlots, createMathTemplate } from './math';
import { cosineLengthNoteProfile, cosineLengthProfile, renderCosineLength } from './cosineLength';

const rules = [sourceAdmit, definitionRegularBase, constructionMidpoint, regularCentre, regularRadius, regularCentralAngle, lengthCosine];
const context = { method: 'synthetic', chapter: 'planimetry', allowBeyondSyllabus: false } as const;
function fixture(scale = '1', angle: '60' | '90' | 'obtuse' = '60') {
  const obtuse = angle === 'obtuse';
  const scene = templateScene(obtuse ? 'prism' : 'general-prism', {
    n: '6',
    a: `5*(${scale})`,
    b: `10*(${scale})`,
    angle: obtuse ? '60' : angle,
    h: '4',
    foot: 'A',
  });
  const definition = { kind: 'midpoint', a: 'A', b: 'D' } as const,
    centre = auxiliaryId(definition);
  scene.points.forEach((p) => {
    p.name = p.id === 'A' ? 'Teacher7' : p.id === 'B' ? 'B8' : p.name;
  });
  const snapshot = createFigureSnapshot(
    scene,
    [],
    {},
    obtuse ? { [centre]: { origin: 'auxiliary', definition, preferredName: 'O9' } } : {},
  )!;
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
  const sources = Object.entries(snapshot.sources)
    .filter(([, s]) =>
      obtuse
        ? s.claim.kind === 'length-sq' && s.claim.segment.includes('A') && s.claim.segment.includes('B')
        : s.claim.kind !== 'orthogonal-directions',
    )
    .map(([source]) => add(sourceAdmit, { kind: 'source.admit', source }));
  let premises: EvidenceRef[], binding: Extract<RuleBinding, { kind: 'length.cosine' }>;
  if (obtuse) {
    const figure = snapshot.figure;
    if (figure?.kind !== 'regular-prism') throw new Error('Regular prism required');
    const cycle = figure.bottom;
    const base = add(definitionRegularBase, { kind: 'definition.regular-base', source: 'figure', cycle });
    const mid = add(constructionMidpoint, { kind: 'construction.midpoint', point: centre, a: 'A', b: 'D' });
    const origin = add(regularCentre, { kind: 'regular.centre', cycle, centre }, [ref(base), ref(mid)]);
    const edge = sources.find(
      (s) => s.outputs[0].kind === 'length-sq' && s.outputs[0].segment.includes('A') && s.outputs[0].segment.includes('B'),
    )!;
    const first = add(regularRadius, { kind: 'regular.radius', cycle, centre, vertex: 'A' }, [ref(base), ref(origin), ref(edge)]);
    const second = add(regularRadius, { kind: 'regular.radius', cycle, centre, vertex: 'C' }, [ref(base), ref(origin), ref(edge)]);
    const cosine = add(regularCentralAngle, { kind: 'regular.central-angle', cycle, centre, first: 'A', second: 'C' }, [
      ref(base),
      ref(origin),
    ]);
    premises = [ref(first), ref(second), ref(cosine)];
    binding = { kind: 'length.cosine', at: centre, first: 'A', second: 'C' };
  } else {
    premises = sources.map((s) => ref(s));
    binding = { kind: 'length.cosine', at: 'A', first: 'B', second: 'C' };
  }
  const leaf = add(lengthCosine, binding, premises),
    graph = candidate(apps);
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
    source: proof.applications.find((a) => a.rule === 'source.admit')!,
    render: renderCosineLength(snapshot, proof, math),
    renderContext: { block, naming },
    math,
  };
}
/** Count additive terms separately on each equality side, respecting grouped factors. */
function summands(row: string) {
  return row.split('=').map((part) => {
    let depth = 0,
      count = 1;
    for (let i = 0; i < part.length; i++) {
      const c = part[i];
      if ('{(['.includes(c)) depth++;
      if ('})]'.includes(c)) depth--;
      if (depth === 0 && i > 0 && (c === '+' || c === '-')) count++;
    }
    return count;
  });
}
afterEach(() => setAppLocale('ru'));
describe('paired cosine-length mathematical fragments', () => {
  it('renders all side, ray, sign and value roles within paired RU/EN envelopes', () => {
    for (const scale of ['1', '1/3', 'sqrt(2)', '1+sqrt(3)'])
      for (const angle of ['60', '90', 'obtuse'] as const) {
        const f = fixture(scale, angle);
        const formulas: string[][] = [];
        for (const locale of ['ru', 'en'] as const) {
          setAppLocale(locale);
          const fragment = f.render(f.actual, f.renderContext)!;
          formulas.push([...fragment.lines]);
          expect(fragment.lines.length).toBe(cosineLengthProfile(f.actual, consumedSlots(f.proof)));
          expect(fragment.lines.reduce((n, line) => n + line.split('\\\\').length, 0)).toBeLessThanOrEqual(9);
          expect(fragment.lines.flatMap(summands).every((n) => n <= 2)).toBe(true);
          expect(fragment.notes.join(' ').length).toBeLessThanOrEqual(cosineLengthNoteProfile(f.actual, f.snapshot)!);
          expect(fragment.notes.join(' ').length).toBeLessThanOrEqual(340);
          if (f.actual.binding.kind !== 'length.cosine') throw new Error('Cosine binding required');
          expect([...fragment.uses].sort()).toEqual([f.actual.binding.at, f.actual.binding.first, f.actual.binding.second].sort());
          expect(fragment.lines.join(' ')).toContain('Teacher_{7}');
          if (angle !== 'obtuse') expect(fragment.lines.join(' ')).toContain('B_{8}');
          else expect(fragment.lines.join(' ')).toContain('O_{9}');
          const inputs = f.math.premises(f.actual),
            output = f.actual.outputs[0];
          for (const input of inputs.slice(0, 2))
            if (input.kind === 'length-sq') expect(fragment.lines.join(' ')).toContain(radToTex(input.value));
          if (output.kind !== 'length-sq') throw new Error('Length output required');
          expect(fragment.lines.at(-1)).toContain(radToTex(output.value));
          expect(fragment.lines[3].includes('=-')).toBe(angle === 'obtuse');
          expect(fragment.segments).toHaveLength(3);
          expect(fragment.notes.join(' ')).not.toMatch(/source|cosSign|cosSquared|snapshot|источник|дескриптор/);
          if (locale === 'en') expect(`${fragment.title} ${fragment.notes.join(' ')}`).not.toMatch(/[А-Яа-яЁё]/);
        }
        expect(formulas[0]).toEqual(formulas[1]);
      }
  });
  it('retains proof identity, explicit titles and unrelated-fragment null behavior', () => {
    const f = fixture();
    expect(f.render(f.actual, { ...f.renderContext, title: 'Teacher title' })!.title).toBe('Teacher title');
    expect(f.render(f.source, f.renderContext)).toBeNull();
    expect(cosineLengthProfile(f.source, new Map())).toBeNull();
    expect(cosineLengthNoteProfile(f.source, f.snapshot)).toBeNull();
    expect(() => f.render({ ...f.actual }, f.renderContext)).toThrow('outside its checked proof');
    expect(() => renderCosineLength({ ...f.snapshot, id: 'wrong' }, f.proof, f.math)).toThrow('checked snapshot');
  });
});
