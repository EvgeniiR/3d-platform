import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { templateScene } from '../../test/scenes';
import { application, candidate, ref } from '../claim/core.testSupport';
import { canonicalLine, planeId } from '../claim/identity';
import { replay } from '../claim/replay';
import { checkPrintedProof } from '../claim/presentationFinalize';
import type { Application, EvidenceRef, RuleBinding } from '../claim/types';
import { ANGLE_RULES } from '../angles/registry';
import { renderAngleSolution } from '../angles/templates';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { cosineLineReading } from './cosineCalculation';
import { NOTE_BUDGET } from '../types';

/** Every premise and output comes from the original native registry, including the signed cosine and final unsigned line angle. */
function fixture(mode: 'acute' | 'right' | 'obtuse') {
  const base = planeId(['A', 'B', 'C']);
  const snapshot = createFigureSnapshot(
    templateScene('prism', { n: '6', a: '2', h: '3' }),
    ['A', 'B', 'D', 'E', 'F'],
    { [base]: { triple: ['A', 'B', 'C'] } },
    {},
  )!;
  const apps: Application[] = [];
  const add = (binding: RuleBinding, premises: readonly EvidenceRef[] = []) => {
    const rule = ANGLE_RULES.find((rule) => rule.id === binding.kind)!;
    const checked = rule.check(
      snapshot,
      binding,
      premises.map((ref) => apps.find((app) => app.id === ref.app)!.outputs[ref.output]),
    );
    if (!checked) throw Error(`Rejected original cosine fixture ${binding.kind}`);
    const app = application(snapshot, binding, premises, checked.outputs, checked.introduces);
    apps.push(app);
    return app;
  };
  const side = (a: string, b: string) => add({ kind: 'source.admit', source: `figure.edge.${JSON.stringify(canonicalLine([a, b]))}` });
  const regular = add({ kind: 'definition.regular-base', source: 'figure', cycle: ['A', 'B', 'C', 'D', 'E', 'F'] });
  let cosine: Application;
  let at: string, a: string, b: string;
  if (mode === 'obtuse') {
    const member = add({ kind: 'incidence.definition', point: 'F', carrier: { kind: 'line', line: ['E', 'F'] } });
    const altitude = add(
      { kind: 'regular.side-altitude', cycle: ['A', 'B', 'C', 'D', 'E', 'F'], vertex: 'B', side: ['E', 'F'], foot: 'F' },
      [ref(regular), ref(member), ref(side('E', 'F'))],
    );
    [at, a, b] = ['A', 'B', 'F'];
    cosine = add({ kind: 'angle.cosine', at, a, b }, [ref(side('A', 'B')), ref(side('A', 'F')), ref(altitude, 1)]);
  } else {
    const member = add({ kind: 'incidence.definition', point: 'B', carrier: { kind: 'line', line: ['A', 'B'] } });
    const edge = side('A', 'B');
    const altitude = add(
      { kind: 'regular.side-altitude', cycle: ['A', 'B', 'C', 'D', 'E', 'F'], vertex: 'D', side: ['A', 'B'], foot: 'B' },
      [ref(regular), ref(member), ref(edge)],
    );
    const diagonal = add({ kind: 'metric.pythagoras', at: 'B', a: 'A', b: 'D' }, [ref(altitude), ref(edge), ref(altitude, 1)]);
    [at, a, b] = mode === 'right' ? ['B', 'A', 'D'] : ['A', 'B', 'D'];
    cosine = add(
      { kind: 'angle.cosine', at, a, b },
      mode === 'right' ? [ref(edge), ref(altitude, 1), ref(diagonal)] : [ref(edge), ref(diagonal), ref(altitude, 1)],
    );
  }
  const reading = add({ kind: 'angle.lines', first: [at, a], second: [at, b], at, a, b }, [ref(cosine)]);
  const { candidate: request, store } = candidate(apps);
  const checked = replay(snapshot, request, store, ANGLE_RULES, undefined, FIGURE_AUTHORITY, {
    context: { method: 'synthetic', chapter: 'perpendicularity', allowBeyondSyllabus: false },
  });
  if (!checked.ok) throw Error(checked.error);
  return {
    snapshot,
    proof: checked.proof,
    cosine: checked.proof.applications.find((app) => app.id === cosine.id)!,
    reading: checked.proof.applications.find((app) => app.id === reading.id)!,
  };
}

afterEach(() => setAppLocale('ru'));

describe('one checked acute cosine serving the requested line angle', () => {
  it.each(['right', 'obtuse'] as const)('keeps the ordinary conversion for a checked %s ray angle', (mode) => {
    const f = fixture(mode);
    expect(cosineLineReading(f.proof, [f.cosine, f.reading])).toBeNull();
    const ray = f.cosine.outputs[0],
      root = f.reading.outputs[0];
    expect(ray.kind).toBe('angle');
    expect(root.kind).toBe('angle');
    if (ray.kind === 'angle' && root.kind === 'angle') {
      expect(ray.value.cosSign).toBe(mode === 'right' ? 0 : -1);
      expect(root.value.cosSign).toBe(mode === 'right' ? 0 : 1);
    }
    if (root.kind !== 'angle' || root.target.kind !== 'lines') throw Error('Missing original line-angle root');
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const rendered = renderAngleSolution(f.snapshot, f.proof, ANGLE_RULES, { kind: 'angle-lines', target: root.target });
      expect(checkPrintedProof(f.proof, rendered, f.snapshot).gaps).toEqual([]);
      expect(rendered.solution.steps.flatMap((step) => step.lines).some((line) => line.includes('\\varphi=\\theta='))).toBe(false);
      if (mode === 'obtuse')
        expect(rendered.solution.steps.flatMap((step) => step.cues)).toContainEqual(expect.objectContaining({ kind: 'angle', label: 'φ' }));
      expect(new Set(rendered.plan.blocks.flatMap((block) => block.applications))).toEqual(new Set(f.proof.applications));
    }
  });

  it('owns only the exact connected terminal pair and preserves every original fragment', () => {
    const f = fixture('acute');
    const terminal = cosineLineReading(f.proof, [f.cosine, f.reading]);
    expect(terminal).not.toBeNull();
    expect(cosineLineReading(f.proof, f.proof.applications)).toBeNull();
    const disconnected = { ...f.reading, premises: [ref(f.cosine, 0), ref(f.cosine, 0)] };
    expect(
      cosineLineReading({ ...f.proof, applications: f.proof.applications.map((app) => (app === f.reading ? disconnected : app)) }, [
        f.cosine,
        disconnected,
      ]),
    ).toBeNull();
    const store = Object.fromEntries(f.proof.applications.map((app) => [app.id, app]));
    expect(
      replay(
        f.snapshot,
        { root: f.proof.root, applications: f.proof.applications.map((app) => app.id) },
        { ...store, [disconnected.id]: disconnected },
        ANGLE_RULES,
        undefined,
        FIGURE_AUTHORITY,
        { context: f.proof.context },
      ).ok,
    ).toBe(false);
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const root = f.reading.outputs[0];
      if (root.kind !== 'angle' || root.target.kind !== 'lines') throw Error('Missing original line-angle root');
      const rendered = renderAngleSolution(f.snapshot, f.proof, ANGLE_RULES, { kind: 'angle-lines', target: root.target });
      expect(checkPrintedProof(f.proof, rendered, f.snapshot).gaps).toEqual([]);
      expect(new Set(rendered.plan.blocks.flatMap((block) => block.applications))).toEqual(new Set(f.proof.applications));
      for (const step of rendered.solution.steps) {
        expect(step.note!.length).toBeLessThanOrEqual(NOTE_BUDGET);
        expect(step.lines.reduce((sum, line) => sum + 1 + (line.match(/\\\\/g)?.length ?? 0), 0)).toBeLessThanOrEqual(9);
      }
    }
  });
});
