import { preparePosition } from './prepare';
import { positionGoalPolicy } from './solve';
import { candidate } from '../claim/core.testSupport';
import { replay } from '../claim/replay';
import { freezeSnapshot } from '../claim/identity';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { solvePosition } from './solve';
import { POSITION_ADAPTER_RULES } from './registry';
import { expect, it } from 'vitest';
import { appLocale, setAppLocale } from '../../i18n/locale';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { libraryInput } from '../../tasks/libraryCorpus.testSupport';
import { findLibraryTask } from '../../tasks/library';
import { solve } from '../solvers';
import type { PositionKind } from './types';

it('activates complete public qualitative proofs with retained semantic diagnostics', () => {
  const scene = templateScene('box', { a: '2', b: '3', c: '5' });
  const cases: readonly [PositionKind, Record<string, string[]>][] = [
    ['prove-lines-parallel', { l1: ['A', 'B'], l2: ['D', 'C'] }],
    ['lines-position', { l1: ['A', 'B'], l2: ['D', 'C'] }],
    ['prove-lines-skew', { l1: ['A', 'B'], l2: ['C', 'C1'] }],
    ['prove-line-plane-parallel', { line: ['A1', 'B1'], plane: ['A', 'B', 'C'] }],
    ['prove-planes-parallel', { plane1: ['A', 'B', 'C'], plane2: ['A1', 'B1', 'C1'] }],
  ];
  for (const [kind, fields] of cases) {
    const input = assembleSolveInput({ scene, slots: fields });
    const result = solve(kind, { ...input, method: 'synthetic', chapter: 'parallelism' });
    expect(result.ok, result.ok ? '' : kind + ':' + JSON.stringify(result)).toBe(true);
    if (!result.ok) continue;
    expect(result.diagnostics?.kind).toBe('semantic-proof');
    expect(result.search?.family).toBe('positions');
    expect(result.solution.steps.every((s) => !!s.note && s.cues.length > 0)).toBe(true);
  }
});
it('retains all three public bimedian identities', () => {
  const task = findLibraryTask('supplement1-tetrahedron-proof-bimedians')!;
  const result = solve(task.kind, { ...libraryInput(task).input, method: 'synthetic' });
  expect(result.ok, result.ok ? '' : result.error).toBe(true);
  if (!result.ok) return;
  const closing = result.solution.steps.at(-1)!;
  expect(closing.note).toContain('параллелограмма KMLN пересекаются только в T');
  expect(closing.note).toContain('Отрезок PQ тоже проходит через T');
  expect(closing.cues.flatMap((cue) => (cue.kind === 'segment' ? [cue.label] : []))).toEqual(expect.arrayContaining(['KL', 'MN', 'PQ']));
  expect(closing.cues).toContainEqual(expect.objectContaining({ kind: 'point', label: 'T' }));
});

it('uses source topology for unequal tetrahedron bimedians and general prism parallelism', () => {
  const scenes = [
    templateScene('general-tetrahedron', { baseMode: 'six-edges', a: '3', b: '4', c: '5', d: '2', e: 'sqrt(13)', f: '2sqrt(5)' }),
    templateScene('general-tetrahedron', { baseMode: 'six-edges', a: '2', b: '2', c: '2', d: '2', e: '2', f: '2' }),
  ];
  for (const scene of scenes) {
    const pairs = [
      ['A', 'B'],
      ['C', 'D'],
      ['A', 'C'],
      ['B', 'D'],
      ['A', 'D'],
      ['B', 'C'],
    ];
    pairs.forEach(([a, b], i) =>
      scene.points.push({ id: `M${i}`, name: `Teacher${i}`, role: 'aux', def: { kind: 'on-line', a, b, t: '1/2' } }),
    );
    const input = {
      ...assembleSolveInput({ scene, slots: { s1: ['M0', 'M1'], s2: ['M2', 'M3'], s3: ['M4', 'M5'] } }),
      method: 'synthetic' as const,
      chapter: 'parallelism' as const,
    };
    const result = solve('prove-segments-concurrent', input);
    expect(result.ok, result.ok ? '' : JSON.stringify(result)).toBe(true);
    if (result.ok && result.diagnostics?.kind === 'semantic-proof')
      expect(result.diagnostics.proof.applications.some((a) => a.rule === 'recognition.regular-tetrahedron')).toBe(false);
  }
  for (const dimensions of [
    { a: '5', b: '7', c: '8', h: '3', angle: '60', baseMode: 'sas' },
    { a: '2/3', b: '7/3', c: '8/3', h: '5/2', angle: '90', baseMode: 'sas' },
  ]) {
    const scene = templateScene('general-prism', { ...dimensions, foot: 'A', verticalMode: 'height' });
    const result = solve('prove-planes-parallel', {
      ...assembleSolveInput({ scene, slots: { plane1: ['A', 'B', 'C'], plane2: ['A1', 'B1', 'C1'] } }),
      method: 'synthetic',
      chapter: 'parallelism',
    });
    if (!result.ok) {
      const d = solvePosition(
        'prove-planes-parallel',
        {
          ...assembleSolveInput({ scene, slots: { plane1: ['A', 'B', 'C'], plane2: ['A1', 'B1', 'C1'] } }),
          method: 'synthetic',
          chapter: 'parallelism',
        },
        { rules: POSITION_ADAPTER_RULES },
      );
      throw Error(d.status + ('error' in d ? d.error : 'reason' in d ? d.reason : ''));
    }
    expect(result.ok).toBe(true);
  }
});

it('preserves strict distinctions, native labels and source-bound replay under independent dimensions', () => {
  for (const dimensions of [
    { a: '2/3', b: '7/3', c: '5/2' },
    { a: '5', b: '2', c: '9' },
  ]) {
    const scene = templateScene('box', dimensions),
      ids: Record<string, string> = {};
    scene.points.forEach((p, i) => {
      ids[p.id] = `native-${i}`;
      p.id = ids[p.id];
      p.name = `Q${i + 1}`;
    });
    scene.points.reverse();
    const slots = { l1: [ids.B, ids.A], l2: [ids.C1, ids.C] },
      input = { ...assembleSolveInput({ scene, slots }), method: 'synthetic' as const, chapter: 'parallelism' as const };
    const p = preparePosition('prove-lines-skew', input);
    expect(p.status).toBe('ready');
    if (p.status !== 'ready') throw Error(p.reason);
    const result = solve('prove-lines-skew', input);
    expect(result.ok, result.ok ? '' : result.error).toBe(true);
    if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error('no certificate');
    const certificate = solvePosition('prove-lines-skew', input, { rules: POSITION_ADAPTER_RULES });
    if (certificate.status !== 'proved') throw new Error(certificate.status);
    const proof = result.diagnostics.proof,
      selected = { snapshot: certificate.snapshot };
    expect(proof.snapshot).toBe(selected.snapshot.id);
    const graph = candidate(proof.applications),
      options = { context: p.context, goalPolicy: positionGoalPolicy(selected.snapshot, p.question) };
    expect(replay(selected.snapshot, graph.candidate, graph.store, POSITION_ADAPTER_RULES, undefined, FIGURE_AUTHORITY, options).ok).toBe(
      true,
    );
    expect(proof.applications.find((a) => a.id === proof.root.app)!.outputs[proof.root.output]).toMatchObject({
      kind: 'line-position',
      value: 'skew',
    });
    const stale = freezeSnapshot({
      ...selected.snapshot,
      admission: {
        ...selected.snapshot.admission!,
        scene: { ...scene, template: { ...scene.template!, params: { ...scene.template!.params, a: '13' } } },
      },
    });
    expect(replay(stale, graph.candidate, graph.store, POSITION_ADAPTER_RULES, undefined, FIGURE_AUTHORITY, options).ok).toBe(false);
    const missing = { ...graph.store };
    delete missing[proof.root.app];
    expect(replay(selected.snapshot, graph.candidate, missing, POSITION_ADAPTER_RULES, undefined, FIGURE_AUTHORITY, options).ok).toBe(
      false,
    );
  }
  const scene = templateScene('box', { a: '2', b: '3', c: '5' });
  for (const [kind, slots] of [
    ['prove-lines-parallel', { l1: ['A', 'B'], l2: ['A', 'D'] }],
    ['prove-lines-parallel', { l1: ['A', 'B'], l2: ['B', 'A'] }],
    ['prove-lines-skew', { l1: ['A', 'B'], l2: ['A', 'A1'] }],
    ['prove-line-plane-parallel', { line: ['A', 'B'], plane: ['A', 'B', 'C'] }],
    ['prove-planes-parallel', { plane1: ['A', 'B', 'C'], plane2: ['C', 'B', 'A'] }],
    ['prove-segments-concurrent', { s1: ['A', 'B'], s2: ['B', 'C'], s3: ['C', 'A'] }],
  ] as const)
    expect(
      solve(kind, {
        ...assembleSolveInput({ scene, slots: Object.fromEntries(Object.entries(slots).map(([k, v]) => [k, [...v]])) }),
        method: 'synthetic',
      }).ok,
    ).toBe(false);
  const original = { ...assembleSolveInput({ scene, slots: { l1: ['A', 'B'], l2: ['D', 'C'] } }), method: 'synthetic' as const };
  const poisoned = {
    ...original,
    slots: { ...original.slots, l1: original.slots.l1.map((p, i) => (i ? { ...p, position: original.slots.l2[0].position } : p)) },
  };
  expect(preparePosition('prove-lines-parallel', poisoned)).toMatchObject({ status: 'invalid-input', reason: 'point-mismatch' });
});

it.each(['ru', 'en'] as const)('names the two pairs of intersecting lines and the separating witness in %s', (locale) => {
  const initial = appLocale();
  try {
    setAppLocale(locale);
    const task = findLibraryTask('supplement1-cube-proof-planes-ab1d1-c1bd')!;
    const result = solve(task.kind, { ...libraryInput(task).input, method: 'synthetic' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const first = result.solution.steps[0].note!;
    expect(first).toContain(locale === 'ru' ? 'диагонали противоположных граней' : 'diagonals of opposite faces');
    const conclusion = result.solution.steps.at(-1)!.note!;
    for (const carrier of ['AB₁', 'AD₁', 'BC₁', 'C₁D']) expect(conclusion).toContain(carrier);
    expect(conclusion).toContain(locale === 'ru' ? 'пересекаются' : 'intersect');
    expect(conclusion).toContain(locale === 'ru' ? 'вне второй' : 'outside the second');
  } finally {
    setAppLocale(initial);
  }
});

it('explains the common share on the two rays when a parallel line is proved from stated divisions', () => {
  const scene = templateScene('cube', { a: '7/3' });
  scene.points.push(
    { id: 'U', name: 'U', role: 'aux', def: { kind: 'ratio', a: 'C1', b: 'A', m: '3', n: '1' } },
    { id: 'W', name: 'W', role: 'aux', def: { kind: 'ratio', a: 'A', b: 'D1', m: '1', n: '3' } },
  );
  const result = solve('prove-lines-parallel', {
    ...assembleSolveInput({ scene, slots: { l1: ['U', 'W'], l2: ['A', 'B'] } }),
    method: 'synthetic',
  });
  expect(result.ok).toBe(true);
  if (result.ok) {
    const notes = result.solution.steps.map((s) => s.note).join(' ');
    expect(result.solution.steps).toHaveLength(1);
    expect(notes).toContain('противоположные стороны');
    expect(notes).toMatch(/AU\/AC₁ = AW\/AD₁ = 1\/4|AW\/AD₁ = AU\/AC₁ = 1\/4/);
  }
});

it.each(['ru', 'en'] as const)('uses an authored plane-defining point without an auxiliary noncollinearity proof in %s', (locale) => {
  const initial = appLocale();
  try {
    setAppLocale(locale);
    const scene = templateScene('box', { a: '2', b: '3', c: '5' });
    scene.points.push({ id: 'K', name: 'K', role: 'aux', def: { kind: 'ratio', a: 'A', b: 'B1', m: '1', n: '2' } });
    const result = solve('prove-planes-parallel', {
      ...assembleSolveInput({ scene, slots: { plane1: ['A', 'K', 'D1'], plane2: ['C1', 'B', 'D'] } }),
      method: 'synthetic',
      chapter: 'parallelism',
    });
    expect(result.ok).toBe(true);
    if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error('Missing replayed certificate');
    expect(result.solution.steps).toHaveLength(2);
    const [carriers, criterion] = result.solution.steps;
    expect(carriers.note).toContain(locale === 'ru' ? 'лежат на одной прямой AB₁' : 'lie on the same line AB₁');
    expect(carriers.lines).toContain('AK\\parallel C_{1}D');
    expect(criterion.lines).toContain('A\\notin (C_{1}BD)');
    expect(criterion.note).toContain(locale === 'ru' ? 'вне второй' : 'outside the second');
    expect(criterion.cues.some((cue) => cue.kind === 'segment' && (cue.label === 'BD' || cue.label === 'DB'))).toBe(true);
    expect(criterion.cues.some((cue) => cue.kind === 'plane' && cue.label === 'ABD')).toBe(true);
    expect(result.diagnostics.proof.applications.filter((app) => app.rule === 'position.outside-spanned')).toHaveLength(1);
  } finally {
    setAppLocale(initial);
  }
});
