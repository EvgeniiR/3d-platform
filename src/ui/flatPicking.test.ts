import { describe, expect, it } from 'vitest';
import type { StatementReference } from '../app/document';
import type { OperandKind } from '../app/selection';
import { chooseFlatObject } from './flatPicking';

/**
 * What a press on the net or the orthographic drawing names.
 *
 * The rule is swept over the whole space it lives in — every reference under the pointer
 * against every arrangement of a circle, a section and a line around it, for every set of
 * objects a waiting request may accept — rather than over the arrangement that happened to
 * be tried. The defect this guards against lives exactly in a parameter: a circle whose
 * contour runs *slightly* nearer than the side it touches.
 */

const references: { name: string; value: StatementReference | null }[] = [
  { name: 'ничего', value: null },
  { name: 'точка', value: { kind: 'point', pointId: 'M' } },
  { name: 'прямая', value: { kind: 'line', a: 'A', b: 'B' } },
  { name: 'грань', value: { kind: 'face', refs: ['A', 'B', 'C', 'D'] } },
  { name: 'тело', value: { kind: 'body', bodyId: 'cyl' } },
];

const distances = [null, 2, 7];
const wantedSets: (readonly OperandKind[] | null)[] = [
  null,
  ['point'],
  ['line'],
  ['face'],
  ['circle'],
  ['point', 'line'],
];

/** The operand a picked object would stand for; a section and a solid stand for none. */
function operandOf(kind: string): OperandKind | null {
  if (kind === 'point') return 'point';
  if (kind === 'line') return 'line';
  if (kind === 'face') return 'face';
  if (kind === 'circle') return 'circle';
  return null;
}

describe('a press on a flat drawing names only what the waiting request can take', () => {
  it('never returns an object the request cannot accept — except a point, which always answers', () => {
    let checked = 0;
    for (const reference of references) {
      for (const circle of distances) {
        for (const section of distances) {
          for (const line of distances) {
            for (const wanted of wantedSets) {
              const picked = chooseFlatObject(
                reference.value,
                circle === null ? null : { id: 'c', distance: circle },
                section === null ? null : { id: 's', distance: section },
                line === null ? null : { distance: line },
                wanted,
              );
              checked += 1;
              if (!picked || wanted === null) continue;
              const operand = operandOf(picked.kind);
              // A point is the one object that takes the press whatever was asked for: it
              // is visibly hit, and «нужна прямая» beside it is honest.
              if (picked.kind === 'point') continue;
              expect(operand, `${reference.name} → ${picked.kind} при запросе ${wanted.join('+')}`)
                .not.toBeNull();
              expect(wanted).toContain(operand);
            }
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(400);
  });

  it('leaves ordinary work exactly as it was: the nearest drawn thing wins', () => {
    const line: StatementReference = { kind: 'line', a: 'A', b: 'B' };
    // The contact of an inscribed circle with the side it touches: the contour runs a
    // little nearer to the pointer than the side does.
    expect(chooseFlatObject(line, { id: 'c', distance: 3 }, null, { distance: 5 }, null))
      .toEqual({ kind: 'circle', id: 'c' });
    expect(chooseFlatObject(line, { id: 'c', distance: 5 }, null, { distance: 3 }, null))
      .toEqual({ kind: 'line', a: 'A', b: 'B' });
    // A point under the pointer beats both, as it always has.
    expect(chooseFlatObject({ kind: 'point', pointId: 'M' }, { id: 'c', distance: 0 }, null, null, null))
      .toEqual({ kind: 'point', id: 'M' });
  });

  it('gives the side to a request that asked for a line, contact or no contact', () => {
    const line: StatementReference = { kind: 'line', a: 'A', b: 'B' };
    for (const contact of [0, 1, 3, 5, 9]) {
      expect(chooseFlatObject(line, { id: 'c', distance: contact }, null, { distance: 5 }, ['line']))
        .toEqual({ kind: 'line', a: 'A', b: 'B' });
    }
  });

  it('keeps a section and a round solid out of a request they could not answer', () => {
    const body: StatementReference = { kind: 'body', bodyId: 'cyl' };
    expect(chooseFlatObject(body, null, null, null, null)).toEqual({ kind: 'body', id: 'cyl' });
    expect(chooseFlatObject(body, null, null, null, ['line'])).toBeNull();
    expect(chooseFlatObject(null, null, { id: 's', distance: 1 }, null, null))
      .toEqual({ kind: 'section', id: 's' });
    expect(chooseFlatObject(null, null, { id: 's', distance: 1 }, null, ['face'])).toBeNull();
  });
});
