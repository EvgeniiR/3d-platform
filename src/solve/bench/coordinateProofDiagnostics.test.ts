import { describe, expect, it } from 'vitest';
import { SYMBOL_SCALE } from '../../math/dimension';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { LIBRARY } from '../../tasks/library';
import { planeOfSlot } from '../givenPlane';
import { applyMeasureScale } from '../dimensions';
import { prepareCoordinate } from '../coordinates/sources';
import { planCoordinate } from '../coordinates/plan';
import { replayCoordinate } from '../coordinates/replay';
import { renderCoordinateSection } from '../coordinates/sections';
import { prepareCoordinatePresentation } from '../coordinates/presentationScalars';
import type { CoordinateProofDiagnostics, SolutionStep } from '../types';
import { collectCorpus, corpusDiagnostics } from './corpus';
import { createBaseline, formatScore, parseBaseline, scoreCorpus, type ScorerRecord } from './scorer';
import { COORDINATE_MANIFEST, inspectCoordinateProofDiagnostics, serializeCoordinateProofDiagnostics } from './coordinateProofDiagnostics';

const cache = new Map<boolean, ReturnType<typeof renderCoordinateSection>>();
function fixture(wide = false) {
  if (cache.has(wide)) return cache.get(wide)!;
  const scene = templateScene('box', { a: wide ? '1+sqrt(2)+sqrt(3)' : '3', b: '4', c: '12' });
  const input = assembleSolveInput({ scene, slots: { plane: ['A', 'C', 'A1'] }, taskKind: 'section' });
  const given = planeOfSlot(input, 'plane');
  if (typeof given === 'string') throw Error(given);
  const prepared = prepareCoordinate(input, { kind: 'section', given });
  if (prepared.status !== 'ready') throw Error(prepared.status);
  // The single finite native recipe is not a proof search or a task-book sweep.
  const planned = planCoordinate(prepared.source);
  if (planned.status !== 'complete') throw Error(planned.status);
  const replayed = replayCoordinate(prepared.source, planned.candidates[0]);
  if (replayed.status !== 'ok') throw Error(replayed.reason);
  const rendered = renderCoordinateSection(replayed.proof);
  cache.set(wide, rendered);
  return rendered;
}
function diagnostic(wide = false) {
  const f = fixture(wide);
  const diagnostics: CoordinateProofDiagnostics = {
    kind: 'coordinate-proof',
    proof: f.proof,
    presentation: f.presentation,
    blocks: f.rendered.diagnostics,
  };
  return { f, diagnostics, data: serializeCoordinateProofDiagnostics(diagnostics, f.solution.steps, 'coordinate') };
}
function record(wide = false): ScorerRecord {
  const { f, data } = diagnostic(wide);
  return {
    task: 'native-coordinate-fixture',
    method: 'coordinate',
    kind: 'section',
    status: 'ok',
    steps: f.solution.steps,
    stepCount: f.solution.steps.length,
    answer: { tex: f.solution.answerTex, text: null },
    diagnostics: { ...corpusDiagnostics('coordinate', f.solution.steps, true), coordinateProof: data },
  };
}

describe('coordinate proof diagnostics', () => {
  it('round-trips actual application and presentation ownership without raw scenes, BigInts or extra replay', () => {
    const { f, data } = diagnostic();
    const json = JSON.stringify(data),
      saved = JSON.parse(json);
    expect(json).not.toContain('originalScene');
    expect(json).not.toContain(f.proof.source.fingerprint);
    expect(data.source.length).toBeLessThan(40);
    expect(data.applications.every((a) => a.source === data.source)).toBe(true);
    expect(inspectCoordinateProofDiagnostics(saved, f.solution.steps, 'coordinate')).toMatchObject({
      status: 'measured',
      coreReplay: 'completed',
      verification: 'structural-only',
      manifest: COORDINATE_MANIFEST,
      cost: 57,
      applicationCount: f.proof.applications.length,
      presentationNodeCount: f.presentation.nodes.length,
      blockCount: 8,
      publicStepCount: 8,
      scaleWrapperCount: 0,
      structuralIssues: [],
      generatedProse: 'unreviewed',
      pedagogy: 'unreviewed',
    });
    expect(data).not.toHaveProperty('context');
    expect(data).not.toHaveProperty('usedRuleIds');
  });

  it('covers long exact scalar prefixes without charging presentation nodes as mathematical applications', () => {
    const { f, data } = diagnostic(true);
    const assessment = inspectCoordinateProofDiagnostics(JSON.parse(JSON.stringify(data)), f.solution.steps, 'coordinate');
    expect(assessment.structuralIssues).toEqual([]);
    expect(assessment.status).toBe('measured');
    expect(assessment.cost).toBe(f.proof.cost);
    expect(assessment.presentationNodeCount).toBeGreaterThan(assessment.applicationCount);
    expect(data.nodes.some((n) => n.payload.kind === 'scalar-prefix')).toBe(true);
    expect(data.nodes.some((n) => n.payload.kind === 'scalar-alias')).toBe(true);
  });

  it.each([
    'source',
    'cost',
    'manifest',
    'method',
    'typed-ref',
    'root',
    'owner',
    'node',
    'completion',
    'range',
    'previous',
    'symbol',
    'point',
    'cue',
    'profile',
    'block',
    'dependency',
    'scalar',
  ] as const)('rejects tampered %s evidence even with an empty cached issues array', (attack) => {
    const { f, data } = diagnostic(true),
      forged = structuredClone(data);
    const prefix = forged.nodes.find((n) => n.payload.kind === 'scalar-prefix')!;
    const binding = forged.applications.find((a) => a.premises.length)!;
    switch (attack) {
      case 'source':
        binding.source = 'foreign';
        break;
      case 'cost':
        forged.cost++;
        break;
      case 'manifest':
        Object.assign(forged, { manifest: 'school' });
        break;
      case 'method':
        Object.assign(forged, { method: 'synthetic' });
        break;
      case 'typed-ref':
        binding.premises[0].key = 'invented';
        break;
      case 'root':
        Object.assign(forged.root, { app: forged.applications[0].id });
        break;
      case 'owner':
        Object.assign(prefix, { owner: 'unknown-owner' });
        break;
      case 'node':
        forged.nodes.push(forged.nodes[0]);
        break;
      case 'completion':
        forged.completion[prefix.owner] = prefix.id;
        break;
      case 'range':
        if (prefix.payload.kind === 'scalar-prefix') Object.assign(prefix.payload, { prefixEnd: 1 });
        break;
      case 'previous':
        if (prefix.payload.kind === 'scalar-prefix') Object.assign(prefix.payload, { previous: forged.nodes.at(-1)!.id });
        break;
      case 'symbol':
        Object.assign(forged.symbols[0], { node: forged.nodes.at(-1)!.id });
        break;
      case 'point':
        Object.assign(prefix, { introduces: [forged.symbols[0].id] });
        break;
      case 'cue':
        Object.assign(prefix, { cueOwner: forged.applications.at(-1)!.id });
        break;
      case 'profile':
        Object.assign(prefix.profile, { physicalRows: 2 });
        break;
      case 'block':
        forged.blocks[Object.keys(forged.blocks)[0]].push(prefix.id);
        break;
      case 'dependency':
        Object.assign(prefix, { dependencies: [] });
        break;
      case 'scalar':
        forged.scalars.pop();
        break;
    }
    forged.structuralIssues = [];
    expect(inspectCoordinateProofDiagnostics(forged, f.solution.steps, 'coordinate').status).toBe('invalid');
  });

  it('rejects nonfinite ranges and indices without allocating a caller-supplied expansion', () => {
    const { f, data } = diagnostic(true);
    for (const value of [-1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER]) {
      const forged = structuredClone(data),
        prefix = forged.nodes.find((n) => n.payload.kind === 'scalar-prefix')!;
      Object.assign(prefix.payload, { prefixEnd: value });
      expect(inspectCoordinateProofDiagnostics(forged, f.solution.steps, 'coordinate').status).toBe('invalid');
    }
    const forged = structuredClone(data);
    forged.applications.find((a) => a.output.kind === 'boundary')!.output.corners = Number.MAX_SAFE_INTEGER;
    expect(inspectCoordinateProofDiagnostics(forged, f.solution.steps, 'coordinate').status).toBe('invalid');
  });

  it('accepts only the two exact finishing wrappers, keeping them outside proof blocks', () => {
    const { f, data } = diagnostic(),
      scaled = applyMeasureScale(f.solution, 'section', SYMBOL_SCALE);
    expect(inspectCoordinateProofDiagnostics(data, scaled.steps, 'coordinate')).toMatchObject({
      status: 'measured',
      cost: 57,
      blockCount: 8,
      publicStepCount: 10,
      scaleWrapperCount: 2,
    });
    const extra: SolutionStep = { ...scaled.steps[0], id: 'unowned-answer' };
    for (const steps of [[...f.solution.steps, extra], [...scaled.steps.slice(1)], [scaled.steps.at(-1)!, ...scaled.steps.slice(0, -1)]])
      expect(inspectCoordinateProofDiagnostics(data, steps, 'coordinate').status).toBe('invalid');
    const forged = structuredClone(data);
    forged.blocks['scale-normalization'] = [forged.nodes[0].id];
    expect(inspectCoordinateProofDiagnostics(forged, scaled.steps, 'coordinate').status).toBe('invalid');
  });

  it('retains legacy absence and rejects coordinate evidence under another method', () => {
    const { f, data } = diagnostic();
    expect(inspectCoordinateProofDiagnostics(undefined, f.solution.steps, 'coordinate').status).toBe('unmeasured');
    expect(inspectCoordinateProofDiagnostics(data, f.solution.steps, 'synthetic').status).toBe('invalid');
  });

  it('includes the native manifest charge for geometric introductions exactly once', () => {
    const { f, data } = diagnostic();
    const forged = structuredClone(data);
    forged.applications.find((a) => a.binding === 'edge.meet')!.introduces = ['invented-corner'];
    const issues = () => inspectCoordinateProofDiagnostics(forged, f.solution.steps, 'coordinate').structuralIssues;
    expect(issues()).toContainEqual({ code: 'manifest-cost-mismatch', at: 'cost' });
    forged.cost += 2;
    expect(issues()).not.toContainEqual({ code: 'manifest-cost-mismatch', at: 'cost' });
    // Matching a charge does not authorize an invented point or presentation allocation.
    expect(issues().length).toBeGreaterThan(0);
  });

  it('collects the public coordinate tag without reinterpreting it as a school proof', () => {
    const { f, diagnostics } = diagnostic();
    const snapshot = collectCorpus([LIBRARY[0]], {
      options: () => [{ method: 'coordinate', label: 'Coordinates', description: '', available: true }],
      solve: () => ({ ok: true, solution: f.solution, diagnostics }),
    });
    const saved = JSON.parse(JSON.stringify(snapshot));
    const measured = saved.records.find((r: { method: string }) => r.method === 'coordinate');
    expect(measured.status).toBe('ok');
    expect(measured.diagnostics.coordinateProof.manifest).toBe(COORDINATE_MANIFEST);
    expect(measured.diagnostics).not.toHaveProperty('semanticProof');
    expect(
      saved.records
        .filter((r: { method: string }) => r.method !== 'coordinate')
        .every((r: { diagnostics: object }) => !Object.hasOwn(r.diagnostics, 'coordinateProof')),
    ).toBe(true);
  });

  it('keeps native cost and actual blocks separate from school costs and public wrapper counts', () => {
    const current = record(),
      baseline = createBaseline([current], [current]);
    expect(baseline.records[0]).toMatchObject({ coordinateCost: { manifest: COORDINATE_MANIFEST, value: 57 }, coordinateProofBlocks: 8 });
    expect(baseline.records[0]).not.toHaveProperty('pedagogicalCost');
    expect(parseBaseline(JSON.parse(JSON.stringify(baseline)))).toEqual(baseline);
    const score = scoreCorpus([current], baseline, []);
    expect(score.regressions).toEqual([]);
    expect(score.total.proofProvenance.totalCost).toBeNull();
    expect(score.total.coordinateProofProvenance).toMatchObject({
      totalCost: 57,
      blocks: 8,
      presentationNodes: current.diagnostics.coordinateProof!.nodes.length,
    });
    expect(formatScore(score)).toContain('coordinate-native-v1');
    const scaled = applyMeasureScale(fixture().solution, 'section', SYMBOL_SCALE);
    const wrappersOnly = { ...current, steps: scaled.steps, stepCount: scaled.steps.length };
    expect(scoreCorpus([wrappersOnly], baseline, []).regressions).toEqual([]);
  });

  it('compares only the same manifest cost first and measured proof blocks second without rewriting baselines', () => {
    const current = record(),
      baseline = createBaseline([current], [current]);
    for (const prior of [56, 57, 58]) {
      const old = structuredClone(baseline);
      old.records[0].coordinateCost!.value = prior;
      const regressions = scoreCorpus([current], old, []).regressions;
      expect(regressions.some((s) => s.includes('coordinate cost worsened'))).toBe(prior < 57);
    }
    const fewerBlocks = structuredClone(baseline);
    fewerBlocks.records[0].coordinateProofBlocks = 7;
    expect(scoreCorpus([current], fewerBlocks, []).regressions).toContain(
      '["native-coordinate-fixture","coordinate"]: coordinate proof blocks worsened 7 → 8',
    );
    fewerBlocks.records[0].coordinateCost!.value = 58;
    expect(scoreCorpus([current], fewerBlocks, []).regressions).toEqual([]);
    const legacy = { ...current, diagnostics: corpusDiagnostics('coordinate', current.steps, true) };
    expect(scoreCorpus([legacy], baseline, []).regressions.some((s) => s.includes('coordinate proof missing'))).toBe(true);
    const legacyBase = createBaseline([legacy], [legacy]);
    legacyBase.records[0].stepCount = 7;
    expect(scoreCorpus([current], legacyBase, []).regressions.some((s) => s.includes('steps worsened'))).toBe(true);
  });

  it('rejects simultaneous proof languages, invalid measured baselines and invalid coordinate evidence', () => {
    const current = record(),
      baseline = createBaseline([current], [current]);
    const both = structuredClone(current);
    Object.assign(both.diagnostics, { semanticProof: both.diagnostics.coordinateProof });
    expect(() => createBaseline([both], [both])).toThrow();
    expect(scoreCorpus([both], baseline, []).regressions.some((s) => s.includes('simultaneous-proof-languages'))).toBe(true);
    const forged = structuredClone(current);
    forged.diagnostics.coordinateProof!.completion = {};
    expect(() => createBaseline([forged], [forged])).toThrow('invalid coordinate proof');
    for (const change of [
      { coordinateCost: { manifest: 'school', value: 57 } },
      { coordinateCost: { manifest: COORDINATE_MANIFEST, value: -1 } },
      { coordinateCost: { manifest: COORDINATE_MANIFEST, value: NaN } },
      { method: 'synthetic' },
      { pedagogicalCost: 57 },
      { coordinateProofBlocks: 0 },
    ])
      expect(() => parseBaseline({ ...baseline, records: [{ ...baseline.records[0], ...change }] })).toThrow();
  });

  it('reconstructs structural findings rather than trusting replaced cached metadata', () => {
    const { f, diagnostics } = diagnostic(true);
    const checked = prepareCoordinatePresentation(f.proof);
    expect(checked.completion.size).toBe(f.proof.applications.length);
    const data = serializeCoordinateProofDiagnostics({ ...diagnostics, blocks: {} }, f.solution.steps, 'coordinate');
    expect(data.structuralIssues.some((s) => s.code === 'unassigned-node')).toBe(true);
    data.structuralIssues = [];
    expect(inspectCoordinateProofDiagnostics(data, f.solution.steps, 'coordinate').status).toBe('invalid');
  });
});
