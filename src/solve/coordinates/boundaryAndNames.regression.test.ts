/** Exact caller planes and common corner names remain public method contracts. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { v3int, vEq } from '../../math/vec3';
import { plainName } from '../../math/format';
import { LIBRARY } from '../../tasks/library';
import { libraryInput } from '../../tasks/libraryCorpus.testSupport';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { crossSection } from '../../geometry/section';
import { planeOfSlot } from '../givenPlane';
import { sectionLabels } from '../helpers';
import { sectionInNamedOrder } from '../planeNames';
import { solve } from '../solvers';
import { canonicalFaces } from '../solveInputFaces';
import { traceConstruction } from '../traces';
import { fixture, input as traceInput } from '../traces.testSupport';
import type { Pt, SolveInput } from '../types';
import * as legacy from '../coordinate';
import { prepareCoordinate, validateCoordinateSource } from './sources';
import { coordinateFixture, coordinateFixtureInput } from './coordinateFixtures.testSupport';

function prepare(input: SolveInput) {
  const given = planeOfSlot(input, 'plane');
  if (typeof given === 'string') throw Error(given);
  return prepareCoordinate(input, { kind: 'section', given }, { slice: 'c2a' });
}
function external() {
  const source = fixture('cube', { a: '4' });
  const plane = [v3int(0, 0, 2), v3int(4, 0, 2), v3int(0, 4, 2)].map((position, i): Pt => ({
    id: `caller-${i}`,
    name: ['M', 'N', 'K'][i],
    position,
  }));
  return { ...traceInput(source, plane), method: 'coordinate' as const };
}
afterEach(() => {
  vi.restoreAllMocks();
  setAppLocale('ru');
});

describe('coordinate pre-admission plane provenance', () => {
  it.each(['ru', 'en'] as const)('keeps exact caller-owned %s plane roles outside the typed source language', (locale) => {
    setAppLocale(locale);
    const input = external();
    expect(prepare(input)).toEqual({ status: 'outside-slice' });
    const old = vi.spyOn(legacy, 'solveCoordinate');
    const result = solve('section', input);
    expect(result.ok).toBe(true);
    if (!result.ok) throw Error(result.error);
    expect(result.solution.answerTex).toBe('S = 16');
    expect(result.diagnostics).toBeUndefined();
    expect(old).toHaveBeenCalledTimes(1);
  });
  it.each(['normal', 'known-point', 'native-given', 'missing-premise', 'surface-error', 'unresolved'] as const)(
    'does not let an external role authorize a stale %s or rescue an admitted source',
    (variant) => {
      let input = external();
      const given = planeOfSlot(input, 'plane');
      if (typeof given === 'string') throw Error(given);
      if (variant === 'surface-error') input = { ...input, surfaceError: 'Invalid supplied surface' };
      if (variant === 'unresolved') input = { ...input, unresolved: { stale: 'Unresolved authored point' } };
      if (variant === 'normal') input = { ...input, planes: { plane: { ...given, plane: { ...given.plane, normal: v3int(1, 0, 0) } } } };
      if (variant === 'known-point')
        input = { ...input, allPoints: input.allPoints!.map((p, i) => (i ? p : { ...p, position: v3int(9, 9, 9) })) };
      if (variant === 'native-given') input.scene!.points[0].def = { kind: 'coords', x: '1', y: '0', z: '0' };
      if (variant === 'missing-premise') {
        input = { ...coordinateFixtureInput(coordinateFixture('c2-cube-horizontal-0')), method: 'coordinate' };
        const m = input.scene!.points.find((p) => p.id === 'M')!;
        if (m.def.kind !== 'midpoint' && m.def.kind !== 'on-line' && m.def.kind !== 'ratio') throw Error('Expected affine premise');
        m.def.a = 'absent-authored-parent';
      }
      expect(prepare(input).status).toBe('refused');
      const old = vi.spyOn(legacy, 'solveCoordinate');
      expect(solve('section', input).ok).toBe(false);
      expect(old).not.toHaveBeenCalled();
    },
  );
  it('does not classify a forged checked source with a missing authored definition as outside', () => {
    const prepared = prepare(coordinateFixtureInput(coordinateFixture('c2-cube-horizontal-0')));
    if (prepared.status !== 'ready') throw Error(prepared.status);
    const forged = structuredClone(prepared.source);
    forged.originalScene.points = forged.originalScene.points.filter((p) => p.id !== 'M');
    expect(validateCoordinateSource(forged)).toBe(false);
  });
});

describe('coordinate corner labels follow the shared polygon traversal', () => {
  it.each(['ru', 'en'] as const)('preserves the same %s corner labels across trace and coordinate methods', (locale) => {
    setAppLocale(locale);
    const task = LIBRARY.find((task) => task.id === 'cube-section-hexagon')!;
    const input = canonicalFaces(libraryInput(task).input);
    const trace = traceConstruction(input);
    if (!trace.ok) throw Error(trace.error);
    const coordinate = solve('section', { ...input, method: 'coordinate' });
    if (!coordinate.ok) throw Error(coordinate.error);
    expect(coordinate.diagnostics?.kind).toBe('coordinate-proof');
    for (const [i, position] of trace.polygon.entries()) {
      const labels = coordinate.solution.steps
        .flatMap((s) => s.cues)
        .flatMap((cue) => (cue.kind === 'point' && vEq(cue.at, position) && cue.label ? [cue.label] : []));
      expect(new Set(labels)).toEqual(new Set([trace.labels[i].display]));
    }
  });
  it('skips reserved numbered names and keeps teacher names under reversed face input', () => {
    const task = LIBRARY.find((task) => task.id === 'cube-section-hexagon')!;
    const source = libraryInput(task).input;
    const scene = structuredClone(source.scene!);
    scene.points.push({ id: 'reserved', name: 'P1', role: 'aux', def: { kind: 'coords', x: '1/7', y: '1/7', z: '1/7' } });
    const named = scene.points.find((point) => point.name === 'M')!;
    named.name = 'Teacher corner';
    const assembled = assembleSolveInput({ scene, taskKind: 'section', slots: { plane: source.slots.plane.map((point) => point.id) } });
    const input = { ...assembled, faces: [...assembled.faces!].reverse(), method: 'coordinate' as const };
    const given = planeOfSlot(input, 'plane');
    if (typeof given === 'string') throw Error(given);
    const exact = crossSection(canonicalFaces(input).faces!, given.plane);
    if (!exact.ok || exact.section.kind !== 'polygon') throw Error('Expected polygon');
    const polygon = sectionInNamedOrder(exact.section.polygon, input.planeNames);
    const expected = sectionLabels(polygon, input.allPoints);
    const result = solve('section', input);
    if (!result.ok) throw Error(result.error);
    for (const [i, position] of polygon.entries()) {
      const labels = result.solution.steps
        .flatMap((s) => s.cues)
        .flatMap((cue) => (cue.kind === 'point' && vEq(cue.at, position) && cue.label ? [plainName(cue.label)] : []));
      expect(new Set(labels)).toEqual(new Set([plainName(expected[i].display)]));
    }
    expect(expected.some((label) => plainName(label.display) === 'P1')).toBe(false);
    expect(expected.some((label) => label.display === 'Teacher corner')).toBe(true);
  });
});
