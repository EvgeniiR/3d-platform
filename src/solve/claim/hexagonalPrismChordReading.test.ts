import { expect, it } from 'vitest';
import { findLibraryTask } from '../../tasks/library';
import { libraryInput } from '../../tasks/libraryCorpus.testSupport';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { templateScene } from '../../test/scenes';
import { solve } from '../solvers';
import { auditPublishedSolution } from './presentationFinalize';

it('measures one short hexagon chord and carries it to the two right triangles of the prism', () => {
  const task = findLibraryTask('school-prism6-alternate-vertices-area')!;
  const result = solve('triangle-area', { ...libraryInput(task).input, method: 'synthetic' });
  if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error('Expected a checked triangle-area argument');
  expect(result.solution.answerTex).toBe(task.expected);
  expect(auditPublishedSolution(result.solution, result.diagnostics).gaps).toEqual([]);
  const rows = result.solution.steps.flatMap(({ lines }) => lines);
  const measured = rows.findIndex((row) => row.includes('=3\\cdot 16=48') && /(?:AC|CA)=/.test(row));
  const transferred = rows.findIndex((row) => /^(?:AC|CA)=(?:A_\{1\}C_\{1\}|C_\{1\}A_\{1\})=/.test(row) && row.endsWith('=4\\sqrt{3}'));
  expect(measured, rows.join('\n')).toBeGreaterThanOrEqual(0);
  expect(transferred).toBeGreaterThan(measured);
  expect(rows.filter((row) => row.includes('=3\\cdot 16=48'))).toHaveLength(1);
  const rightToA = /(?:AA_\{1\}\\perp (?:A_\{1\}E_\{1\}|E_\{1\}A_\{1\})|EE_\{1\}\\perp (?:AE|EA))/;
  const rightToC = /(?:CC_\{1\}\\perp (?:C_\{1\}E_\{1\}|E_\{1\}C_\{1\})|EE_\{1\}\\perp (?:CE|EC))/;
  for (const right of [rightToA, rightToC])
    expect(
      rows.findIndex((row) => right.test(row)),
      rows.join('\n'),
    ).toBeGreaterThan(transferred);
  expect(Object.values(result.diagnostics.blocks).flat().sort()).toEqual(result.diagnostics.proof.applications.map(({ id }) => id).sort());
});

it('carries the matching short chords after rotating the selected vertices and renaming the prism', () => {
  const scene = templateScene('prism', { n: '6', a: '6', h: '4', origin: 'vertex' });
  const names: Record<string, string> = { B: 'G', B1: 'G1', D: 'J', D1: 'J1', F1: 'W' };
  scene.points = scene.points.map((point) => ({ ...point, name: names[point.id] ?? point.name }));
  const input = assembleSolveInput({ scene, taskKind: 'triangle-area', slots: { tri: ['F1', 'D', 'B'] } });
  const result = solve('triangle-area', { ...input, method: 'synthetic' });
  if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error('Expected a checked triangle-area argument');
  expect(result.solution.answerTex).toContain('3\\sqrt{291}');
  expect(auditPublishedSolution(result.solution, result.diagnostics).gaps).toEqual([]);
  const rows = result.solution.steps.flatMap(({ lines }) => lines);
  const measured = rows.findIndex((row) => row.includes('=3\\cdot 36=108') && /(?:GJ|JG)=/.test(row));
  const transferred = rows.findIndex(
    (row) => /^(?:GJ|JG)=(?:G_\{1\}J_\{1\}|J_\{1\}G_\{1\})=/.test(row) && row.includes('W') && row.endsWith('=6\\sqrt{3}'),
  );
  const reading = {
    rows,
    bindings: result.diagnostics.proof.applications.map(({ binding }) => binding),
  };
  expect(measured, JSON.stringify(reading, null, 2)).toBeGreaterThanOrEqual(0);
  expect(transferred, JSON.stringify(reading, null, 2)).toBeGreaterThan(measured);
  expect(rows.filter((row) => row.includes('=3\\cdot 36=108'))).toHaveLength(1);
  const rightToG = /(?:GG_\{1\}\\perp (?:G_\{1\}W|WG_\{1\})|FW\\perp (?:GF|FG))/;
  const rightToJ = /(?:JJ_\{1\}\\perp (?:J_\{1\}W|WJ_\{1\})|FW\\perp (?:JF|FJ))/;
  for (const right of [rightToG, rightToJ])
    expect(
      rows.findIndex((row) => right.test(row)),
      rows.join('\n'),
    ).toBeGreaterThan(transferred);
});
