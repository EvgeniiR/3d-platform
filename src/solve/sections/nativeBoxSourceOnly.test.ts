/** Native finite optimization acquires its original source and declared rule domain without metric recipes. */
import { describe, expect, it } from 'vitest';
import { libraryInput } from '../../tasks/libraryCorpus.testSupport';
import { LIBRARY } from '../../tasks/library';
import { prepareOrdinarySection } from './ordinary';
import { createNativeBoxProgramSource, nativeBoxProgramSourceView, NATIVE_BOX_PROGRAM_PROFILE } from './nativeBoxProgramSource';

describe('source-owned native box certificate domain', () => {
  it('acquires the existing diagonal-section language without preparing a metric proof plan', () => {
    const input = {
      ...libraryInput(LIBRARY.find((task) => task.id === 'school-box-diagonal-section')!).input,
      method: 'synthetic' as const,
    };
    const task = prepareOrdinarySection(input, 'section');
    if (task.status !== 'ready') throw Error(task.status);
    expect(task.plans).toEqual([]);
    const source = createNativeBoxProgramSource({ task, profile: NATIVE_BOX_PROGRAM_PROFILE });
    expect(source.status, source.status === 'ready' ? '' : source.reason).toBe('ready');
    if (source.status !== 'ready') throw Error(source.reason);
    expect(source.coverage.bindings).toBe('original-native-rule-domain');
    const read = nativeBoxProgramSourceView(source.source);
    if (read.status !== 'ready') throw Error(read.reason);
    expect(read.view.task.plans).toEqual([]);
    expect(read.view.rawCatalogue.roots).toHaveLength(1);
  }, 120000);
});
