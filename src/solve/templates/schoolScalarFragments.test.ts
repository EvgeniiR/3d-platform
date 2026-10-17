import { describe, expect, it } from 'vitest';
import katex from 'katex';
import { parseExact } from '../../math/parse';
import { rat } from '../../math/rational';
import { application, fixed, ref } from '../claim/core.testSupport';
import { canonicalSurfaceTerms, freezeSnapshot } from '../claim/identity';
import { applicationCost } from '../claim/policy';
import { prepareSchoolPresentation } from '../claim/schoolPresentation';
import { resolvePoint } from '../claim/truth';
import type { Claim, ReplayedProof } from '../claim/types';
import { SOLID_RULES, composeSolidRules } from '../solids/registry';
import { SOLID_MEASURE_RULES } from '../rules/solidMeasures';
import { answerDefinitionsKey, inspectAnswerDefinitions } from '../answerDefinitions';
import { buildSchoolAnswerDefinitions, createSchoolScalarEmitter } from './schoolScalarFragments';

const rules = composeSolidRules(SOLID_RULES, SOLID_MEASURE_RULES);
const context = { chapter: 'volumes', method: 'synthetic', allowBeyondSyllabus: false } as const;
/** Isolated presentation boundary, not theorem admission or a native-face proof. */
function fixture(values: readonly string[], mode: 'canonical' | 'operands' = 'canonical') {
  const claims: Claim[] = values.map((value) => ({ kind: 'polygon-area-sq', cycle: ['A', 'B', 'C'], value: parseExact(value) }));
  const snapshot = freezeSnapshot({
    points: { A: fixed(0, 0, 0), B: fixed(1, 0, 0), C: fixed(0, 1, 0) },
    planes: {},
    reservedNames: [],
    sources: Object.fromEntries(
      claims.map((claim, i) => [`given${i}`, { claim, origin: { kind: 'template' as const, clause: 'isolated-numeric-fixture' } }]),
    ),
  });
  const sources = claims.map((claim, i) => application(snapshot, { kind: 'source.admit', source: `given${i}` }, [], [claim]));
  const total = application(
    snapshot,
    { kind: 'solid.surface-sum', vertices: ['A', 'B', 'C'], faces: claims.map(() => ['A', 'B', 'C']) },
    sources.map((app) => ref(app)),
    [
      {
        kind: 'solid-surface-area',
        vertices: ['A', 'B', 'C'],
        terms: canonicalSurfaceTerms(values.map((value) => ({ coefficient: rat(1), radicand: parseExact(value) })))!,
      },
    ],
  );
  const applications = [...sources, total];
  const proof: ReplayedProof = {
    snapshot: snapshot.id,
    context,
    applications,
    root: ref(total),
    points: Object.fromEntries(Object.keys(snapshot.points).map((id) => [id, resolvePoint(snapshot, id)!])),
    cost: applications.reduce(
      (sum, app) =>
        sum +
        applicationCost(
          rules.find((rule) => rule.id === app.rule)!,
          app,
          context,
        ),
      0,
    ),
  };
  return prepareSchoolPresentation(snapshot, proof, rules, mode);
}

describe('checked school numeric fragments', () => {
  it('prints signed rational prefix equalities with complete exact source terms', () => {
    const checked = fixture(['100-sqrt(2)/3+sqrt(3)/5-sqrt(5)/7+sqrt(7)/11']);
    const emit = createSchoolScalarEmitter(checked);
    const rows = checked.nodes.filter((node) => checked.metadata.get(node.id)!.symbolDefinitions.length).map(emit.equality);
    expect(rows.some((row) => row.tex.includes('-'))).toBe(true);
    expect(rows.every((row) => !row.tex.includes('+-') && row.profile.maxSummands <= 2 && row.profile.physicalRows === 1)).toBe(true);
    for (const row of rows) expect(() => katex.renderToString(row.tex, { throwOnError: true })).not.toThrow();
    expect(rows.some((row) => row.tex.includes('\\sqrt{q_'))).toBe(true);
    expect(rows.some((row) => row.tex.includes('\\sqrt{7}'))).toBe(true);
    expect(rows.at(-1)!.symbol).toBe(emit.answer().tex);
  });

  it('packs an arbitrarily longer finite scalar into multiple definition blocks with no extra owner cost', () => {
    const primes = [2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37];
    for (const size of [3, 6, 12]) {
      const checked = fixture([
        `100+${primes
          .slice(0, size)
          .map((p) => `sqrt(${p})/13`)
          .join('+')}`,
      ]);
      const result = buildSchoolAnswerDefinitions(checked);
      expect(inspectAnswerDefinitions(result.definitions)).toEqual([]);
      expect(result.evidence!.root).toEqual(checked.proof.root);
      expect(result.evidence!.rootCompletion).toBe(checked.rootCompletion);
      expect(result.evidence!.definitionsKey).toBe(answerDefinitionsKey(result.definitions!));
      expect(result.definitions!.blocks.every((block) => block.rows.length <= 9)).toBe(true);
      expect(result.definitions!.scale).toBeNull();
      expect(checked.cost).toBe(checked.proof.cost);
      if (size === 12) expect(result.definitions!.blocks.length).toBeGreaterThan(1);
      expect(inspectAnswerDefinitions(JSON.parse(JSON.stringify(result.definitions)))).toEqual([]);
    }
  });

  it('preserves the positive root of area squared and every distinct surface term', () => {
    const checked = fixture(['10+sqrt(2)+sqrt(3)', '20+sqrt(5)+sqrt(7)']);
    const emit = createSchoolScalarEmitter(checked);
    const surfaceTerms = checked.nodes.filter((node) => node.payload.kind === 'surface-term').map(emit.equality);
    expect(surfaceTerms).toHaveLength(2);
    expect(surfaceTerms.every((row) => row.tex.includes('\\sqrt{'))).toBe(true);
    const result = buildSchoolAnswerDefinitions(checked);
    for (const row of surfaceTerms) expect(result.evidence!.rows.some((evidence) => evidence.rowId === row.id)).toBe(true);
    expect(result.definitions!.blocks.flatMap((block) => block.rows).some((row) => row.uses.length === 2)).toBe(true);
  });

  it('keeps cross-owner numeric closure for factored face contributions, without unrelated definitions', () => {
    const checked = fixture(['10+sqrt(2)+sqrt(3)', '20+sqrt(5)+sqrt(7)'], 'operands');
    const { definitions, evidence } = buildSchoolAnswerDefinitions(checked);
    expect(new Set(evidence!.rows.map((row) => row.owner)).size).toBe(3);
    expect(inspectAnswerDefinitions(definitions)).toEqual([]);
    expect(evidence!.rows.every((row) => checked.symbols.has(row.symbol))).toBe(true);
    expect(definitions!.roots).toEqual(evidence!.symbolUses);
    expect(evidence!.rows.some((row) => checked.nodes.find((node) => node.id === row.node)!.payload.kind === 'surface-face-group')).toBe(
      true,
    );
  });

  it('counts a two-term whole producer when its value is printed in a numeric substitution', () => {
    const checked = fixture(['3+sqrt(2)', '5+sqrt(3)'], 'operands');
    const result = buildSchoolAnswerDefinitions(checked);
    expect(inspectAnswerDefinitions(result.definitions)).toEqual([]);
    expect(result.evidence!.rows.some((row) => row.profile.maxSummands === 2)).toBe(true);
  });

  it('omits answer definitions when the retained small result contains no aliases', () => {
    const checked = fixture(['4']);
    const result = buildSchoolAnswerDefinitions(checked);
    expect(result.answer.tex).toBe('2');
    expect(result).not.toHaveProperty('definitions');
    expect(result).not.toHaveProperty('evidence');
  });

  it('rejects copied checker outputs, foreign nodes and a theorem phase masquerading as arithmetic', () => {
    const checked = fixture(['10+sqrt(2)+sqrt(3)']),
      emit = createSchoolScalarEmitter(checked);
    expect(() => createSchoolScalarEmitter({ ...checked })).toThrow();
    const numeric = checked.nodes.find((node) => checked.metadata.get(node.id)!.symbolDefinitions.length)!;
    expect(() => emit.equality({ ...numeric })).toThrow(/foreign presentation node/);
    expect(() => emit.equality(checked.nodes[0])).toThrow(/operation/);
    expect(() => emit.reference({ kind: 'symbol', symbol: 'q_{999}', node: numeric.id })).toThrow(/foreign scalar symbol/);
    expect(() => emit.reference({ kind: 'evidence', ref: { ...checked.root, output: 9 }, quantity: 'surface' })).toThrow(
      /foreign evidence/,
    );
  });
});
