import { writeFileSync } from 'node:fs';
import { afterAll, describe, expect, it } from 'vitest';
import { parseExact } from '../../math/parse';
import { RAD_ONE, radMul } from '../../math/rad';
import { v3int } from '../../math/vec3';
import { crossSection } from '../../geometry/section';
import { resolveScene } from '../../model/resolveScene';
import type { Scene } from '../../model/types';
import { findLibraryTask, loadLibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { templateScene } from '../../test/scenes';
import { immutable, stableKey } from '../claim/identity';
import { planeOfSlot } from '../givenPlane';
import { planCoordinate } from './plan';
import { COORDINATE_LIMITS, coordinateApplicationId, evaluateCoordinate, replayCoordinate } from './replay';
import { coordinateEdge, prepareCoordinate, validateCoordinateSource } from './sources';
import type { CheckedCoordinateProof, CoordinateApplication, CoordinateCandidate, CoordinateLimits } from './types';

const cache: Record<string, CheckedCoordinateProof> = {};
afterAll(() => {
  if (process.env.COORDINATE_CERTIFICATE_CACHE)
    writeFileSync(
      process.env.COORDINATE_CERTIFICATE_CACHE,
      JSON.stringify({ schema: 1, certificates: cache }, (_key, value) =>
        typeof value === 'bigint' ? { bigint: value.toString() } : value,
      ),
    );
});
function input(scene: Scene, refs = ['A', 'C', 'A1']) {
  const data = assembleSolveInput({ scene, slots: { plane: refs }, taskKind: 'section' });
  const given = planeOfSlot(data, 'plane');
  if (typeof given === 'string') throw new Error(given);
  return { data, request: { kind: 'section' as const, given } };
}
function source(scene: Scene, refs?: string[]) {
  const { data, request } = input(scene, refs);
  const result = prepareCoordinate(data, request);
  expect(result.status).toBe('ready');
  if (result.status !== 'ready') throw new Error(result.status);
  return result.source;
}
function certify(scene: Scene, refs?: string[], key?: string) {
  const snapshot = source(scene, refs);
  const planned = planCoordinate(snapshot);
  expect(planned.status).toBe('complete');
  if (planned.status !== 'complete') throw new Error(JSON.stringify(planned));
  expect(planned.candidates).toHaveLength(1);
  const candidate = planned.candidates[0];
  const checked = replayCoordinate(snapshot, candidate);
  expect(checked.status).toBe('ok');
  if (checked.status !== 'ok') throw new Error(checked.reason);
  expect(checked.proof.usage).toEqual(planned.usage);
  // Independent hull-derived faces; source face order does not define this oracle's polygon.
  const { data, request } = input(scene, refs);
  const oracle = crossSection(data.faces!, request.given.plane);
  expect(oracle.ok && oracle.section.kind === 'polygon' && oracle.section.area.underRoot).toEqual(checked.proof.value.squared);
  expect(checked.proof.applications.filter((app) => app.output.kind === 'edge')).toHaveLength(12);
  if (key) cache[key] = checked.proof;
  return checked.proof;
}
function mutated(
  proof: CheckedCoordinateProof,
  edit: (candidate: {
    applications: CoordinateApplication[];
    root: CoordinateCandidate['root'];
    source: string;
    limits: CoordinateLimits;
  }) => void,
) {
  const candidate = structuredClone(proof.candidate);
  const mutable = { ...candidate, applications: [...candidate.applications] };
  edit(mutable);
  expect(replayCoordinate(proof.source, mutable).status).toBe('invalid');
}

let diagonal: CheckedCoordinateProof;
function diagonalProof(): CheckedCoordinateProof {
  if (!diagonal) {
    const loaded = loadLibraryTask(findLibraryTask('school-box-diagonal-section')!);
    if (!loaded.ok) throw new Error(loaded.error);
    diagonal = certify(loaded.loaded.scene, loaded.loaded.slots.plane as string[], 'school-box-diagonal-section');
  }
  return diagonal;
}
describe('C1 checked coordinate sections', () => {
  it('replays the actual diagonal book section, preserving the given lengths and complete fan', () => {
    const loaded = loadLibraryTask(findLibraryTask('school-box-diagonal-section')!);
    if (!loaded.ok) throw new Error(loaded.error);
    diagonal = certify(loaded.loaded.scene, loaded.loaded.slots.plane as string[], 'school-box-diagonal-section');
    expect(diagonal.value.exact).toEqual(parseExact('60'));
    const boundary = diagonal.applications.find((app) => app.output.kind === 'boundary')!.output;
    expect(boundary.kind === 'boundary' && boundary.cycle.map((p) => p.point).sort()).toEqual(['A', 'A1', 'C', 'C1']);
    expect(
      diagonal.applications
        .filter((app) => app.binding.kind === 'source.length')
        .map((app) => app.output.kind === 'length' && app.output.value),
    ).toEqual(['3', '4', '12'].map(parseExact));
    expect(diagonal.applications.filter((app) => app.binding.kind === 'area.fan-cross')).toHaveLength(2);
    expect(diagonal.applications.flatMap((app) => app.introduces)).toEqual([]);
    expect(Object.isFrozen(diagonal.source.originalScene.points[0].def)).toBe(true);
    expect(replayCoordinate(structuredClone(diagonal.source), structuredClone(diagonal.candidate)).status).toBe('ok');
  });

  it.each(['cube-section-triangle', 'school-box-triangular-section', 'supplement1-cube-abc1d1', 'supplement1-box-adc1b1'])(
    'replays the supported book section %s',
    (id) => {
      const loaded = loadLibraryTask(findLibraryTask(id)!);
      if (!loaded.ok) throw new Error(loaded.error);
      certify(loaded.loaded.scene, loaded.loaded.slots.plane as string[], id);
    },
  );

  it('checks faces, contained edges and native cuts under rational/radical scaling and reversed plane order', () => {
    for (const scale of ['1/3', '3/2', 'sqrt(2)'])
      for (const kind of ['cube', 'box']) {
        const k = parseExact(scale);
        const scene = templateScene(kind, kind === 'cube' ? { a: scale } : { a: scale, b: scale, c: scale });
        for (const refs of [
          ['A', 'B', 'C'],
          ['A', 'B', 'C1'],
          ['B', 'D', 'A1'],
        ]) {
          const result = certify(scene, refs);
          const reverse = source(scene, [...refs].reverse());
          if (reverse.target.kind !== 'section' || result.source.target.kind !== 'section') throw new Error('C1 target');
          expect(reverse.target.through).toEqual(result.source.target.through);
          expect(reverse.target.displayOrder).toEqual([...refs].reverse());
          const reversed = planCoordinate(reverse);
          expect(reversed.status).toBe('complete');
          if (reversed.status !== 'complete') throw new Error('reverse');
          expect(reversed.candidates[0].applications.map((app) => [app.id, app.output])).toEqual(
            result.applications.map((app) => [app.id, app.output]),
          );
          if (refs[2] === 'C') {
            expect(result.value.exact).toEqual(radMul(k, k));
            expect(result.applications.find((app) => app.output.kind === 'boundary')!.output).toMatchObject({ coincidesWithFace: true });
            expect(result.applications.filter((app) => app.output.kind === 'edge' && app.output.meeting.kind === 'contained')).toHaveLength(
              4,
            );
          }
        }
      }
  });

  it('retains native slot IDs and authored labels under reorder and legacy all-ID renaming', () => {
    const scene = templateScene('box', { a: '2/3', b: 'sqrt(2)', c: '3/2' });
    scene.points.reverse();
    for (const point of scene.points) point.name = `Teacher ${point.id}`;
    const named = certify(scene, ['A', 'C', 'A1'], 'renamed-radical-box');
    expect(named.source.points.A.name).toBe('Teacher A');
    scene.points.reverse();
    expect(source(scene).fingerprint).toBe(named.source.fingerprint);
    const mapping = new Map(scene.points.map((point) => [point.id, `native-${point.id}`]));
    scene.points.forEach((point) => {
      point.id = mapping.get(point.id)!;
    });
    const legacy = certify(scene, ['native-A', 'native-C', 'native-A1']);
    expect(legacy.value).toEqual(named.value);
    const frame = legacy.applications.find((app) => app.output.kind === 'frame')!.output;
    expect(frame.kind === 'frame' && frame.origin).toBe('native-A');
  });

  it('rejects forged sources and mutable original-scene corruption without an identity cache', () => {
    const base = templateScene('box', { a: '3', b: '4', c: '12' });
    const admitted = source(base);
    for (const change of [
      (s: Scene) => {
        s.template!.params.a = '4';
      },
      (s: Scene) => {
        s.template!.params.definition = 'space-diagonal';
        s.template!.params.spaceDiagonal = '13';
      },
      (s: Scene) => {
        s.points[1].def = { kind: 'coords', x: '5', y: '0', z: '0' };
      },
      (s: Scene) => {
        s.points[1].def = { kind: 'on-line', a: 'A', b: 'C', t: '1/2' };
      },
      (s: Scene) => {
        s.points[1].role = 'aux';
      },
      (s: Scene) => {
        s.points.pop();
      },
      (s: Scene) => {
        s.points[0].name = 'Changed';
      },
      (s: Scene) => {
        s.points.push({ ...s.points[0] });
      },
    ]) {
      const forged = structuredClone(admitted);
      change(forged.originalScene);
      expect(validateCoordinateSource(forged)).toBe(false);
      expect(planCoordinate(forged)).toEqual({ status: 'unsupported', reason: 'source' });
    }
    const samePosition = structuredClone(admitted);
    const b = samePosition.originalScene.points.find((p) => p.id === 'B')!;
    samePosition.originalScene.points.push({ id: 'copy-B', name: 'Copy', role: 'aux', def: b.def });
    b.def = { kind: 'on-line', a: 'A', b: 'copy-B', t: '1' };
    expect(resolveScene(samePosition.originalScene).byId.get('B')!.position).toEqual(admitted.points.B.position);
    expect(validateCoordinateSource(samePosition)).toBe(false);
    const forged = structuredClone(admitted);
    expect(validateCoordinateSource(forged)).toBe(true);
    forged.originalScene.template!.params.c = '13';
    expect(validateCoordinateSource(forged)).toBe(false);
    base.template!.params.c = '99';
    expect(validateCoordinateSource(admitted)).toBe(true);
    for (const replacement of [
      { lengths: admitted.lengths.map((length, i) => (i ? length : { ...length, value: RAD_ONE })) },
      { faces: admitted.faces.slice(1) },
      { edges: admitted.edges.slice(1) },
      { vertices: [...admitted.vertices].reverse() },
      { fingerprint: 'forged' },
    ])
      expect(validateCoordinateSource({ ...admitted, ...replacement })).toBe(false);
  });

  it('keeps alternate modes, authored plane points and other targets outside C1; rejects stale input coordinates', () => {
    const cube = templateScene('cube', { definition: 'face-diagonal', faceDiagonal: '4*sqrt(2)' });
    const inverse = input(cube);
    expect(prepareCoordinate(inverse.data, inverse.request)).toEqual({ status: 'outside-slice' });
    const scene = templateScene('cube');
    scene.points.push({ id: 'M', name: 'M', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'B' } });
    const affine = input(scene, ['M', 'C', 'A1']);
    expect(prepareCoordinate(affine.data, affine.request)).toEqual({ status: 'outside-slice' });
    const native = input(scene);
    expect(prepareCoordinate({ ...native.data, targets: { section: 'body-1' } }, native.request)).toEqual({ status: 'outside-slice' });
    const stale = structuredClone(native.request);
    stale.given.through[0].position = v3int(9, 0, 0);
    expect(prepareCoordinate(native.data, stale)).toEqual({ status: 'refused', reason: 'input' });
    const wrongPlane = structuredClone(native.request);
    wrongPlane.given.plane.normal = v3int(0, 0, 1);
    expect(prepareCoordinate(native.data, wrongPlane)).toEqual({ status: 'refused', reason: 'plane' });
    const otherQuestion = input(scene, ['A', 'B', 'C']);
    expect(prepareCoordinate(native.data, otherQuestion.request)).toEqual({ status: 'refused', reason: 'input' });
    expect(prepareCoordinate({ ...native.data, method: 'synthetic' }, native.request)).toEqual({ status: 'outside-slice' });
    const box = input(templateScene('box', { definition: 'space-diagonal', a: '3', b: '4', spaceDiagonal: '13' }));
    expect(prepareCoordinate(box.data, box.request)).toEqual({ status: 'outside-slice' });
  });

  it('requires typed source lengths and all native positions, evaluations and edge classifications', () => {
    const diagonal = diagonalProof();
    for (const kind of [
      'source.length',
      'frame',
      'template.vertex',
      'vector.difference',
      'plane.normal',
      'plane.equation',
      'plane.value',
      'edge.meet',
      'section.boundary',
      'area.fan-cross',
      'vector.sum',
    ] as const) {
      mutated(diagonal, (candidate) => {
        const at = candidate.applications.findIndex((app) => app.binding.kind === kind);
        candidate.applications.splice(at, 1);
      });
    }
    mutated(diagonal, (candidate) => {
      const at = candidate.applications.findIndex((app) => app.binding.kind === 'frame');
      const frame = candidate.applications[at];
      candidate.applications[at] = { ...frame, premises: frame.premises.slice(0, 2) };
    });
    mutated(diagonal, (candidate) => {
      const at = candidate.applications.findIndex((app) => app.binding.kind === 'frame');
      const frame = candidate.applications[at];
      candidate.applications[at] = { ...frame, premises: frame.premises.map((ref) => ({ ...ref, kind: 'position' })) };
    });
    mutated(diagonal, (candidate) => {
      const at = candidate.applications.findIndex((app) => app.binding.kind === 'section.boundary');
      const app = candidate.applications[at];
      candidate.applications[at] = { ...app, premises: [...app.premises.slice(0, -1), app.premises[1]] };
    });
  });

  it('rejects corrupted frame, normal, equation, signs, boundary orientation, fan multiplicity and area', () => {
    const diagonal = diagonalProof();
    for (const kind of ['frame', 'vector', 'plane', 'evaluation', 'edge', 'boundary', 'area'] as const)
      mutated(diagonal, (candidate) => {
        const at = candidate.applications.findIndex((app) => app.output.kind === kind);
        const app = candidate.applications[at],
          output = app.output;
        switch (output.kind) {
          case 'frame':
            candidate.applications[at] = {
              ...app,
              output: {
                ...output,
                axes: [v3int(2, 0, 0), ...output.axes.slice(1)] as [
                  ReturnType<typeof v3int>,
                  ReturnType<typeof v3int>,
                  ReturnType<typeof v3int>,
                ],
              },
            };
            break;
          case 'vector':
            candidate.applications[at] = { ...app, output: { ...output, value: v3int(1, 2, 3) } };
            break;
          case 'plane':
            candidate.applications[at] = { ...app, output: { ...output, offset: RAD_ONE } };
            break;
          case 'evaluation':
            candidate.applications[at] = { ...app, output: { ...output, value: RAD_ONE } };
            break;
          case 'edge':
            candidate.applications[at] = { ...app, output: { ...output, meeting: { kind: 'none' } } };
            break;
          case 'boundary':
            candidate.applications[at] = { ...app, output: { ...output, cycle: [...output.cycle].reverse() } };
            break;
          case 'area':
            candidate.applications[at] = { ...app, output: { ...output, squared: RAD_ONE } };
            break;
        }
      });
    mutated(diagonal, (candidate) => {
      const at = candidate.applications.findIndex((app) => app.binding.kind === 'vector.sum');
      const app = candidate.applications[at];
      candidate.applications[at] = { ...app, premises: [app.premises[0], app.premises[0]] };
    });
    mutated(diagonal, (candidate) => {
      candidate.root = { app: candidate.applications[0].id, kind: 'area' };
    });
  });

  it('rejects stale, cyclic, disconnected and foreign-frame applications and symbol definitions', () => {
    const diagonal = diagonalProof();
    mutated(diagonal, (candidate) => {
      candidate.source = 'other';
    });
    mutated(diagonal, (candidate) => {
      candidate.applications[0] = { ...candidate.applications[0], source: 'other' };
    });
    mutated(diagonal, (candidate) => {
      const a = candidate.applications[4];
      candidate.applications[4] = { ...a, premises: [{ app: a.id, kind: 'frame' }] };
    });
    mutated(diagonal, (candidate) => {
      candidate.applications.reverse();
    });
    mutated(diagonal, (candidate) => {
      candidate.applications.push(candidate.applications[0]);
    });
    mutated(diagonal, (candidate) => {
      const binding = { kind: 'source.length' as const, edge: coordinateEdge('B', 'C') };
      const value = evaluateCoordinate(diagonal.source, binding, [], () => {});
      candidate.applications.push({
        id: coordinateApplicationId(binding),
        source: diagonal.source.fingerprint,
        binding,
        premises: [],
        ...value,
      });
    });
    mutated(diagonal, (candidate) => {
      const a = candidate.applications.findIndex((app) => app.binding.kind === 'plane.normal');
      candidate.applications[a] = { ...candidate.applications[a], defines: ['coord:foreign'] };
    });
    mutated(diagonal, (candidate) => {
      const a = candidate.applications.findIndex((app) => app.binding.kind === 'template.vertex');
      const app = candidate.applications[a];
      if (app.binding.kind !== 'template.vertex') throw new Error('vertex');
      const binding = { ...app.binding, frame: 'coord:other-frame' };
      candidate.applications[a] = { ...app, id: coordinateApplicationId(binding), binding };
    });
  });

  it('maps a literal cube edge semantically without a norm and refuses a numerically equal diagonal', () => {
    const admitted = source(templateScene('cube', { a: '4' }));
    const edge = coordinateEdge('B', 'B1');
    const given = evaluateCoordinate(admitted, { kind: 'source.length', edge }, [], () => {});
    expect(given.output).toMatchObject({ kind: 'length', edge, givenEdge: ['A', 'B'], parameter: 'a', value: parseExact('4') });
    const read = evaluateCoordinate(admitted, { kind: 'length.from-source', edge }, [given.output], () => {});
    expect(read.output).toEqual(given.output);
    expect(() => evaluateCoordinate(admitted, { kind: 'source.length', edge: ['A', 'C'] }, [], () => {})).toThrow();
    expect(() => evaluateCoordinate(admitted, { kind: 'length.from-source', edge: ['A', 'C'] }, [given.output], () => {})).toThrow();
    expect(() => evaluateCoordinate(admitted, { kind: 'length.from-source', edge }, [], () => {})).toThrow();
    // AB=5 equals the face diagonal BC1 numerically, but only AB is a stated edge.
    const box = source(templateScene('box', { a: '5', b: '3', c: '4' }));
    const literal = evaluateCoordinate(box, { kind: 'source.length', edge: ['A', 'B'] }, [], () => {});
    expect(() => evaluateCoordinate(box, { kind: 'source.length', edge: ['B', 'C1'] }, [], () => {})).toThrow();
    expect(() => evaluateCoordinate(box, { kind: 'length.from-source', edge: ['B', 'C1'] }, [literal.output], () => {})).toThrow();
  });

  it('independently enforces every hard ceiling and stops before exposing a partial candidate', () => {
    const diagonal = diagonalProof();
    for (const key of Object.keys(COORDINATE_LIMITS) as (keyof CoordinateLimits)[]) {
      const planned = planCoordinate(diagonal.source, { [key]: 0 });
      expect(planned).toMatchObject({ status: 'bounded', cap: key, candidates: [] });
      mutated(diagonal, (candidate) => {
        candidate.limits = { ...candidate.limits, [key]: 0 };
      });
      mutated(diagonal, (candidate) => {
        candidate.limits = { ...candidate.limits, [key]: COORDINATE_LIMITS[key] + 1 };
      });
    }
    expect(planCoordinate(diagonal.source, { applications: diagonal.usage.applications - 1 })).toMatchObject({
      status: 'bounded',
      cap: 'applications',
      candidates: [],
    });
    expect(planCoordinate(diagonal.source, { primitives: diagonal.usage.primitives - 1 })).toMatchObject({
      status: 'bounded',
      cap: 'primitives',
      candidates: [],
    });
    const tight = planCoordinate(diagonal.source, diagonal.usage);
    expect(tight.status).toBe('complete');
    expect(stableKey(immutable(diagonal.candidate))).toBe(stableKey(diagonal.candidate));
    expect(resolveScene(diagonal.source.originalScene).errors).toEqual([]);
  });
});
