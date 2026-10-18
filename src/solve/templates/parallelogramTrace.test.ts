import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { v3int } from '../../math/vec3';
import { application } from '../claim/core.testSupport';
import { freezeSnapshot } from '../claim/identity';
import { PILOT_PROOF_CONTEXT } from '../claim/policy';
import { resolvePoint } from '../claim/truth';
import type { Claim, NamingContext, ReplayedProof, RuleBinding, Square } from '../claim/types';
import { SECTION_PARALLELOGRAM_TRACE_RULES } from '../rules/sectionParallelogramTrace';
import { createMathTemplate } from './math';
import { createParallelogramTraceTemplate } from './parallelogramTrace';

const cycle: Square = ['A', 'B', 'C', 'D'];
afterEach(() => setAppLocale('ru'));
describe('face trace endpoint presentation', () => {
  it('reads endpoint shares without nonexistent division premises and never claims degenerate triangle similarity', () => {
    const positions = [v3int(0, 0, 0), v3int(2, 0, 0), v3int(2, 2, 0), v3int(0, 2, 0)];
    const snapshot = freezeSnapshot({
      points: Object.fromEntries(
        cycle.map((id, i) => [id, { origin: 'given', name: id, definition: { kind: 'fixed', position: positions[i] } }]),
      ),
      planes: {},
      sources: {},
      reservedNames: [],
    });
    for (const binding of [
      { kind: 'section.parallelogram-trace-direction', cycle, mode: 'adjacent', first: 'B', second: 'D' },
      { kind: 'section.parallelogram-trace-division', cycle, mode: 'opposite', first: 'B', second: 'D', point: 'D' },
    ] as const) {
      const inputs: Claim[] = [
        { kind: 'convex-polygon', cycle },
        { kind: 'square', cycle },
        ...(binding.kind === 'section.parallelogram-trace-division'
          ? [
              { kind: 'on-line' as const, point: 'D', line: ['B', 'D'] as const },
              { kind: 'on-line' as const, point: 'D', line: ['A', 'D'] as const },
            ]
          : []),
      ];
      const rule = SECTION_PARALLELOGRAM_TRACE_RULES.find((r) => r.id === binding.kind)!;
      const checked = rule.check(snapshot, binding as RuleBinding, inputs);
      expect(checked).not.toBeNull();
      const app = application(snapshot, binding, [], checked!.outputs);
      const proof: ReplayedProof = {
        snapshot: snapshot.id,
        context: PILOT_PROOF_CONTEXT,
        root: { app: app.id, output: 0, fact: '' },
        applications: [app],
        cost: 1,
        points: Object.fromEntries(cycle.map((id) => [id, resolvePoint(snapshot, id)!])),
      };
      const naming: NamingContext = {
        names: Object.fromEntries(cycle.map((id) => [id, id])),
        point: (id) => ({ id, name: id, position: proof.points[id] }),
        plane: () => {
          throw Error('No plane');
        },
        planeRef: () => {
          throw Error('No plane');
        },
        forApplication: () => {
          throw Error('No group');
        },
      };
      const math = { ...createMathTemplate(snapshot, proof), premises: () => inputs };
      const render = createParallelogramTraceTemplate(snapshot, proof, math);
      const context = { naming, block: { id: 'trace', applications: [app], dependsOn: [] } };
      for (const locale of ['ru', 'en'] as const) {
        setAppLocale(locale);
        const fragment = render(app, context)!;
        expect(fragment.lines.length).toBeLessThanOrEqual(9);
        expect(fragment.lines.join('\n')).not.toContain('\\sim');
        expect(fragment.notes.join(' ').length).toBeLessThanOrEqual(340);
        if (locale === 'en') expect(fragment.notes.join(' ')).not.toMatch(/[А-Яа-яЁё]/);
      }
    }
  });
});
