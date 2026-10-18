import { setAppLocale } from '../../i18n/locale';
import { resolveScene } from '../../model/resolveScene';
import { describe, expect, it } from 'vitest';
import { radFromRat } from '../../math/rad';
import { rat } from '../../math/rational';
import { coordinateFixture, coordinateFixtureInput } from './coordinateFixtures.testSupport';
import { checkCoordinatePointAliases } from './pointAliases';
import { solveCoordinateSection, renderCoordinateSection } from './sections';
import type { CoordinateSectionNaming } from './sectionNames';
import { serializeCoordinateProofDiagnostics, inspectCoordinateProofDiagnostics } from '../bench/coordinateProofDiagnostics';

function example() {
  setAppLocale('ru');
  const input = coordinateFixtureInput(coordinateFixture('c2-box-horizontal-2'));
  const outcome = solveCoordinateSection(input, undefined, true);
  if (outcome.status !== 'proved') throw Error(outcome.status === 'render-error' ? outcome.error : outcome.status);
  return { input, ...outcome };
}
describe('checked coordinate authored point aliases', () => {
  it('retains the original definition, owner and full charged edge introduction while reusing only the authored label', () => {
    const out = example();
    const aliases = out.diagnostics.pointAliases!;
    expect(aliases.map((alias) => alias.name).sort()).toEqual(['N', 'P']);
    expect(checkCoordinatePointAliases(out.proof, aliases)).toEqual(aliases);
    for (const alias of aliases) {
      const app = out.proof.applications.find((app) => app.id === alias.owner)!;
      expect(app.binding.kind).toBe('edge.meet');
      expect(app.introduces).toEqual([alias.point]);
      expect(alias.source).toBe(out.proof.source.fingerprint);
      expect(out.solution.steps.flatMap((step) => step.definedPoints ?? (step.defines ? [step.defines] : []))).not.toContain(alias.name);
      expect(out.solution.steps.some((step) => step.note?.includes(alias.name) && step.note.includes('определениями заданных точек'))).toBe(
        true,
      );
    }
    const evidence = serializeCoordinateProofDiagnostics(out.diagnostics, out.solution.steps, 'coordinate', out.solution);
    expect(evidence.layoutVersion).toBe(4);
    expect(evidence.structuralIssues).toEqual([]);
    for (const change of ['owner', 'source', 'share', 'position', 'edge', 'target'] as const) {
      const forged = structuredClone(evidence);
      const alias = forged.pointAliases![0];
      if (change === 'owner') alias.owner = forged.root.app;
      if (change === 'source') alias.source += '-forged';
      if (change === 'share') alias.shareKey += '-forged';
      if (change === 'position') alias.positionKeys[0] += '-forged';
      if (change === 'edge') alias.edge.reverse();
      if (change === 'target') alias.target = alias.point;
      expect(
        inspectCoordinateProofDiagnostics(forged, out.solution.steps, 'coordinate').structuralIssues.some(
          (issue) => issue.code === 'invalid-point-alias',
        ),
        change,
      ).toBe(true);
    }
  });
  it.each(['owner', 'source', 'edge', 'share', 'position', 'definition', 'name', 'duplicate'] as const)(
    'rejects a forged %s before rendering',
    (variant) => {
      const out = example();
      const aliases = out.diagnostics.pointAliases!.map((alias) => ({ ...structuredClone(alias) }));
      const alias = aliases[0];
      if (variant === 'owner') alias.owner = out.proof.candidate.root.app;
      if (variant === 'source') alias.source += '-forged';
      if (variant === 'edge') alias.edge = [alias.edge[1], alias.edge[0]];
      if (variant === 'share') alias.share = radFromRat(rat(1n, 3n));
      if (variant === 'position') alias.position = out.proof.source.points.A.position;
      if (variant === 'definition') alias.definition = 'ratio';
      if (variant === 'name') alias.name = 'Forged authored name';
      if (variant === 'duplicate') aliases.push(aliases[0]);
      const naming: CoordinateSectionNaming = { names: Object.fromEntries(aliases.map((a) => [a.point, a.name])), aliases };
      expect(() => renderCoordinateSection(out.proof, undefined, out.presentation, naming)).toThrow();
    },
  );
  it.each(['another-edge', 'another-share', 'coordinates-only', 'duplicate-name'] as const)(
    'refuses the authored %s even when a forged receipt claims coincidence',
    (variant) => {
      const out = example(),
        proof = structuredClone(out.proof),
        aliases = out.diagnostics.pointAliases!;
      const record = proof.source.originalScene.points.find((point) => point.id === aliases[0].target)!;
      if (variant === 'another-edge') record.def = { kind: 'midpoint', a: 'A', b: 'A1' };
      if (variant === 'another-share') record.def = { kind: 'on-line', a: aliases[0].edge[0], b: aliases[0].edge[1], t: '1/3' };
      if (variant === 'coordinates-only') record.def = { kind: 'coords', x: '6', y: '0', z: '5' };
      if (variant === 'duplicate-name') proof.source.originalScene.points.find((point) => point.id === 'A')!.name = record.name;
      expect(() => checkCoordinatePointAliases(proof, aliases)).toThrow();
    },
  );
  it('keeps long teacher names verbatim with a complete bounded identification reason', () => {
    const original = coordinateFixture('c2-box-horizontal-2');
    const fixture = {
      ...original,
      extras: original.extras.map((point) => ({
        ...point,
        name: point.name === 'M' ? 'M' : `${point.name} teacher corner with a deliberately long original name`,
      })),
    };
    const out = solveCoordinateSection(coordinateFixtureInput(fixture), undefined, true);
    if (out.status !== 'proved') throw Error(out.status === 'render-error' ? out.error : out.status);
    for (const alias of out.diagnostics.pointAliases!) {
      expect(out.solution.steps.some((step) => step.cues.some((cue) => cue.kind === 'point' && cue.label === alias.name))).toBe(true);
      expect(out.solution.steps.flatMap((step) => step.definedPoints ?? (step.defines ? [step.defines] : []))).not.toContain(alias.name);
    }
    expect(out.solution.steps.every((step) => step.note!.length <= 340)).toBe(true);
  });
  it('rebuilds an authored position after a cached Scene endpoint changes without changing the edge or share', () => {
    const out = example(),
      proof = structuredClone(out.proof),
      aliases = out.diagnostics.pointAliases!;
    const scene = proof.source.originalScene;
    resolveScene(scene);
    const endpoint = scene.points.find((point) => point.id === aliases[0].edge[0])!;
    if (endpoint.def.kind !== 'coords') throw Error('Expected a native endpoint');
    endpoint.def.x = '100';
    expect(() => checkCoordinatePointAliases(proof, aliases)).toThrow('stale authored position');
  });
  it.each([
    [1n, 5n],
    [1n, 3n],
    [1n, 2n],
    [2n, 3n],
    [4n, 5n],
  ])('normalizes reversed endpoint ratio %s/%s by its directed share', (n, d) => {
    const original = coordinateFixture('c2-box-horizontal-2');
    const fixture = {
      ...original,
      extras: original.extras.map((point) => ({
        ...point,
        def:
          point.name === 'N'
            ? { kind: 'on-line' as const, a: 'B1', b: 'B', t: `${d - n}/${d}` }
            : { kind: 'on-line' as const, a: point.def.a, b: point.def.b, t: `${n}/${d}` },
      })),
    };
    const out = solveCoordinateSection(coordinateFixtureInput(fixture), undefined, true);
    if (out.status !== 'proved') throw Error(out.status === 'render-error' ? out.error : out.status);
    expect(out.diagnostics.pointAliases!.map((alias) => alias.share)).toEqual([radFromRat(rat(n, d)), radFromRat(rat(n, d))]);
  });
});
