import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as solverModule from '../solvers';
// Scoped spies prevent an input-shape check from silently becoming a coverage solve.
beforeEach(() => {
  vi.spyOn(solverModule, 'solve').mockImplementation(() => {
    throw new Error('Configuration preparation must not solve');
  });
  vi.spyOn(solverModule, 'solveAmong').mockImplementation(() => {
    throw new Error('Configuration preparation must not discover methods');
  });
});
afterEach(() => vi.restoreAllMocks());
import { radAdd, radEq, radSquare } from '../../math/rad';
import { vLenSq, vSub } from '../../math/vec3';
import { computeFigure } from '../../model/figure';
import { measuresOfPolyhedron } from '../../model/polyhedronMeasures';
import { resolvePolyhedra } from '../../model/polyhedra';
import { resolveScene } from '../../model/resolveScene';
import { TEMPLATES, resolveTemplateDimensions } from '../../model/templates';
import { loadLibraryTask } from '../../tasks/library';
import { enumerateInverseVolumeConfigurations, enumerateSectionPartConfigurations } from './configurationExtensions';
import { enumerateCoverageConfigurations, CONFIGURATION_DOMAIN } from './configurations';
import { coverageManifest } from './coverage';

describe('current generated coverage source extensions', () => {
  it('covers every registered inverse-volume dimension with an exact recovered target and a derived segment', () => {
    const tasks = enumerateInverseVolumeConfigurations();
    for (const template of TEMPLATES.filter((template) => template.volumeUnknowns?.length))
      for (const unknown of template.volumeUnknowns!) {
        const cases = tasks.filter(
          (task) => task.template.id === template.id && task.coverage?.family === 'inverse-volume' && task.coverage.unknown === unknown,
        );
        expect(cases.map((task) => task.coverage!.target)).toEqual(['recovered-dimension', 'derived-segment']);
        const task = cases[0];
        expect(task.template.params.volumeUnknown).toBe(unknown);
        expect(task.template.params[unknown]).toBeUndefined();
        const loaded = loadLibraryTask(task);
        expect(loaded.ok, `${template.id}/${unknown}: ${loaded.ok ? '' : loaded.error}`).toBe(true);
        if (!loaded.ok) continue;
        const resolved = resolveScene(loaded.loaded.scene),
          [first, second] = loaded.loaded.slots.segment as string[];
        const squared = vLenSq(vSub(resolved.byId.get(first)!.position!, resolved.byId.get(second)!.position!));
        expect(radEq(squared, radSquare(resolveTemplateDimensions(template.id, task.template.params)[unknown]))).toBe(true);
      }
    expect(solverModule.solve).not.toHaveBeenCalled();
    expect(solverModule.solveAmong).not.toHaveBeenCalled();
  });

  it('loads both exact planner-created parts and their ordered ratio, retaining translated corner definitions', () => {
    const tasks = enumerateSectionPartConfigurations();
    expect(tasks).toHaveLength(9);
    for (const task of tasks) {
      const loaded = loadLibraryTask(task);
      expect(loaded.ok, task.id).toBe(true);
      if (!loaded.ok) continue;
      const resolved = resolveScene(loaded.loaded.scene),
        figure = computeFigure(loaded.loaded.scene, resolved);
      const bodies = resolvePolyhedra(loaded.loaded.scene, resolved);
      expect(bodies).toHaveLength(2);
      expect(bodies.every((body) => body.error === null)).toBe(true);
      const volumes = bodies.map((body) => measuresOfPolyhedron(body.faces.map((face) => face.positions))!.volume);
      expect(radEq(radAdd(volumes[0], volumes[1]), measuresOfPolyhedron(figure.faces.map((face) => face.positions))!.volume)).toBe(true);
      const shift = task.coverage?.family === 'section-parts' ? task.coverage.shift : undefined;
      if (shift) expect(task.extras!.some((point) => point.def.kind === 'cross-plane' && point.def.shift === shift)).toBe(true);
      if (task.kind === 'volume-ratio') expect(loaded.loaded.slots.numerator).not.toEqual(loaded.loaded.slots.denominator);
    }
    expect(solverModule.solve).not.toHaveBeenCalled();
    expect(solverModule.solveAmong).not.toHaveBeenCalled();
  });

  it('includes the new families in the versioned CLI source and preserves their codes in manifests', () => {
    const tasks = enumerateCoverageConfigurations(),
      manifest = coverageManifest(tasks);
    expect(CONFIGURATION_DOMAIN.version).toBe(2);
    expect(new Set(tasks.map((task) => task.id)).size).toBe(tasks.length);
    expect(manifest).toEqual(coverageManifest(enumerateCoverageConfigurations()));
    expect(manifest.some((task) => task.configuration?.family === 'inverse-volume')).toBe(true);
    expect(manifest.some((task) => task.configuration?.family === 'section-parts' && task.configuration.target === 'ordered-ratio')).toBe(
      true,
    );
    expect(solverModule.solve).not.toHaveBeenCalled();
    expect(solverModule.solveAmong).not.toHaveBeenCalled();
  });
});
