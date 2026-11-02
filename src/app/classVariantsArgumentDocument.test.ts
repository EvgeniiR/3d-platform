import { classVariantsSelectionKey } from './classVariantsProtocol';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { argumentProgressTask } from './solutionProgress.argument.testSupport';
import { createArgumentOperation, recheckArgument } from '../solve/argumentSelection';
import { argumentIntentIdentity } from '../solve/argumentSelection/codec';
import { rebuildFromTemplate } from '../model/sceneTemplate';
import { setAppLocale } from '../i18n/locale';
import { unitScale } from '../math/dimension';
import { createVariantDocument, variantSetPayloadSize } from './classVariantDocument';
import { parseDocument, readDocumentFile } from './persist';
import { checkedCloudPayload, CLOUD_PAYLOAD_MAX_BYTES } from './cloudLimits';
import { publicationPayload } from './document';
import { toDocumentState, applyDocumentState, createInitialState } from './store';
import { generateClassVariants, type ClassVariant, type ClassVariantsTask } from '../tasks/classVariants';
import { newSet, DEFAULT_CLASS_VARIANTS_SETTINGS, pinnedVariant } from '../tasks/classVariantsSet';
import { executeClassVariantsCommand } from './classVariantsExecution';
import type { ClassVariantsResponse } from './classVariantsProtocol';
import { taskSolveInput } from '../tasks/taskSolveInput';
import { executeSolverCommand } from './solverExecution';
import type { SolverResponse } from './solverProtocol';
import { readShare, shareUrlEmbedded } from './share';

let task: ClassVariantsTask, variant: ClassVariant, set: ReturnType<typeof newSet>;
beforeAll(async () => {
  const { state, publication } = argumentProgressTask();
  task = { ...state, argument: publication.intent };
  const generated = await generateClassVariants(task, { count: 2 });
  if (!generated.ok) throw Error(generated.code);
  variant = generated.variants[0];
  set = newSet(
    task,
    { ...DEFAULT_CLASS_VARIANTS_SETTINGS, count: 2 },
    generated.variants.map((variant) => ({ variant, source: 'generated' })),
    generated.preservation,
  );
});
afterEach(() => {
  setAppLocale('ru');
  vi.unstubAllGlobals();
});

async function open(current = task, chosen = variant) {
  const messages: ClassVariantsResponse[] = [];
  const source = { ...current, preservation: set.preservation };
  await executeClassVariantsCommand(
    {
      id: 1,
      taskToken: 3,
      selectionKey: classVariantsSelectionKey(source),
      locale: 'ru',
      task: source,
      operation: { kind: 'open', variant: pinnedVariant(chosen, 'generated') },
    },
    (message) => messages.push(structuredClone(message)),
  );
  const last = messages.at(-1)!;
  if (last.type !== 'result' || last.kind !== 'open' || Array.isArray(last.result) || !last.result.ok || !('document' in last.result))
    throw Error('Missing freshly checked variant document');
  return last.result.document;
}

describe('variant argument persistence and opening', () => {
  it('opens a distinct hidden selected-argument lesson and freshly restores after JSON reload', async () => {
    const document = await open();
    expect(document.documentId).not.toBe('documentId' in task ? task.documentId : undefined);
    expect(document.classVariants).toBeUndefined();
    expect(document.solutionProgress?.walkthrough).toMatchObject({ revealed: 0, hideAnswer: true, selection: { kind: 'argument' } });
    expect(document.solutionProgress).not.toHaveProperty('exploration');
    const parsed = parseDocument(JSON.parse(JSON.stringify(document)));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const restored = applyDocumentState(createInitialState(), parsed.document);
    const selection = restored.solutionProgress!.walkthrough!.selection;
    if (selection.kind !== 'argument') throw Error('Lost argument');
    const replies: SolverResponse[] = [];
    executeSolverCommand(
      {
        id: 4,
        request: {
          key: 'fresh-open',
          kind: restored.taskKind,
          input: { ...taskSolveInput(restored)!, method: restored.solutionMethod, scale: restored.scale },
          locale: 'ru',
          selection: { kind: 'argument', argument: selection.argument, check: 'restore' },
        },
      },
      (message) => replies.push(message),
    );
    expect(replies.some((message) => message.type === 'selected' && message.outcome.ok && message.argument?.status === 'published')).toBe(
      true,
    );
    expect(replies.some((message) => message.type === 'argument-refused')).toBe(false);
    expect(argumentIntentIdentity(selection.argument)).toBe(argumentIntentIdentity(variant.argument!));
  });

  it('opens an automatic row through fresh validation without inheriting the parent selected argument', async () => {
    const source = { ...task, legacyVariants: true as const };
    const messages: ClassVariantsResponse[] = [];
    await executeClassVariantsCommand(
      {
        id: 2,
        taskToken: 4,
        selectionKey: classVariantsSelectionKey(source),
        locale: 'ru',
        task: source,
        operation: { kind: 'open', variant: { params: variant.params, source: 'generated' } },
      },
      (message) => messages.push(message),
    );
    const last = messages.at(-1)!;
    if (last.type !== 'result' || Array.isArray(last.result) || !last.result.ok || !('document' in last.result))
      throw Error('Missing automatic document');
    expect(last.result.document.solutionProgress).toBeUndefined();
    expect(last.result.document.classVariants).toBeUndefined();
    expect(last.result.document.slots).toEqual(variant.task.slots);
    expect(last.result.document.scene.template!.params).toEqual(variant.params);
    const restored = applyDocumentState(
      createInitialState(),
      parseDocument(last.result.document).ok
        ? last.result.document
        : (() => {
            throw Error('Invalid document');
          })(),
    );
    expect(restored.solutionProgress).toBeNull();
  });

  it('retains series and candidate selectors through files and embedded shares, while catalogue stays neutral', async () => {
    const document = { ...toDocumentState(argumentProgressTask().state), classVariants: set };
    const imported = await readDocumentFile(new File([JSON.stringify(document)], 'variants.json', { type: 'application/json' }));
    expect(imported.kind === 'document' && imported.document.classVariants).toEqual(set);
    vi.stubGlobal('location', { origin: 'https://example.test', pathname: '/stereometry/' });
    const link = shareUrlEmbedded(document);
    const shared = readShare(link.slice(link.indexOf('#')));
    expect(shared?.kind === 'embedded' && shared.document.classVariants).toEqual(set);
    expect(publicationPayload(document).classVariants).toBeUndefined();
    expect(publicationPayload(document).solutionProgress).toBeUndefined();
    expect(variantSetPayloadSize(document, set).cloudFits).toBe(true);
  });

  it('fails malformed preserved sets instead of autosaving erased choices and keeps legacy repair', () => {
    const document = toDocumentState(argumentProgressTask().state);
    const { sourceFingerprint: _bound, ...unbound } = set.variants[0];
    const malformed = [
      { ...set, preservation: undefined },
      { ...set, preservation: { ...set.preservation, profile: 'unknown' } },
      { ...set, variants: [unbound] },
      { ...set, variants: [{ ...unbound, sourceFingerprint: '' }] },
      { ...set, variants: [{ ...unbound, sourceFingerprint: 7 }] },
      { ...set, variants: [{ ...unbound, argument: { ...variant.argument, root: { producer: 9999, output: 0 } } }] },
      { ...set, variants: [{ ...unbound, argument: { ...variant.argument, goal: { kind: 'segment-length' } } }] },
    ];
    for (const classVariants of malformed) expect(parseDocument({ ...document, classVariants }).ok).toBe(false);
    const legacy = { ...set, preservation: undefined, variants: [{ params: { a: '5' }, source: 'generated' }] };
    delete legacy.preservation;
    expect(parseDocument({ ...document, classVariants: legacy }).ok).toBe(true);
    expect(parseDocument({ ...document, classVariants: { ...legacy, perPage: 7 } }).ok).toBe(true);
  });

  it('keeps a structurally valid unavailable recipe for explicit recovery', () => {
    const document = toDocumentState(argumentProgressTask().state);
    const original = { ...set.preservation!.original, owner: { ...set.preservation!.original.owner, plan: 'unavailable-current-recipe' } };
    const changed = {
      ...set,
      preservation: { ...set.preservation!, original },
    };
    const parsed = parseDocument({ ...document, classVariants: changed });
    expect(parsed.ok && parsed.document.classVariants).toEqual(changed);
  });

  it('reads a set whose rows each repeat the chosen argument, keeping only the binding of every row', () => {
    const document = toDocumentState(argumentProgressTask().state);
    const repeated = {
      ...set,
      variants: set.variants.map((row, at) => ({ params: row.params, source: row.source, argument: variant.argument, at })),
    };
    const parsed = parseDocument({ ...document, classVariants: { ...set, variants: repeated.variants.map(({ at: _at, ...row }) => row) } });
    expect(parsed.ok && parsed.document.classVariants).toEqual({
      ...set,
      variants: set.variants.map((row) => ({
        params: row.params,
        source: row.source,
        sourceFingerprint: variant.argument!.sourceFingerprint,
      })),
    });
  });

  it('keeps a forty-row cube set far inside the complete-payload limit because the chosen argument is stored once', () => {
    const operation = createArgumentOperation();
    const rows = [];
    for (let edge = 5; edge <= 44; edge++) {
      const changed = rebuildFromTemplate(task.scene, 'cube', { ...task.scene.template!.params, a: String(edge) }, { keepWork: true });
      if (!changed.ok) throw Error('Fixture rebuild');
      const current = { ...task, scene: changed.rebuilt.scene };
      const result = recheckArgument(
        'distance-point-plane',
        { ...taskSolveInput(current)!, method: task.solutionMethod, scale: task.scale },
        task.argument!,
        operation,
      );
      if (result.status !== 'published') throw Error(result.reason);
      rows.push({
        params: changed.rebuilt.scene.template!.params,
        source: 'teacher' as const,
        sourceFingerprint: result.intent.sourceFingerprint,
      });
    }
    const forty = { ...set, count: 40, variants: rows };
    const document = { ...toDocumentState(argumentProgressTask().state), classVariants: forty };
    const bytes = new TextEncoder().encode(JSON.stringify(document)).length;
    // Every row holds its numbers and a binding; the proof, whose size follows the task, sits once in `preservation`.
    expect(bytes).toBeLessThanOrEqual(CLOUD_PAYLOAD_MAX_BYTES / 4);
    expect(parseDocument(document).ok).toBe(true);
    expect(() => checkedCloudPayload(document)).not.toThrow();
  });

  it('publishes current names, language and units before creating selected progress', () => {
    const current = {
      ...variant.task,
      scale: unitScale('cm'),
      scene: {
        ...variant.task.scene,
        points: variant.task.scene.points.map((point) => (point.id === 'A' ? { ...point, name: 'X' } : point)),
      },
    };
    setAppLocale('en');
    const result = recheckArgument(
      'distance-point-plane',
      { ...taskSolveInput(current)!, method: current.solutionMethod, scale: current.scale },
      variant.argument!,
      createArgumentOperation(),
    );
    expect(result.status).toBe('published');
    if (result.status !== 'published') return;
    expect(result.solution.question).toContain('X');
    expect(result.solution.answerTex).toContain('cm');
    const opened = createVariantDocument(current, result);
    expect(opened.ok).toBe(true);
    if (opened.ok) expect(opened.document.solutionProgress?.walkthrough?.selection.kind).toBe('argument');
  });
});
