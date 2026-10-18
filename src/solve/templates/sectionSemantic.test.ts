import { expect, it } from 'vitest';
import { parseExact as q } from '../../math/parse';
import { v3int } from '../../math/vec3';
import { application } from '../claim/core.testSupport';
import { factKey, freezeSnapshot } from '../claim/identity';
import { PILOT_PROOF_CONTEXT } from '../claim/policy';
import type { Claim, NamingContext, ReplayedProof } from '../claim/types';
import { sectionScaleCompose, sectionThalesConverse } from '../rules/sectionRatios';
import { createMathTemplate } from './math';
import { fragmentFixture } from './dihedralRealization.testSupport';
import { createSectionSemanticTemplate, sectionSemanticProfile } from './sectionSemantic';

it.each([
  ['1/2', 3, true],
  ['1/3', 2, false],
] as const)('prints the checked Thales conclusion with share %s and identifies a midline only for halves', (share, offset, isMidline) => {
  const ids = ['A', 'B', 'C', 'P', 'Q'];
  const positions = [v3int(0, 0, 0), v3int(6, 0, 0), v3int(0, 6, 0), v3int(offset, 0, 0), v3int(0, offset, 0)];
  const snapshot = freezeSnapshot({
    points: Object.fromEntries(
      ids.map((id, i) => [id, { origin: 'given', name: id, definition: { kind: 'fixed', position: positions[i] } }]),
    ),
    planes: {},
    sources: {},
    reservedNames: [],
  });
  const binding = { kind: 'section.thales-converse', apex: 'A', first: ['B', 'C'], second: ['P', 'Q'] } as const;
  const inputs: Claim[] = [
    { kind: 'noncollinear', triangle: ['A', 'B', 'C'] },
    { kind: 'division', point: 'P', a: 'A', b: 'B', t: q(share) },
    { kind: 'division', point: 'Q', a: 'A', b: 'C', t: q(share) },
  ];
  const checked = sectionThalesConverse.check(snapshot, binding, inputs)!;
  expect(checked).not.toBeNull();
  const app = application(snapshot, binding, [], checked.outputs);
  const proof: ReplayedProof = {
    snapshot: snapshot.id,
    context: PILOT_PROOF_CONTEXT,
    root: { app: app.id, output: 0, fact: factKey(app.outputs[0]) },
    applications: [app],
    cost: 1,
    points: Object.fromEntries(ids.map((id, i) => [id, positions[i]])),
  };
  const naming: NamingContext = {
    names: Object.fromEntries(ids.map((id) => [id, id])),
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
  const fragment = createSectionSemanticTemplate(
    snapshot,
    proof,
    math,
  )(app, { naming, block: { id: 'thales', applications: [app], dependsOn: [] } })!;
  expect(fragment.lines).toEqual(['PQ\\parallel BC']);
  expect(fragment.lines.length).toBeLessThanOrEqual(sectionSemanticProfile(app, proof)!);
  expect(fragment.notes.join(' ')).not.toBe('');
  expect(fragment.title.includes('Средняя линия')).toBe(isMidline);
  expect(fragment.notes.join(' ').includes('середины')).toBe(isMidline);
});

it('retains nontrivial composed ratio arithmetic as scalar school notation', () => {
  const ids = ['A', 'B', 'C', 'D', 'E', 'F'];
  const positions = [v3int(0, 0, 0), v3int(2, 0, 0), v3int(0, 1, 0), v3int(6, 1, 0), v3int(0, 2, 0), v3int(10, 2, 0)];
  const snapshot = freezeSnapshot({
    points: Object.fromEntries(
      ids.map((id, at) => [id, { origin: 'given', name: id, definition: { kind: 'fixed', position: positions[at] } }]),
    ),
    planes: {},
    sources: {},
    reservedNames: [],
  });
  const f = fragmentFixture(
    snapshot,
    [
      { kind: 'directed-scale', first: ['A', 'B'], second: ['C', 'D'], scale: q('1/3') },
      { kind: 'directed-scale', first: ['C', 'D'], second: ['E', 'F'], scale: q('3/5') },
    ],
    { kind: 'section.scale-compose', first: ['A', 'B'], via: ['C', 'D'], second: ['E', 'F'] },
    sectionScaleCompose,
  );
  const fragment = createSectionSemanticTemplate(f.snapshot, f.proof, f.math)(f.root, f.context)!;
  expect(fragment.lines).toEqual([
    '\\dfrac{AB}{EF}=\\dfrac{1}{3}\\cdot \\dfrac{3}{5}=\\dfrac{1}{5}',
    'AB\\parallel EF,\\quad AB=\\dfrac{1}{5}\\,EF',
  ]);
  expect(fragment.lines.length).toBe(sectionSemanticProfile(f.root, f.proof));
});
