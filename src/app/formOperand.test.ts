import { describe, expect, it } from 'vitest';
import { formOperandKinds, formOperandValue } from './formOperand';
import { canonicalFaceKey } from '../model/sceneObjects';
import { chooseFlatObject } from '../ui/flatPicking';

describe('construction form operands', () => {
  it('matches face identity while preserving the form value and supported-choice guard', () => {
    expect(formOperandValue('face', { kind: 'face', ids: ['C', 'B', 'A'] }, ['A|B|C'])).toBe('A|B|C');
    expect(formOperandValue('face', { kind: 'face', ids: ['C', 'B', 'A'] }, ['A|B|D'])).toBeNull();
    expect(formOperandValue('plane', { kind: 'face', ids: ['C', 'B', 'A'] }, [`face:${canonicalFaceKey(['A', 'B', 'C'])}`])).toBe(
      `face:${canonicalFaceKey(['A', 'B', 'C'])}`,
    );
    expect(formOperandValue('plane', { kind: 'section', id: 's1' }, ['section:s1'])).toBe('section:s1');
    expect(formOperandValue('face', { kind: 'section', id: 's1' }, ['s1'])).toBeNull();
  });
  it('restricts round-body and point requests to the offered operands', () => {
    expect(formOperandValue('body', { kind: 'body', id: 'sphere' }, ['sphere'])).toBe('sphere');
    expect(formOperandValue('body', { kind: 'body', id: 'cylinder' }, ['sphere'])).toBeNull();
    expect(formOperandValue('body', { kind: 'point', id: 'sphere' }, ['sphere'])).toBeNull();
    expect(formOperandValue('point', { kind: 'point', id: 'A' }, ['B'])).toBeNull();
  });
  it('uses the flat drawing operand filter for round bodies and planes', () => {
    const body = { kind: 'body' as const, bodyId: 'b1' };
    expect(chooseFlatObject(body, null, null, null, formOperandKinds('body'))).toEqual({ kind: 'body', id: 'b1' });
    expect(chooseFlatObject(body, null, null, null, formOperandKinds('face'))).toBeNull();
    expect(chooseFlatObject(null, null, null, null, formOperandKinds('plane'), { id: 's1' })).toEqual({ kind: 'section', id: 's1' });
  });
});
