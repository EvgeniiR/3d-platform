// @vitest-environment happy-dom
import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { describe, expect, it, vi } from 'vitest';
import { parseExact } from '../math/parse';
import { RAD_ZERO } from '../math/rad';
import { V3_ZERO, type V3 } from '../math/vec3';
import type { Cue } from '../solve/types';
import { Viewport, type RenderPoint } from './viewport';

interface LabelHarness {
  setCues(cues: readonly Cue[]): void;
  syncPointLabels(): void;
  flags: { labels: boolean; coords: boolean };
  figure: { points: RenderPoint[] };
  cuesGroup: THREE.Group;
  originLabel: CSS2DObject;
}

/** Exercise actual cue creation/removal and label updates without a WebGL renderer. */
function harness(labels: boolean): LabelHarness {
  const viewport = Object.create(Viewport.prototype) as LabelHarness;
  Object.assign(viewport, {
    flags: { labels, coords: false }, figure: { points: [] }, cues: [],
    cuesGroup: new THREE.Group(), labelsGroup: new THREE.Group(), pointLabels: new Map(),
    originLabel: new CSS2DObject(document.createElement('div')), sceneCentre: new THREE.Vector3(),
    sceneRadius: 1, drawScale: 1, cueLines: [], invalidate: vi.fn(), applyDashed: vi.fn(),
  });
  viewport.syncPointLabels();
  return viewport;
}

function cue(at: V3, label?: string): Cue { return { kind: 'point', at, label, color: 'aux' }; }
function suppressed(viewport: LabelHarness): boolean {
  expect(viewport.originLabel.element.style.visibility).toBe(viewport.originLabel.element.dataset.suppressed === 'true' ? 'hidden' : '');
  return viewport.originLabel.element.dataset.suppressed === 'true';
}

describe('the coordinate origin yields to a named construction at the same point', () => {
  it('restores the axis label when the active step or solution removes the point cue', () => {
    for (const labels of [true, false]) for (const name of ['O', 'H']) {
      const viewport = harness(labels);
      expect(suppressed(viewport)).toBe(false);
      viewport.setCues([cue(V3_ZERO, name)]);
      expect(suppressed(viewport)).toBe(true);
      expect(viewport.cuesGroup.children.filter(child => child instanceof CSS2DObject)).toHaveLength(1);
      viewport.setCues([]);
      expect(suppressed(viewport)).toBe(false);
      expect(viewport.cuesGroup.children).toHaveLength(0);
      viewport.setCues([cue(V3_ZERO, name)]);
      expect(suppressed(viewport)).toBe(true);
      viewport.setCues([cue(V3_ZERO)]);
      expect(suppressed(viewport)).toBe(false);
    }
  });

  it('only suppresses for a labelled point exactly at the mathematical origin', () => {
    const viewport = harness(true);
    for (const axis of ['x', 'y', 'z'] as const) for (const offset of ['0.000000000001', '-0.000000000001', '2']) {
      viewport.setCues([cue(V3_ZERO, 'O')]);
      viewport.setCues([cue({ x: RAD_ZERO, y: RAD_ZERO, z: RAD_ZERO, [axis]: parseExact(offset) }, 'H')]);
      expect(suppressed(viewport), `${axis}=${offset}`).toBe(false);
    }
  });

  it('keeps an existing scene point authoritative after its temporary cue is removed', () => {
    const viewport = harness(true);
    viewport.figure.points = [{ id: 'centre', name: 'O', xyz: [0, 0, 0], role: 'aux', coords: '(0;0;0)' }];
    viewport.syncPointLabels();
    viewport.setCues([cue(V3_ZERO, 'O')]);
    expect(viewport.cuesGroup.children.filter(child => child instanceof CSS2DObject)).toHaveLength(0);
    viewport.setCues([]);
    expect(suppressed(viewport)).toBe(true);
    viewport.figure.points = [];
    viewport.syncPointLabels();
    expect(suppressed(viewport)).toBe(false);
  });
});
