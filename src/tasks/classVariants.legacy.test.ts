import { describe, expect, it } from 'vitest';
import { DOCUMENT_FORMAT } from '../app/document';
import { parseDocument } from '../app/persist';
import { applyDocumentState, createInitialState, reducer } from '../app/store';
import { TEMPLATES } from '../model/templates';
import { classVariantsBasis } from './classVariants';
import { checkMissing, createVariantCache, storedSetStatus } from './classVariantsSet';

// Frozen output of the v21 basis algorithm for the cube section through B, D and A1.
// Do not derive this from the current algorithm: reopening old teacher-curated cards must keep it.
const V21_CUBE_SECTION_BASIS = 'cv1:14aadf4ab3def1';

function legacySet() {
  const parsed = parseDocument({
    format: DOCUMENT_FORMAT,
    version: 21,
    scene: { template: { id: 'cube', params: { a: '4' } } },
    taskKind: 'section',
    solutionMethod: 'coordinate',
    slots: { target: [], plane: ['B', 'D', 'A1'] },
    statement: { mode: 'generated', generator: { kind: 'scene' } },
    classVariants: {
      basis: V21_CUBE_SECTION_BASIS,
      count: 2,
      perPage: 4,
      drawing: false,
      nameLine: true,
      repeat: false,
      print: 'both',
      variants: [
        { params: { a: '5' }, source: 'teacher' },
        { params: { a: '6' }, source: 'teacher' },
      ],
      excluded: [{ a: '7' }],
    },
  });
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors));
  return applyDocumentState(createInitialState(), parsed.document);
}

describe('legacy class variant bases', () => {
  it('keeps a v21 teacher-curated set printable after migration without replacing its cards or settings', async () => {
    const task = legacySet();
    const set = task.classVariants!;
    expect(classVariantsBasis(task)).toBe(V21_CUBE_SECTION_BASIS);
    expect(set).toEqual({
      basis: V21_CUBE_SECTION_BASIS,
      count: 2,
      perPage: 4,
      drawing: false,
      nameLine: true,
      repeat: false,
      print: 'both',
      variants: [
        { params: { a: '5' }, source: 'teacher' },
        { params: { a: '6' }, source: 'teacher' },
      ],
      excluded: [{ a: '7' }],
    });
    const cache = createVariantCache();
    const pending = storedSetStatus(set, classVariantsBasis(task), cache);
    expect(pending.kind).toBe('checking');
    if (pending.kind !== 'checking') throw new Error('legacy cards should need validation');
    await checkMissing(task, pending.missing, cache);
    const ready = storedSetStatus(set, classVariantsBasis(task), cache);
    expect(ready.kind).toBe('ready');
    if (ready.kind !== 'ready') throw new Error('legacy cards should remain printable');
    expect(ready.entries.map((entry) => entry.source)).toEqual(['teacher', 'teacher']);
    expect(ready.entries.map((entry) => entry.variant.params.a)).toEqual(['5', '6']);
  });

  it('treats omitted and explicit default given modes identically for every template', () => {
    for (const template of TEMPLATES) {
      const modes = template.params.filter((param) => param.kind === 'choice' && param.role === 'givens');
      if (modes.length === 0) continue;
      const task = reducer(createInitialState(), { type: 'set-template', id: template.id });
      if (!task.scene.template) throw new Error(`template scene expected: ${template.id}`);
      const omitted = { ...task.scene.template.params };
      const explicit = { ...omitted };
      for (const mode of modes) {
        delete omitted[mode.key];
        explicit[mode.key] = mode.default;
      }
      const withParams = (params: Record<string, string>) => ({
        ...task,
        scene: { ...task.scene, template: { ...task.scene.template!, params } },
      });
      expect(classVariantsBasis(withParams(explicit)), template.id).toBe(classVariantsBasis(withParams(omitted)));
    }
  });

  it('makes the saved set stale for alternative givens and distinguishes two nondefault modes', () => {
    const task = legacySet();
    const faceMode = reducer(reducer(task, { type: 'set-template-param', key: 'definition', value: 'face-diagonal' }), {
      type: 'set-template-param',
      key: 'faceDiagonal',
      value: '6',
    });
    const spaceMode = reducer(reducer(task, { type: 'set-template-param', key: 'definition', value: 'space-diagonal' }), {
      type: 'set-template-param',
      key: 'spaceDiagonal',
      value: '6',
    });
    const faceBasis = classVariantsBasis(faceMode);
    const spaceBasis = classVariantsBasis(spaceMode);
    expect(faceBasis).not.toBe(V21_CUBE_SECTION_BASIS);
    expect(spaceBasis).not.toBe(V21_CUBE_SECTION_BASIS);
    expect(faceBasis).not.toBe(spaceBasis);
    expect(storedSetStatus(task.classVariants!, faceBasis, createVariantCache())).toEqual({ kind: 'stale' });
    const explicitDefault = reducer(task, { type: 'set-template-param', key: 'definition', value: 'edge' });
    expect(classVariantsBasis(explicitDefault)).toBe(V21_CUBE_SECTION_BASIS);
  });
});
