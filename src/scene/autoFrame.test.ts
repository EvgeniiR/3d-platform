import { describe, expect, it } from 'vitest';
import { AutoFrame } from './autoFrame';

const NONE = { left: 0, right: 0 };
const DRAWER = { left: 0, right: 480 };

describe('the automatic frame follows the drawers only while untouched', () => {
  it('refits when the cover changes, in both directions, and only then', () => {
    const frame = new AutoFrame();
    expect(frame.needsRefit(DRAWER)).toBe(false); // nothing framed yet
    frame.framed(NONE);
    expect(frame.needsRefit(NONE)).toBe(false);
    expect(frame.needsRefit({ left: 0, right: 0.4 })).toBe(false); // sub-pixel noise
    expect(frame.needsRefit(DRAWER)).toBe(true);
    frame.framed(DRAWER);
    expect(frame.needsRefit(DRAWER)).toBe(false);
    expect(frame.needsRefit(NONE)).toBe(true);
  });

  it('never refits once the teacher touched the camera, until a new automatic frame', () => {
    const frame = new AutoFrame();
    frame.framed(NONE);
    frame.touched();
    for (const cover of [DRAWER, NONE, { left: 300, right: 100 }]) expect(frame.needsRefit(cover)).toBe(false);
    frame.framed(DRAWER);
    expect(frame.needsRefit(NONE)).toBe(true);
  });

  it('says whether the camera is still the automatic frame, whatever the cover (a canvas that changed shape)', () => {
    const frame = new AutoFrame();
    expect(frame.isAutomatic).toBe(false); // nothing framed yet
    frame.framed(NONE);
    expect(frame.isAutomatic).toBe(true);
    frame.touched();
    expect(frame.isAutomatic).toBe(false);
    frame.framed(DRAWER);
    expect(frame.isAutomatic).toBe(true);
  });
});
