import { describe, expect, it } from 'vitest';
import { appLocale, setAppLocale, type AppLocale } from '../../i18n/locale';
import type { MeasureScale } from '../../math/dimension';
import { radFromInt } from '../../math/rad';
import { v3int } from '../../math/vec3';
import { immutable } from '../claim/identity';
import { sectionArgumentFrame } from './argumentSource';
import { applyMeasureScale } from '../dimensions';
import { presentPublicSolution } from '../publicPresentation';
import type { Pt, Solution } from '../types';
import { auditNativeSectionRuleArtifact } from './nativeSectionRuleAudit';
import { nativeSectionPublicationView, publishNativeSectionProgram } from './finalize';
import {
  nativeSectionRuleActionRequirements,
  presentNativeSectionRuleAction,
  nativeSectionRuleActionView,
} from './nativeSectionRuleAction';
import { checkNativeSectionProgram, nativeSectionProgramView } from './nativeSectionProgram';
import { NATIVE_SECTION_RULE_PROFILE } from './nativeSectionRuleObligations';
import { dimensionNativeWorksheet } from './nativeSectionRulePublication.testSupport';
import {
  NATIVE_SECTION_RULE_QUANTITY_DEGREES,
  readNativeSectionRuleQuantityArtifact,
  type NativeSectionRuleQuantityArtifact,
} from './nativeSectionRuleQuantity';
import { readNativeProgramQuantity } from './nativeProgramQuantity';
import { prepareSectionSource } from './prepare';
import { createSectionRenderPolicy } from './renderPolicy';
import { renderSectionSolution } from './templates';

const SCALES: readonly MeasureScale[] = [
  { kind: 'plain' },
  { kind: 'symbol', symbol: 'a' },
  ...(['mm', 'cm', 'dm', 'm'] as const).map((unit) => ({ kind: 'unit' as const, unit })),
];
function locale<T>(value: AppLocale, run: () => T): T {
  const previous = appLocale();
  try {
    setAppLocale(value);
    return run();
  } finally {
    setAppLocale(previous);
  }
}
function quantity(scale: MeasureScale) {
  const result = readNativeProgramQuantity(scale);
  if (result.status !== 'ready') throw Error(result.reason);
  const { status: _status, ...data } = result;
  return data;
}
const sourcePoints: Pt[] = [
  { id: 'A', name: 'A', position: v3int(0, 0, 0) },
  { id: 'B', name: 'B', position: v3int(2, 0, 0) },
  { id: 'C', name: 'C', position: v3int(0, 3, 0) },
];
function small(scale: MeasureScale = { kind: 'symbol', symbol: 'a' }, language: AppLocale = 'en', coefficient = '6', square = 36) {
  const cues: Solution['cues'] = [{ kind: 'point', at: sourcePoints[0].position, label: 'A', color: 'a' }];
  const body: Solution = {
    method: 'synthetic',
    question: 'Area',
    warnings: [],
    cues,
    answerTex: `S = ${coefficient}`,
    steps: [{ id: 'area', title: 'Area', note: 'Area', lines: [`S = ${coefficient}`], cues }],
  };
  const solution = locale(language, () => applyMeasureScale(body, 'section', scale));
  const input: NativeSectionRuleQuantityArtifact = {
    quantity: quantity(scale),
    solution,
    sourcePoints,
    locale: language,
    areaSquared: radFromInt(square),
  };
  return { input, body };
}
function supported(input: NativeSectionRuleQuantityArtifact) {
  const result = readNativeSectionRuleQuantityArtifact(input);
  if (result.status !== 'supported') throw Error(result.reason);
  return result;
}

// Reuse a proposal only. Current source admission and the native kernel freshly check every theorem.
function currentProgram(scale: MeasureScale) {
  const worksheet = dimensionNativeWorksheet('7', ['2', '3']);
  const input = { ...worksheet.task.input!, scale };
  const source = prepareSectionSource(input, 'section');
  if (source.status !== 'ready') throw Error(source.reason);
  const task = immutable({ ...worksheet.task, input, context: source.context, question: source.question, capability: source.capability });
  const checked = checkNativeSectionProgram({
    task,
    candidate: { root: worksheet.proof.root, applications: worksheet.proof.applications.map((app) => app.id) },
    store: Object.fromEntries(worksheet.proof.applications.map((app) => [app.id, app])),
  });
  if (checked.status !== 'checked') throw Error(checked.reason);
  return { ...nativeSectionProgramView(checked.program), program: checked.program };
}

describe('native section dimensional publication readback', () => {
  it('publishes and audits conditional area actions in the same authenticated dimensional parent', () => {
    for (const scale of SCALES) {
      const frame = currentProgram(scale);
      for (const language of ['ru', 'en'] as const)
        locale(language, () => {
          const result = publishNativeSectionProgram(frame.program);
          if (result.status !== 'published') throw Error(result.reason);
          const view = nativeSectionPublicationView(result.publication);
          const goal = frame.proof.applications.find((app) => app.id === frame.proof.root.app)!;
          const area = goal.premises.find(
            (reference) =>
              frame.proof.applications.find((app) => app.id === reference.app)!.outputs[reference.output].kind === 'polygon-area-sq',
          )!;
          const selection = {
            program: frame.program,
            publication: result.publication,
            applications: [area.app, goal.id],
            selectedOutput: frame.proof.root,
            activeOutputs: [frame.proof.root],
          };
          const requirements = nativeSectionRuleActionRequirements(selection);
          if (requirements.status !== 'supported') throw Error(requirements.reason);
          const action = presentNativeSectionRuleAction({
            ...selection,
            knownBoundary: requirements.requiredRefs,
            knownSources: requirements.requiredSources,
          });
          if (action.status !== 'audited') throw Error(action.reason);
          const selected = nativeSectionRuleActionView(action.action);
          expect(selected.program).toBe(view.program);
          expect(selected.publication).toBe(result.publication);
          expect(selected.quantity).toEqual(frame.quantity);
          expect(selected.language).toBe(view.language);
          expect(selected.produced[0].formulas.length).toBeGreaterThan(0);
          if (scale.kind !== 'plain')
            expect(nativeSectionRuleActionRequirements({ ...selection, publication: undefined }).status).toBe('unsupported-schema');
          expect(nativeSectionRuleActionRequirements({ ...selection, publication: { ...result.publication } }).status).toBe(
            'unsupported-schema',
          );
        });
    }
  }, 60_000);

  it('roundtrips fresh source and kernel programs through the real public tail and strict body audit in every declared scale and locale', () => {
    for (const scale of SCALES) {
      const frame = currentProgram(scale);
      for (const language of ['ru', 'en'] as const)
        locale(language, () => {
          const rendered = renderSectionSolution(
            frame.snapshot,
            frame.proof,
            frame.registry,
            sectionArgumentFrame(frame.snapshot, frame.proof),
            createSectionRenderPolicy([frame.snapshot]),
            undefined,
            {},
            NATIVE_SECTION_RULE_PROFILE,
          );
          const solution = presentPublicSolution('section', frame.input, rendered.solution, true, true);
          const root = frame.proof.applications.find((app) => app.id === frame.proof.root.app)!.outputs[frame.proof.root.output];
          if (root.kind !== 'section-area-sq') throw Error('Wrong genuine root');
          const read = supported({
            quantity: frame.quantity,
            solution,
            sourcePoints: frame.input.allPoints!,
            locale: language,
            areaSquared: root.value,
          });
          expect(read.quantity.identity).toBe(frame.quantity.identity);
          expect(read.conventionStages.length).toBe(scale.kind === 'symbol' ? 2 : 0);
          expect(read.mathematical.steps.map((step) => step.id)).toEqual(rendered.solution.steps.map((step) => step.id));
          expect(read.mathematical.steps.map((step) => step.lines)).toEqual(rendered.solution.steps.map((step) => step.lines));
          const audit = auditNativeSectionRuleArtifact({
            profile: NATIVE_SECTION_RULE_PROFILE,
            snapshot: frame.snapshot,
            proof: frame.proof,
            solution: read.mathematical,
            rendered: rendered.rendered,
            rulePlan: rendered.plan,
            locale: language,
          });
          expect(audit.ok, audit.ok ? '' : audit.reason).toBe(true);
          if (audit.ok) expect(audit.strictComplete).toBe(true);
        });
    }
  });
  it('keeps all dimensional degrees distinct and accepts exact unit coefficients including one and radicals', () => {
    expect(NATIVE_SECTION_RULE_QUANTITY_DEGREES).toEqual({
      length: 1,
      lengthSquared: 2,
      area: 2,
      areaSquared: 4,
      ratio: 0,
      ratioSquared: 0,
    });
    for (const scale of SCALES)
      for (const language of ['ru', 'en'] as const) {
        expect(supported(small(scale, language, '1', 1).input).mathematical.answerTex).toBe('S = 1');
        expect(supported(small(scale, language, '\\sqrt{13}', 13).input).mathematical.answerTex).toContain('\\sqrt{13}');
      }
    const fractional = small({ kind: 'unit', unit: 'cm' }, 'en', '\\dfrac{6}{2}', 9);
    expect(supported(fractional.input).mathematical.answerTex).toContain('\\dfrac{6}{2}');
  });
  it('refuses wrong units, locale, signs, coefficients, symbolic labels and powers instead of stripping arbitrary suffixes', () => {
    const { input } = small({ kind: 'unit', unit: 'cm' });
    for (const answerTex of [
      'S = 6',
      'S = 6\\,\\text{mm}^{2}',
      'S = 6\\,\\text{см}^{2}',
      'S = 6\\,\\text{cm}',
      'S = 6\\,\\text{cm}^{4}',
      'S = -6\\,\\text{cm}^{2}',
      'S = 7\\,\\text{cm}^{2}',
      'S = 6a^{2}',
      'S = 6\\,\\text{cm}^{2} \\approx 6',
    ])
      expect(readNativeSectionRuleQuantityArtifact({ ...input, solution: { ...input.solution, answerTex } }).status, answerTex).toBe(
        'unsupported',
      );
    const symbol = small().input;
    for (const answerTex of ['S = 6\\,a', 'S = 6\\,a^{4}', 'S = 6\\,b^{2}', 'S = 6\\,\\text{cm}^{2}'])
      expect(readNativeSectionRuleQuantityArtifact({ ...symbol, solution: { ...symbol.solution, answerTex } }).status).toBe('unsupported');
    expect(readNativeSectionRuleQuantityArtifact({ ...input, locale: 'ru' }).status).toBe('unsupported');
    expect(readNativeSectionRuleQuantityArtifact({ ...input, quantity: { ...input.quantity, identity: 'unit:m' } }).status).toBe(
      'unsupported',
    );
    expect(
      readNativeSectionRuleQuantityArtifact({ ...input, quantity: { ...input.quantity, areaSquaredPower: 2 as unknown as 4 } }).status,
    ).toBe('unsupported');
  });
  it('refuses missing, reordered, repeated or changed convention rows and hidden construction fields', () => {
    const { input } = small();
    const [first, body, last] = input.solution.steps;
    const variants = [
      [body, last],
      [body, first, last],
      [first, first, body, last],
      [first, body],
      [{ ...first, lines: ['a<0,\\qquad \\ell_0=\\dfrac{\\ell}{a}'] }, body, last],
      [{ ...first, note: 'All intermediate areas are divided by a.' }, body, last],
      [{ ...first, defines: 'P' }, body, last],
      [first, body, { ...last, lines: ['S=S_0\\,a^{4}', input.solution.answerTex] }],
      [first, body, { ...last, cues: [] }],
    ];
    for (const steps of variants)
      expect(readNativeSectionRuleQuantityArtifact({ ...input, solution: { ...input.solution, steps } }).status).toBe('unsupported');
    const plain = small({ kind: 'plain' }).input;
    expect(
      readNativeSectionRuleQuantityArtifact({ ...plain, solution: { ...plain.solution, steps: [first, ...plain.solution.steps] } }).status,
    ).toBe('unsupported');
  });
  it('retains an actual first-stage source plane cue and never previews a subsequently introduced point', () => {
    const { body } = small();
    const plane: Solution['cues'][number] = {
      kind: 'plane',
      plane: { point: v3int(0, 0, 0), normal: v3int(0, 0, 1) },
      outline: sourcePoints.map((point) => point.position),
      color: 'aux',
    };
    const planeCues = [...body.steps[0].cues, plane];
    const planeBody = { ...body, cues: planeCues, steps: [{ ...body.steps[0], cues: planeCues }] };
    const planeInput = {
      ...small().input,
      solution: locale('en', () => applyMeasureScale(planeBody, 'section', { kind: 'symbol', symbol: 'a' })),
    };
    expect(supported(planeInput).mathematical.steps[0].cues).toContain(plane);
    const auxiliary: Solution['cues'][number] = { kind: 'point', at: v3int(1, 0, 0), label: 'P', color: 'aux' };
    const constructionCues = [...body.steps[0].cues, auxiliary];
    const construction = { ...body, cues: constructionCues, steps: [{ ...body.steps[0], definedPoints: ['P'], cues: constructionCues }] };
    const solution = locale('en', () => applyMeasureScale(construction, 'section', { kind: 'symbol', symbol: 'a' }));
    const input = { ...small().input, solution };
    expect(supported(input).conventionStages[0].cues).toEqual(body.steps[0].cues);
    const steps = solution.steps.map((stage, at) => (at === 0 ? { ...stage, cues: [...stage.cues, auxiliary] } : stage));
    expect(readNativeSectionRuleQuantityArtifact({ ...input, solution: { ...solution, steps } }).status).toBe('unsupported');
  });
  it('does not audit or rewrite coefficient mathematics and grants no source or publication authority', () => {
    const { input } = small();
    const changed = input.solution.steps.map((step, at) => (at === 1 ? { ...step, lines: ['S = 999'] } : step));
    const result = supported({ ...input, solution: { ...input.solution, steps: changed } });
    expect(result.mathematical.steps[0]).toBe(changed[1]);
    expect(result.mathematical.steps[0].lines).toEqual(['S = 999']);
    expect(result).not.toHaveProperty('publication');
    expect(result).not.toHaveProperty('program');
  });
});
