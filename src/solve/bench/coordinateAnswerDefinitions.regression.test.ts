import { readFileSync } from 'node:fs';
import { deserialize, serialize } from 'node:v8';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { appLocale, setAppLocale } from '../../i18n/locale';
import { LIBRARY } from '../../tasks/library';
import { applyMeasureScale } from '../dimensions';
import { buildCoordinateAnswerDefinitions } from '../coordinates/answerDefinitions';
import { coordinateAreaTex, coordinateScalarNames } from '../coordinates/templates';
import * as sources from '../coordinates/sources';
import * as planner from '../coordinates/plan';
import * as replay from '../coordinates/replay';
import * as compilation from '../coordinates/presentationScalars';
import * as publicAdapter from '../coordinates/publicAdapter';
import { solve } from '../solvers';
import type { SolveInput, SolveOutcome } from '../types';
import { copyPublicAnswer } from './answerDefinitions';
import { serializeCoordinateProofDiagnostics, inspectCoordinateProofDiagnostics } from './coordinateProofDiagnostics';
import { collectCorpus, corpusDiagnostics } from './corpus';
import { createBaseline, scoreCorpus, type ScorerRecord } from './scorer';

// This acceptance seam reuses retained checked outcomes; it never creates substitute mathematical fixtures.
const cachePath = process.env.COORDINATE_ANSWER_CACHE;
const cached: { id: string; input: SolveInput; outcome: Extract<SolveOutcome, { ok: true }> }[] = cachePath
  ? deserialize(readFileSync(cachePath))
  : [];
const previousLocale = appLocale();
afterEach(() => {
  vi.restoreAllMocks();
  setAppLocale(previousLocale);
});

function forbidMath() {
  const forbidden = () => {
    throw Error('Answer attachment must not recompute mathematics');
  };
  vi.spyOn(sources, 'prepareCoordinate').mockImplementation(forbidden);
  vi.spyOn(planner, 'planCoordinate').mockImplementation(forbidden);
  vi.spyOn(replay, 'replayCoordinate').mockImplementation(forbidden);
  vi.spyOn(compilation, 'prepareCoordinatePresentation').mockImplementation(forbidden);
}
function fixture(id = 'three-term-symbolic-context') {
  const entry = cached.find((entry) => entry.id === id)!;
  if (!entry) throw Error(`Missing retained outcome: ${id}`);
  const old = entry.outcome;
  if (old.diagnostics?.kind !== 'coordinate-proof') throw Error('Expected retained coordinate evidence');
  setAppLocale(id === 'twelve-term-unit' ? 'en' : 'ru');
  const { proof, presentation } = old.diagnostics;
  const formatted = coordinateAreaTex(proof, presentation);
  const names = coordinateScalarNames(
    presentation,
    Object.values(proof.source.points).map((point) => point.name),
  );
  const pair = buildCoordinateAnswerDefinitions(
    proof,
    presentation,
    { tex: `S = ${formatted.answer}`, symbolUses: formatted.symbolUses },
    names,
  );
  const normalized = {
    ...old.solution,
    answerTex: `S = ${formatted.answer}`,
    steps: old.solution.steps.filter((step) => !['scale-normalization', 'scale-restore'].includes(step.id)),
    ...(pair.definitions ? { answerDefinitions: pair.definitions } : {}),
  };
  const solution = entry.input.scale ? applyMeasureScale(normalized, 'section', entry.input.scale) : normalized;
  const diagnostics = { ...old.diagnostics, ...(pair.evidence ? { answerDefinitions: pair.evidence } : {}) };
  const answer = copyPublicAnswer(solution);
  const data = serializeCoordinateProofDiagnostics(diagnostics, solution.steps, 'coordinate', solution);
  return { entry, solution, diagnostics, answer, data };
}
function scored(f: ReturnType<typeof fixture>): ScorerRecord {
  return {
    task: f.entry.id,
    method: 'coordinate',
    kind: 'section',
    status: 'ok',
    steps: f.solution.steps,
    stepCount: f.solution.steps.length,
    answer: f.answer,
    diagnostics: { ...corpusDiagnostics('coordinate', f.solution.steps, true), coordinateProof: f.data },
  };
}

describe.skipIf(!cachePath)('retained C1 public answer attachments', () => {
  it('round-trips all nine actual answers without changing proof, cost, blocks, steps or answer bytes', () => {
    forbidMath();
    expect(cached).toHaveLength(9);
    for (const entry of cached) {
      const before = serialize(entry.outcome),
        f = fixture(entry.id);
      expect(f.solution.answerTex).toBe(entry.outcome.solution.answerTex);
      expect(f.solution.steps).toEqual(entry.outcome.solution.steps);
      expect(f.diagnostics).toMatchObject({ proof: entry.outcome.diagnostics!.proof });
      expect(f.diagnostics.proof).toBe(entry.outcome.diagnostics!.proof);
      const assessment = inspectCoordinateProofDiagnostics(JSON.parse(JSON.stringify(f.data)), f.solution.steps, 'coordinate', f.answer);
      expect(assessment.structuralIssues).toEqual([]);
      expect(assessment.cost).toBe(f.diagnostics.proof.cost);
      expect(assessment.blockCount).toBe(Object.keys(f.diagnostics.blocks).length);
      if (f.solution.answerDefinitions) {
        expect(f.data.layoutVersion).toBe(2);
        expect(assessment.answerDefinitions?.status).toBe('measured');
        expect(f.data.answer).toEqual(f.answer);
        expect(f.data.answer!.definitions).not.toBe(f.solution.answerDefinitions);
      } else {
        expect(f.data.layoutVersion).toBe(1);
        expect(f.data).not.toHaveProperty('answer');
        expect(f.data).not.toHaveProperty('answerLocale');
        expect(f.data).not.toHaveProperty('answerDefinitions');
        expect(assessment).not.toHaveProperty('answerDefinitions');
      }
      expect(JSON.stringify(f.data)).not.toContain(f.diagnostics.proof.source.fingerprint);
      expect(serialize(entry.outcome)).toEqual(before);
    }
  });

  it('rejects wrong root, owner, slot, value, profile, completion and definition attachments', () => {
    forbidMath();
    const f = fixture();
    const changes: ((data: typeof f.data) => void)[] = [
      (data) => {
        data.answerDefinitions = { ...data.answerDefinitions!, root: { kind: 'area', app: 'foreign' } };
      },
      (data) => {
        data.answerDefinitions = { ...data.answerDefinitions!, rootCompletion: 'foreign' };
      },
      (data) => {
        data.answerDefinitions = { ...data.answerDefinitions!, symbolUses: [] };
      },
      (data) => {
        data.answerDefinitions = { ...data.answerDefinitions!, definitionsKey: 'invented' };
      },
      (data) => {
        delete data.answer;
      },
      (data) => {
        data.answer = { ...data.answer!, definitions: undefined };
      },
      (data) => {
        data.answer = { ...data.answer!, tex: `${data.answer!.tex}a^2` };
      },
      (data) => {
        data.answer = { ...data.answer!, definitions: { ...data.answer!.definitions!, scale: null } };
      },
      ...['rowId', 'node', 'slotKey', 'valueKey'].map((field) => (data: typeof f.data) => {
        const rows = data.answerDefinitions!.rows.map((row, index) => (index ? row : { ...row, [field]: 'foreign' }));
        data.answerDefinitions = { ...data.answerDefinitions!, rows };
      }),
      (data) => {
        data.answerDefinitions = {
          ...data.answerDefinitions!,
          rows: data.answerDefinitions!.rows.map((row, index) => (index ? row : { ...row, slot: { ...row.slot, owner: 'foreign' } })),
        };
      },
      (data) => {
        data.answerDefinitions = {
          ...data.answerDefinitions!,
          rows: data.answerDefinitions!.rows.map((row, index) => (index ? row : { ...row, profile: { ...row.profile, maxSummands: 1 } })),
        };
      },
      (data) => {
        const definitions = data.answer!.definitions!;
        data.answer = {
          ...data.answer!,
          definitions: {
            ...definitions,
            blocks: definitions.blocks.map((block, index) =>
              index ? block : { ...block, rows: block.rows.map((row, at) => (at ? row : { ...row, tex: 'Q=999' })) },
            ),
          },
        };
      },
    ];
    for (const change of changes) {
      const forged = structuredClone(f.data);
      change(forged);
      expect(inspectCoordinateProofDiagnostics(forged, f.solution.steps, 'coordinate').status).toBe('invalid');
    }
    const other = fixture('exact-area-alias');
    expect(
      inspectCoordinateProofDiagnostics(
        { ...f.data, answer: other.data.answer, answerDefinitions: other.data.answerDefinitions },
        f.solution.steps,
        'coordinate',
      ).status,
    ).toBe('invalid');
  });

  it('requires the actual fourth serializer argument and distinguishes legacy answer availability', () => {
    forbidMath();
    const f = fixture();
    const missing = serializeCoordinateProofDiagnostics(f.diagnostics, f.solution.steps, 'coordinate');
    expect(missing.structuralIssues.map((issue) => issue.code)).toContain('missing-public-answer');
    expect(inspectCoordinateProofDiagnostics(missing, f.solution.steps, 'coordinate').status).toBe('invalid');
    const legacy = structuredClone(f.data);
    legacy.layoutVersion = 1;
    delete legacy.answerDefinitions;
    delete legacy.answer;
    delete legacy.answerLocale;
    expect(inspectCoordinateProofDiagnostics(legacy, f.solution.steps, 'coordinate')).toMatchObject({
      status: 'measured',
      cost: f.diagnostics.proof.cost,
      answerDefinitions: { status: 'unmeasured' },
    });
    const tampered = { ...f.answer, tex: 'S=0' };
    expect(inspectCoordinateProofDiagnostics(f.data, f.solution.steps, 'coordinate', tampered).status).toBe('invalid');
  });

  it('retains recorded unit locale while inspecting in another interface language', () => {
    forbidMath();
    const f = fixture('twelve-term-unit');
    expect(f.data.answerLocale).toBe('en');
    setAppLocale('ru');
    expect(inspectCoordinateProofDiagnostics(f.data, f.solution.steps, 'coordinate').status).toBe('measured');
    expect(appLocale()).toBe('ru');
  });

  it('keeps the same checked diagnostic through repeated public finishing without solving again', () => {
    forbidMath();
    const f = fixture();
    const base = {
      ...f.solution,
      answerTex: f.solution.answerDefinitions!.unscaledAnswerTex,
      answerDefinitions: { ...f.solution.answerDefinitions!, scale: null },
      steps: f.solution.steps.filter((step) => !['scale-normalization', 'scale-restore'].includes(step.id)),
    };
    const producer = vi.spyOn(publicAdapter, 'coordinateSectionOutcome').mockReturnValue({
      ok: true,
      finish: 'semantic-proof',
      solution: base,
      diagnostics: f.diagnostics,
    });
    const input = { ...f.entry.input, slots: { ...f.entry.input.slots }, method: 'coordinate' as const };
    const first = solve('section', input),
      again = solve('section', { ...input });
    expect(first.ok && again.ok).toBe(true);
    if (!first.ok || !again.ok) throw Error('Mocked retained outcome unexpectedly refused');
    expect(producer).toHaveBeenCalledTimes(1);
    expect(first.diagnostics).toBe(f.diagnostics);
    expect(again.diagnostics).toBe(first.diagnostics);
    expect(first.solution.answerTex).toBe(f.solution.answerTex);
    expect(again.solution.answerTex).toBe(first.solution.answerTex);
    expect(first.solution.answerDefinitions).not.toBe(again.solution.answerDefinitions);
    expect(first.solution.answerDefinitions!.blocks).toBe(base.answerDefinitions.blocks);
    expect(base.answerDefinitions.scale).toBeNull();
    expect(again.solution.steps.filter((step) => step.id === 'scale-restore')).toHaveLength(1);
  });

  it('copies the complete actual corpus answer and keeps definition counts outside proof ranking', () => {
    forbidMath();
    const f = fixture();
    const snapshot = collectCorpus([LIBRARY[0]], {
      input: () => f.entry.input,
      options: () => [{ method: 'coordinate', label: 'Coordinates', description: '', available: true }],
      solve: () => ({ ok: true, solution: f.solution, diagnostics: f.diagnostics }),
    });
    const record = snapshot.records.find((row) => row.method === 'coordinate')!;
    expect(record.status).toBe('ok');
    expect(record.answer).toEqual(f.answer);
    expect(record.answer!.definitions).not.toBe(f.solution.answerDefinitions);
    const current = scored(f),
      baseline = createBaseline([current], [current]),
      score = scoreCorpus([current], baseline, []);
    expect(score.regressions).toEqual([]);
    expect(score.total.coordinateProofProvenance).toMatchObject({
      manifest: 'coordinate-native-v1',
      totalCost: f.diagnostics.proof.cost,
      blocks: Object.keys(f.diagnostics.blocks).length,
      answerDefinitions: {
        measured: 1,
        unmeasured: 0,
        invalid: 0,
        rows: f.solution.answerDefinitions!.blocks.flatMap((b) => b.rows).length,
        blocks: f.solution.answerDefinitions!.blocks.length,
      },
    });
    const altered = { ...current, answer: { ...current.answer!, tex: 'S=0' } };
    expect(scoreCorpus([altered], baseline, []).regressions.length).toBeGreaterThan(0);
  });
});
