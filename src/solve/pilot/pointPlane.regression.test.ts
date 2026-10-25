import { planeReference } from '../claim/planes';
/** End-to-end evidence for the explicitly called pilot, independent of production dispatch. */
import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { PLAIN_SCALE, SYMBOL_SCALE, unitScale, type MeasureScale } from '../../math/dimension';
import { displayName, radToPlain } from '../../math/format';
import { parseExact } from '../../math/parse';
import { radDiv, radEq, radSquare } from '../../math/rad';
import { vDot, vSub } from '../../math/vec3';
import { planeFromPoints } from '../../geometry/section';
import { addPoint } from '../../model/sceneObjects';
import type { Scene } from '../../model/types';
import { templateScene } from '../../test/scenes';
import { findLibraryTask, loadLibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { TEACHER_REFERENCES } from '../bench/references';
import { replay } from '../claim/replay';
import { POINT_PLANE_RULES } from '../rules/pointPlaneRegistry';
import { preparePointPlane } from '../pointPlane/prepare';
import { pointPlaneMethodPolicy } from '../pointPlane/pointPlaneMethodPolicy';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import type { SolveInput } from '../types';
import { NOTE_BUDGET } from '../types';
import { solvePointPlanePilot, type PointPlanePilotOutcome } from './pointPlane';
import { referenceRuleAliases } from './referenceRuleAliases';
import { localesFor } from '../../test/deep.testSupport';

/** The default tier renders the first use in both languages and each later one in one, alternating (`localesFor`); `DEEP=1` renders both everywhere. */
let localeTurn = 0;

type Proved = Extract<PointPlanePilotOutcome, { status: 'proved' }>;
const CASES = ['school-pyramid4-centre-face-distance', 'school-pyramid4-far-vertex-face-distance'] as const;
function bookInput(id: string): SolveInput {
  const task = findLibraryTask(id)!;
  const result = loadLibraryTask(task);
  if (!result.ok) throw new Error(result.error);
  return {
    ...assembleSolveInput({
      scene: result.loaded.scene,
      slots: result.loaded.slots,
      taskKind: task.kind,
      statement: { mode: 'scene', nodes: result.loaded.statement, edited: false, generator: { kind: 'library', taskId: task.id } },
    }),
    method: 'synthetic',
  };
}
function custom(a = '6', h = '4', centre = false, face = ['S', 'A', 'B']): SolveInput {
  let scene = templateScene('pyramid', { n: '4', a, h });
  if (centre) scene = addPoint(scene, { name: 'O', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'C' } }).scene;
  return assembleSolveInput({ scene, slots: { point: [centre ? 'O' : 'C'], plane: face } });
}
function prove(input: SolveInput): Proved {
  const outcome = solvePointPlanePilot(input);
  expect(
    outcome.status,
    JSON.stringify(outcome, (_, value) => (typeof value === 'bigint' ? value.toString() : value)),
  ).toBe('proved');
  if (outcome.status !== 'proved') throw new Error(`Pilot ${outcome.status}: ${outcome.reason}`);
  return outcome;
}
function coordinateSquared(input: SolveInput) {
  const points = input.slots.plane;
  const plane = planeFromPoints(points[0].position, points[1].position, points[2].position)!;
  const displacement = vSub(input.slots.point[0].position, points[0].position);
  return radDiv(radSquare(vDot(plane.normal, displacement)), vDot(plane.normal, plane.normal))!;
}
function verifyStructure(proved: Proved) {
  expect(proved.proofBlocks).toBeLessThanOrEqual(5);
  expect(new Set(proved.solution.steps.map((step) => step.id)).size).toBe(proved.solution.steps.length);
  const seen = new Set<string>();
  for (const step of proved.solution.steps) {
    expect(step.note?.trim()).toBeTruthy();
    expect(step.note!.length).toBeLessThanOrEqual(NOTE_BUDGET);
    expect(step.cues.length).toBeGreaterThan(0);
    expect(step.lines.length).toBeGreaterThan(0);
    expect(step.lines.length).toBeLessThanOrEqual(9);
    expect((step.dependsOn ?? []).every((id) => seen.has(id))).toBe(true);
    seen.add(step.id);
  }
  expect(new Set(Object.values(proved.rendered.diagnostics).flat())).toEqual(new Set(proved.proof.applications));
  expect(
    replay(proved.snapshot, proved.proof, proved.applications, POINT_PLANE_RULES, undefined, FIGURE_AUTHORITY, {
      context: proved.checkedProof.context,
    }).ok,
  ).toBe(true);
}

afterEach(() => setAppLocale('ru'));

describe('standalone square-pyramid point-plane pilot', () => {
  it.each(CASES)('replays the complete %s chain and agrees exactly with independent coordinates', (id) => {
    const input = bookInput(id);
    const proved = prove(input);
    expect(proved.argumentPlan).toBe('geometry');
    expect(proved.planDiagnostics.map((plan) => plan.argumentPlan)).toEqual(['geometry']);
    expect(radEq(proved.squared, coordinateSquared(input))).toBe(true);
    expect(radToPlain(proved.squared)).toBe(id === CASES[0] ? '144/25' : '576/25');
    verifyStructure(proved);
    expect(proved.solution.answerTex).toContain(id === CASES[0] ? '12' : '24');
    expect(proved.checkedProof.applications.some((app) => app.rule === 'metric.right-triangle-altitude')).toBe(true);
    expect(proved.checkedProof.applications.some((app) => app.rule === 'perpendicular.two-directions')).toBe(true);
    expect(proved.checkedProof.applications.some((app) => app.rule === 'distance.affine-scale')).toBe(id === CASES[1]);
  });

  it('discovers every available teacher reference and reports supported versus outside-pilot pairs', () => {
    const report = TEACHER_REFERENCES.map((reference) => {
      const task = findLibraryTask(reference.task)!;
      const input = bookInput(reference.task);
      const outcome =
        task.kind === 'distance-point-plane'
          ? solvePointPlanePilot({ ...input, method: reference.method })
          : { status: 'outside-pilot' as const, reason: 'task-kind' };
      if (outcome.status === 'proved') {
        expect(reference.expected.quantity).toBe('distance');
        if (reference.expected.quantity === 'distance')
          expect(radEq(outcome.squared, reference.expected.squared), reference.task).toBe(true);
      } else expect(outcome.status, `${reference.task}/${reference.method}`).toBe('outside-pilot');
      return { task: reference.task, method: reference.method, status: outcome.status };
    });
    expect(report.some((row) => row.task === CASES[1] && row.method === 'synthetic' && row.status === 'proved')).toBe(true);
    expect(report.every((row) => row.status === 'proved' || row.status === 'outside-pilot')).toBe(true);
    // The number of references can grow; support follows semantics, never a stored fixture count.
    expect(report).toHaveLength(TEACHER_REFERENCES.length);
  });

  it('keeps reference aliases diagnostic rather than a mandatory theorem checklist', () => {
    expect(referenceRuleAliases(['altitude-via-area', 'unknown-reference-rule', 'altitude-via-area'])).toEqual([
      'metric.right-triangle-altitude',
    ]);
    expect(referenceRuleAliases(['perpendicular-line-plane'])).toEqual(['perpendicular.plane-direction', 'perpendicular.two-directions']);
    expect(referenceRuleAliases([])).toEqual([]);
  });

  it('sweeps independent positive rational and radical side/height values with the same proof shape', () => {
    const ids = new Map<boolean, string[]>();
    for (const centre of [false, true])
      for (const a of ['1/3', '2', '6', '√2'])
        for (const h of ['1/3', '2', '6', '√2']) {
          const input = custom(a, h, centre);
          const proved = prove(input);
          expect(radEq(proved.squared, coordinateSquared(input)), `${a}/${h}/${centre}`).toBe(true);
          const shape = proved.solution.steps.map((step) => step.id);
          if (ids.has(centre)) expect(shape).toEqual(ids.get(centre));
          else ids.set(centre, shape);
          verifyStructure(proved);
        }
  }, 180_000);

  it('covers both configurations, every lateral side and all six written plane orders', () => {
    const base = ['A', 'B', 'C', 'D'];
    const orders = [
      [0, 1, 2],
      [0, 2, 1],
      [1, 0, 2],
      [1, 2, 0],
      [2, 0, 1],
      [2, 1, 0],
    ];
    for (const centre of [false, true])
      for (let start = 0; start < 4; start++)
        for (const direction of [1, -1]) {
          const side = [base[start], base[(start + direction + 4) % 4]];
          const opposite = base[(start + 2) % 4];
          const written = ['S', ...side];
          let expectedIds: string[] | undefined;
          for (const order of orders) {
            const face = order.map((i) => written[i]);
            let scene = templateScene('pyramid', { n: '4', a: '6', h: '4' });
            if (centre) scene = addPoint(scene, { name: 'O', role: 'aux', def: { kind: 'midpoint', a: base[start], b: opposite } }).scene;
            const input = assembleSolveInput({ scene, slots: { point: [centre ? 'O' : opposite], plane: face } });
            const proved = prove(input);
            verifyStructure(proved);
            expect(radEq(proved.squared, parseExact(centre ? '144/25' : '576/25'))).toBe(true);
            expect(proved.solution.question).toContain(`(${face.join('')})`);
            const faceRecord =
              proved.snapshot.planes[
                Object.keys(proved.snapshot.planes).find((id) =>
                  planeReference(proved.snapshot.planes[id]).refs?.every((point, i) => point === face[i]),
                )!
              ];
            expect(planeReference(faceRecord).refs).toEqual(face);
            // A regular-radius binding keeps its canonical cycle; the chosen side comes from its checked midpoint premise.
            const sectionStep = proved.solution.steps.find((step) => step.title.startsWith('Перпендикулярное сечение'));
            if (sectionStep) {
              const spelling = side.join(''),
                reversed = [...side].reverse().join('');
              expect(sectionStep.note!.includes(`⟂ ${spelling}`) || sectionStep.note!.includes(`⟂ ${reversed}`)).toBe(true);
              expect(sectionStep.lines.some((line) => line.includes(`\\perp ${spelling}`) || line.includes(`\\perp ${reversed}`))).toBe(
                true,
              );
            }
            const currentIds = proved.solution.steps.map((step) => step.id);
            if (expectedIds) expect(currentIds).toEqual(expectedIds);
            else expectedIds = currentIds;
          }
        }
  }, 180_000);

  it('preserves semantic names, plane spelling and dependencies under shuffled scene and input order', () => {
    const input = bookInput(CASES[0]);
    const original = prove(input);
    const shuffled = {
      ...input,
      allPoints: [...input.allPoints!].reverse(),
      faces: [...input.faces!].reverse(),
      scene: { ...input.scene!, points: [...input.scene!.points].reverse() },
    };
    const reordered = prove(shuffled);
    expect(reordered.solution.steps.map((step) => step.id)).toEqual(original.solution.steps.map((step) => step.id));
    const scene: Scene = { ...input.scene!, points: input.scene!.points.map((point) => ({ ...point, name: `${point.name}7` })) };
    const renamed = prove(assembleSolveInput({ scene, slots: { point: ['O'], plane: ['B', 'S', 'A'] } }));
    expect(renamed.solution.question).toContain('(B₇S₇A₇)');
    expect(renamed.solution.steps.some((step) => step.note?.includes('O₇'))).toBe(true);
    verifyStructure(renamed);
  });

  it('honours the task’s semantic plane naming ahead of a differently ordered slot cache', () => {
    const input = custom();
    const written = [input.slots.plane[2], input.slots.plane[0], input.slots.plane[1]];
    const proved = prove({ ...input, planeNames: [written] });
    expect(proved.solution.question).toContain('(BSA)');
    expect(proved.solution.steps.some((step) => step.note?.includes('(BSA)'))).toBe(true);
    expect(radEq(proved.squared, coordinateSquared(input))).toBe(true);
    const malformed = prove({ ...input, planeNames: [[input.slots.plane[0], input.slots.plane[0], input.slots.plane[1]]] });
    expect(malformed.solution.question).toContain('(SAB)');
    expect(radEq(malformed.squared, proved.squared)).toBe(true);
  });

  it('reserves unrelated coincident authored O/M/H names without reusing their identities', () => {
    let scene = templateScene('pyramid', { n: '4', a: '6', h: '4' });
    const baseline = prove(assembleSolveInput({ scene, slots: { point: ['C'], plane: ['S', 'A', 'B'] } }));
    const constructed = baseline.checkedProof.applications.flatMap((app) => app.introduces);
    for (const name of ['O', 'M', 'H']) {
      const id = constructed.find((id) => baseline.snapshot.points[id].preferredName === name)!;
      const position = baseline.checkedProof.points[id];
      scene = addPoint(scene, {
        name,
        role: 'aux',
        def: { kind: 'coords', x: radToPlain(position.x), y: radToPlain(position.y), z: radToPlain(position.z) },
      }).scene;
    }
    const proved = prove(assembleSolveInput({ scene, slots: { point: ['C'], plane: ['S', 'A', 'B'] } }));
    const labels = proved.solution.steps.flatMap((step) => (step.defines ? [step.defines] : []));
    expect(labels).toHaveLength(3);
    expect(labels.every((label) => !['O', 'M', 'H'].includes(label))).toBe(true);
    for (const id of constructed) {
      const label = displayName(proved.rendered.names[id]);
      expect(proved.solution.steps.some((step) => step.cues.some((cue) => cue.kind === 'point' && cue.label === label))).toBe(true);
    }
    expect(radEq(proved.squared, baseline.squared)).toBe(true);
    verifyStructure(proved);
  });

  it.each(['midpoint', 'on-line', 'ratio'] as const)('reuses an authored centre by its %s definition, never by coordinates', (kind) => {
    let scene = templateScene('pyramid', { n: '4', a: '6', h: '4' });
    const def =
      kind === 'midpoint'
        ? ({ kind, a: 'C', b: 'A' } as const)
        : kind === 'ratio'
          ? ({ kind, a: 'C', b: 'A', m: '1', n: '1' } as const)
          : ({ kind, a: 'C', b: 'A', t: '1/2' } as const);
    scene = addPoint(scene, { name: 'Q', role: 'aux', def }).scene;
    const proved = prove(assembleSolveInput({ scene, slots: { point: ['Q'], plane: ['S', 'A', 'B'] } }));
    expect(proved.solution.steps.some((step) => step.defines === 'Q')).toBe(false);
    expect(proved.rendered.names.Q).toBe('Q');
    expect(radEq(proved.squared, parseExact('144/25'))).toBe(true);
  });

  it('keeps proof IDs and exact values across RU/EN, plain numbers, common scale and ordinary units', () => {
    const scales: MeasureScale[] = [PLAIN_SCALE, SYMBOL_SCALE, ...(['mm', 'cm', 'dm', 'm'] as const).map(unitScale)];
    const baseline = prove(custom());
    for (const locale of localesFor(localeTurn++))
      for (const scale of scales) {
        setAppLocale(locale);
        const proved = prove({ ...custom(), scale });
        expect(proved.rendered.steps.map((step) => step.id)).toEqual(baseline.rendered.steps.map((step) => step.id));
        expect(radEq(proved.squared, baseline.squared)).toBe(true);
        expect(proved.visibleSteps).toBe(proved.proofBlocks + (scale.kind === 'symbol' ? 2 : 0));
        if (locale === 'en') {
          expect(proved.solution.question).toContain('Distance');
          expect(proved.solution.steps.every((step) => !/[А-Яа-яЁё]/.test(`${step.title} ${step.note}`))).toBe(true);
        }
        verifyStructure(proved);
      }
  }, 120_000);

  it.each(['apothem', 'lateral-edge'] as const)('replays the geometric pilot from its admitted original %s premise', (heightMode) => {
    const scene = templateScene('pyramid', { n: '4', a: '6', h: '999', heightMode, apothem: '5', lateralEdge: 'sqrt(34)' });
    const input = assembleSolveInput({ scene, slots: { point: ['C'], plane: ['S', 'A', 'B'] } });
    const proved = prove(input);
    expect(proved.argumentPlan).toBe('geometry');
    expect(proved.planDiagnostics.map((plan) => plan.argumentPlan)).toEqual(['geometry']);
    expect(proved.squared).toEqual(parseExact('576/25'));
    expect(radEq(proved.squared, coordinateSquared(input))).toBe(true);
    const figure = proved.snapshot.figure;
    if (figure?.kind !== 'regular-pyramid') throw new Error('Missing native pyramid source');
    expect(figure.side).toEqual(parseExact('6'));
    expect(figure.mode).toBe(heightMode === 'apothem' ? 'side-apothem' : 'side-lateral-edge');
    expect('height' in figure).toBe(false);
    if (figure.mode === 'side-apothem') expect(figure.apothem).toEqual(parseExact('5'));
    if (figure.mode === 'side-lateral-edge') expect(figure.lateralEdge).toEqual(parseExact('sqrt(34)'));
    expect(proved.checkedProof.applications.some((app) => app.rule === 'pyramid.stated-height')).toBe(false);
    expect(proved.checkedProof.applications.some((app) => app.rule === 'metric.pythagoras-leg')).toBe(true);
    expect(proved.checkedProof.applications.every((app) => !/^(area|volume)\./.test(app.rule) && app.rule !== 'distance.from-volume')).toBe(
      true,
    );
    if (heightMode === 'apothem') expect(proved.checkedProof.applications.some((app) => app.rule === 'pyramid.stated-apothem')).toBe(true);
    else
      expect(
        Object.values(proved.snapshot.sources).filter(
          (source) => source.origin.kind === 'template' && source.origin.clause === 'stated-lateral-edge',
        ),
      ).toHaveLength(4);

    const fresh = preparePointPlane(assembleSolveInput({ scene: structuredClone(scene), slots: { point: ['C'], plane: ['S', 'A', 'B'] } }));
    if (fresh.status !== 'ready') throw new Error(fresh.status);
    const geometry = fresh.plans.find((plan) => plan.argumentPlan === 'geometry');
    if (!geometry) throw new Error('Missing fresh geometric source plan');
    expect(geometry.snapshot).not.toBe(proved.snapshot);
    expect(geometry.snapshot.id).toBe(proved.snapshot.id);
    expect(geometry.snapshot.figure).toEqual(figure);
    const checked = replay(geometry.snapshot, proved.proof, proved.applications, POINT_PLANE_RULES, undefined, FIGURE_AUTHORITY, {
      context: fresh.context,
      goalPolicy: pointPlaneMethodPolicy(
        geometry.snapshot,
        { point: geometry.roles.target, plane: geometry.roles.targetPlane },
        'geometry',
      ),
    });
    expect(checked.ok, checked.ok ? '' : checked.error).toBe(true);
  });

  it('rejects coordinate-only centres, unsupported modes and non-lateral faces without fallback', () => {
    const input = custom();
    let scene = addPoint(input.scene!, { name: 'O', role: 'aux', def: { kind: 'coords', x: '0', y: '0', z: '0' } }).scene;
    expect(solvePointPlanePilot(assembleSolveInput({ scene, slots: { point: ['O'], plane: ['S', 'A', 'B'] } })).status).toBe(
      'outside-pilot',
    );
    for (const params of [
      { baseMeasure: 'inradius', baseInradius: '3' },
      { heightMode: 'edge-inclination', edgeInclination: '45' },
      { heightMode: 'face-inclination', faceInclination: '45' },
    ] as Record<string, string>[]) {
      scene = templateScene('pyramid', { n: '4', a: '6', h: '4', ...params });
      expect(solvePointPlanePilot(assembleSolveInput({ scene, slots: { point: ['C'], plane: ['S', 'A', 'B'] } })).status).toBe(
        'outside-pilot',
      );
    }
    expect(solvePointPlanePilot({ ...input, method: 'volume' })).toEqual({ status: 'outside-pilot', reason: 'method' });
    expect(
      solvePointPlanePilot({ ...input, slots: { ...input.slots, plane: [input.allPoints![0], input.allPoints![0], input.allPoints![1]] } })
        .status,
    ).toBe('invalid-input');
    expect(solvePointPlanePilot(assembleSolveInput({ scene: input.scene!, slots: { point: ['S'], plane: ['A', 'B', 'C'] } })).status).toBe(
      'outside-pilot',
    );
  });

  it('rejects changed source vertices and corrupted slot positions instead of certifying cached geometry', () => {
    const input = custom();
    const scene = structuredClone(input.scene!);
    const vertex = scene.points.find((point) => point.id === 'A')!;
    expect(vertex.def.kind).toBe('coords');
    if (vertex.def.kind === 'coords') vertex.def.x = '123';
    expect(solvePointPlanePilot({ ...input, scene }).status).toBe('outside-pilot');
    const wrong = { ...input.slots.point[0], position: input.slots.plane[0].position };
    expect(solvePointPlanePilot({ ...input, slots: { ...input.slots, point: [wrong] } })).toEqual({
      status: 'invalid-input',
      reason: 'point-mismatch',
    });
  });

  it('reports a bounded unsuccessful search as budget exhaustion, not geometric impossibility', () => {
    const outcome = solvePointPlanePilot(custom(), { limits: { proposals: 0 } });
    expect(outcome).toMatchObject({ status: 'not-found', reason: 'budget' });
    if (outcome.status === 'not-found') expect(outcome.stats.caps.length).toBeGreaterThan(0);
  });
});
