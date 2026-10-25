import { planeReference } from '../claim/planes';
import { afterEach, describe, expect, it } from 'vitest';
import katex from 'katex';
import { Window } from 'happy-dom';
import { setAppLocale } from '../../i18n/locale';
import { radToTex } from '../../math/format';
import { parseExact } from '../../math/parse';
import { printedArithmetic } from '../../math/printedArithmetic.testSupport';
import { radToNumber } from '../../math/rad';
import { templateScene } from '../../test/scenes';
import { application, ref } from '../claim/core.testSupport';
import { factKey, freezeSnapshot } from '../claim/identity';
import { PILOT_PROOF_CONTEXT } from '../claim/policy';
import { buildRenderPlan } from '../claim/render';
import { replay } from '../claim/replay';
import type { Application, Claim, EvidenceRef, NamingContext, ProofSnapshot, RuleBinding, RuleSpec } from '../claim/types';
import { angleCosine } from '../rules/angleMetric';
import { definitionRegularBase } from '../rules/definitionRegular';
import { definitionOctahedron } from '../rules/definitionOctahedron';
import { metricDivisionLength } from '../rules/elementaryMetric';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { sourceAdmit } from '../rules/pilotSources';
import { metricPythagoras, metricPythagorasLeg } from '../rules/pilotMetric';
import { orthogonal } from '../rules/pilotIncidence';
import { regularCentre, regularRadius } from '../rules/regularMetric';
import { regularCentralAngle, regularChord } from '../rules/regularPolygon';
import { consumedSlots, createMathTemplate } from './math';
import { createRegularExtensionTemplate, regularExtensionProfile } from './regularExtension';

/** Build actual registered-rule applications and independently replay; no search or trusted graph stubs. */
function graph(snapshot: ProofSnapshot) {
  const apps: Application[] = [],
    rules = new Map<string, RuleSpec>();
  const add = (rule: RuleSpec, binding: RuleBinding, premises: EvidenceRef[] = []) => {
    const inputs = premises.map((p) => apps.find((app) => app.id === p.app)!.outputs[p.output]);
    const checked = rule.check(snapshot, binding, inputs);
    if (!checked) throw new Error(`Rejected ${binding.kind}`);
    const app = application(snapshot, binding, premises, checked.outputs, checked.introduces);
    apps.push(app);
    rules.set(rule.id, rule);
    return app;
  };
  const source = (predicate: (claim: Claim) => boolean) => {
    const key = Object.keys(snapshot.sources).find((key) => predicate(snapshot.sources[key].claim));
    if (!key) throw new Error('Missing source');
    return ref(add(sourceAdmit, { kind: 'source.admit', source: key }));
  };
  const finish = (root: Application, rendered: Application = root, output = 0) => {
    const checked = replay(
      snapshot,
      { root: ref(root, output), applications: apps.map((app) => app.id) },
      Object.fromEntries(apps.map((app) => [app.id, app])),
      [...rules.values()],
      undefined,
      FIGURE_AUTHORITY,
      { context: PILOT_PROOF_CONTEXT },
    );
    if (!checked.ok) throw new Error(checked.error);
    const proof = checked.proof,
      app = proof.applications.find((app) => app.id === rendered.id)!;
    const names = Object.fromEntries(Object.entries(snapshot.points).map(([id, point]) => [id, point.name!]));
    const naming: NamingContext = {
      planeRef: (id) => planeReference(snapshot.planes[id]),
      forApplication: () => {
        throw new Error('Fixture does not render grouped applications');
      },
      names,
      point: (id) => ({ id, name: names[id], position: proof.points[id] }),
      plane: (id) =>
        planeReference(snapshot.planes[id]).refs.map((point) => ({
          id: point,
          name: names[point],
          position: proof.points[point],
        })),
    };
    const block = buildRenderPlan(snapshot, proof, [...rules.values()]).blocks.find((block) =>
      block.applications.some((entry) => entry.id === app.id),
    )!;
    const math = createMathTemplate(snapshot, proof);
    const render = createRegularExtensionTemplate(snapshot, proof, math);
    return { snapshot, proof, app, block, naming, math, render };
  };
  return { add, source, finish };
}
function fixture(
  n: number,
  mode: 'central' | 'radius' | 'chord',
  options: {
    gap?: number;
    side?: string;
    slot?: 'radius' | 'inradius' | 'perpendicular' | 'both';
    reverse?: boolean;
    rename?: boolean;
    secondRadius?: boolean;
  } = {},
) {
  const scene = templateScene('prism', { n: String(n), a: options.side ?? '2', h: '3' });
  let cycle = scene.points.slice(0, n).map((point) => point.id);
  if (options.reverse) cycle = [...cycle.slice(1), cycle[0]].reverse();
  if (options.rename) scene.points.find((point) => point.id === cycle[0])!.name = 'Teacher1';
  scene.points.push({
    id: 'mid',
    name: 'M1',
    role: 'aux',
    def: { kind: 'midpoint', a: cycle[n === 3 ? 1 : 0], b: cycle[n === 3 ? 2 : 1] },
  });
  scene.points.push({
    id: 'center',
    name: 'O',
    role: 'aux',
    def: n === 3 ? { kind: 'on-line', a: cycle[0], b: 'mid', t: '2/3' } : { kind: 'midpoint', a: cycle[0], b: cycle[n / 2] },
  });
  const midpoint = !!options.slot && options.slot !== 'radius';
  const snapshot = createFigureSnapshot(scene, midpoint ? ['center', 'mid'] : ['center'], {}, {})!;
  const g = graph(snapshot);
  const definition = g.add(definitionRegularBase, { kind: 'definition.regular-base', source: 'figure', cycle });
  const regular = ref(
    definition,
    definition.outputs.findIndex((claim) => claim.kind === 'regular-polygon'),
  );
  const median = n === 3 ? g.source((claim) => claim.kind === 'division' && claim.point === 'mid') : null;
  const division = g.source((claim) => claim.kind === 'division' && claim.point === 'center');
  const center = ref(
    g.add(
      regularCentre,
      { kind: 'regular.centre', cycle, centre: 'center', ...(n === 3 ? { medianMidpoint: 'mid' } : {}) },
      median ? [regular, median, division] : [regular, division],
    ),
  );
  const central = (gap: number) =>
    g.add(regularCentralAngle, { kind: 'regular.central-angle', cycle, centre: 'center', first: cycle[0], second: cycle[gap] }, [
      regular,
      center,
    ]);
  if (mode === 'central') return g.finish(central(options.gap ?? 1));
  const adjacent = n >= 8 ? central(1) : null;
  const side = g.source((claim) => claim.kind === 'length-sq' && factKey(claim) === factKey({ ...claim, segment: [cycle[0], cycle[1]] }));
  const mid = midpoint ? g.source((claim) => claim.kind === 'division' && claim.point === 'mid') : null;
  const radius = g.add(
    regularRadius,
    {
      kind: 'regular.radius',
      cycle,
      centre: 'center',
      vertex: cycle[options.secondRadius ? (options.gap ?? 3) : 0],
      ...(midpoint ? { sideMidpoint: 'mid' } : {}),
    },
    [regular, center, ...(mid ? [mid] : []), ...(adjacent ? [ref(adjacent)] : []), side],
  );
  if (mode === 'chord') {
    const gap = options.gap ?? 3,
      angle = gap === 1 && adjacent ? adjacent : central(gap);
    return g.finish(
      g.add(regularChord, { kind: 'regular.chord', cycle, centre: 'center', first: cycle[0], second: cycle[gap] }, [
        regular,
        center,
        ref(angle),
        ref(radius),
      ]),
    );
  }
  if (options.slot === 'both') {
    const half = g.add(metricDivisionLength, { kind: 'metric.division-length', point: 'mid', a: cycle[0], b: cycle[1] }, [mid!, side]);
    const am = ref(
      half,
      half.outputs.findIndex((claim) => claim.kind === 'length-sq' && claim.segment.includes(cycle[0])),
    );
    const root = g.add(angleCosine, { kind: 'angle.cosine', at: 'center', a: cycle[0], b: 'mid' }, [ref(radius), ref(radius, 2), am]);
    return g.finish(root, radius);
  }
  return g.finish(radius, radius, options.slot === 'inradius' ? 2 : options.slot === 'perpendicular' ? 1 : 0);
}
function fragment(f: ReturnType<typeof fixture>) {
  return f.render(f.app, { block: f.block, naming: f.naming })!;
}
function bounded(f: ReturnType<typeof fixture>) {
  const rendered = fragment(f),
    profile = regularExtensionProfile(f.app, consumedSlots(f.proof));
  const rows = rendered.lines.reduce(
    (count, line) => count + (line.includes('\\begin{aligned}') ? 1 + (line.match(/\\\\/g)?.length ?? 0) : 1),
    0,
  );
  expect(rows).toBeLessThanOrEqual(profile!);
  expect(profile).toBeLessThanOrEqual(9);
  expect(rendered.notes.join(' ').length).toBeLessThanOrEqual(340);
  expect(rendered.uses).toEqual(expect.arrayContaining(rendered.segments.flatMap((segment) => [...segment])));
  if (rendered.angles)
    expect(rendered.uses).toEqual(expect.arrayContaining(rendered.angles.flatMap((angle) => [angle.at, angle.first, angle.second])));
  return rendered;
}
afterEach(() => setAppLocale('ru'));

describe('checked regular figure render extension', () => {
  it('shows exact signed central angles and actual rays for quarter, obtuse and half turns', () => {
    for (const [n, gap, degrees] of [
      [8, 1, 45],
      [8, 2, 90],
      [8, 3, 135],
      [8, 4, 180],
      [12, 1, 30],
      [12, 5, 150],
    ] as const) {
      const f = fixture(n, 'central', { gap, reverse: true, rename: true });
      for (const locale of ['ru', 'en'] as const) {
        setAppLocale(locale);
        const rendered = bounded(f);
        expect(rendered.lines.join(' ')).not.toContain('\\theta');
        expect(rendered.lines[0]).toContain(`\\dfrac{${gap === 1 ? '' : `${gap}\\cdot`}360^\\circ}{${n}}`);
        expect(rendered.lines[1]).toContain(`${degrees}^\\circ`);
        expect(rendered.lines[2]).toContain(degrees > 90 ? '=-' : degrees === 90 ? '=0' : '=');
        expect(rendered.angles).toEqual([
          {
            at: 'center',
            first: f.app.binding.kind === 'regular.central-angle' ? f.app.binding.first : '',
            second: f.app.binding.kind === 'regular.central-angle' ? f.app.binding.second : '',
          },
        ]);
        expect(rendered.title).toContain('Teacher₁');
        expect(rendered.notes[0]).toContain(locale === 'ru' ? 'частей' : 'parts');
      }
    }
  });

  it('prints cosine-law substitutions from either measured endpoint radius, retaining the negative cosine', () => {
    for (const n of [8, 12]) {
      const f = fixture(n, 'chord', { gap: n === 8 ? 3 : 5, side: 'sqrt(3)', secondRadius: true });
      for (const locale of ['ru', 'en'] as const) {
        setAppLocale(locale);
        const rendered = bounded(f);
        expect(rendered.lines).toHaveLength(5);
        expect(rendered.lines[1]).toContain('(1-\\cos \\angle');
        expect(rendered.lines[2]).toContain('1-\\left(-');
        expect(rendered.lines[3]).toContain(radToTex(parseExact(n === 8 ? '9+6*sqrt(2)' : '21+12*sqrt(3)')));
        expect(rendered.notes[0]).toContain(locale === 'ru' ? 'найденным радиусом' : 'radius found');
        const radius = f.math.premises(f.app).find((claim) => claim.kind === 'length-sq')!;
        expect(
          radius.kind === 'length-sq' && radius.segment.includes(f.app.binding.kind === 'regular.chord' ? f.app.binding.second : ''),
        ).toBe(true);
      }
    }
    const diameter = fixture(8, 'chord', { gap: 4 });
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const rendered = bounded(diameter);
      expect(rendered.lines[0]).toContain('=2');
      expect(rendered.lines.join(' ')).not.toContain('\\cos');
      expect(rendered.notes[0]).toContain(locale === 'ru' ? 'диаметре' : 'diameter');
    }
  });

  it('overrides only n8/12 radius text and budgets both consumed radii without claiming unused lengths', () => {
    for (const n of [8, 12])
      for (const slot of ['radius', 'inradius', 'perpendicular', 'both'] as const) {
        const f = fixture(n, 'radius', { slot, side: n === 8 ? '1/3' : 'sqrt(2)' });
        for (const locale of ['ru', 'en'] as const) {
          setAppLocale(locale);
          const rendered = bounded(f);
          if (slot === 'perpendicular') {
            expect(rendered.lines).toHaveLength(1);
            expect(rendered.lines[0]).toContain('\\perp');
            expect(rendered.angles).toBeUndefined();
          } else {
            expect(rendered.lines[1]).toContain('(1-\\cos \\angle');
            expect(rendered.lines[2]).toContain('\\dfrac{');
            expect(rendered.lines[3]).toContain(radToTex(parseExact(n === 8 ? '(2+sqrt(2))/18' : '4+2*sqrt(3)')));
            expect(rendered.notes[0]).toContain(locale === 'ru' ? 'центральным углом' : 'central angle');
            if (slot === 'both') expect(rendered.lines).toHaveLength(9);
          }
        }
      }
    for (const n of [3, 4, 6]) {
      const f = fixture(n, 'radius');
      const context = { block: f.block, naming: f.naming };
      const old = f.math.renderApplication(f.app, context);
      expect(f.render(f.app, context)).toBeNull();
      expect(regularExtensionProfile(f.app, consumedSlots(f.proof))).toBeNull();
      expect(f.render(f.app, context) ?? f.math.renderApplication(f.app, context)).toEqual(old);
    }
  });

  it('keeps fractional radius and inradius substitutions flat with the correct whole divisor', () => {
    const document = new Window().document;
    for (const n of [8, 12])
      for (const side of ['2/3', '3/2']) {
        const f = fixture(n, 'radius', { side, slot: 'both' });
        for (const locale of ['ru', 'en'] as const) {
          setAppLocale(locale);
          const rendered = bounded(f);
          expect(rendered.lines).toHaveLength(9);
          for (const [row, output] of [
            [2, 0],
            [7, 2],
          ] as const) {
            const expression = rendered.lines[row].split('=')[1];
            const holder = document.createElement('div');
            holder.innerHTML = katex.renderToString(expression, { output: 'mathml', throwOnError: true });
            expect(holder.querySelector('mfrac')).not.toBeNull();
            expect(holder.querySelector('mfrac mfrac')).toBeNull();
            expect(expression).toContain(' : ');
            const claim = f.app.outputs[output];
            if (claim.kind !== 'length-sq') throw new Error('Expected checked radius length');
            expect(printedArithmetic(expression)).toBeCloseTo(radToNumber(claim.value), 12);
          }
        }
      }
  });

  it('names only the consumed octahedral central square, including right-angle and incidence consumers', () => {
    const snapshot = createFigureSnapshot(
      templateScene('octahedron', { a: '3' }),
      [],
      {
        equator: { triple: ['A', 'B', 'C'] },
        polarAC: { triple: ['S', 'A', 'S1'] },
        polarBD: { triple: ['S', 'B', 'S1'] },
      },
      {},
    )!;
    const g = graph(snapshot),
      app = g.add(definitionOctahedron, { kind: 'definition.octahedron', source: 'figure' });
    for (const [cycle, plane] of [
      [['A', 'B', 'C', 'D'], 'equator'],
      [['S', 'A', 'S1', 'C'], 'polarAC'],
      [['S', 'B', 'S1', 'D'], 'polarBD'],
    ] as const)
      for (const kind of ['square', 'regular-polygon', 'orthogonal-directions', 'in-plane']) {
        const output = app.outputs.findIndex(
          (claim) =>
            claim.kind === kind &&
            (claim.kind === 'square' || claim.kind === 'regular-polygon'
              ? claim.cycle.every((point) => (cycle as readonly string[]).includes(point))
              : claim.kind === 'in-plane'
                ? claim.plane === plane
                : claim.kind === 'orthogonal-directions' &&
                  [...claim.first, ...claim.second].every((point) => (cycle as readonly string[]).includes(point))),
        );
        expect(output).toBeGreaterThanOrEqual(0);
        const f = g.finish(app, app, output);
        for (const locale of ['ru', 'en'] as const) {
          setAppLocale(locale);
          const rendered = bounded(f);
          expect(rendered.lines).toEqual([]);
          expect(rendered.notes[0]).toContain(cycle.map((point) => (point === 'S1' ? 'S₁' : point)).join(''));
          expect(rendered.notes[0]).toContain(locale === 'ru' ? 'диагонали равны, перпендикулярны' : 'diagonals are equal, perpendicular');
          expect(new Set(rendered.uses)).toEqual(new Set(cycle));
          expect(rendered.segments).toHaveLength(4);
          expect(regularExtensionProfile(f.app, consumedSlots(f.proof))).toBe(0);
        }
      }
  });

  it('explains both central squares when the checked metric chain consumes both', () => {
    const snapshot = createFigureSnapshot(templateScene('octahedron', { a: '3/2' }), [], {}, {})!;
    const g = graph(snapshot),
      declaration = g.add(definitionOctahedron, { kind: 'definition.octahedron', source: 'figure' });
    const right = (at: string) =>
      ref(
        declaration,
        declaration.outputs.findIndex((claim) => factKey(claim) === factKey(orthogonal([at, 'S'], [at, 'S1']))),
      );
    const side = (at: string, pole: string) =>
      g.source((claim) => claim.kind === 'length-sq' && factKey(claim) === factKey({ ...claim, segment: [at, pole] }));
    const diagonal = g.add(metricPythagoras, { kind: 'metric.pythagoras', at: 'A', a: 'S', b: 'S1' }, [
      right('A'),
      side('A', 'S'),
      side('A', 'S1'),
    ]);
    const leg = g.add(metricPythagorasLeg, { kind: 'metric.pythagoras-leg', at: 'B', a: 'S', b: 'S1' }, [
      right('B'),
      side('B', 'S'),
      ref(diagonal),
    ]);
    const f = g.finish(leg, declaration);
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const rendered = bounded(f);
      expect(rendered.notes[0]).toContain('SAS₁C, SBS₁D');
      expect(rendered.notes[0]).not.toContain('ABCD');
      expect(rendered.segments).toHaveLength(8);
      expect(rendered.lines).toEqual([]);
    }
  });

  it('rejects applications outside the checked DAG and leaves unknown rules to their renderer', () => {
    const f = fixture(8, 'radius'),
      context = { block: f.block, naming: f.naming, title: 'Teacher title' };
    expect(f.render(f.app, context)!.title).toBe('Teacher title');
    expect(() => f.render({ ...f.app }, context)).toThrow('outside its checked proof');
    const { id: _id, ...data } = f.snapshot;
    const stale = freezeSnapshot({ ...data, reservedNames: [...data.reservedNames, 'Extra'] });
    expect(() => createRegularExtensionTemplate(stale, f.proof, f.math)).toThrow('stale');
    const source = f.proof.applications.find((app) => app.rule === 'source.admit')!;
    expect(f.render(source, context)).toBeNull();
    expect(regularExtensionProfile(source, consumedSlots(f.proof))).toBeNull();
    const used: string[] = [];
    const rendered = f.render(f.app, { ...context, onUse: (point) => used.push(point) })!;
    expect(new Set(used)).toEqual(new Set(rendered.uses));
  });
});
