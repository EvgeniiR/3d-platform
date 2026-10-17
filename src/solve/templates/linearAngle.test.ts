import { planeReference } from '../claim/planes';
import { requirePlaneTriple } from '../claim/planes';
import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { parseExact as n } from '../../math/parse';
import { RAD_ZERO, radAdd, radDiv, radSign, radSquare } from '../../math/rad';
import { v3 } from '../../math/vec3';
import { application, candidate, ref } from '../claim/core.testSupport';
import { factKey, freezeSnapshot } from '../claim/identity';
import { replay } from '../claim/replay';
import { buildRenderPlan } from '../claim/render';
import { holds } from '../claim/truth';
import type { Application, Claim, NamingContext, RuleSpec } from '../claim/types';
import { angleLinearDihedral, anglePlanes } from '../rules/linearAngle';
import { createMathTemplate } from './math';
import { createLinearAngleTemplate, linearAngleProfile } from './linearAngle';

/** Render-only fixtures replay explicit truthful premises; production source admission is not widened. */
function fixture(x: string) {
  const value = { cosSquared: radDiv(radSquare(n(x)), radAdd(radSquare(n(x)), n('4')))!, cosSign: radSign(n(x)) };
  const inputs: Claim[] = [
    { kind: 'on-line', point: 'O', line: ['O', 'E'] },
    { kind: 'orthogonal-directions', first: ['O', 'A'], second: ['O', 'E'] },
    { kind: 'orthogonal-directions', first: ['O', 'B'], second: ['O', 'E'] },
    { kind: 'angle', target: { kind: 'rays', at: 'O', first: 'A', second: 'B' }, value },
    ...['first', 'second'].flatMap((plane) => ['O', 'E'].map((point) => ({ kind: 'in-plane' as const, point, plane }))),
    { kind: 'in-plane', point: 'A', plane: 'first' },
    { kind: 'in-plane', point: 'B', plane: 'second' },
  ];
  const snapshot = freezeSnapshot({
    points: Object.fromEntries(
      Object.entries({
        O: v3(RAD_ZERO, RAD_ZERO, RAD_ZERO),
        E: v3(RAD_ZERO, RAD_ZERO, n('1')),
        A: v3(n('1'), RAD_ZERO, RAD_ZERO),
        B: v3(n(x), n('2'), RAD_ZERO),
      }).map(([id, position]) => [id, { origin: 'given' as const, name: id, definition: { kind: 'fixed' as const, position } }]),
    ),
    planes: { first: { triple: ['O', 'E', 'A'] }, second: { triple: ['O', 'E', 'B'] } },
    sources: Object.fromEntries(
      inputs.map((claim, i) => [String(i), { claim, origin: { kind: 'template' as const, clause: 'render-fixture' } }]),
    ),
    reservedNames: [],
  });
  const source: RuleSpec = {
    id: 'source.admit',
    revision: 1,
    cost: 0,
    family: 'definition',
    chapter: 'foundations',
    print: 'inline',
    *propose() {},
    check(s, b, p) {
      const claim = b.kind === 'source.admit' ? inputs[Number(b.source)] : undefined;
      return claim && p.length === 0 && holds(s, claim) ? { outputs: [claim], introduces: [] } : null;
    },
  };
  const apps: Application[] = inputs.map((claim, i) => application(snapshot, { kind: 'source.admit', source: String(i) }, [], [claim]));
  const binding = {
    kind: 'angle.linear-dihedral' as const,
    edge: ['O', 'E'] as const,
    first: 'A',
    second: 'B',
    firstFoot: 'O',
    secondFoot: 'O',
    translated: 'B',
  };
  const references = [0, 1, 0, 2, 3].map((i) => ref(apps[i]));
  const checked = angleLinearDihedral.check(
    snapshot,
    binding,
    references.map((r) => apps.find((a) => a.id === r.app)!.outputs[r.output]),
  )!;
  const linear = application(snapshot, binding, references, checked.outputs);
  apps.push(linear);
  const planeBinding = {
    kind: 'angle.planes' as const,
    first: 'first',
    second: 'second',
    edge: ['O', 'E'] as const,
    firstSide: 'A',
    secondSide: 'B',
  };
  const planeRefs = [4, 5, 6, 7, 8, 9].map((i) => ref(apps[i])).concat(ref(linear));
  const folded = anglePlanes.check(
    snapshot,
    planeBinding,
    planeRefs.map((r) => apps.find((a) => a.id === r.app)!.outputs[r.output]),
  )!;
  const root = application(snapshot, planeBinding, planeRefs, folded.outputs);
  apps.push(root);
  const submitted = candidate(apps, root),
    rules = [source, angleLinearDihedral, anglePlanes];
  const replayed = replay(
    snapshot,
    submitted.candidate,
    submitted.store,
    rules,
    {},
    { validate: () => true },
    { context: { method: 'synthetic', chapter: 'perpendicularity', allowBeyondSyllabus: false } },
  );
  if (!replayed.ok) throw Error(replayed.error);
  const proof = replayed.proof,
    naming: NamingContext = {
      planeRef: (id) => planeReference(snapshot.planes[id]),
      forApplication: () => {
        throw new Error('Fixture does not render grouped applications');
      },
      names: { O: 'O', E: 'E', A: 'A', B: 'B' },
      point: (id) => ({ id, name: id, position: proof.points[id] }),
      plane: (id) => requirePlaneTriple(snapshot, id).map((point) => ({ id: point, name: point, position: proof.points[point] })),
    };
  return { snapshot, proof, naming, plan: buildRenderPlan(snapshot, proof, rules) };
}
afterEach(() => setAppLocale('ru'));
describe('linear-angle fragments', () => {
  it.each(['-2', '0', '3'])('keeps the actual signed rays and truthful plane result cues for slope %s', (x) => {
    const f = fixture(x),
      math = createMathTemplate(f.snapshot, f.proof),
      render = createLinearAngleTemplate(f.snapshot, f.proof, math);
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      for (const app of f.proof.applications.filter((a) => a.rule === 'angle.linear-dihedral' || a.rule === 'angle.planes')) {
        const block = f.plan.blocks.find((b) => b.applications.some((a) => a.id === app.id))!;
        const fragment = render(app, { block, naming: f.naming })!;
        expect(fragment.lines.length).toBe(linearAngleProfile(app, new Map()));
        expect(fragment.lines.join('')).not.toMatch(/(?<!\\)theta|(?<!\\)varphi/);
        if (app.rule === 'angle.linear-dihedral') expect(fragment.angles).toEqual([{ at: 'O', first: 'A', second: 'B' }]);
        else {
          expect(fragment.angles).toBeUndefined();
          expect(fragment.planes).toEqual(['first', 'second']);
          expect(fragment.lines.at(-1)).toBe(x.startsWith('-') ? '\\varphi=180^\\circ-\\theta' : '\\varphi=\\theta');
        }
        expect(new Set(fragment.uses)).toEqual(new Set(['O', 'E', 'A', 'B']));
        expect(() => render({ ...app }, { block, naming: f.naming })).toThrow('outside its checked proof');
      }
    }
    const unowned = f.proof.applications.find((a) => a.rule === 'source.admit')!;
    expect(linearAngleProfile(unowned, new Map())).toBeNull();
    expect(render(unowned, { block: f.plan.blocks[0], naming: f.naming })).toBeNull();
    expect(factKey(f.proof.applications.at(-1)!.outputs[0])).toContain('angle');
  });
});
