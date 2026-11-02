import { describe, expect, it } from 'vitest';
import { defaultParams, getTemplate } from '../model/templates';
import { statementReferenceNode, statementTextNode } from './document';
import { describeRemovalOf, removalCount } from './removal';
import { createInitialState, rebuildLoss, reducer } from './store';

describe('authored statement recovery on a different figure', () => {
  it('preserves authored prose but removes references even when the next figure reuses the same point names', () => {
    const initial = createInitialState();
    const nodes = [
      statementTextNode('Teacher words before '),
      statementReferenceNode({ kind: 'point', pointId: 'A' }),
      statementTextNode(' and after '),
      statementReferenceNode({ kind: 'parameter', key: 'a' }),
      statementTextNode('.'),
    ];
    const before = reducer(initial, { type: 'set-scene-statement', nodes });
    const target = getTemplate('pyramid')!;
    const loss = rebuildLoss(before, target.id, defaultParams(target))!;
    expect(loss.statementReferences).toBe(2);
    expect(removalCount(loss)).toBeGreaterThanOrEqual(2);
    expect(describeRemovalOf(loss)).toContain('ссылки в условии: 2');
    const after = reducer(before, { type: 'set-template', id: target.id });
    expect(after.scene.points.some((point) => point.id === 'A')).toBe(true);
    expect(after.statement).toEqual({ ...before.statement, nodes: nodes.filter((node) => node.kind === 'text') });
    expect(after.message?.text).toContain('ссылки в условии: 2');
    expect(after.message?.undo).toBe(true);
    expect(reducer(after, { type: 'undo' }).statement).toEqual(before.statement);
  });

  it('keeps structured references unchanged when only dimensions change', () => {
    const initial = createInitialState();
    const nodes = [statementTextNode('Teacher words '), statementReferenceNode({ kind: 'point', pointId: 'A' }), statementTextNode('.')];
    const before = reducer(initial, { type: 'set-scene-statement', nodes });
    const after = reducer(before, { type: 'set-template-param', key: 'a', value: '7' });
    expect(after.statement).toEqual(before.statement);
    expect(rebuildLoss(before, before.templateId, { ...before.templateParams, a: '7' })?.statementReferences ?? 0).toBe(0);
  });
});
