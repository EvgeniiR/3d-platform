// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { sceneCover } from './drawerCover';

const rect = (left: number, top: number, width: number, height: number): DOMRect =>
  ({ left, top, width, height, right: left + width, bottom: top + height }) as DOMRect;

afterEach(() => document.body.replaceChildren());

describe('sceneCover', () => {
  it('reserves caption air only for panes the caption actually overlaps', () => {
    const workspace = document.createElement('div');
    workspace.className = 'workspace';
    const pane = document.createElement('div');
    const caption = document.createElement('div');
    caption.className = 'step-caption';
    workspace.append(pane, caption);
    document.body.append(workspace);
    for (const left of [0, 400, 800]) {
      for (const top of [0, 300, 600]) {
        pane.getBoundingClientRect = () => rect(left, top, 400, 300);
        caption.getBoundingClientRect = () => rect(450, 520, 300, 60);
        const overlaps = left < 750 && left + 400 > 450 && top < 580 && top + 300 > 520;
        expect(sceneCover(pane)).toEqual(overlaps ? { left: 0, right: 0, bottom: top + 300 - 520 + 12 } : { left: 0, right: 0 });
      }
    }
    caption.remove();
    expect(sceneCover(pane)).toEqual({ left: 0, right: 0 });
  });
});
