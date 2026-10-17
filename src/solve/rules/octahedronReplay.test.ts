import { expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { parseExact as q } from '../../math/parse';
import { radDiv, radMul } from '../../math/rad';
import { application, candidate, ref } from '../claim/core.testSupport';
import { auxiliaryId, factKey } from '../claim/identity';
import { PILOT_PROOF_CONTEXT } from '../claim/policy';
import { replay } from '../claim/replay';
import type { Application, Claim, EvidenceRef, RuleBinding, RuleSpec } from '../claim/types';
import { createFigureSnapshot, FIGURE_AUTHORITY } from './figureSources';
import { definitionOctahedron } from './definitionOctahedron';
import { sourceAdmit } from './pilotSources';
import { constructionMidpoint } from './pilotSquarePyramid';
import { regularCentre, regularRadius } from './regularMetric';
import { metricPythagoras } from './pilotMetric';
import { metricIsoscelesAltitude, metricPythagorasConverse } from './elementaryMetric';
import { incidenceAffine, incidenceDefinition, incidenceLineInPlane, line, orthogonal, perpendicularTwoDirections } from './pilotIncidence';

it('derives both octahedral pole heights and normals through one owned midpoint and paid elementary theorems', () => {
  for (const edge of ['1/3', '2', 'sqrt(3)'])
    for (const pole of ['S', 'S1']) {
      const definition = { kind: 'midpoint' as const, a: 'A', b: 'C' },
        centre = auxiliaryId(definition);
      const snapshot = createFigureSnapshot(
        templateScene('octahedron', { a: edge }),
        [],
        { equator: { triple: ['A', 'B', 'C'] } },
        { [centre]: { origin: 'auxiliary', definition } },
      )!;
      const apps: Application[] = [],
        evidence = new Map<string, EvidenceRef>();
      const add = (rule: RuleSpec, binding: RuleBinding, premises: readonly Claim[] = []): readonly Claim[] => {
        const result = rule.check(snapshot, binding, premises);
        expect(result, binding.kind).not.toBeNull();
        for (let i = 0; i < premises.length; i++)
          expect(
            rule.check(
              snapshot,
              binding,
              premises.filter((_claim, at) => at !== i),
            ),
            `${binding.kind}: missing ${i}`,
          ).toBeNull();
        const references = premises.map((claim) => {
          const found = evidence.get(factKey(claim));
          if (!found) throw new Error(`Missing ancestry for ${factKey(claim)}`);
          return found;
        });
        const app = application(snapshot, binding, references, result!.outputs, result!.introduces);
        apps.push(app);
        result!.outputs.forEach((claim, at) => evidence.set(factKey(claim), ref(app, at)));
        return result!.outputs;
      };
      const nativeLength = (a: string, b: string) => {
        const source = Object.entries(snapshot.sources).find(
          ([, entry]) => entry.claim.kind === 'length-sq' && factKey(entry.claim) === factKey({ ...entry.claim, segment: line(a, b) }),
        )![0];
        return add(sourceAdmit, { kind: 'source.admit', source })[0];
      };
      const declarations = add(definitionOctahedron, { kind: 'definition.octahedron', source: 'figure' });
      const regular = declarations.find((claim) => claim.kind === 'regular-polygon')!;
      const angleABC = declarations.find((claim) => factKey(claim) === factKey(orthogonal(['A', 'B'], ['B', 'C'])))!;
      const [division] = add(constructionMidpoint, { kind: 'construction.midpoint', point: centre, a: 'A', b: 'C' });
      const ab = nativeLength('A', 'B'),
        bc = nativeLength('B', 'C');
      const [ac] = add(metricPythagoras, { kind: 'metric.pythagoras', at: 'B', a: 'A', b: 'C' }, [angleABC, ab, bc]);
      const pa = nativeLength(pole, 'A'),
        pc = nativeLength(pole, 'C');
      const [normalAC, height] = add(
        metricIsoscelesAltitude,
        { kind: 'metric.isosceles-altitude', vertex: pole, a: 'A', b: 'C', midpoint: centre },
        [division, pa, pc, ac],
      );
      expect(height).toEqual({ kind: 'length-sq', segment: line(pole, centre), value: radDiv(radMul(q(edge), q(edge)), q('2')) });
      const [centreClaim] = add(regularCentre, { kind: 'regular.centre', cycle: ['A', 'B', 'C', 'D'], centre }, [regular, division]);
      const [ob] = add(regularRadius, { kind: 'regular.radius', cycle: ['A', 'B', 'C', 'D'], centre, vertex: 'B' }, [
        regular,
        centreClaim,
        ab,
      ]);
      const pb = nativeLength(pole, 'B');
      const [normalOB] = add(metricPythagorasConverse, { kind: 'metric.pythagoras-converse', at: centre, a: pole, b: 'B' }, [
        height,
        ob,
        pb,
      ]);
      const members = ['A', 'B', 'C'].map(
        (point) => add(incidenceDefinition, { kind: 'incidence.definition', point, carrier: { kind: 'plane', plane: 'equator' } })[0],
      );
      const [centreInPlane] = add(
        incidenceAffine,
        { kind: 'incidence.affine', point: centre, carrier: { kind: 'plane', plane: 'equator' } },
        [division, members[0], members[2]],
      );
      const [acInPlane] = add(incidenceLineInPlane, { kind: 'incidence.line-in-plane', line: ['A', 'C'], plane: 'equator' }, [
        members[0],
        members[2],
      ]);
      const [obInPlane] = add(incidenceLineInPlane, { kind: 'incidence.line-in-plane', line: [centre, 'B'], plane: 'equator' }, [
        centreInPlane,
        members[1],
      ]);
      const endpoints = ['A', 'C'].map(
        (point) => add(incidenceDefinition, { kind: 'incidence.definition', point, carrier: { kind: 'line', line: ['A', 'C'] } })[0],
      );
      const [centreOnAC] = add(incidenceAffine, { kind: 'incidence.affine', point: centre, carrier: { kind: 'line', line: ['A', 'C'] } }, [
        division,
        ...endpoints,
      ]);
      const [centreOnOB] = add(
        incidenceDefinition,
        { kind: 'incidence.definition', point: centre, carrier: { kind: 'line', line: [centre, 'B'] } },
        [division],
      );
      add(
        perpendicularTwoDirections,
        {
          kind: 'perpendicular.two-directions',
          line: line(pole, centre),
          first: ['A', 'C'],
          second: [centre, 'B'],
          plane: 'equator',
          intersection: centre,
        },
        [normalAC, normalOB, acInPlane, obInPlane, centreOnAC, centreOnOB],
      );
      const rules = [
        sourceAdmit,
        definitionOctahedron,
        constructionMidpoint,
        regularCentre,
        regularRadius,
        metricPythagoras,
        metricIsoscelesAltitude,
        metricPythagorasConverse,
        incidenceDefinition,
        incidenceAffine,
        incidenceLineInPlane,
        perpendicularTwoDirections,
      ];
      const graph = candidate(apps);
      expect(replay(snapshot, graph.candidate, graph.store, rules, undefined, FIGURE_AUTHORITY, { context: PILOT_PROOF_CONTEXT }).ok).toBe(
        true,
      );
      expect(apps.flatMap((app) => app.introduces)).toEqual([centre]);
      const iso = apps.find((app) => app.rule === 'metric.isosceles-altitude')!;
      const { [iso.id]: _removed, ...withoutHeightProof } = graph.store;
      expect(
        replay(snapshot, graph.candidate, withoutHeightProof, rules, undefined, FIGURE_AUTHORITY, { context: PILOT_PROOF_CONTEXT }).ok,
      ).toBe(false);
    }
});
