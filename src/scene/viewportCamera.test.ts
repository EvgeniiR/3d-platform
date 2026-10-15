import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * The scene is drawn in perspective or in parallel projection, and both are driven through
 * one orbit rig (`cameraRig.ts`): the perspective camera, which `OrbitControls` moves. The rig
 * is not always the camera the scene is seen through — drawing, projecting to the screen
 * and casting rays go through `view()`, and the shared visibility rule is asked with
 * `eye()` (`eyeOf`).
 *
 * The rule is checked by reading the source because of how it fails: a new call that
 * projects through the rig does not throw and looks right in perspective, the default; in
 * parallel projection it puts a label, a pick zone or a dashed line a little off the
 * drawing, and only for the teacher who switched. Each rule below is written as «every
 * such call names the derived camera», and the count of those calls keeps a renamed
 * pattern from passing an empty list.
 */
const source = ['./viewport.ts', './fold.ts', './dashing.ts', './labelLayer.ts', './picker.ts', './pointerController.ts']
  .map((file) => readFileSync(fileURLToPath(new URL(file, import.meta.url)), 'utf-8'))
  .join('\n');

/** The argument of every call matched by `pattern` (its first capture group). */
function argumentsOf(pattern: RegExp): string[] {
  return [...source.matchAll(pattern)].map((match) => match[1].trim());
}

describe('the viewport draws and picks through the chosen camera', () => {
  it('projects points only through the camera taken from view()', () => {
    const cameras = argumentsOf(/\.project\(([^)]*)\)/g);
    // `seen` is the fold's probe: the rig clone, or the camera derived from it.
    expect(cameras.filter((camera) => camera !== 'view' && camera !== 'seen')).toEqual([]);
    expect(cameras.filter((camera) => camera === 'view').length).toBeGreaterThanOrEqual(6);
    expect(source).not.toMatch(/\.project\(\s*this\.(?:rig\.|host\.)?camera\s*\)/);
  });

  it('casts the pointer ray through view()', () => {
    const cameras = argumentsOf(/\.setFromCamera\([^,]+,([^)]*\)?)\)/g);
    expect(cameras).toEqual(['this.host.view()']);
  });

  it('renders the scene and its labels through view()', () => {
    const cameras = argumentsOf(/\.render\(\s*this\.scene\s*,([^)]*)\)/g);
    expect(cameras).toEqual(['view', 'view']);
  });

  it('takes every camera for drawing from view() once per method', () => {
    const taken = source.match(/const view = this\.(?:rig|host)\.view\(\);/g) ?? [];
    expect(taken.length).toBeGreaterThanOrEqual(6);
  });

  it('asks the visibility rule with eye(), never a hand-built eye at the rig', () => {
    expect(source).not.toMatch(/kind:\s*'point',\s*at:/);
    expect(source).not.toMatch(/kind:\s*'parallel',\s*direction:/);
    expect((source.match(/this\.(?:host\.)?eye\(\)/g) ?? []).length).toBeGreaterThanOrEqual(2);
  });
});
