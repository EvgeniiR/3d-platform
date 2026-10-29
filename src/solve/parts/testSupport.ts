/** Independently authored scenes feed actual production search and original replay checks. */
import { radToPlain } from '../../math/format';
import { polyhedronId, withPolyhedron } from '../../model/polyhedra';
import { templateScene } from '../../test/scenes';
import { PART_FIXTURES } from '../bench/references.phase4-fixtures';
import type { PartReferenceQuestion } from '../bench/references.future';
import type { PartSolveInput } from './types';
import { immutable } from '../claim/identity';
import type { ProofContext } from '../claim/types';
import { preparePartSource } from './prepare';
import { solvePreparedPartSource } from './solve';

export function referencePartInput(fixtureId: string, question: PartReferenceQuestion): PartSolveInput {
  const fixture = PART_FIXTURES.find((fixture) => fixture.id === fixtureId);
  if (!fixture || !fixture.source.template) throw Error('Missing independently authored part fixture');
  const source = fixture.source;
  let scene = templateScene(source.template!, {
    a: radToPlain(source.dimensions[0]),
    b: radToPlain(source.dimensions[1]),
    c: radToPlain(source.dimensions[2]),
  });
  for (const division of source.divisions)
    scene.points.push({
      id: division.point,
      name: division.point,
      role: 'aux',
      def: { kind: 'on-line', a: division.a, b: division.b, t: radToPlain(division.share) },
    });
  for (const vertices of Object.values(source.selections)) scene = withPolyhedron(scene, vertices);
  const target = (id: string) => polyhedronId(source.selections[id]);
  return {
    method: 'synthetic',
    scene,
    slots: {},
    ...(question.kind === 'solid-volume'
      ? { targetSlots: { body: target(question.body) } }
      : { targetSlots: { numerator: target(question.numerator), denominator: target(question.denominator) } }),
  };
}

/** Production source and ordinary search yield the certificate used for independent replay assertions. */
export function ordinaryPartProof(input: PartSolveInput, kind: 'solid-volume' | 'solid-volume-ratio', context?: ProofContext) {
  const prepared = preparePartSource(kind, input);
  if (prepared.status !== 'ready') throw Error(`Part source rejected: ${prepared.reason}`);
  const task = context ? immutable({ ...prepared, context }) : prepared;
  const result = solvePreparedPartSource(task);
  if (result.status !== 'proved')
    throw Error(`Ordinary part proof failed: ${result.status}${'reason' in result ? ': ' + result.reason : ''}`);
  return immutable({ ...result, task, visits: result.stats.proposals });
}
