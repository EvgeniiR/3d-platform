import { describe, expect, it } from 'vitest';
import { dashedOverHidden, flatDashedClass, flatStyles } from './flat';

describe('the dash of a flat drawing', () => {
  it('reaches the style of a drawn segment and only of the one that is dashed', () => {
    const styles = flatStyles([
      { id: 's1', kind: 'drawn', color: 0xff0000, dashed: true },
      { id: 's2', kind: 'drawn', color: 0xff0000 },
    ]);
    expect(styles.get('s1')?.dashed).toBe(true);
    expect(styles.get('s2')?.dashed).toBeUndefined();
  });

  it('is a class, and a dashed line is not also marked hidden', () => {
    expect(flatDashedClass(true)).toBe(' flat-dashed');
    expect(flatDashedClass(undefined)).toBe('');
    expect(dashedOverHidden({ color: 'red', dashed: true }, true)).toBe('');
    expect(dashedOverHidden({ color: 'red' }, true)).toBe(' proj-hidden');
    expect(dashedOverHidden({ color: 'red' }, false)).toBe('');
    expect(dashedOverHidden(undefined, true)).toBe(' proj-hidden');
  });
});
