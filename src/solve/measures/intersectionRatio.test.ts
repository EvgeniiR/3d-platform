import { afterEach, describe, expect, it } from 'vitest';
import { canonicalDocument, parseDocument } from '../../app/persist';
import { DOCUMENT_FORMAT, DOCUMENT_VERSION } from '../../app/document';
import { setAppLocale } from '../../i18n/locale';
import { findLibraryTask, loadLibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { solve } from '../solvers';
import { prepareMeasure } from './prepare';

function source() {
  const loaded = loadLibraryTask(findLibraryTask('supplement1-tetrahedron-pq-parallel-cm')!);
  if (!loaded.ok) throw Error(loaded.error);
  return loaded.loaded;
}
afterEach(() => setAppLocale('ru'));

describe('authored tetrahedron median intersections', () => {
  it('reconstructs the same authored source after an actual document round trip', () => {
    const loaded = source();
    const opened = parseDocument({
      format: DOCUMENT_FORMAT,
      version: DOCUMENT_VERSION,
      scene: {
        template: loaded.scene.template,
        extraPoints: loaded.scene.points.filter((point) => point.role === 'aux').map(({ name, def }) => ({ name, def })),
      },
      taskKind: 'segment-ratio',
      solutionMethod: 'synthetic',
      slots: loaded.slots,
      statement: '',
    });
    if (!opened.ok) throw Error(JSON.stringify(opened.errors));
    const reloaded = parseDocument(JSON.parse(JSON.stringify(canonicalDocument(opened.document))));
    if (!reloaded.ok) throw Error(JSON.stringify(reloaded.errors));
    expect(reloaded.document.solutionMethod).toBe('synthetic');
    const before = prepareMeasure(
      'segment-ratio',
      assembleSolveInput({
        scene: opened.document.scene,
        taskKind: opened.document.taskKind,
        slots: opened.document.slots,
        scale: opened.document.scale,
      }),
    );
    const after = prepareMeasure(
      'segment-ratio',
      assembleSolveInput({
        scene: reloaded.document.scene,
        taskKind: reloaded.document.taskKind,
        slots: reloaded.document.slots,
        scale: reloaded.document.scale,
      }),
    );
    expect(before.status).toBe('ready');
    expect(after.status).toBe('ready');
    if (before.status !== 'ready' || after.status !== 'ready') throw Error('Missing saved source');
    expect(after.source!.sources).toEqual(before.source!.sources);
    expect(after.source!.points.P.definition).toEqual(before.source!.points.P.definition);
  });

  it('retains a precise admission refusal for shifted authored planes', () => {
    const loaded = source();
    const p = loaded.scene.points.find((point) => point.id === 'P')!.def;
    if (p.kind !== 'cross-plane') throw Error('Wrong source');
    p.shift = '0';
    const input = {
      ...assembleSolveInput({ scene: loaded.scene, taskKind: 'segment-ratio', slots: loaded.slots }),
      method: 'synthetic' as const,
    };
    expect(prepareMeasure('segment-ratio', input)).toMatchObject({ status: 'outside-framework', reason: 'intersection-source' });
    expect(solve('segment-ratio', input)).toMatchObject({ ok: false, error: expect.stringContaining('не перенесена параллельно') });
  });
});
