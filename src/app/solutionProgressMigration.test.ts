import { describe, expect, it } from 'vitest';
import { migrateRetiredResearchProgress } from './solutionProgressMigration';

const argument = { profile: 'ordinary-school-argument-v2', nodes: [] };
const school = {
  version: 'guided-solution-exploration-v1',
  profile: 'checked-school-proof-v1',
  actions: 'school-proof-moves-v2',
  method: 'synthetic',
};

describe('retired research migration', () => {
  it('keeps ordinary disclosure while removing the independent research prefix', () => {
    const walkthrough = { selection: { kind: 'ordinary' }, proof: 'current' };
    expect(migrateRetiredResearchProgress({ walkthrough, exploration: { history: [] }, surface: 'exploration' })).toEqual({
      progress: { walkthrough, surface: null },
      discarded: true,
    });
  });
  it('keeps an existing complete selected argument without executing its history', () => {
    const history = [{ kind: 'unsupported-old-action' }];
    expect(
      migrateRetiredResearchProgress({
        walkthrough: { selection: { kind: 'exploration', exploration: { ...school, argument, history } } },
        surface: 'walkthrough',
      }),
    ).toEqual({ progress: { walkthrough: { selection: { kind: 'argument', argument } }, surface: 'walkthrough' }, discarded: false });
  });
  it('resolves only the exact selected sibling argument alias', () => {
    const value = {
      exploration: { ...school, argument },
      walkthrough: { selection: { kind: 'exploration', exploration: { ...school, argumentFromActive: true } } },
      surface: 'walkthrough',
    };
    expect(migrateRetiredResearchProgress(value).progress).toMatchObject({ walkthrough: { selection: { kind: 'argument', argument } } });
    expect(migrateRetiredResearchProgress({ ...value, exploration: { ...school, actions: 'other', argument } }).progress).toBeUndefined();
  });
  it.each(['native-section-area-exploration-v1', 'checked-school-proof-v1'])('drops history-only %s progress', (profile) => {
    expect(
      migrateRetiredResearchProgress({
        walkthrough: { selection: { kind: 'exploration', exploration: { ...school, profile, history: [] } } },
      }),
    ).toEqual({ progress: undefined, discarded: true });
  });
  it('leaves a malformed complete selector for the strict current decoder to reject', () => {
    const result = migrateRetiredResearchProgress({
      walkthrough: { selection: { kind: 'exploration', exploration: { ...school, argument: 'invalid' } } },
    });
    expect(result.progress).toMatchObject({ walkthrough: { selection: { kind: 'argument', argument: 'invalid' } } });
  });
});
