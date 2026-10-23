import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { renderToString } from 'katex';
import { setAppLocale } from '../../i18n/locale';
import { planeReference, requirePlaneTriple } from '../claim/planes';
import { buildRenderPlan } from '../claim/render';
import type { Application, NamingContext } from '../claim/types';
import { centralBoxSectionAreaPlanner } from '../sections/centralBoxAreaStrategies';
import {
  centralBoxDeclaredSnapshot,
  centralBoxInput,
  executeDeclaredSectionRecipe,
} from '../sections/centralBoxAreaStrategies.testSupport';
import { prepareSectionSource } from '../sections/prepare';
import { SECTION_RULES } from '../sections/registry';
import { interiorFanTriangles } from '../rules/interiorFanArea';
import { areaCarrierNoteProfile, areaCarrierProfile, createAreaCarrierTemplate } from './areaCarrier';
import { createMathNames, createMathTemplate } from './math';

afterEach(() => setAppLocale('ru'));

function fixture() {
  const input = centralBoxInput(),
    source = prepareSectionSource(input, 'section');
  if (source.status !== 'ready') throw Error(source.reason);
  const [recipe] = centralBoxSectionAreaPlanner(source),
    { snapshot, context } = centralBoxDeclaredSnapshot(input, recipe);
  const { proof } = executeDeclaredSectionRecipe(snapshot, context, recipe),
    plan = buildRenderPlan(snapshot, proof, SECTION_RULES);
  let constructed = 0;
  const names = Object.fromEntries(
    Object.entries(snapshot.points).map(([id, record]) => [
      id,
      record.origin === 'given' ? (record.name ?? id) : `${record.preferredName ?? 'P'}${++constructed}`,
    ]),
  );
  const naming: NamingContext = {
    names,
    planeRef: (id) => planeReference(snapshot.planes[id]),
    forApplication: () => naming,
    point: (id) => ({ id, name: names[id], position: proof.points[id] }),
    plane: (id) => requirePlaneTriple(snapshot, id).map((point) => ({ id: point, name: names[point], position: proof.points[point] })),
  };
  const render = createAreaCarrierTemplate(snapshot, proof, createMathTemplate(snapshot, proof));
  return {
    snapshot,
    proof,
    render,
    context: (app: Application) => ({
      naming,
      block: plan.blocks.find((block) => block.applications.some((candidate) => candidate.id === app.id))!,
    }),
  };
}

describe('area-carrier fragments from a complete original-source box proof', () => {
  let f: ReturnType<typeof fixture>;
  beforeAll(() => {
    f = fixture();
  });

  function verify(app: Application) {
    let russian: readonly string[] | undefined;
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const used: string[] = [],
        fragment = f.render(app, { ...f.context(app), onUse: (point) => used.push(point) })!;
      expect(fragment).not.toBeNull();
      const rows = fragment.lines.flatMap((line) => line.split('\\\\'));
      expect(rows.length).toBeLessThanOrEqual(areaCarrierProfile(app, new Map())!);
      expect(rows.length).toBeLessThanOrEqual(9);
      for (const line of fragment.lines) expect(() => renderToString(line, { throwOnError: true })).not.toThrow();
      expect(fragment.lines.join(' ')).not.toMatch(/\\(?:d)?frac\{[^}]*\\(?:d)?frac/);
      expect(fragment.notes.join(' ').length).toBeLessThanOrEqual(areaCarrierNoteProfile(app)!);
      expect(new Set(fragment.uses)).toEqual(new Set(used));
      expect(fragment.segments.length).toBeGreaterThanOrEqual(3);
      if (locale === 'en') {
        expect([fragment.title, ...fragment.notes].join(' ')).not.toMatch(/[А-Яа-яЁё]/);
        expect(fragment.lines).toEqual(russian);
      } else russian = fragment.lines;
    }
    return f.render(app, f.context(app))!;
  }

  it('prints all three matched signed shares, triangle similarity and the ordinary area ratio for all seven transfers', () => {
    const applications = f.proof.applications.filter((app) => app.binding.kind === 'area.triangle-homothety');
    expect(applications).toHaveLength(7);
    for (const app of applications) {
      const fragment = verify(app);
      expect(fragment.lines.filter((line) => line.includes('\\overline'))).toHaveLength(3);
      expect(fragment.lines.some((line) => line.includes('\\sim'))).toBe(true);
      expect(fragment.lines.some((line) => line.includes('t^{2}'))).toBe(true);
      expect(fragment.lines.join(' ')).not.toContain('t^{4}');
      if (app.binding.kind !== 'area.triangle-homothety') throw Error('Missing correspondence');
      for (const point of [app.binding.apex, ...app.binding.first, ...app.binding.second]) expect(fragment.uses).toContain(point);
    }
  });

  it('prints the strict diagonal witness, every symbolic sector and the complete collected area sum', () => {
    const app = f.proof.applications.find((candidate) => candidate.binding.kind === 'section.area-interior-fan')!,
      fragment = verify(app);
    expect(fragment.lines[0]).toContain('\\overline');
    expect(fragment.lines[1]).toBe('0<t<1');
    if (app.binding.kind !== 'section.area-interior-fan') throw Error('Missing interior fan');
    const names = createMathNames(f.context(app).naming);
    for (const triangle of interiorFanTriangles(app.binding.cycle, app.binding.centre))
      expect(fragment.lines.join(' ')).toContain(`S_{${triangle.map(names.tex).join('')}}`);
    expect(fragment.lines.some((line) => line.includes('6\\cdot'))).toBe(true);
    expect(fragment.lines.at(-1)).toContain('9\\sqrt{26}');
  });

  it('accepts only the retained checked applications and keeps unrelated rules outside its renderer', () => {
    const app = f.proof.applications.find((candidate) => candidate.binding.kind === 'area.triangle-homothety')!;
    expect(() => f.render({ ...app }, f.context(app))).toThrow('outside its checked proof');
    const source = f.proof.applications.find((candidate) => candidate.rule === 'source.admit')!;
    expect(f.render(source, f.context(source))).toBeNull();
    expect(areaCarrierProfile(source, new Map())).toBeNull();
    expect(areaCarrierNoteProfile(source)).toBeNull();
  });
});
