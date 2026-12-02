import { yieldSweep } from '../../test/sweep';
import { appendFileSync } from 'node:fs';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { SYMBOL_SCALE, unitScale } from '../../math/dimension';
import { radEq } from '../../math/rad';
import { rat } from '../../math/rational';
import { radFromRat } from '../../math/rad';
import { addPoint } from '../../model/sceneObjects';
import { vEq } from '../../math/vec3';
import { prepareArgumentOwners, mathematicalSourceFingerprint } from './source';
import { templateScene } from '../../test/scenes';
import { compareSolutionSteps } from '../../tasks/classVariantSteps';
import { findLibraryTask } from '../../tasks/library';
import { libraryInput } from '../../tasks/libraryCorpus.testSupport';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { retainedEvidence } from '../claim/presentationFinalize';
import { presentPublicSolution } from '../publicPresentation';
import { publicSolidAnswer } from '../solids/publish';
import { SOLID_RULES } from '../solids/registry';
import { solveSolid } from '../solids/solve';
import { solve } from '../solvers';
import type { SolveInput, SolveOutcome } from '../types';
import { captureArgument, reconstructArgument, recheckArgument, type ArgumentPublication } from './reconstruct';
import { createArgumentOperation } from './operation';
import { instantiateSeriesArgument, prepareArgumentSeries } from './series';
import { parseArgumentIntent } from './codec';
import type { ArgumentKind, StoredArgumentIntent } from './types';

const fixtures = [
  ['cube-distance-point-plane', 'distance-point-plane'],
  ['pyramid4-volume', 'solid-volume'],
] as const;
const originals = new Map<
  ArgumentKind,
  { input: SolveInput; outcome: SolveOutcome; intent: StoredArgumentIntent; publication: ArgumentPublication }
>();
const gate = (a: ArgumentPublication['solution'], b: ArgumentPublication['solution']) => compareSolutionSteps(a.steps, b.steps);
function inputFor(kind: ArgumentKind, a: string, h = '4'): SolveInput {
  const scene = kind === 'distance-point-plane' ? templateScene('cube', { a }) : templateScene('pyramid', { n: '4', a, h });
  return {
    ...assembleSolveInput({
      scene,
      taskKind: kind,
      slots: kind === 'distance-point-plane' ? { point: ['A'], plane: ['B', 'D', 'C1'] } : {},
    }),
    method: 'synthetic',
  };
}
function publication(result: ReturnType<typeof reconstructArgument>): ArgumentPublication {
  expect(result.status, result.status === 'published' ? '' : result.reason).toBe('published');
  if (result.status !== 'published') throw Error(result.reason);
  return result;
}
/** Optional engineering receipt reuses the arguments already exercised by this gate. */
function recordSelector(id: string, intent: StoredArgumentIntent): void {
  const bytes = new TextEncoder().encode(JSON.stringify(intent)).length;
  expect(bytes).toBeLessThanOrEqual(65536);
  const receipt = process.env.ARGUMENT_CORE_RECEIPT;
  if (receipt)
    appendFileSync(
      receipt,
      `${JSON.stringify({ id, kind: intent.kind, bindings: intent.nodes.length, outputs: intent.nodes.reduce((sum, n) => sum + n.outputs.length, 0), bytes })}\n`,
    );
}
beforeAll(async () => {
  for (const [id, kind] of fixtures) {
    await yieldSweep();
    const input = { ...libraryInput(findLibraryTask(id)!).input, method: 'synthetic' as const };
    const outcome = solve(kind, input),
      captured = captureArgument(kind, input, outcome, createArgumentOperation());
    expect(captured.status, captured.status === 'ready' ? '' : captured.reason).toBe('ready');
    if (captured.status !== 'ready') throw Error(captured.reason);
    expect(captured.intent.nodes.length).toBeGreaterThan(0);
    expect(captured.intent.nodes.length).toBeLessThanOrEqual(128);
    recordSelector(id, captured.intent);
    originals.set(kind, { input, outcome, intent: captured.intent, publication: captured.publication });
  }
});
afterEach(() => {
  setAppLocale('ru');
  vi.restoreAllMocks();
});

describe('complete selected school arguments', () => {
  it('retains both original complete DAGs, the stated pyramid height and every box cooutput', () => {
    const cube = originals.get('distance-point-plane')!,
      pyramid = originals.get('solid-volume')!;
    const box = cube.intent.nodes.find((n) => n.rule === 'definition.box')!;
    expect(box.outputs.length).toBeGreaterThan(80);
    expect(pyramid.intent.owner.auxiliaries).toEqual([]);
    expect(pyramid.intent.nodes[pyramid.intent.root.producer].binding).toEqual({
      kind: 'solid.pyramid-stated-height-volume',
      base: ['A', 'B', 'C', 'D'],
      apex: 'S',
    });
    for (const original of [cube, pyramid]) {
      const encoded = JSON.stringify(original.intent),
        parsed = parseArgumentIntent(JSON.parse(encoded));
      expect(parsed.status).toBe('ready');
      expect(encoded).not.toContain('snapshot:');
      expect(encoded).not.toContain('app:');
      expect(encoded).not.toContain('answerTex');
      expect(encoded).not.toContain('position');
      expect(Object.isFrozen(original.intent.nodes[0].binding)).toBe(true);
      const restored = publication(
        reconstructArgument(original.intent.kind, original.input, JSON.parse(encoded), createArgumentOperation()),
      );
      expect(restored.solution).toEqual(original.publication.solution);
      expect(restored.diagnostics.proof.cost).toBe(original.publication.diagnostics.proof.cost);
      expect(restored.diagnostics.proof.quality).toEqual(original.publication.diagnostics.proof.quality);
      expect(restored.optimization).toBe('not-requested');
    }
  });
  it('reopens the explicit-height construction in a previously selected pyramid argument', () => {
    const { input } = originals.get('solid-volume')!;
    const found = solveSolid('solid-volume', input, {
      rules: SOLID_RULES.filter((rule) => rule.id !== 'solid.pyramid-stated-height-volume'),
    });
    if (found.status !== 'proved') throw Error(found.status);
    const outcome: SolveOutcome = {
      ok: true,
      diagnostics: retainedEvidence(found.proof, found.rendered, found.snapshot, found.derivation),
      solution: presentPublicSolution('solid-volume', input, publicSolidAnswer('solid-volume', found.solution, found.proof), true, true),
    };
    const captured = captureArgument('solid-volume', input, outcome, createArgumentOperation());
    if (captured.status !== 'ready') throw Error(captured.reason);
    const midpoint = captured.intent.owner.auxiliaries[0];
    expect(midpoint.definition).toMatchObject({ kind: 'midpoint', a: 'A', b: 'C' });
    expect(input.scene!.points.some((p) => p.id === midpoint.id)).toBe(false);
    const restored = publication(
      reconstructArgument('solid-volume', input, JSON.parse(JSON.stringify(captured.intent)), createArgumentOperation()),
    );
    expect(restored.solution).toEqual(captured.publication.solution);
  });
  it('captures the displayed checked solid independently of a current discovery winner', () => {
    const original = originals.get('solid-volume')!;
    const forged = structuredClone(original.outcome);
    if (!forged.ok || forged.search?.status !== 'searched') throw Error('Missing current selected owner');
    (forged.search as any).winner = 'unavailable-plan';
    const independent = captureArgument('solid-volume', original.input, forged, createArgumentOperation());
    expect(independent.status, independent.status === 'ready' ? '' : independent.reason).toBe('ready');
    if (independent.status === 'ready') expect(independent.intent).toEqual(original.intent);
    const foreign = structuredClone(original.outcome);
    if (!foreign.ok || foreign.diagnostics?.kind !== 'semantic-proof') throw Error('Missing current proof');
    (foreign.diagnostics.proof as any).snapshot = 'foreign-source';
    expect(captureArgument('solid-volume', original.input, foreign, createArgumentOperation())).toMatchObject({
      status: 'invalid',
      reason: 'proof-source',
    });
  });
  it('recomputes cube and two-dimensional pyramid values over bounded number ranges and reopens every admitted selector', () => {
    for (const [kind, original] of originals) {
      const prepared = prepareArgumentSeries(kind, original.input, original.intent, createArgumentOperation());
      expect(prepared.status).toBe('ready');
      if (prepared.status !== 'ready') throw Error(prepared.reason);
      let accepted = 0,
        rejected = 0;
      const pairs =
        kind === 'distance-point-plane'
          ? ['2', '3', '4', '5', '7', '9'].map((a) => [a, '4'])
          : ['3', '5', '6', '7'].flatMap((a) => ['2', '4', '5'].map((h) => [a, h]));
      for (const [a, h] of pairs) {
        const input = inputFor(kind, a, h),
          candidate = instantiateSeriesArgument(prepared.series, input, gate);
        if (candidate.status === 'not-applicable') {
          expect(candidate.reason).toBe('harder-arithmetic');
          rejected++;
          continue;
        }
        expect(candidate.status).toBe('published');
        if (candidate.status !== 'published') throw Error(candidate.reason);
        accepted++;
        expect(candidate.argumentIdentity).toBe(original.publication.argumentIdentity);
        expect(candidate.comparison).toMatchObject({ heavier: false });
        expect(candidate.comparison.compared).toBeGreaterThan(0);
        const root = candidate.diagnostics.proof.applications.find((x) => x.id === candidate.diagnostics.proof.root.app)!.outputs[
          candidate.diagnostics.proof.root.output
        ];
        const expected =
          kind === 'distance-point-plane' ? radFromRat(rat(BigInt(a) ** 2n, 3n)) : radFromRat(rat(BigInt(a) ** 4n * BigInt(h) ** 2n, 9n));
        expect('value' in root && typeof root.value === 'object' && 'terms' in root.value && radEq(root.value, expected)).toBe(true);
        expect(FIGURE_AUTHORITY.validate(candidate.diagnostics.snapshot!)).toBe(true);
        const reopened = publication(reconstructArgument(kind, input, candidate.intent, createArgumentOperation()));
        expect(reopened.solution).toEqual(candidate.solution);
        expect(reopened.argumentIdentity).toBe(candidate.argumentIdentity);
      }
      expect(accepted).toBeGreaterThan(0);
      expect(accepted + rejected).toBe(pairs.length);
    }
  });
  it('reopens a concrete numeric construction binding after fresh source checks while refusing structural series transport', () => {
    // The synthetic route keeps the auxiliary division of the base edge that the numeric binding names; the volume route measures the foot instead.
    const input = { ...libraryInput(findLibraryTask('prism6-distance-plane')!).input, method: 'synthetic' as const };
    const outcome = solve('distance-point-plane', input);
    const captured = captureArgument('distance-point-plane', input, outcome, createArgumentOperation());
    expect(captured.status, captured.status === 'ready' ? '' : captured.reason).toBe('ready');
    if (captured.status !== 'ready') throw Error(captured.reason);
    recordSelector('prism6-literal-division', captured.intent);
    const node = captured.intent.nodes.find((n) => n.binding.kind === 'construction.division');
    expect(node?.binding).toMatchObject({ kind: 'construction.division', t: { terms: [{ r: '1', n: '-1', d: '2' }] } });
    const reopened = publication(
      reconstructArgument('distance-point-plane', input, JSON.parse(JSON.stringify(captured.intent)), createArgumentOperation()),
    );
    expect(reopened.solution).toEqual(captured.publication.solution);
    expect(prepareArgumentSeries('distance-point-plane', input, captured.intent, createArgumentOperation())).toMatchObject({
      status: 'unsupported',
      reason: 'numeric-binding-transport',
    });
    const wrong = structuredClone(captured.intent),
      binding = wrong.nodes.find((n) => n.binding.kind === 'construction.division')!.binding;
    if (binding.kind !== 'construction.division') throw Error('Missing literal');
    (binding as any).t = { terms: [{ r: '1', n: '1', d: '2' }] };
    expect(reconstructArgument('distance-point-plane', input, wrong, createArgumentOperation()).status).toBe('invalid');
  });
  it('treats exact-source edits as stale until an explicit fresh recheck and never returns an old publication', () => {
    const original = originals.get('distance-point-plane')!,
      changed = inputFor('distance-point-plane', '7');
    expect(reconstructArgument('distance-point-plane', changed, original.intent, createArgumentOperation())).toMatchObject({
      status: 'stale',
      reason: 'source-fingerprint',
    });
    const rechecked = publication(recheckArgument('distance-point-plane', changed, original.intent, createArgumentOperation()));
    expect(rechecked.intent.sourceFingerprint).not.toBe(original.intent.sourceFingerprint);
    expect(rechecked.argumentIdentity).toBe(original.publication.argumentIdentity);
    expect(rechecked.solution.answerTex).not.toBe(original.publication.solution.answerTex);
    expect(reconstructArgument('distance-point-plane', original.input, rechecked.intent, createArgumentOperation()).status).toBe('stale');
  });
  it('publishes the same argument with current names, RU/EN and scale through the ordinary boundary', () => {
    for (const [kind, original] of originals) {
      const scene = structuredClone(original.input.scene!);
      scene.points.forEach((p, i) => {
        p.name = `P${i + 1}`;
      });
      const renamed = {
        ...assembleSolveInput({
          scene,
          taskKind: kind,
          slots: kind === 'distance-point-plane' ? { point: ['A'], plane: ['B', 'D', 'C1'] } : {},
        }),
        method: 'synthetic' as const,
        chapter: original.input.chapter,
      };
      for (const locale of ['ru', 'en'] as const)
        for (const scale of [unitScale('cm'), SYMBOL_SCALE]) {
          setAppLocale(locale);
          const selected = publication(reconstructArgument(kind, { ...renamed, scale }, original.intent, createArgumentOperation()));
          expect(selected.argumentIdentity).toBe(original.publication.argumentIdentity);
          expect(selected.diagnostics.names?.A).toBe('P1');
          expect(selected.solution.steps.length).toBeGreaterThan(0);
          if (scale.kind === 'symbol') expect(selected.solution.steps[0].id).toBe('scale-normalization');
        }
    }
  });
  it('refuses complete-bundle, hidden-binder and producer-slot corruption rather than seeking another winner', () => {
    const original = originals.get('distance-point-plane')!;
    const mutations: ((v: any) => void)[] = [
      (v) => {
        const node = v.nodes.find((n: any) => 'foot' in n.binding);
        expect(node).toBeDefined();
        node.binding.foot = 'A';
      },
      (v) => {
        v.nodes.find((n: any) => n.rule === 'definition.box').outputs.pop();
      },
      (v) => {
        const n = v.nodes.find((n: any) => n.premises.length > 1);
        expect(n).toBeDefined();
        [n.premises[0], n.premises[1]] = [n.premises[1], n.premises[0]];
      },
      (v) => {
        v.nodes.at(-1).premises[0].output = 999;
      },
      (v) => {
        v.nodes[0].premises = [{ producer: 0, output: 0 }];
      },
      (v) => {
        v.nodes[0].revision = 2;
      },
      (v) => {
        v.owner.plan = 'unavailable-current-recipe';
      },
      (v) => {
        v.root.output = 1;
      },
    ];
    for (const mutate of mutations) {
      const value = structuredClone(original.intent);
      mutate(value);
      const result = reconstructArgument('distance-point-plane', original.input, value, createArgumentOperation());
      expect(result.status).not.toBe('published');
      expect(result).not.toHaveProperty('solution');
    }
    const future = structuredClone(original.intent);
    (future.nodes[0] as any).revision = 2;
    expect(parseArgumentIntent(future).status).toBe('ready');
    expect(reconstructArgument('distance-point-plane', original.input, future, createArgumentOperation())).toMatchObject({
      status: 'unsupported',
      reason: 'rule-unavailable',
      usage: { ruleChecks: 0 },
    });
  });
  it('binds authored semantic definitions even when reversing a division preserves its coordinates', () => {
    const scene = addPoint(templateScene('pyramid', { n: '4', a: '6', h: '4' }), {
      name: 'M',
      role: 'aux',
      def: { kind: 'on-line', a: 'S', b: 'B', t: '1/3' },
    }).scene;
    const source = { scene, taskKind: 'distance-point-plane' as const, slots: { point: ['M'], plane: ['A', 'B', 'C'] } };
    const before = { ...assembleSolveInput(source), method: 'synthetic' as const };
    const changed = structuredClone(scene);
    changed.points.find((p) => p.id === 'M')!.def = { kind: 'on-line', a: 'B', b: 'S', t: '2/3' };
    const after = { ...assembleSolveInput({ ...source, scene: changed }), method: 'synthetic' as const };
    expect(vEq(before.slots.point[0].position, after.slots.point[0].position)).toBe(true);
    const a = prepareArgumentOwners('distance-point-plane', before, createArgumentOperation());
    const b = prepareArgumentOwners('distance-point-plane', after, createArgumentOperation());
    expect(a.length).toBeGreaterThan(0);
    expect(b.length).toBeGreaterThan(0);
    for (const owner of a) {
      expect(owner.descriptor.givenDefinitions.some((d) => d.id === 'M')).toBe(true);
      const matching = b.find((other) => other.descriptor.plan === owner.descriptor.plan)!;
      expect(matching.descriptor.givenDefinitions).not.toEqual(owner.descriptor.givenDefinitions);
      expect(mathematicalSourceFingerprint(matching.snapshot, matching.context, matching.goal)).not.toBe(
        mathematicalSourceFingerprint(owner.snapshot, owner.context, owner.goal),
      );
    }
  });
  it('rejects stale or forged given authority while retaining the original valid selector', () => {
    const original = originals.get('solid-volume')!;
    const changedMethod = structuredClone(original.intent);
    (changedMethod.context as any).method = 'volume';
    expect(
      reconstructArgument('solid-volume', { ...original.input, method: 'volume' }, changedMethod, createArgumentOperation()),
    ).toMatchObject({ status: 'unsupported', reason: 'public-method-scope' });
    for (const height of ['-4', '5']) {
      const input = { ...original.input, scene: structuredClone(original.input.scene!) };
      input.scene.template!.params.h = height;
      expect(recheckArgument('solid-volume', input, original.intent, createArgumentOperation()).status).not.toBe('published');
    }
    const forged = structuredClone(original.outcome);
    if (!forged.ok) throw Error(forged.error);
    forged.solution.answerTex = 'V = 999';
    expect(captureArgument('solid-volume', original.input, forged, createArgumentOperation())).toMatchObject({
      status: 'invalid',
      reason: 'published-argument-mismatch',
    });
    expect(
      reconstructArgument('solid-volume', { ...original.input, method: 'volume' }, original.intent, createArgumentOperation()),
    ).toMatchObject({ status: 'stale', reason: 'method' });
    publication(reconstructArgument('solid-volume', original.input, original.intent, createArgumentOperation()));
  });
  it('uses current figure guards when the numeric geometry stops being the original cube argument', () => {
    const original = originals.get('distance-point-plane')!;
    const scene = templateScene('box', { a: '3', b: '4', c: '5' }),
      input = {
        ...assembleSolveInput({ scene, taskKind: 'distance-point-plane', slots: { point: ['A'], plane: ['B', 'D', 'C1'] } }),
        method: 'synthetic' as const,
      };
    const checked = recheckArgument('distance-point-plane', input, original.intent, createArgumentOperation());
    expect(checked.status).not.toBe('published');
    expect(checked).not.toHaveProperty('solution');
  });
  it('shares actual operation bounds and distinguishes cancellation from mathematical refusal', () => {
    const original = originals.get('solid-volume')!;
    for (const limits of [{ ruleChecks: 1 }, { replayOperations: 0 }, { publications: 0 }, { preparedBytes: 0 }]) {
      const refused = reconstructArgument('solid-volume', original.input, original.intent, createArgumentOperation({ limits }));
      expect(refused.status).toBe('inconclusive');
      expect(refused).not.toHaveProperty('solution');
    }
    const operation = createArgumentOperation({ cancelled: () => true });
    expect(reconstructArgument('solid-volume', original.input, original.intent, operation)).toMatchObject({ status: 'inconclusive' });
    expect(original.intent).toBe(originals.get('solid-volume')!.intent);
  });
});
