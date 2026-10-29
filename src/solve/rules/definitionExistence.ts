/** Value-free existence requests for declared auxiliary definitions; original existence/checkers remain authoritative. */
import { definitionWitnesses } from '../definitions/declarations';
import type { ClaimPattern, ProofSnapshot } from '../claim/types';
export function* definitionExistence(
  snapshot: ProofSnapshot,
  points: readonly string[],
  spend: () => boolean,
): Iterable<readonly ClaimPattern[]> {
  const choices: ClaimPattern[][] = [];
  for (const point of new Set(points)) {
    if (!spend()) return;
    const record = snapshot.points[point];
    if (!record) return;
    if (record.origin === 'given') continue;
    const witnesses = [...definitionWitnesses(point, record.definition)];
    if (!witnesses.length) return;
    choices.push(witnesses);
  }
  function* product(at: number, selected: readonly ClaimPattern[]): Iterable<readonly ClaimPattern[]> {
    if (!spend()) return;
    if (at === choices.length) {
      yield selected;
      return;
    }
    for (const witness of choices[at]) yield* product(at + 1, [...selected, witness]);
  }
  yield* product(0, []);
}
