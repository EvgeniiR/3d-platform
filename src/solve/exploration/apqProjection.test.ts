import { describe, expect, it } from 'vitest';
import { parseExact } from '../../math/parse';
import { templateScene } from '../../test/scenes';
import { applicationId, factKey, immutable, planeId, stableKey } from '../claim/identity';
import { proofContext } from '../claim/policy';
import { replay } from '../claim/replay';
import type { Application, Claim, EvidenceRef, RuleBinding, Triple } from '../claim/types';
import { MEASURE_RULES } from '../measures/registry';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { apqGoalKey, projectApqContinuation, type ApqProjection } from './apqProjection';
import { explainPerformedApq } from './explanations';
import { appLocale } from '../../i18n/locale';
import { escapeName } from '../../math/format';

type Mode = 'ratios-equilateral' | 'ratios-heron' | 'heron';
const question = { kind: 'triangle-area' as const, triangle: ['A', 'P', 'Q'] as Triple };
const shape = (points: readonly string[]) => [...points].sort().join(',');

/** Fresh original rules and independent replay construct the fixture; no transported certificate is trusted. */
function witness(mode: Mode, reverseScale = false, edge = '6') {
  const scene = templateScene('tetrahedron', { a: edge });
  scene.points.push(
    { id: 'P', name: 'Teacher P', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'B', t: '1/3' } },
    { id: 'Q', name: 'Teacher Q', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'C', t: '2/3' } },
  );
  const planes = Object.fromEntries(
    (
      [
        ['A', 'B', 'C'],
        ['A', 'B', 'Q'],
        ['A', 'P', 'Q'],
      ] as Triple[]
    ).map((triple) => [planeId(triple), { triple }]),
  );
  const snapshot = createFigureSnapshot(scene, ['A', 'P', 'Q'], planes, {});
  if (!snapshot) throw Error('Fixture source admission failed');
  const store: Record<string, Application> = {};
  const ref = (app: Application, match: (claim: Claim) => boolean): EvidenceRef => {
    const output = app.outputs.findIndex(match);
    if (output < 0) throw Error('Missing exact fixture output');
    return { app: app.id, output, fact: factKey(app.outputs[output]) };
  };
  const add = (binding: RuleBinding, premises: readonly EvidenceRef[] = []) => {
    const rule = MEASURE_RULES.find(({ id }) => id === binding.kind)!;
    const result = rule.check(
      snapshot,
      binding,
      premises.map((port) => store[port.app].outputs[port.output]),
    );
    if (!result) throw Error(`Original rule refused ${binding.kind}`);
    const payload = immutable({ snapshot: snapshot.id, rule: rule.id, revision: rule.revision, binding, premises, ...result });
    const app = immutable({ ...payload, id: applicationId(payload) });
    store[app.id] = app;
    return app;
  };
  const given = (match: (claim: Claim) => boolean) => {
    const source = Object.entries(snapshot.sources).find(([, entry]) => match(entry.claim));
    if (!source) throw Error('Missing admitted source fact');
    const app = add({ kind: 'source.admit', source: source[0] });
    return ref(app, match);
  };
  const length = (a: string, b: string) => (claim: Claim) => claim.kind === 'length-sq' && shape(claim.segment) === shape([a, b]);
  const area = (triangle: readonly string[]) => (claim: Claim) =>
    claim.kind === 'triangle-area-sq' && shape(claim.triangle) === shape(triangle);
  const ab = given(length('A', 'B'));
  const bc = given(length('B', 'C'));
  const ac = given(length('A', 'C'));
  const p = given((claim) => claim.kind === 'division' && claim.point === 'P');
  const q = given((claim) => claim.kind === 'division' && claim.point === 'Q');
  let root: EvidenceRef;
  if (mode === 'heron') {
    const aq = ref(add({ kind: 'metric.division-length', point: 'Q', a: 'A', b: 'C' }, [q, ac]), length('A', 'Q'));
    const bq = ref(add({ kind: 'metric.affine-length', point: 'Q', a: 'A', b: 'C', vertex: 'B' }, [q, ab, bc, ac]), length('B', 'Q'));
    const pq = ref(add({ kind: 'metric.affine-length', point: 'P', a: 'A', b: 'B', vertex: 'Q' }, [p, aq, bq, ab]), length('P', 'Q'));
    const ap = ref(add({ kind: 'metric.division-length', point: 'P', a: 'A', b: 'B' }, [p, ab]), length('A', 'P'));
    root = ref(add({ kind: 'area.heron', triangle: question.triangle }, [ap, pq, aq]), area(question.triangle));
  } else {
    const host = ref(
      add({ kind: mode === 'ratios-equilateral' ? 'area.equilateral' : 'area.heron', triangle: ['A', 'B', 'C'] }, [ab, bc, ac]),
      area(['A', 'B', 'C']),
    );
    const middle = ref(
      add({ kind: 'area.edge-scale', fixed: 'B', point: 'Q', a: reverseScale ? 'C' : 'A', b: reverseScale ? 'A' : 'C' }, [q, host]),
      area(['A', 'B', 'Q']),
    );
    root = ref(
      add({ kind: 'area.edge-scale', fixed: 'Q', point: 'P', a: reverseScale ? 'B' : 'A', b: reverseScale ? 'A' : 'B' }, [p, middle]),
      area(question.triangle),
    );
  }
  const context = proofContext({ method: 'synthetic', chapter: 'planimetry', allowBeyondSyllabus: false });
  const checked = replay(snapshot, { root, applications: Object.keys(store) }, store, MEASURE_RULES, undefined, FIGURE_AUTHORITY, {
    context,
  });
  if (!checked.ok) throw Error(checked.error);
  return { snapshot, proof: checked.proof, question, add, ref, ab, bc, ac };
}

function projected(input: ReturnType<typeof witness>): ApqProjection {
  const result = projectApqContinuation(input);
  if (result.status !== 'projected') throw Error(result.reason);
  return result;
}

describe('checked APQ school macro projection', () => {
  it.each<Mode>(['ratios-equilateral', 'ratios-heron', 'heron'])('binds the actual root and host methods for %s', (mode) => {
    const input = witness(mode);
    const result = projected(input);
    expect(result.rootOutput).toEqual(input.proof.root);
    expect(result.rootGoal).toBe(apqGoalKey(question));
    expect(result.rootMethod).toBe(mode === 'heron' ? 'heron' : 'common-height');
    expect(result.hostMethod).toBe(mode === 'heron' ? undefined : mode === 'ratios-heron' ? 'heron' : 'equilateral');
    expect(result.macros.map(({ action }) => action.kind)).toContain(mode === 'ratios-equilateral' ? 'equilateral-area' : 'heron-area');
    expect(JSON.stringify(result.valuefreegoals)).not.toContain('value');
    expect(result.macros.every(({ semanticKey }) => !semanticKey.includes('app:') && !semanticKey.includes('value'))).toBe(true);
    expect(Object.isFrozen(result.macros)).toBe(true);
  });

  it('keeps ratio obligations blocked until their actual parent area is proved', () => {
    const result = projected(witness('ratios-equilateral'));
    const known = new Set(result.givens.map(stableKey));
    const ready = () => result.macros.filter((macro) => macro.requires.every(({ claim }) => known.has(stableKey(claim))));
    const host = result.macros.find(({ action }) => action.kind === 'equilateral-area')!;
    const middle = result.macros.find(({ action }) => action.kind === 'common-height-area' && shape(action.triangle) === 'A,B,Q')!;
    const final = result.macros.find(({ target }) => target === result.rootGoal)!;
    expect(ready()).toEqual([host]);
    host.produces.forEach(({ claim }) => known.add(stableKey(claim)));
    expect(ready()).toContain(middle);
    expect(ready()).not.toContain(final);
    middle.produces.forEach(({ claim }) => known.add(stableKey(claim)));
    expect(ready()).toContain(final);
    expect(final.requires[1].ref).toEqual(middle.selectedOutput);
  });

  it('preserves the AND dependencies of the actual cosine and Heron calculations', () => {
    const result = projected(witness('heron'));
    const known = new Set(result.givens.map(stableKey));
    const findLength = (name: string) => result.macros.find(({ action }) => 'segment' in action && shape(action.segment) === name)!;
    const aq = findLength('A,Q');
    const bq = findLength('B,Q');
    const pq = findLength('P,Q');
    const ap = findLength('A,P');
    const heron = result.macros.find(({ target }) => target === result.rootGoal)!;
    const ready = (macro: typeof heron) => macro.requires.every(({ claim }) => known.has(stableKey(claim)));
    expect(ready(aq) && ready(bq) && ready(ap)).toBe(true);
    expect(ready(pq) || ready(heron)).toBe(false);
    aq.produces.forEach(({ claim }) => known.add(stableKey(claim)));
    expect(ready(pq)).toBe(false);
    bq.produces.forEach(({ claim }) => known.add(stableKey(claim)));
    expect(ready(pq)).toBe(true);
    pq.produces.forEach(({ claim }) => known.add(stableKey(claim)));
    expect(ready(heron)).toBe(false);
    ap.produces.forEach(({ claim }) => known.add(stableKey(claim)));
    expect(ready(heron)).toBe(true);
  });

  it('follows nonzero output slots and never promotes unused raw cooutputs', () => {
    const input = witness('ratios-heron', true);
    expect(input.proof.root.output).toBe(1);
    const result = projected(input);
    const areas = result.macros.flatMap(({ produces }) =>
      produces.map(({ claim }) => (claim.kind === 'triangle-area-sq' ? shape(claim.triangle) : '')),
    );
    expect(areas.sort()).toEqual(['A,B,C', 'A,B,Q', 'A,P,Q']);
    expect(result.macros.find(({ target }) => target === result.rootGoal)!.selectedOutput.output).toBe(1);
    const known = new Set(result.givens.map(factKey));
    for (const macro of result.macros) {
      const explanation = explainPerformedApq(result, macro, known, appLocale());
      const text = explanation.lines.join(' ');
      for (const inactive of input.proof.applications.find((app) => app.id === macro.selectedOutput.app)!.outputs) {
        if (inactive.kind !== 'triangle-area-sq' || macro.produces.some((p) => factKey(p.claim) === factKey(inactive))) continue;
        // Teacher labels are deliberately retained by this fixture.
        const triangle = inactive.triangle.map((id) => escapeName(input.snapshot.points[id].name!)).join('');
        expect(text).not.toContain('S_{' + triangle + '}');
      }
      if (macro.target === result.rootGoal) {
        expect(explanation.note).toContain('Teacher Q');
        expect(explanation.lines[0]).toContain('{BA}'); // The original binding reverses the whole base.
      }
      macro.produces.forEach((port) => known.add(factKey(port.claim)));
    }
    expect(result.macros.map(({ semanticKey }) => semanticKey)).toEqual(
      projected(witness('ratios-heron')).macros.map(({ semanticKey }) => semanticKey),
    );
    const direct = projected(witness('heron'));
    expect(
      direct.macros
        .flatMap(({ produces }) => produces)
        .some(({ claim }) => claim.kind === 'length-sq' && ['B,P', 'C,Q'].includes(shape(claim.segment))),
    ).toBe(false);
  });

  it('admits original source lengths but no hidden derived lengths or areas as givens', () => {
    const result = projected(witness('heron'));
    expect(result.givens.filter((claim) => claim.kind === 'length-sq')).toHaveLength(6);
    expect(result.givens.some((claim) => claim.kind === 'triangle-area-sq')).toBe(false);
    expect(result.givens.some((claim) => claim.kind === 'length-sq' && claim.segment.includes('P'))).toBe(false);
    expect(result.givens.some((claim) => claim.kind === 'division' && claim.point === 'P')).toBe(true);
  });

  it('separates value-free action identity from exact world and value bindings', () => {
    const small = projected(witness('ratios-equilateral', false, '6'));
    const large = projected(witness('ratios-equilateral', false, '12'));
    expect(small.world).not.toBe(large.world);
    expect(small.macros.map(({ semanticKey }) => semanticKey)).toEqual(large.macros.map(({ semanticKey }) => semanticKey));
    expect(small.macros.at(-1)!.produces[0].claim).not.toEqual(large.macros.at(-1)!.produces[0].claim);
  });

  it('rejects a disconnected host-method token rather than treating it as the consumed method', () => {
    const input = witness('ratios-equilateral');
    const detached = input.add({ kind: 'area.heron', triangle: ['A', 'B', 'C'] }, [input.ab, input.bc, input.ac]);
    expect(projectApqContinuation({ ...input, proof: { ...input.proof, applications: [...input.proof.applications, detached] } })).toEqual({
      status: 'unsupported',
      reason: 'detached-witness-material',
    });
    expect(projected(input).hostMethod).toBe('equilateral');
  });

  it('checks the complete raw bundle even when an altered cooutput is unused', () => {
    const input = witness('ratios-equilateral');
    const old = input.proof.applications.find(({ id }) => id === input.proof.root.app)!;
    const { id: _id, ...payload } = old;
    const outputs = old.outputs.map((claim, index) =>
      index === 1 && claim.kind === 'triangle-area-sq' ? { ...claim, value: parseExact('999') } : claim,
    );
    const changedPayload = { ...payload, outputs };
    const changed = { ...changedPayload, id: applicationId(changedPayload) };
    const proof = {
      ...input.proof,
      root: { ...input.proof.root, app: changed.id },
      applications: input.proof.applications.map((app) => (app.id === old.id ? changed : app)),
    };
    expect(projectApqContinuation({ ...input, proof })).toEqual({ status: 'unsupported', reason: 'macro-rule-check' });
  });

  it('rejects another target, foreign world, unknown rules and malformed output references', () => {
    const input = witness('ratios-equilateral');
    expect(projectApqContinuation({ ...input, question: { kind: 'triangle-area', triangle: ['B', 'P', 'Q'] } }).status).toBe('unsupported');
    expect(projectApqContinuation({ ...input, snapshot: witness('ratios-equilateral', false, '7').snapshot }).status).toBe('unsupported');
    expect(projectApqContinuation({ ...input, proof: { ...input.proof, root: { ...input.proof.root, output: 5 } } }).status).toBe(
      'unsupported',
    );
    const applications = input.proof.applications.map((app) =>
      app.id === input.proof.root.app ? { ...app, rule: 'area.right-triangle' as const } : app,
    );
    expect(projectApqContinuation({ ...input, proof: { ...input.proof, applications } })).toEqual({
      status: 'unsupported',
      reason: 'unsupported-rule',
    });
  });
});
