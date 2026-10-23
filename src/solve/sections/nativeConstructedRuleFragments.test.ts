import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { renderToString } from 'katex';
import { setAppLocale } from '../../i18n/locale';
import { escapeName } from '../../math/format';
import { RAD_ONE, radDiv, radEq, radFromInt, radNeg, radSub } from '../../math/rad';
import { factKey, stableKey } from '../claim/identity';
import { planeReference } from '../claim/planes';
import { proofRenderSource } from '../claim/render';
import { allocateRenderNames } from '../claim/renderGraph';
import { readTexQuantity, type NamedQuantity } from '../claim/texArithmetic';
import type { Application, Claim, LineRef, NamingContext } from '../claim/types';
import { createAreaCarrierTemplate } from '../templates/areaCarrier';
import { consumedSlots, createMathTemplate } from '../templates/math';
import { createSectionSemanticTemplate } from '../templates/sectionSemantic';
import { centralBoxSectionAreaPlanner } from './centralBoxAreaStrategies';
import {
  centralBoxDeclaredSnapshot,
  centralBoxInput,
  centralBoxMetricFanRecipes,
  executeDeclaredSectionRecipe,
} from './centralBoxAreaStrategies.testSupport';
import { createNativeConstructedRuleReadback, type NativeConstructedRuleReadbackContext } from './nativeConstructedRuleAudit';
import {
  nativeConstructedRuleFormulaRows,
  nativeConstructedRuleRelationRows,
  nativeConstructedRuleSupport,
} from './nativeConstructedRuleRender';
import { prepareSectionSource } from './prepare';
import { createSectionRuleFragment } from './templates';

afterEach(() => setAppLocale('ru'));

function fixture(fan: boolean) {
  const input = centralBoxInput(),
    source = prepareSectionSource(input, 'section');
  if (source.status !== 'ready') throw Error(source.reason);
  const recipe = fan ? centralBoxMetricFanRecipes(input)[1] : centralBoxSectionAreaPlanner(source)[0],
    { snapshot, context } = centralBoxDeclaredSnapshot(input, recipe),
    { proof } = executeDeclaredSectionRecipe(snapshot, context, recipe, { work: 200_000, applications: 256, demands: 512 }),
    { graph, scene } = proofRenderSource(snapshot, proof),
    names = allocateRenderNames(graph, scene),
    archive = new Map(proof.applications.map((app) => [app.id, app])),
    active = consumedSlots(proof),
    ordinary = createSectionRuleFragment(snapshot, proof),
    math = createMathTemplate(snapshot, proof),
    carrier = createAreaCarrierTemplate(snapshot, proof, math),
    semantic = createSectionSemanticTemplate(snapshot, proof, math);
  const naming: NamingContext = {
    names,
    point: (id) => ({ id, name: names[id], position: proof.points[id] }),
    plane: (id) => {
      const p = snapshot.planes[id];
      if (!('triple' in p)) throw Error('Only actual point-defined planes');
      return (p.displayOrder ?? p.triple).map((id) => naming.point(id));
    },
    planeRef: (id) => planeReference(snapshot.planes[id]),
    forApplication: () => naming,
  };
  const fragment = (app: Application) => {
    const ctx = { naming, block: { id: app.id, applications: [app], dependsOn: [] } };
    // The production owner registers the same carrier factory in its common factory list.
    return app.rule === 'parallel.on-line' ? semantic(app, ctx) : (carrier(app, ctx) ?? ordinary(app, ctx));
  };
  return { snapshot, proof, names, naming, archive, active, fragment };
}
type Fixture = ReturnType<typeof fixture>;
function clauses(lines: readonly string[]): string[] {
  const result: string[] = [];
  for (const line of lines) {
    if (/^\\qquad\{\}\s*[+]/.test(line)) {
      result[result.length - 1] += line.replace(/^\\qquad\{\}\s*/, '');
      continue;
    }
    result.push(...line.split(/,\\quad\s*/).map((text) => text.trim()));
  }
  return result;
}
function reader(f: Fixture, app: Application, locale: 'ru' | 'en', changedLines?: readonly string[]) {
  const inputs = app.premises.map((ref) => f.archive.get(ref.app)!.outputs[ref.output]),
    activeClaims = app.outputs.filter((_, slot) => f.active.get(app.id)?.has(slot)),
    allowedClaims = [...inputs, ...app.outputs],
    fragment = f.fragment(app),
    support = nativeConstructedRuleSupport(f.snapshot, app, inputs),
    lines =
      changedLines ?? (support?.status === 'supported' && support.formula ? nativeConstructedRuleFormulaRows(app, fragment!.lines) : []),
    rows = clauses(lines).map((text, at) => ({
      text,
      role: 'formula-' + at,
      note: fragment?.notes.join(' ') ?? '',
      fragmentId: app.id + ':' + at,
    })),
    recorded: Claim[] = [],
    names = f.names,
    tokens = Object.entries(names)
      .map(([id, name]) => [escapeName(name), id] as const)
      .sort((a, b) => b[0].length - a[0].length);
  const points = (text: string): string[] => {
    const result: string[] = [];
    while (text.length) {
      const found = tokens.find(([token]) => text.startsWith(token));
      if (!found) throw Error('Unknown named point: ' + text);
      result.push(found[1]);
      text = text.slice(found[0].length);
    }
    return result;
  };
  const texPoint = (point: string) => escapeName(names[point]),
    texLine = (line: LineRef) => line.map(texPoint).join(''),
    quantities = new Map<string, NamedQuantity>();
  for (const claim of allowedClaims) {
    if (claim.kind === 'length-sq')
      for (const segment of [claim.segment, [...claim.segment].reverse() as unknown as LineRef])
        quantities.set(texLine(segment), { squared: claim.value });
    if (claim.kind === 'triangle-area-sq' || claim.kind === 'polygon-area-sq' || claim.kind === 'section-area-sq') {
      const cycle = claim.kind === 'triangle-area-sq' ? claim.triangle : claim.cycle;
      for (const direction of [cycle, [...cycle].reverse()])
        for (let at = 0; at < direction.length; at++)
          quantities.set('S_{' + [...direction.slice(at), ...direction.slice(0, at)].map(texPoint).join('') + '}', {
            squared: claim.value,
          });
    }
  }
  let aliases: ReadonlyMap<string, NamedQuantity> = new Map();
  const ctx: NativeConstructedRuleReadbackContext = {
    snapshot: f.snapshot,
    app,
    inputs,
    allowedClaims,
    activeClaims,
    names,
    locale,
    rows,
    points,
    texPoint,
    texLine,
    normalize: (text) => text.replace(/\s/g, '').replace(/\^\{2\}/g, '^2'),
    segment(text) {
      const ids = points(text);
      if (ids.length !== 2 || ids[0] === ids[1]) throw Error('A proper named segment is required');
      return ids as unknown as LineRef;
    },
    plane(text) {
      const ids = points(text);
      const p = Object.entries(f.snapshot.planes).find(
        ([, p]) => 'triple' in p && stableKey(p.displayOrder ?? p.triple) === stableKey(ids),
      );
      if (!p) throw Error('Unknown actual plane');
      return p[0];
    },
    readNumber(text) {
      const resolved = new Map<string, NamedQuantity>();
      let transformed = text;
      [...quantities.keys()]
        .sort((a, b) => b.length - a.length)
        .forEach((name, at) => {
          const token = 'q_{' + at + '}';
          if (transformed.includes(name)) {
            transformed = transformed.split(name).join(token);
            resolved.set(token, quantities.get(name)!);
          }
        });
      return readTexQuantity(transformed, (name) => resolved.get(name) ?? aliases.get(name) ?? null);
    },
    record(claim) {
      if (!allowedClaims.some((known) => factKey(known) === factKey(claim))) throw Error('Invented raw port');
      recorded.push(claim);
    },
    require(condition, message) {
      if (!condition) throw Error(message);
    },
  };
  const result = createNativeConstructedRuleReadback(ctx);
  if (!result) throw Error('Missing constructed reader');
  aliases = result.aliases;
  return {
    ...result,
    inputs,
    activeClaims,
    lines,
    rows,
    recorded,
    fragment,
    ctx,
    readAll() {
      for (const row of rows) {
        if (result.readClause(row.text, row.role)) continue;
        const terms = row.text.split('=');
        if (terms.length < 2) throw Error('Unread stock arithmetic: ' + row.text);
        const values = terms.map((term) => ctx.readNumber(term.trim()));
        if (values.some((value) => !value) || values.some((value) => !radEq(value!.value, values[0]!.value)))
          throw Error('False stock arithmetic: ' + row.text);
      }
      result.validate();
    },
  };
}

describe('constructed native stock fragments and independent clause readback', () => {
  let primary: Fixture, fan: Fixture;
  beforeAll(() => {
    primary = fixture(false);
    fan = fixture(true);
  });

  it('covers all seventeen additional stock IDs, both original source expansions and original bilingual reasons', () => {
    const seen = new Set<string>();
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      for (const f of [primary, fan])
        for (const app of f.proof.applications) {
          const inputs = app.premises.map((ref) => f.archive.get(ref.app)!.outputs[ref.output]),
            support = nativeConstructedRuleSupport(f.snapshot, app, inputs);
          if (!support) continue;
          expect(support.status, app.rule).toBe('supported');
          if (support.status !== 'supported') throw Error(support.reason);
          seen.add(app.rule);
          const r = reader(f, app, locale);
          expect(r.reasons, app.rule).toContain(
            r.fragment?.notes.join(' ') ||
              (locale === 'ru'
                ? 'Принадлежность точек и прямых следует из определений плоскостей и построенных точек.'
                : 'The point and line memberships follow from the definitions of the planes and constructed points.'),
          );
          for (const [at, claim] of inputs.entries())
            for (const row of nativeConstructedRuleRelationRows(claim, f.naming, app) ?? []) {
              expect(() => renderToString(row, { throwOnError: true })).not.toThrow();
              expect(r.readClause(row, 'premise-' + at, claim), app.rule + ': ' + row).toBe(true);
            }
          for (const claim of r.activeClaims)
            for (const row of nativeConstructedRuleRelationRows(claim, f.naming, app) ?? [])
              expect(r.readClause(row, 'output', claim)).toBe(true);
          r.readAll();
          expect(support.fullOutputKinds).toEqual(expect.arrayContaining([...new Set(app.outputs.map((claim) => claim.kind))]));
        }
    }
    expect([...seen].sort()).toEqual(
      [
        'source.admit',
        'incidence.definition',
        'construction.midpoint',
        'incidence.affine',
        'section.noncollinear',
        'section.direction-transfer',
        'section.thales-converse',
        'parallel.midpoint-transfer',
        'position.division-outside',
        'section.diagonal-midpoints',
        'section.parallelogram-bimedian',
        'section.division-solve',
        'area.triangle-homothety',
        'section.area-interior-fan',
        'metric.division-length',
        'metric.affine-length',
        'parallel.on-line',
        'parallel.perpendicular-transfer',
        'section.scale-length',
      ].sort(),
    );
  });

  it('reads all seven actual signed homotheties and refuses reflection or area-power substitutions and changed correspondence', () => {
    setAppLocale('en');
    const transfers = primary.proof.applications.filter((app) => app.rule === 'area.triangle-homothety');
    expect(transfers).toHaveLength(7);
    for (const app of transfers) reader(primary, app, 'en').readAll();
    const reflection = transfers.find((app) => reader(primary, app, 'en').lines.some((line) => line.includes('t=-1')))!,
      reflected = reader(primary, reflection, 'en');
    expect(() =>
      reader(
        primary,
        reflection,
        'en',
        reflected.lines.map((line) => line.replace('t=-1', 't=1')),
      ).readAll(),
    ).toThrow();
    expect(() =>
      reader(
        primary,
        reflection,
        'en',
        reflected.lines.map((line) => line.replace('=t^{2}', '=t^{4}')),
      ).readAll(),
    ).toThrow();
    const b = reflection.binding;
    if (b.kind !== 'area.triangle-homothety') throw Error('Missing reflected correspondence');
    const changed = reflected.lines.map((line) =>
      line.includes('\\sim')
        ? line.replace(
            b.second.map(reflected.ctx.texPoint).join(''),
            [b.second[1], b.second[0], b.second[2]].map(reflected.ctx.texPoint).join(''),
          )
        : line,
    );
    expect(() => reader(primary, reflection, 'en', changed).readAll()).toThrow(/matched vertex order/);
  });

  it('requires the actual target alias, retained linear equation and signed result of each inverse division', () => {
    for (const app of primary.proof.applications.filter((app) => app.rule === 'section.division-solve')) {
      const r = reader(primary, app, 'ru');
      r.readAll();
      expect(r.aliases.get('x')?.length && radEq(r.aliases.get('x')!.length!, radNeg(RAD_ONE))).toBe(true);
      expect(() =>
        reader(
          primary,
          app,
          'ru',
          r.lines.filter((line) => !line.includes('\\cdot x')),
        ).readAll(),
      ).toThrow();
    }
  });

  it('requires the strict diagonal and every ordered centre sector', () => {
    const app = primary.proof.applications.find((app) => app.rule === 'section.area-interior-fan')!,
      r = reader(primary, app, 'en');
    r.readAll();
    expect(() =>
      reader(
        primary,
        app,
        'en',
        r.lines.filter((line) => line !== '0<t<1'),
      ).readAll(),
    ).toThrow();
    expect(() =>
      reader(
        primary,
        app,
        'en',
        r.lines.filter((line) => !line.startsWith('\\qquad{}+')),
      ).readAll(),
    ).toThrow();
    expect(() =>
      reader(
        primary,
        app,
        'en',
        r.lines.map((line) => (line.includes('=t=') ? line.replace(/=t=.*/, '=t=2') : line)),
      ).readAll(),
    ).toThrow();
  });

  it('normalizes endpoint reversal as one minus the signed share, with no point alias substitution', () => {
    const app = primary.proof.applications.find((app) => app.rule === 'section.division-solve')!,
      output = app.outputs[0];
    if (output.kind !== 'division') throw Error('Missing actual division');
    const reversed = { ...output, a: output.b, b: output.a, t: radSub(RAD_ONE, output.t) };
    for (const row of nativeConstructedRuleRelationRows(reversed, primary.naming)!) {
      const r = reader(primary, app, 'en');
      expect(r.readClause(row, 'output', output)).toBe(true);
      expect(r.recorded.map(factKey)).toContain(factKey(output));
      expect(() => r.readClause(row.replace('=2', '=-1'), 'output', output)).toThrow();
    }
  });

  it('independently reads direction reversal, pair swap and reciprocal signed scales', () => {
    const app = fan.proof.applications.find(
        (app) =>
          app.binding.kind === 'section.scale-length' &&
          fan.archive.get(app.premises[0].app)!.outputs[app.premises[0].output].kind === 'directed-scale',
      )!,
      original = fan.archive.get(app.premises[0].app)!.outputs[app.premises[0].output];
    if (original.kind !== 'directed-scale') throw Error('Missing actual directed scale');
    const inverse = radDiv(RAD_ONE, original.scale)!;
    const alternatives: Extract<Claim, { kind: 'directed-scale' }>[] = [
      original,
      { ...original, first: [original.first[1], original.first[0]], scale: radNeg(original.scale) },
      { ...original, second: [original.second[1], original.second[0]], scale: radNeg(original.scale) },
      { ...original, first: original.second, second: original.first, scale: inverse },
      { ...original, first: [original.second[1], original.second[0]], second: original.first, scale: radNeg(inverse) },
    ];
    for (const claim of alternatives) {
      const r = reader(fan, app, 'en');
      for (const row of nativeConstructedRuleRelationRows(claim, fan.naming)!) {
        expect(r.readClause(row, 'premise-0', original)).toBe(true);
        const wrong = nativeConstructedRuleRelationRows({ ...claim, scale: radNeg(claim.scale) }, fan.naming)![0];
        expect(() => r.readClause(wrong, 'premise-0', original)).toThrow();
      }
    }
  });

  it('keeps the entire Thales bundle checked but refuses its unsupported active correspondence port', () => {
    const app = primary.proof.applications.find((app) => app.rule === 'section.thales-converse')!,
      r = reader(primary, app, 'en'),
      support = nativeConstructedRuleSupport(primary.snapshot, app, r.inputs)!;
    if (support.status !== 'supported') throw Error(support.reason);
    expect(app.outputs.map((claim) => claim.kind).sort()).toEqual(['parallel-directions', 'parallel-triangles', 'directed-scale'].sort());
    expect(support.fullOutputKinds).toContain('parallel-triangles');
    expect(support.activeOutputKinds).not.toContain('parallel-triangles');
    if (app.binding.kind !== 'section.thales-converse') throw Error('Missing Thales binding');
    const thales = app.binding;
    expect(() =>
      r.readClause(
        '\\triangle ' + thales.second.map(r.ctx.texPoint).join('') + '\\sim\\triangle ' + thales.first.map(r.ctx.texPoint).join(''),
        'output',
      ),
    ).toThrow();
  });

  it('refuses unsupported endpoint, non-midpoint and multi-equation binding branches before formatting', () => {
    const divisionApp = primary.proof.applications.find((app) => app.rule === 'section.division-solve')!,
      inverse = reader(primary, divisionApp, 'en');
    if (divisionApp.binding.kind !== 'section.division-solve') throw Error('Missing inverse');
    expect(
      nativeConstructedRuleSupport(
        primary.snapshot,
        {
          ...divisionApp,
          binding: { ...divisionApp.binding, equations: [divisionApp.binding.equations[0], divisionApp.binding.equations[0]] },
        },
        inverse.inputs,
      )?.status,
    ).toBe('unsupported');
    for (const id of ['incidence.affine', 'metric.division-length', 'metric.affine-length']) {
      const f = id === 'incidence.affine' ? primary : fan,
        app = f.proof.applications.find((app) => app.rule === id)!,
        inputs = reader(f, app, 'en').inputs,
        first = inputs[0];
      if (first.kind !== 'division') throw Error('Missing original division role');
      expect(
        nativeConstructedRuleSupport(f.snapshot, app, [
          { ...first, t: id === 'incidence.affine' ? RAD_ONE : radDiv(RAD_ONE, radFromInt(3))! },
          ...inputs.slice(1),
        ])?.status,
      ).toBe('unsupported');
    }
  });
});
