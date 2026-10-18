import { afterEach, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { parseExact as q } from '../../math/parse';
import { v3int } from '../../math/vec3';
import { application } from '../claim/core.testSupport';
import { freezeSnapshot } from '../claim/identity';
import { PILOT_PROOF_CONTEXT } from '../claim/policy';
import type { Claim, NamingContext, ReplayedProof, RuleBinding } from '../claim/types';
import { sectionAreaTrapezoidStrip } from '../rules/trapezoidStrip';
import { createMathTemplate } from './math';
import { createTrapezoidStripTemplate, trapezoidStripProfile } from './trapezoidStrip';

afterEach(() => setAppLocale('ru'));
it('shows both trapezoid formulas, height addition, numeric substitution and exact area in both locales', () => {
  const cycle = ['A', 'B', 'C', 'D', 'E', 'F'],
    parts = [
      ['A', 'B', 'C', 'F'],
      ['F', 'C', 'D', 'E'],
    ] as const;
  const positions = [v3int(0, 0, 0), v3int(2, 0, 0), v3int(3, 1, 0), v3int(2, 2, 0), v3int(0, 2, 0), v3int(-1, 1, 0)];
  const snapshot = freezeSnapshot({
    points: Object.fromEntries(
      cycle.map((id, i) => [id, { origin: 'given', name: id, definition: { kind: 'fixed', position: positions[i] } }]),
    ),
    planes: {},
    sources: {},
    reservedNames: [],
  });
  const binding: RuleBinding = {
    kind: 'section.area-trapezoid-strip',
    cycle,
    parts,
    bases: [
      ['A', 'B'],
      ['F', 'C'],
      ['D', 'E'],
    ],
    transversal: ['A', 'E'],
  };
  const inputs: Claim[] = [
    { kind: 'convex-polygon', cycle },
    { kind: 'polygon-partition', cycle, parts },
    { kind: 'parallel-directions', first: ['A', 'B'], second: ['F', 'C'] },
    { kind: 'parallel-directions', first: ['F', 'C'], second: ['D', 'E'] },
    { kind: 'on-line', point: 'A', line: ['A', 'B'] },
    { kind: 'on-line', point: 'E', line: ['D', 'E'] },
    { kind: 'orthogonal-directions', first: ['A', 'E'], second: ['A', 'B'] },
    ...binding.bases.map((segment, i): Claim => ({ kind: 'length-sq', segment, value: q(i === 1 ? '16' : '4') })),
    { kind: 'length-sq', segment: ['A', 'E'], value: q('4') },
  ];
  const checked = sectionAreaTrapezoidStrip.check(snapshot, binding, inputs)!;
  expect(checked).not.toBeNull();
  const app = application(snapshot, binding, [], checked.outputs);
  const proof: ReplayedProof = {
    snapshot: snapshot.id,
    context: PILOT_PROOF_CONTEXT,
    root: { app: app.id, output: 0, fact: '' },
    applications: [app],
    cost: 3,
    points: Object.fromEntries(cycle.map((id, i) => [id, positions[i]])),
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
  const render = createTrapezoidStripTemplate(snapshot, proof, math),
    context = { naming, block: { id: 'strip', applications: [app], dependsOn: [] } };
  let lines: readonly string[] = [];
  for (const locale of ['ru', 'en'] as const) {
    setAppLocale(locale);
    const fragment = render(app, context)!;
    if (lines.length) expect(fragment.lines).toEqual(lines);
    else lines = fragment.lines;
    expect(fragment.lines).toHaveLength(trapezoidStripProfile(app, new Map())!);
    expect(fragment.lines).toContain('h_{1}+h_{2}=H');
    expect(fragment.lines.at(-1)).toBe('S_{ABCDEF}=6');
    expect(fragment.lines[2]).toContain('h_{1}');
    expect(fragment.lines[3]).toContain('h_{2}');
    expect(fragment.notes.join(' ').length).toBeLessThanOrEqual(230);
    if (locale === 'en') expect(fragment.title + fragment.notes.join(' ')).not.toMatch(/[А-Яа-яЁё]/);
    expect(fragment.segments).toContainEqual(['A', 'E']);
  }
});
