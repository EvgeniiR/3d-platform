import { describe, expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { parseExact } from '../../math/parse';
import { radSub, RAD_ONE } from '../../math/rad';
import { application, candidate } from '../claim/core.testSupport';
import { auxiliaryId } from '../claim/identity';
import { PILOT_PROOF_CONTEXT } from '../claim/policy';
import { replay } from '../claim/replay';
import { holds, resolvePoint } from '../claim/truth';
import type { PointDefinition, RuleBinding } from '../claim/types';
import { admitConstructionWorld, constructionCandidates } from '../planning/constructionRequests';
import { constructorPrerequisites } from '../planning/constructorPrerequisites';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { constructionFootLine, constructionFootPlane } from '../rules/pilotMetric';
import { authoredRelativeDefinition, definitionDeclarations, definitionParents, sameDefinition } from './declarations';

const limits = { auxiliaries: 4, depth: 4, enumeration: 64 };
describe('shared relative definition declarations', () => {
  it('recognizes equivalent directed division spellings without equating coincident constructions', () => {
    for (const t of ['0', '1/3', '1/2', '1', '2']) {
      const first: PointDefinition = { kind: 'division', a: 'A', b: 'C', t: parseExact(t) };
      const second: PointDefinition = { kind: 'division', a: 'C', b: 'A', t: radSub(RAD_ONE, parseExact(t)) };
      expect(sameDefinition(first, second)).toBe(true);
    }
    const midpoint = authoredRelativeDefinition({ kind: 'midpoint', a: 'A', b: 'C' })!;
    const ratio = authoredRelativeDefinition({ kind: 'ratio', a: 'A', b: 'C', m: '1', n: '1' })!;
    const division = authoredRelativeDefinition({ kind: 'on-line', a: 'C', b: 'A', t: '1/2' })!;
    expect(sameDefinition(midpoint, ratio) && sameDefinition(ratio, division)).toBe(true);
    expect(sameDefinition(midpoint, { kind: 'midpoint', a: 'B', b: 'D' })).toBe(false);
    expect(authoredRelativeDefinition({ kind: 'foot-plane', point: 'A1', refs: ['A', 'B', 'C', 'D'], form: 'parallel-line' })).toBeNull();
    expect(authoredRelativeDefinition({ kind: 'ratio', a: 'A', b: 'B', m: '0', n: '0' })).toBeNull();
  });

  it('reuses an admitted authored midpoint for a dependent constructor while preserving its authored identity', () => {
    const scene = templateScene('cube', { a: '4' });
    scene.points.push(
      { id: 'M', name: 'TeacherCentre', role: 'aux', def: { kind: 'ratio', a: 'A', b: 'C', m: '1', n: '1' } },
      { id: 'N', name: 'OtherCentre', role: 'aux', def: { kind: 'midpoint', a: 'B', b: 'D' } },
    );
    const base = createFigureSnapshot(scene, ['M', 'N'], {}, {})!;
    const [reuse] = [...constructionCandidates(base, { kind: 'midpoint', a: 'C', b: 'A' })];
    expect(reuse.point).toBe('M');
    expect(base.points.M).toMatchObject({ name: 'TeacherCentre', origin: 'given' });
    const dependent: PointDefinition = { kind: 'foot-line', point: reuse.point, line: ['S', 'A'] };
    expect(definitionParents(dependent)[0]).toBe('M');
    expect(resolvePoint(base, 'M')).toEqual(resolvePoint(base, 'N'));
    expect(sameDefinition(base.points.M.definition, base.points.N.definition)).toBe(false);
  });

  for (const profile of ['line', 'plane'] as const)
    it(`checks authored and generated ${profile} feet through the same original rule and replay boundary`, () => {
      for (const a of ['1/3', '2', 'sqrt(2)']) {
        const scene = templateScene('cube', { a });
        const definition: PointDefinition =
          profile === 'line'
            ? { kind: 'foot-line', point: 'B', line: ['A', 'C'] }
            : { kind: 'foot-plane', point: 'B1', plane: ['A', 'B', 'D1'] };
        scene.points.push({
          id: 'H',
          name: 'TeacherFoot',
          role: 'aux',
          def:
            profile === 'line'
              ? { kind: 'foot-line', point: 'B', a: 'A', b: 'C' }
              : { kind: 'foot-plane', point: 'B1', refs: ['A', 'B', 'D1'] },
        });
        const authored = createFigureSnapshot(scene, ['H'], {}, {})!;
        expect(authored).not.toBeNull();
        const original = createFigureSnapshot(templateScene('cube', { a }), [], {}, {})!;
        const id = auxiliaryId(definition);
        const generated = admitConstructionWorld(original, { [id]: { origin: 'auxiliary', definition } }, limits);
        expect(generated.ok).toBe(true);
        if (!generated.ok) throw Error(generated.reason);
        const rule = profile === 'line' ? constructionFootLine : constructionFootPlane;
        for (const [snapshot, foot, introduces] of [
          [authored, 'H', []],
          [generated.snapshot, id, [id]],
        ] as const) {
          const declarations = [...definitionDeclarations(snapshot, foot)];
          expect(declarations).toHaveLength(1);
          const binding: RuleBinding = declarations[0].binding;
          const checked = rule.check(snapshot, binding, []);
          expect(checked?.introduces).toEqual(introduces);
          expect(checked?.outputs.every((claim) => holds(snapshot, claim))).toBe(true);
          if (!checked) throw Error('Original foot checker refused its declaration');
          const root = application(snapshot, binding, [], checked.outputs, checked.introduces);
          const proof = candidate([root]);
          expect(replay(snapshot, proof.candidate, proof.store, [rule], {}, FIGURE_AUTHORITY, { context: PILOT_PROOF_CONTEXT }).ok).toBe(
            true,
          );
          expect(replay(snapshot, proof.candidate, proof.store, [], {}, FIGURE_AUTHORITY, { context: PILOT_PROOF_CONTEXT }).ok).toBe(false);
          for (const output of checked.outputs) {
            const rows = [...constructorPrerequisites({ snapshot, goal: output, points: Object.keys(snapshot.points), spend: () => true })];
            expect(rows.some((row) => row.binding.kind === rule.id)).toBe(true);
          }
          const invalid = { ...binding, point: 'A' } as RuleBinding;
          expect(rule.check(snapshot, invalid, [])).toBeNull();
        }
        const [reuse] = [...constructionCandidates(authored, { kind: 'definition', definition })];
        expect(reuse.point).toBe('H');
        expect(authored.points.H.name).toBe('TeacherFoot');
        expect(
          Object.values(authored.sources).some(
            ({ claim }) => (claim.kind === 'foot-line' || claim.kind === 'foot-plane') && claim.foot === 'H',
          ),
        ).toBe(false);
      }
    });
});
