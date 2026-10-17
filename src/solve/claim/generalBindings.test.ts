import { describe, expect, it } from 'vitest';
import { application, candidate, fixtureAuthority, graphRule, q, R, world } from './core.testSupport';
import { freezeSnapshot } from './identity';
import { PILOT_PROOF_CONTEXT } from './policy';
import { replay } from './replay';
import type { GeneralFigureSource, ProofSnapshot, RuleBinding, Triple } from './types';

// Injected schemas isolate dependency traversal, without asserting any general theorem.
const figure: GeneralFigureSource = {
  kind: 'general-prism',
  templateId: 'general-prism',
  base: { kind: 'triangle', cycle: ['A', 'B', 'C'], given: { mode: 'sas', a: q('1'), b: q('1'), angle: '90' } },
  top: ['B', 'C', 'D'],
  basePlane: 'base',
  vertical: { mode: 'height', value: q('1'), foot: { kind: 'base-vertex', point: 'A' } },
};
const original = world();
const snapshot = freezeSnapshot({
  ...original,
  figure,
  points: { ...original.points, H: { origin: 'auxiliary', definition: { kind: 'midpoint', a: 'A', b: 'B' } } },
  planes: {
    ...original.planes,
    hidden: { triple: ['A', 'B', 'H'] },
    parallel: { definition: { form: 'parallel-plane', point: 'A', reference: ['A', 'B', 'H'] } },
  },
});
function check(binding: RuleBinding, input: ProofSnapshot = snapshot) {
  const app = application(input, binding, [], [R]),
    graph = candidate([app]);
  return replay(input, graph.candidate, graph.store, [graphRule(binding, [], [R])], {}, fixtureAuthority, { context: PILOT_PROOF_CONTEXT });
}

describe('general source binding dependencies', () => {
  it('traverses each ordered metric and height role, including semantic plane dependencies', () => {
    const bindings: readonly RuleBinding[] = [
      { kind: 'definition.general-height', apex: 'D', foot: 'A', base: 'base' },
      { kind: 'length.cosine', at: 'A', first: 'B', second: 'C' },
    ];
    for (const binding of bindings) {
      expect(check(binding).ok).toBe(true);
      for (const field of Object.keys(binding).filter((field) => field !== 'kind')) {
        for (const replacement of field === 'base' ? ['hidden', 'parallel'] : ['H'])
          expect(check({ ...binding, [field]: replacement } as RuleBinding)).toMatchObject({
            ok: false,
            error: 'Point absent from premise ancestry',
          });
      }
    }
    expect(check({ kind: 'definition.general-height', apex: 'D', foot: 'A', base: 'missing' })).toMatchObject({
      ok: false,
      error: 'Unknown plane definition',
    });
    const first: RuleBinding = { kind: 'length.cosine', at: 'A', first: 'B', second: 'C' };
    expect(application(snapshot, first, [], [R]).id).not.toBe(application(snapshot, { ...first, first: 'C', second: 'B' }, [], [R]).id);
  });

  it('reads the implicit native source roles without treating the figure selector as a point', () => {
    for (const kind of ['definition.general-base', 'definition.general-extrusion'] as const) {
      const binding = { kind, source: 'figure' as const };
      expect(check(binding).ok).toBe(true);
      for (let at = 0; at < 3; at++) {
        const cycle = figure.base.cycle.map((point, i) => (i === at ? 'H' : point)) as unknown as Triple;
        expect(
          check(
            binding,
            freezeSnapshot({ ...snapshot, figure: { ...figure, base: { kind: 'triangle', given: figure.base.given, cycle } } }),
          ),
        ).toMatchObject({
          ok: false,
          error: 'Point absent from premise ancestry',
        });
        if (kind === 'definition.general-extrusion') {
          const top = figure.top.map((point, i) => (i === at ? 'H' : point)) as unknown as typeof figure.top;
          expect(check(binding, freezeSnapshot({ ...snapshot, figure: { ...figure, top } }))).toMatchObject({
            ok: false,
            error: 'Point absent from premise ancestry',
          });
        }
      }
      expect(check(binding, original).ok).toBe(false);
    }
    const pyramid: GeneralFigureSource = {
      kind: 'general-pyramid',
      templateId: 'general-tetrahedron',
      base: figure.base,
      apex: 'D',
      basePlane: 'base',
      vertical: figure.vertical,
    };
    const pyramidSnapshot = freezeSnapshot({ ...snapshot, figure: pyramid });
    expect(check({ kind: 'definition.general-base', source: 'figure' }, pyramidSnapshot).ok).toBe(true);
    expect(check({ kind: 'definition.general-extrusion', source: 'figure' }, pyramidSnapshot).ok).toBe(false);
  });
});
