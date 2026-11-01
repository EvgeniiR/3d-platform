/** Fresh checked source data only. No archived proof or test-only issuer supplies authority. */
import { afterEach, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { decodeNativeExplorationProgress } from '../../app/solutionProgressNativeCodec';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { canonicalFaces } from '../solveInputFaces';
import { NATIVE_BOX_PROGRAM_RULE_IDS } from '../sections/nativeProgramCatalogue';
import { NATIVE_SECTION_RULE_SCHEMAS } from '../sections/nativeSectionRuleObligations';
import {
  NATIVE_SECTION_EXPLORATION_ACTIONS,
  NATIVE_SECTION_EXPLORATION_PROFILE,
  nativeSectionGoal,
  nativeSectionTheoremAction,
} from '../sections/nativeSectionExplorationVocabulary';
import {
  acquireResourceOptimizationNativeSectionExplorationSource,
  createQualifiedNativeSectionExecutionRun,
  resourceOptimizationNativeBoxProgramSourceDescriptorView,
} from '../runtime/resourceOptimization';

afterEach(() => setAppLocale('ru'));

it('covers fresh admitted native-box rule roles with the registered school action and closed intent languages', async () => {
  setAppLocale('ru');
  const made = createQualifiedNativeSectionExecutionRun({
    binding: { requestKey: 'native-enrollment-contract', workerEpoch: 1, sequence: 1, locale: 'ru' },
    wallMilliseconds: 30_000,
    deadlineAt: performance.timeOrigin + performance.now() + 30_000,
  });
  expect(made.status).toBe('ready');
  if (made.status !== 'ready') return;
  const scene = templateScene('box', { a: '3', b: '4', c: '5' });
  const input = canonicalFaces({
    ...assembleSolveInput({ scene, taskKind: 'section', slots: { target: ['figure'], plane: ['A', 'C', 'A1'] } }),
    method: 'synthetic',
    scale: { kind: 'plain' },
  });
  const acquired = await acquireResourceOptimizationNativeSectionExplorationSource(made.run, input);
  expect(acquired.status, acquired.status === 'ready' ? '' : acquired.reason).toBe('ready');
  if (acquired.status !== 'ready') return;
  const read = resourceOptimizationNativeBoxProgramSourceDescriptorView(made.run, acquired.source);
  expect(read.status, read.status === 'ready' ? '' : read.reason).toBe('ready');
  if (read.status !== 'ready') return;
  const enrolled = new Set<string>(NATIVE_BOX_PROGRAM_RULE_IDS);
  const publicationSchemas = new Set<string>(NATIVE_SECTION_RULE_SCHEMAS);
  for (const rule of enrolled) expect(publicationSchemas.has(rule), rule).toBe(true);
  const points = new Set(Object.keys(read.view.snapshot.points));
  expect(read.descriptors.length).toBeGreaterThan(0);
  for (const descriptor of read.descriptors) {
    expect(enrolled.has(descriptor.binding.kind), descriptor.binding.kind).toBe(true);
    const premises = descriptor.inputs.map((claim) => nativeSectionGoal(read.view.snapshot, claim));
    expect(premises.every(Boolean), descriptor.binding.kind).toBe(true);
    for (const selected of descriptor.outputs) {
      // The closed vocabulary describes the shape rule for rectangles only; the provider declines other shapes (`requireNative`).
      if (descriptor.binding.kind === 'section.shape' && descriptor.binding.property !== 'rectangle') continue;
      const target = nativeSectionGoal(read.view.snapshot, selected);
      const action = nativeSectionTheoremAction(read.view.snapshot, descriptor.binding, selected, descriptor.inputs);
      expect(target, descriptor.binding.kind + '/' + selected.kind).toBeDefined();
      expect(action, descriptor.binding.kind + '/' + selected.kind).toBeDefined();
      if (!target || !action) continue;
      expect(action.target).toEqual(target);
      expect(action.requires).toEqual(premises);
      const intent = {
        version: 'guided-solution-exploration-v1',
        profile: NATIVE_SECTION_EXPLORATION_PROFILE,
        actions: NATIVE_SECTION_EXPLORATION_ACTIONS,
        method: 'synthetic',
        history: [{ kind: 'perform', target, action, automatic: false }],
        activeGoal: target,
      };
      for (const locale of ['ru', 'en'] as const) {
        setAppLocale(locale);
        const decoded = decodeNativeExplorationProgress(JSON.parse(JSON.stringify(intent)), points);
        expect(decoded.status, descriptor.binding.kind + '/' + selected.kind + '/' + locale).toBe('ready');
        if (decoded.status === 'ready') expect(decoded.progress).toEqual(intent);
      }
      expect(JSON.stringify(action)).not.toMatch(/"value"|"source"|"receipt"|"snapshot"|"application"/);
    }
  }
});
