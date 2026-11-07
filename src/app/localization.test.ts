import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../i18n/locale';
import { LIBRARY } from '../tasks/library';
import { statementText } from '../tasks/statement';
import { documentDisplayTitle } from './displayTitle';
import { parseDocument } from './persist';
import { envelopeDocument } from './document';
import { MemorySceneRepository } from './memoryRepository';
import { copyEnvelopeToAccount } from './repository';
import { storedErrorMessage } from '../i18n/storedErrors';
import { applyDocumentState, createInitialState, reducer, restoreDraftHistory, toDocumentState, toDraftHistoryRecord } from './store';

afterEach(() => setAppLocale('ru'));

describe('language-independent lessons', () => {
  it('keeps automatic titles empty when importing or transferring unnamed lessons', async () => {
    const repository = new MemorySceneRepository();
    const source = envelopeDocument(toDocumentState(reducer(createInitialState(), { type: 'load-library-task', task: LIBRARY[0] })));
    const imported = await repository.saveScene(source.payload, null, undefined, { preserveGeneratedTitle: true });
    const copied = await copyEnvelopeToAccount(imported, repository.inScope('account:teacher'));
    expect(imported.title).toBe('');
    expect(copied.payload.scene.title).toBe('');
    setAppLocale('en');
    expect(documentDisplayTitle(copied.payload)).not.toMatch(/[А-Яа-яЁё]/);
    setAppLocale('ru');
    expect(documentDisplayTitle(copied.payload)).toMatch(/[А-Яа-яЁё]/);
  });

  it('retains cloud rejection codes and renders their recovery action in the selected language', async () => {
    const repository = new MemorySceneRepository().inScope('account:teacher');
    await repository.saveDraft(toDocumentState(createInitialState()));
    const operation = (await repository.pendingOperations())[0];
    await repository.rejectOperation(operation.id, 'В облаке уже 500 сцен', 'quota-scenes', 'ru');
    const [rejected] = await repository.listRejectedOperations();
    expect(rejected).toMatchObject({ code: 'quota-scenes', locale: 'ru' });
    setAppLocale('en');
    expect(storedErrorMessage(rejected)).toContain('Delete a problem');
    expect(storedErrorMessage(rejected)).not.toMatch(/[А-Яа-яЁё]/);
    setAppLocale('ru');
    expect(storedErrorMessage(rejected)).toBe('В облаке уже 500 сцен');
    expect(storedErrorMessage({ reason: 'Your cloud library is full.', code: 'quota-scenes', locale: 'en' })).toContain('Удалите');
  });
  it('stores every untouched built-in statement as a stable recipe and opens it in either language', () => {
    for (const task of LIBRARY) {
      const original = reducer(createInitialState(), { type: 'load-library-task', task });
      const document = toDocumentState(original);
      expect(document.statement, task.id).toEqual({ mode: 'generated', generator: { kind: 'library', taskId: task.id } });
      expect(document.scene.title, task.id).toBe('');
      for (const locale of ['en', 'ru'] as const) {
        setAppLocale(locale);
        const parsed = parseDocument(JSON.parse(JSON.stringify(document)));
        expect(parsed.ok, task.id).toBe(true);
        if (!parsed.ok) continue;
        const reopened = applyDocumentState(createInitialState(), parsed.document);
        expect(toDocumentState(reopened), task.id).toEqual(parsed.document);
        expect(statementText(reopened).length, task.id).toBeGreaterThan(0);
        expect(documentDisplayTitle(reopened).length, task.id).toBeGreaterThan(0);
        if (locale === 'en') expect(documentDisplayTitle(reopened), task.id).not.toMatch(/[А-Яа-яЁё]/);
      }
    }
  });

  it('keeps authored names and statement nodes verbatim across a language change and undo restoration', () => {
    const text = 'Учитель: Find AB. Мой текст, не переводить.';
    let state = reducer(createInitialState(), { type: 'set-statement-mode', mode: 'plain' });
    state = reducer(state, { type: 'set-plain-statement', text });
    state = reducer(state, { type: 'set-scene-title', title: 'Мой урок / My lesson' });
    state = reducer(state, { type: 'set-plain-statement', text: text + ' 2' });
    const document = toDocumentState(state);
    const history = toDraftHistoryRecord(state);
    setAppLocale('en');
    const reopened = { ...applyDocumentState(createInitialState(), document), history: restoreDraftHistory(document, history) };
    expect(statementText(reopened)).toBe(text + ' 2');
    expect(documentDisplayTitle(reopened)).toBe('Мой урок / My lesson');
    expect(statementText(reducer(reopened, { type: 'undo' }))).toBe(text);
    expect(statementText(reducer(reducer(reopened, { type: 'undo' }), { type: 'redo' }))).toBe(text + ' 2');
  });

  it('migrates legacy text without guessing whether it was generated or teacher-authored', () => {
    const document = toDocumentState(createInitialState());
    const legacy = {
      ...document,
      version: 19,
      statement: { mode: 'scene', edited: false, nodes: [{ id: 'teacher-text', kind: 'text', text: 'Моё старое условие' }] },
    };
    setAppLocale('en');
    const parsed = parseDocument(legacy);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.document.statement).toEqual(legacy.statement);
      expect(statementText(applyDocumentState(createInitialState(), parsed.document))).toBe('Моё старое условие');
    }
  });

  it('blocks unknown generated-statement recipes instead of replacing the problem silently', () => {
    const document = toDocumentState(createInitialState());
    for (const generator of [{ kind: 'library', taskId: 'unknown' }, { kind: 'unsupported' }, null]) {
      expect(parseDocument({ ...document, statement: { mode: 'generated', generator } }).ok).toBe(false);
    }
  });
});
