/** Real prepared inventory admission only: no theorem search, graph compilation or proof replay. */
import { describe, expect, it } from 'vitest';
import { findLibraryTask, loadLibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import type { FiniteCompetitionPlan } from '../claim/finiteCompetition';
import { finiteCatalogueData } from '../claim/finitePlanCatalogue';
import { createSectionFinitePlanCatalogue } from './finitePlanCatalogue';
import { prepareSection } from './prepare';
import { SECTION_AREA_PLANNERS } from './registry';

describe('real prepared section catalogue descriptor admission', () => {
  it('admits the full prepared box inventory and keeps its capped generation and missing sources explicit', () => {
    const entry = findLibraryTask('school-box-diagonal-section');
    if (!entry) throw Error('Missing original box task');
    const loaded = loadLibraryTask(entry);
    if (!loaded.ok) throw Error(loaded.error);
    const input = {
      ...assembleSolveInput({ scene: loaded.loaded.scene, taskKind: 'section', slots: loaded.loaded.slots }),
      method: 'synthetic' as const,
      chapter: 'perpendicularity' as const,
    };
    const prepared = prepareSection(input, 'section', SECTION_AREA_PLANNERS);
    if (prepared.status !== 'ready') throw Error(prepared.status);
    expect(prepared.plans.length).toBeGreaterThan(24);
    let callbacks = 0;
    const falseVector = {
      get length() {
        callbacks++;
        return 0;
      },
      map() {
        callbacks++;
        return [];
      },
    };
    expect(() =>
      createSectionFinitePlanCatalogue(prepared, falseVector as unknown as FiniteCompetitionPlan[], { id: 'invalid-vector' }),
    ).toThrow('requires');
    expect(() =>
      createSectionFinitePlanCatalogue(prepared, [], {
        get id() {
          callbacks++;
          return 'invalid-options';
        },
      }),
    ).toThrow('getters');
    const falseOptions = () => undefined;
    Object.defineProperty(falseOptions, 'id', {
      get() {
        callbacks++;
        return 'not-data';
      },
    });
    expect(() => createSectionFinitePlanCatalogue(prepared, [], falseOptions as unknown as { id: string })).toThrow('requires');
    expect(callbacks).toBe(0);
    const result = createSectionFinitePlanCatalogue(prepared, [], { id: 'real-prepared-box-descriptors' });
    expect(result.catalogue.descriptors.map((descriptor) => descriptor.id)).toEqual(prepared.plans.map(({ recipe }) => recipe.id));
    expect(new Set(result.catalogue.descriptors.map((descriptor) => descriptor.snapshot)).size).toBeGreaterThan(1);
    expect(result.catalogue.descriptors.every((descriptor) => descriptor.binding === 'missing-source')).toBe(true);
    expect(result.catalogue.frame.generation).toBe('prefix');
    expect(result.admission.metadata.units).toBe(prepared.plans.length);
    const accounting = result.catalogue.admission;
    const guards = finiteCatalogueData(result.catalogue, result.request).guardAccounting();
    expect(accounting.metadataBytes + accounting.borrowedBytes).toBeLessThan(accounting.totalBytes);
    console.info(
      'Prepared box catalogue admission',
      JSON.stringify({
        plans: prepared.plans.length,
        worlds: new Set(prepared.plans.map(({ snapshot }) => snapshot)).size,
        source: 'missing',
        generation: result.catalogue.frame.generation,
        admission: accounting,
        guards,
        memoryAccounting: 'structural-UTF16-estimate',
      }),
    );
  });
});
