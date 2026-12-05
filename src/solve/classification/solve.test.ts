import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { SYMBOL_SCALE, unitScale } from '../../math/dimension';
import { radIsZero } from '../../math/rad';
import { rebuildFromTemplate } from '../../model/sceneTemplate';
import { vDot, vSub } from '../../math/vec3';
import { assembleSolveInput, solveParts } from '../../tasks/taskSolveInput';
import { LIBRARY } from '../../tasks/library';
import { libraryInput } from '../../tasks/libraryCorpus.testSupport';
import { solve } from '../solvers';
import { replay } from '../claim/replay';
import { freezeSnapshot } from '../claim/identity';
import { holds } from '../claim/truth';
import { CLASSIFICATION_REGISTRY, classificationAuthority, prepareClassificationSource, solveClassification } from './solve';

const task = LIBRARY.find((t) => t.id === 'supplement1-cube-polyhedron-kind-face-centres')!;
const input = () => ({ ...libraryInput(task).input, method: 'synthetic' as const });

afterEach(() => setAppLocale('ru'));

describe('checked school classification of the cube face centres', () => {
  it('derives the boundary and twelve midline lengths before classifying through the public adapter', () => {
    const result = solveClassification(input());
    expect(result.status, result.status !== 'proved' ? result.reason : '').toBe('proved');
    if (result.status !== 'proved') return;
    expect(result.snapshot.figure?.kind).toBe('box');
    expect(result.proof.applications.at(-1)?.outputs[0]).toMatchObject({ kind: 'polyhedron-kind', value: 'regular-octahedron' });
    const boundary = result.proof.applications.flatMap((a) => a.outputs).find((c) => c.kind === 'square-bipyramid-boundary');
    expect(boundary?.kind === 'square-bipyramid-boundary' && boundary.faces).toHaveLength(8);
    expect(result.proof.applications.find((a) => a.rule === 'classification.cube-centre-edges')?.outputs).toHaveLength(12);
    expect(result.solution.steps).toHaveLength(5);
    expect(result.solution.steps.every((s) => s.cues.some((c) => c.color === 'a') && (s.note?.length ?? 0) <= 340)).toBe(true);
    const [equator, poles, faces, edges, conclusion] = result.solution.steps;
    expect(equator.note).toContain('середины сторон сечения');
    expect(equator.note).toContain('делятся пополам');
    expect(poles.note).toContain('по разные стороны');
    expect(faces.lines).toEqual(['4+4=8']);
    expect(faces.cues.filter((cue) => cue.kind === 'polygon')).toHaveLength(8);
    expect(edges.note).toContain('По теореме Пифагора');
    expect(edges.lines).toHaveLength(3);
    expect(edges.lines.at(-1)).toBe('O_{1}O_{3}=3\\sqrt{2}');
    const metricDrawing = edges.cues.find((cue) => cue.kind === 'angle');
    if (metricDrawing?.kind !== 'angle') throw Error('Missing representative right triangle');
    expect(radIsZero(vDot(vSub(metricDrawing.toward1, metricDrawing.at), vSub(metricDrawing.toward2, metricDrawing.at)))).toBe(true);
    expect(edges.cues.filter((cue) => cue.kind === 'segment' && cue.labelKind === 'measurement')).toHaveLength(2);
    expect(conclusion.note).toContain('четыре грани');
    expect(conclusion.cues.filter((cue) => cue.kind === 'polygon')).toHaveLength(8);
    expect(conclusion.cues.some((cue) => cue.kind === 'segment' && cue.labelKind === 'measurement')).toBe(false);
    const publicResult = solve('polyhedron-kind', input());
    expect(publicResult.ok, publicResult.ok ? '' : publicResult.error).toBe(true);
    if (publicResult.ok) expect(publicResult.diagnostics?.kind).toBe('semantic-proof');
    expect(
      replay(
        result.snapshot,
        result.candidate,
        result.store,
        CLASSIFICATION_REGISTRY,
        { auxiliaries: 1 },
        classificationAuthority(result.target),
        { context: result.proof.context },
      ).ok,
    ).toBe(true);
  });
  it('replays parameter, display-name, definition-order and unit variants from their original source', () => {
    const original = input();
    for (const a of ['1/3', '1', '2', 'sqrt(2)', '17']) {
      const changed = rebuildFromTemplate(original.scene!, 'cube', { a }, { keepWork: true });
      if (!changed.ok) throw Error(changed.error);
      // The rebuilt scene keeps the objects of the library's shared input: this test changes its own copy.
      const scene = structuredClone(changed.rebuilt.scene);
      scene.points.forEach((p, i) => {
        p.name = `X${i + 1}`;
        if (p.def.kind === 'face-center') p.def.refs.reverse();
      });
      scene.points.reverse();
      scene.polyhedra[0].refs.reverse();
      const slots = { body: [scene.polyhedra[0].id] };
      const assembled = assembleSolveInput({ scene, taskKind: 'polyhedron-kind', slots }, { parts: solveParts(scene) });
      for (const scale of [SYMBOL_SCALE, unitScale('cm')]) {
        const result = solve('polyhedron-kind', { ...assembled, method: 'synthetic', scale });
        expect(result.ok, result.ok ? '' : result.error).toBe(true);
        if (result.ok) {
          expect(result.diagnostics?.kind).toBe('semantic-proof');
          expect(result.solution.answerText).toContain('X');
        }
      }
    }
    setAppLocale('en');
    const english = solve('polyhedron-kind', input());
    expect(english.ok).toBe(true);
    if (english.ok) {
      expect(english.solution.answerText).toContain('regular octahedron');
      expect(english.solution.steps.every((s) => !/[А-Яа-я]/.test(s.title + s.note))).toBe(true);
    }
  });
  it('refuses missing or duplicated selected vertices, wrong centre definitions and an unequal box', () => {
    const original = input();
    for (const defect of ['missing', 'duplicate', 'wrong-face'] as const) {
      const scene = structuredClone(original.scene!);
      if (defect === 'missing') scene.polyhedra[0].refs.pop();
      if (defect === 'duplicate') scene.polyhedra[0].refs[0] = scene.polyhedra[0].refs[1];
      if (defect === 'wrong-face') {
        const point = scene.points.find((p) => p.def.kind === 'face-center')!;
        if (point.def.kind === 'face-center') point.def.refs = ['A', 'B', 'C', 'A1'];
      }
      expect(prepareClassificationSource({ ...original, scene }).status).toBe('outside-framework');
    }
    const box = LIBRARY.find((t) => t.id === 'supplement1-box-polyhedron-kind-face-centres')!;
    expect(solveClassification({ ...libraryInput(box).input, method: 'synthetic' }).status).toBe('outside-framework');
  });
  it('rejects tampered boundary, source coordinates, metric premises and a fabricated native label', () => {
    const result = solveClassification(input());
    expect(result.status).toBe('proved');
    if (result.status !== 'proved') return;
    const boundary = result.proof.applications.flatMap((a) => a.outputs).find((c) => c.kind === 'square-bipyramid-boundary')!;
    if (boundary.kind !== 'square-bipyramid-boundary') throw Error('Missing boundary');
    expect(holds(result.snapshot, { ...boundary, faces: boundary.faces.slice(1) })).toBe(false);
    expect(holds(result.snapshot, { ...boundary, faces: boundary.faces.map(() => boundary.faces[0]) })).toBe(false);
    const scene = structuredClone(result.snapshot.admission!.scene);
    const authored = scene.points.find((p) => p.id === boundary.equator[0])!;
    if (authored.def.kind !== 'face-center') throw Error('Missing source centre');
    authored.def.refs = [...authored.def.refs.slice(1), boundary.poles[0]];
    const changed = freezeSnapshot({ ...result.snapshot, admission: { ...result.snapshot.admission!, scene } });
    expect(classificationAuthority(result.target).validate(changed)).toBe(false);
    const rootRule = CLASSIFICATION_REGISTRY.find((r) => r.id === 'classification.regular-octahedron')!;
    const root = result.proof.applications.at(-1)!;
    expect(rootRule.check(result.snapshot, root.binding, [boundary])).toBeNull();
    const metric = result.proof.applications.find((a) => a.rule === 'classification.cube-centre-edges')!;
    const store = { ...result.store, [metric.id]: { ...metric, outputs: metric.outputs.slice(1) } };
    expect(
      replay(
        result.snapshot,
        result.candidate,
        store,
        CLASSIFICATION_REGISTRY,
        { auxiliaries: 1 },
        classificationAuthority(result.target),
        { context: result.proof.context },
      ).ok,
    ).toBe(false);
    const snapshot = freezeSnapshot({
      ...result.snapshot,
      figure: {
        kind: 'regular-octahedron',
        equator: boundary.equator,
        poles: boundary.poles,
        edge: result.snapshot.figure?.kind === 'box' ? result.snapshot.figure.edges[0] : undefined,
        mode: 'edge',
      } as never,
    });
    expect(classificationAuthority(result.target).validate(snapshot)).toBe(false);
  });
});
