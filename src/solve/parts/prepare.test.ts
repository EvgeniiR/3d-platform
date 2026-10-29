import { describe, expect, it } from 'vitest';
import { parseExact } from '../../math/parse';
import { polyhedronId } from '../../model/polyhedra';
import { sceneFromTemplate } from '../../model/sceneTemplate';
import { radEq } from '../../math/rad';
import { solvePartVolume } from './solve';
import { resolveScene } from '../../model/resolveScene';
import { mathematicalSourceIdentity } from '../claim/sourceLifecycle';
import { partSourceAuthority } from './authority';
import { preparePartSource } from './prepare';
import { referencePartInput } from './testSupport';

const quotient = { kind: 'solid-volume-ratio', numerator: 'S', denominator: 'H' } as const;
describe('authenticated selected-body source preparation', () => {
  it('retains both ordered objects and authored display order without reading the lossy target map', () => {
    const input = referencePartInput('parts-box', quotient),
      original = input.scene!.polyhedra.find((body) => body.id === input.targetSlots!.numerator)!;
    original.refs.reverse();
    const task = preparePartSource(quotient.kind, input);
    if (task.status !== 'ready' || task.question.kind !== 'solid-volume-ratio') throw Error('Missing ordered part task');
    expect(task.question.numerator.displayOrder).toEqual(original.refs);
    expect(task.question.numerator.vertices).toEqual([...original.refs].sort());
    expect(task.question.numerator.id).not.toBe(task.question.denominator.id);
    expect(task.context.chapter).toBe('perpendicularity');
    expect(Object.isFrozen(task.question.numerator.displayOrder)).toBe(true);
    expect(
      preparePartSource(quotient.kind, {
        ...input,
        targetSlots: undefined,
        targets: { 'solid-volume-ratio': input.targetSlots!.numerator },
      }),
    ).toEqual({ status: 'outside-framework', reason: 'target' });
    expect(preparePartSource(quotient.kind, { ...input, targetSlots: { numerator: input.targetSlots!.numerator } }).status).toBe(
      'outside-framework',
    );
  });
  it('rejects missing or stale original selected objects and coordinate-only cut lookalikes', () => {
    const input = referencePartInput('parts-box', quotient);
    const removed = structuredClone(input);
    removed.scene!.polyhedra = removed.scene!.polyhedra.filter((body) => body.id !== removed.targetSlots!.denominator);
    expect(preparePartSource(quotient.kind, removed).status).toBe('invalid-input');
    const stale = structuredClone(input);
    stale.scene!.polyhedra.find((body) => body.id === stale.targetSlots!.numerator)!.refs[1] = 'B';
    expect(preparePartSource(quotient.kind, stale).status).toBe('invalid-input');
    const coordinate = structuredClone(input),
      resolved = resolveScene(coordinate.scene!);
    coordinate.scene!.points.find((point) => point.id === 'P')!.def = { kind: 'coords', x: '3', y: '0', z: '0' };
    expect(resolved.byId.get('P')!.position!.x).toEqual(parseExact('3'));
    expect(preparePartSource(quotient.kind, coordinate).status).toBe('outside-framework');
    const task = preparePartSource(quotient.kind, input);
    if (task.status !== 'ready') throw Error('Missing valid task');
    const snapshot = structuredClone(task.snapshot);
    snapshot.admission!.scene.polyhedra = snapshot.admission!.scene.polyhedra.filter((body) => body.id !== input.targetSlots!.denominator);
    expect(partSourceAuthority(task.question).validate(snapshot)).toBe(false);
  });
  it('admits only the recognized strict cut and keeps ratio-only demands independent of absolute metrics', () => {
    for (const t of ['0', '1', '-1/2', '3/2']) {
      const input = referencePartInput('parts-box', quotient);
      input.scene!.points.find((point) => point.id === 'P')!.def = { kind: 'on-line', a: 'A', b: 'B', t };
      expect(preparePartSource(quotient.kind, input).status).not.toBe('ready');
    }
    const task = preparePartSource(quotient.kind, referencePartInput('parts-box-reversed', quotient));
    if (task.status !== 'ready') throw Error('Reversed authored shares should be supported');
    expect(Object.values(task.snapshot.points).filter((point) => point.origin === 'auxiliary')).toEqual([]);
    const ratio = solvePartVolume(quotient.kind, referencePartInput('parts-box-reversed', quotient));
    if (ratio.status !== 'proved') throw Error('The ordered ratio must remain supported');
    expect(ratio.proof.applications.some((app) => app.outputs.some((claim) => claim.kind === 'length-sq'))).toBe(false);
    const identity = preparePartSource(quotient.kind, referencePartInput('parts-box', { ...quotient, denominator: 'S' }));
    if (identity.status !== 'ready') throw Error('Missing identity recipe');
    const same = solvePartVolume(quotient.kind, referencePartInput('parts-box', { ...quotient, denominator: 'S' }));
    if (same.status !== 'proved') throw Error('Missing identity certificate');
    expect(same.proof.applications.at(-1)?.rule).toBe('volume.ratio-identity');
  });
  it('derives the native parent without an extra scene object and rejects unsupported methods and mismatched supplied points', () => {
    const input = referencePartInput('parts-box', quotient),
      missingWhole = structuredClone(input);
    missingWhole.scene!.polyhedra = missingWhole.scene!.polyhedra.filter((body) => body.id !== polyhedronId(['A', 'B', 'D', 'A1']));
    expect(preparePartSource(quotient.kind, missingWhole).status).toBe('ready');
    expect(preparePartSource(quotient.kind, { ...input, method: 'coordinate' }).status).toBe('outside-framework');
    expect(preparePartSource(quotient.kind, { ...input, allPoints: [] })).toEqual({ status: 'invalid-input', reason: 'point-mismatch' });
    const coordinate = structuredClone(input);
    coordinate.scene!.template = null;
    expect(preparePartSource(quotient.kind, coordinate).status).toBe('outside-framework');
  });
  it('keeps cut ratios independent of direct edge givens across native inverse box and cube modes', () => {
    const modes = [
      ['box', { definition: 'space-diagonal', a: '6', b: '8', spaceDiagonal: 'sqrt(244)' }],
      ['box', { definition: 'face-diagonals', baseDiagonal: '10', faceDiagonalAB: 'sqrt(180)', faceDiagonalAD: 'sqrt(208)' }],
      ['cube', { definition: 'face-diagonal', faceDiagonal: '6*sqrt(2)' }],
      ['cube', { definition: 'space-diagonal', spaceDiagonal: '6*sqrt(3)' }],
    ] as const;
    for (const [id, params] of modes) {
      const input = referencePartInput('parts-box', quotient),
        original = input.scene!,
        native = sceneFromTemplate(id, { ...params });
      if (!native.ok) throw Error(native.error);
      input.scene = {
        ...original,
        template: native.scene.template,
        points: [...native.scene.points, ...original.points.filter((point) => point.role !== 'vertex')],
      };
      const task = preparePartSource(quotient.kind, input),
        out = solvePartVolume(quotient.kind, input),
        baseline = solvePartVolume(quotient.kind, referencePartInput('parts-box', quotient));
      expect(task.status, `${id}/${params.definition}`).toBe('ready');
      expect(out.status).toBe('proved');
      if (task.status !== 'ready' || out.status !== 'proved' || baseline.status !== 'proved') throw Error('Missing ratio certificate');
      expect('ratio' in out.value && 'ratio' in baseline.value && radEq(out.value.ratio, baseline.value.ratio)).toBe(true);
      expect(out.proof.applications.some((app) => app.outputs.some((claim) => claim.kind === 'length-sq'))).toBe(false);
    }
  });
  it('does not substitute a coordinate-equal endpoint for an original native edge or trust supplied hull faces', () => {
    const input = referencePartInput('parts-box', quotient),
      alias = structuredClone(input);
    alias.scene!.points.push({ id: 'origin-alias', name: 'O', role: 'aux', def: { kind: 'coords', x: '0', y: '0', z: '0' } });
    alias.scene!.points.find((point) => point.id === 'P')!.def = { kind: 'on-line', a: 'origin-alias', b: 'B', t: '1/2' };
    expect(preparePartSource(quotient.kind, alias).status).toBe('outside-framework');
    const missing = structuredClone(input);
    missing.scene!.points.find((point) => point.id === 'P')!.def = { kind: 'on-line', a: 'absent', b: 'B', t: '1/2' };
    expect(preparePartSource(quotient.kind, missing)).toEqual({ status: 'invalid-input', reason: 'definitions' });
    const supplied = {
      ...input,
      polyhedra: input.scene!.polyhedra.map((body) => ({ ...body, label: '', name: '', faces: [], error: null })),
    };
    expect(preparePartSource(quotient.kind, supplied).status).toBe('ready');
    supplied.polyhedra.find((body) => body.id === input.targetSlots!.numerator)!.refs = ['A', 'B', 'D', 'A1'];
    expect(preparePartSource(quotient.kind, supplied)).toEqual({ status: 'invalid-input', reason: 'definitions' });
  });
});

it('preserves original source ownership across teacher naming and body display order while real ratios change mathematical identity', () => {
  const input = referencePartInput('parts-box', quotient),
    first = preparePartSource(quotient.kind, input);
  if (first.status !== 'ready') throw Error('Missing original source');
  const display = structuredClone(input);
  display.scene!.points.forEach((point, index) => {
    point.name = `Teacher ${index + 1}`;
  });
  display.scene!.polyhedra.forEach((body) => body.refs.reverse());
  const renamed = preparePartSource(quotient.kind, display);
  if (renamed.status !== 'ready') throw Error('Presentation edits preserve the original body');
  expect(partSourceAuthority(renamed.question)).toBe(partSourceAuthority(first.question));
  expect(partSourceAuthority(first.question).validate(renamed.snapshot)).toBe(true);
  expect(mathematicalSourceIdentity(renamed.snapshot)).toBe(mathematicalSourceIdentity(first.snapshot));
  const changed = structuredClone(display);
  changed.scene!.points.find((point) => point.id === 'P')!.def = { kind: 'on-line', a: 'A', b: 'B', t: '1/3' };
  const ratio = preparePartSource(quotient.kind, changed);
  if (ratio.status !== 'ready') throw Error('The new strict ratio is another valid source');
  expect(mathematicalSourceIdentity(ratio.snapshot)).not.toBe(mathematicalSourceIdentity(first.snapshot));
});
