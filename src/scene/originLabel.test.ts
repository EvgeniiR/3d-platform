// @vitest-environment happy-dom
import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { describe, expect, it } from 'vitest';
import { parseExact } from '../math/parse';
import { RAD_ZERO } from '../math/rad';
import { V3_ZERO, type V3 } from '../math/vec3';
import type { Cue } from '../solve/types';
import { CueLayer } from './cues';
import { SceneGroups } from './groups';
import { LabelLayer } from './labelLayer';
import { LineKit } from './lineKit';
import type { RenderPoint } from './renderFigure';

interface LabelHarness {
  setCues(cues: readonly Cue[]): void;
  syncPointLabels(): void;
  figure: { points: RenderPoint[] };
  groups: SceneGroups;
  originLabel: CSS2DObject;
}

/** The label layer and the cue layer on a bare scene, with no WebGL renderer. */
function harness(labels: boolean): LabelHarness {
  const groups = new SceneGroups();
  const kit = new LineKit(() => ({ drawScale: 1, unit: 1, width: 100, height: 100 }));
  const figure = { points: [] as RenderPoint[], sections: [] };
  const flags = { labels, coords: false, axes: true, grid: true, faces: true, dashed: true, unitVectors: false, axisNumbers: false };
  const dashing = { cueLines: [] };
  const cueLayer = new CueLayer({
    groups,
    kit,
    dashing: dashing as never,
    figure: () => figure as never,
    labelsShown: () => flags.labels,
    unit: () => 1,
    drawScale: () => 1,
    sceneRadius: () => 1,
    sceneCentre: () => new THREE.Vector3(),
  });
  const layer = new LabelLayer({
    groups,
    root: () => document.createElement('div'),
    figure: () => figure as never,
    flags: () => flags,
    cues: () => cueLayer.cues,
    sceneCentre: () => new THREE.Vector3(),
    unit: () => 1,
    drawScale: () => 1,
    view: () => new THREE.PerspectiveCamera(),
    gaze: () => new THREE.Vector3(0, 1, 0),
  });
  const originLabel = new CSS2DObject(document.createElement('div'));
  layer.setOriginLabel(originLabel);
  layer.syncPoints();
  return {
    figure,
    groups,
    originLabel,
    syncPointLabels: () => layer.syncPoints(),
    // What `Viewport.setCues` does around the layer.
    setCues: (cues) => {
      cueLayer.set(cues);
      layer.syncOrigin();
    },
  };
}

function cue(at: V3, label?: string): Cue {
  return { kind: 'point', at, label, color: 'aux' };
}
function suppressed(viewport: LabelHarness): boolean {
  expect(viewport.originLabel.element.style.visibility).toBe(viewport.originLabel.element.dataset.suppressed === 'true' ? 'hidden' : '');
  return viewport.originLabel.element.dataset.suppressed === 'true';
}

describe('the coordinate origin yields to a named construction at the same point', () => {
  it('restores the axis label when the active step or solution removes the point cue', () => {
    for (const labels of [true, false])
      for (const name of ['O', 'H']) {
        const viewport = harness(labels);
        expect(suppressed(viewport)).toBe(false);
        viewport.setCues([cue(V3_ZERO, name)]);
        expect(suppressed(viewport)).toBe(true);
        expect(viewport.groups.cues.children.filter((child) => child instanceof CSS2DObject)).toHaveLength(1);
        viewport.setCues([]);
        expect(suppressed(viewport)).toBe(false);
        expect(viewport.groups.cues.children).toHaveLength(0);
        viewport.setCues([cue(V3_ZERO, name)]);
        expect(suppressed(viewport)).toBe(true);
        viewport.setCues([cue(V3_ZERO)]);
        expect(suppressed(viewport)).toBe(false);
      }
  });

  it('only suppresses for a labelled point exactly at the mathematical origin', () => {
    const viewport = harness(true);
    for (const axis of ['x', 'y', 'z'] as const)
      for (const offset of ['0.000000000001', '-0.000000000001', '2']) {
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
    expect(viewport.groups.cues.children.filter((child) => child instanceof CSS2DObject)).toHaveLength(0);
    viewport.setCues([]);
    expect(suppressed(viewport)).toBe(true);
    viewport.figure.points = [];
    viewport.syncPointLabels();
    expect(suppressed(viewport)).toBe(false);
  });
});
