import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { deserialize, serialize } from 'node:v8';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import katex from 'katex';
import { setAppLocale } from '../../i18n/locale';
import { PLAIN_SCALE, SYMBOL_SCALE, unitScale } from '../../math/dimension';
import { answerDefinitionsKey, inspectAnswerDefinitions } from '../answerDefinitions';
import { stableKey } from '../claim/identity';
import { applyMeasureScale } from '../dimensions';
import type { CoordinateProofDiagnostics, Solution, SolveInput } from '../types';
import { buildCoordinateAnswerDefinitions, coordinateScalarEquality } from './answerDefinitions';
import * as planner from './plan';
import * as replay from './replay';
import * as admission from './sources';
import * as presentationCompiler from './presentationScalars';
import { renderCoordinateSection } from './sections';
import { coordinateAreaTex, coordinatePhysicalRows, coordinateScalarNames } from './templates';
import { localesFor } from '../../test/deep.testSupport';

/** The default tier renders the first use in both languages and each later one in one, alternating (`localesFor`); `DEEP=1` renders both everywhere. */
let localeTurn = 0;

type Retained = { id: string; input: Pick<SolveInput, 'scale'>; outcome: { diagnostics: CoordinateProofDiagnostics; solution: Solution } };
// Acceptance consumes the frozen runtime cache; no fixture plans or replays are permitted here.
const cachePath = process.env.COORDINATE_ANSWER_CACHE;
const cached: Retained[] = cachePath ? deserialize(readFileSync(cachePath)) : [];
const attached: (Retained & { locale: 'ru' | 'en' })[] = [];
const report: object[] = [];
afterAll(() => {
  const directory = process.env.COORDINATE_ANSWER_ACCEPTANCE_DIR;
  if (!directory) return;
  mkdirSync(directory, { recursive: true });
  writeFileSync(join(directory, 'outcomes.bin'), serialize(attached));
  writeFileSync(
    join(directory, 'report.json'),
    JSON.stringify(
      { source: cachePath, checks: 'retained data only; admission, planning, replay and presentation compilation forbidden', report },
      null,
      2,
    ),
  );
});
const fixture = (id: string) => {
  const result = cached.find((entry) => entry.id === id);
  if (!result) throw new Error(`Missing retained coordinate fixture: ${id}`);
  return result.outcome.diagnostics;
};
const namesOf = ({ proof, presentation }: CoordinateProofDiagnostics) =>
  coordinateScalarNames(
    presentation,
    Object.values(proof.source.points).map((point) => point.name),
  );
const build = (diagnostic: CoordinateProofDiagnostics) => {
  const names = namesOf(diagnostic),
    answer = coordinateAreaTex(diagnostic.proof, diagnostic.presentation, names);
  return buildCoordinateAnswerDefinitions(
    diagnostic.proof,
    diagnostic.presentation,
    { tex: `S = ${answer.answer}`, symbolUses: answer.symbolUses },
    names,
  );
};

beforeEach(() => {
  const forbidden = () => {
    throw new Error('Answer acceptance must not recompute a mathematical proof');
  };
  vi.spyOn(admission, 'prepareCoordinate').mockImplementation(forbidden);
  vi.spyOn(planner, 'planCoordinate').mockImplementation(forbidden);
  vi.spyOn(replay, 'replayCoordinate').mockImplementation(forbidden);
  vi.spyOn(presentationCompiler, 'prepareCoordinatePresentation').mockImplementation(forbidden);
});
afterEach(() => {
  vi.restoreAllMocks();
  setAppLocale('ru');
});

describe.skipIf(!cachePath)('retained coordinate answer definitions', () => {
  it('attaches a complete numeric answer closure at zero revealed steps and preserves every cached proof partition', () => {
    expect(cached).toHaveLength(9);
    for (const entry of cached) {
      const { proof, presentation, blocks } = entry.outcome.diagnostics,
        before = stableKey({ proof, nodes: presentation.nodes, blocks });
      for (const locale of localesFor(localeTurn++)) {
        setAppLocale(locale);
        const r = renderCoordinateSection(proof, entry.input.scale, presentation),
          expected = build(entry.outcome.diagnostics);
        expect(r.proof).toBe(proof);
        expect(r.presentation).toBe(presentation);
        expect(r.cost).toBe(proof.cost);
        if (locale === 'ru' && (!entry.input.scale || entry.input.scale.kind === 'plain'))
          expect(r.solution.answerTex).toBe(entry.outcome.solution.answerTex);
        expect(r.rendered.diagnostics).toEqual(blocks);
        expect(r.solution.steps.map((step) => step.lines)).toEqual(
          entry.outcome.solution.steps
            .filter((step) => step.id !== 'scale-normalization' && step.id !== 'scale-restore')
            .map((step) => step.lines),
        );
        expect(r.solution.answerDefinitions).toEqual(expected.definitions);
        expect(r.diagnostics.answerDefinitions).toEqual(expected.evidence);
        const finished = applyMeasureScale(r.solution, 'section', entry.input.scale ?? PLAIN_SCALE);
        // The frozen public cache stores its unit case in English and all other cases in Russian.
        if (locale === (entry.id === 'twelve-term-unit' ? 'en' : 'ru')) expect(finished.answerTex).toBe(entry.outcome.solution.answerTex);
        attached.push({ ...entry, locale, outcome: { ...entry.outcome, solution: finished, diagnostics: r.diagnostics } });
        report.push({
          id: entry.id,
          locale,
          cost: r.cost,
          proofBlocks: r.proofBlocks,
          rowCount: expected.evidence?.rows.length ?? 0,
          blockCount: expected.definitions?.blocks.length ?? 0,
          answerTex: finished.answerTex,
          definitions: finished.answerDefinitions,
        });
        if (!expected.definitions || !expected.evidence) {
          expect(r.solution).not.toHaveProperty('answerDefinitions');
          expect(r.diagnostics).not.toHaveProperty('answerDefinitions');
          continue;
        }
        const definitions = expected.definitions,
          rows = definitions.blocks.flatMap((block) => block.rows),
          seen = new Set<string>();
        expect(inspectAnswerDefinitions(definitions)).toEqual([]);
        expect(definitions.unscaledAnswerTex).toBe(r.solution.answerTex);
        expect(definitions.scale).toBeNull();
        expect(expected.evidence.definitionsKey).toBe(answerDefinitionsKey(definitions));
        expect(expected.evidence.root).toEqual(proof.candidate.root);
        expect(expected.evidence.rootCompletion).toBe(presentation.completion.get(proof.candidate.root.app));
        expect(rows.length).toBeGreaterThan(0);
        const names = namesOf(entry.outcome.diagnostics);
        for (const block of definitions.blocks) expect(block.rows.length).toBeLessThanOrEqual(9);
        for (const [index, row] of rows.entries()) {
          row.uses.forEach((symbol) => expect(seen.has(symbol)).toBe(true));
          const evidence = expected.evidence.rows[index],
            node = presentation.nodes.find((node) => node.id === evidence.node)!;
          const { profile: _profile, ...numeric } = coordinateScalarEquality(presentation, node, names);
          expect(row).toEqual(numeric);
          expect(evidence.profile).toEqual(presentation.metadata.get(node.id)!.profile);
          expect(evidence.profile.physicalRows).toBe(1);
          expect(evidence.profile.maxSummands).toBeLessThanOrEqual(2);
          expect(coordinatePhysicalRows([row.tex])).toBe(1);
          expect(row.tex).not.toContain('S^2=');
          katex.renderToString(row.tex, { throwOnError: true, strict: 'error' });
          seen.add(row.symbol);
        }
        definitions.roots.forEach((symbol) => expect(seen.has(symbol)).toBe(true));
        // Answer rows are independently available even when no proof step is displayed.
        expect({ answer: r.solution.answerTex, definitions, revealedSteps: [] }.definitions.blocks).toHaveLength(definitions.blocks.length);
      }
      expect(stableKey({ proof, nodes: presentation.nodes, blocks })).toBe(before);
    }
  });

  it('selects squared-area and exact-root closures from the emitter branch, omitting literal answers', () => {
    const squared = fixture('three-term-symbolic-context'),
      exact = fixture('exact-area-alias');
    expect(squared.proof.value.exact).toBeNull();
    expect(build(squared).evidence!.rows.every((row) => row.slot.kind === 'area.squared')).toBe(true);
    expect(build(exact).evidence!.rows.every((row) => row.slot.kind === 'root.exact')).toBe(true);
    expect(build(fixture('school-box-diagonal-section'))).toEqual({});
    expect(build(fixture('twelve-term-unit')).definitions!.blocks.length).toBeGreaterThan(1);
  });

  it('rejects matching labels from another proof, a wrong root, omitted aliases and altered retained slots or profiles', () => {
    const d = fixture('three-term-symbolic-context'),
      names = namesOf(d),
      answer = coordinateAreaTex(d.proof, d.presentation, names),
      emitted = { tex: `S = ${answer.answer}`, symbolUses: answer.symbolUses };
    expect(() => buildCoordinateAnswerDefinitions(structuredClone(d.proof), d.presentation, emitted, names)).toThrow('another proof');
    const other = fixture('twelve-term-unit');
    expect(() => buildCoordinateAnswerDefinitions(other.proof, d.presentation, emitted, namesOf(other))).toThrow();
    expect(() =>
      buildCoordinateAnswerDefinitions(
        { ...d.proof, candidate: { ...d.proof.candidate, root: { app: 'foreign', kind: 'area' } } },
        d.presentation,
        emitted,
        names,
      ),
    ).toThrow('area root');
    expect(() => buildCoordinateAnswerDefinitions(d.proof, d.presentation, { ...emitted, symbolUses: [] }, names)).toThrow('root branch');
    const built = build(d),
      first = built.evidence!.rows[0],
      node = d.presentation.nodes.find((item) => item.id === first.node)!;
    const metadata = new Map(d.presentation.metadata),
      original = metadata.get(node.id)!;
    metadata.set(node.id, { ...original, profile: { ...original.profile, maxSummands: 1 } });
    expect(() => buildCoordinateAnswerDefinitions(d.proof, { ...d.presentation, metadata }, emitted, names)).toThrow('row profile');
    const symbols = new Map(d.presentation.symbols),
      definition = symbols.get(first.symbol)!;
    symbols.set(first.symbol, { ...definition, slot: { owner: 'foreign', kind: 'area.squared' } });
    expect(() => buildCoordinateAnswerDefinitions(d.proof, { ...d.presentation, symbols }, emitted, names)).toThrow(
      'foreign prefix predecessor',
    );
    const aliases = new Map(d.presentation.aliases);
    aliases.clear();
    expect(() => buildCoordinateAnswerDefinitions(d.proof, { ...d.presentation, aliases }, emitted, names)).toThrow('root branch');
  });

  it('retains numeric rows and unscaled evidence through plain, symbolic and unit finishing', () => {
    const d = fixture('three-term-symbolic-context');
    for (const locale of localesFor(localeTurn++)) {
      setAppLocale(locale);
      for (const scale of [PLAIN_SCALE, SYMBOL_SCALE, unitScale('cm')]) {
        const r = renderCoordinateSection(d.proof, scale, d.presentation),
          before = stableKey(r.solution.answerDefinitions),
          evidence = r.diagnostics.answerDefinitions,
          finished = applyMeasureScale(r.solution, 'section', scale);
        expect(stableKey(r.solution.answerDefinitions)).toBe(before);
        expect(r.diagnostics.answerDefinitions).toBe(evidence);
        expect(finished.answerDefinitions!.blocks).toEqual(r.solution.answerDefinitions!.blocks);
        expect(finished.answerDefinitions!.unscaledAnswerTex).toBe(r.solution.answerTex);
        expect(finished.answerDefinitions!.scale).toEqual(scale.kind === 'plain' ? null : { measure: scale, power: 2 });
        expect(applyMeasureScale(r.solution, 'section', scale)).toEqual(finished);
        katex.renderToString(finished.answerTex, { throwOnError: true, strict: 'error' });
      }
    }
  });
});
