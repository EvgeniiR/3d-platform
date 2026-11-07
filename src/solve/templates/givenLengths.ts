/**
 * The given lengths a distance step uses. A length the statement gives and a formula substitutes is
 * written once, in the step of its first consumer, as its own line (`AB=AD=CC_{1}=4`): the class sees
 * where the number in `BD^{2}=16+16=32` comes from. Equal values share a line, three segments at most,
 * so a chain never wraps and the row count is known without the labels.
 */
import { rootValue } from '../../math/format';
import { canonicalLine, stableKey } from '../claim/identity';
import type { Application, LineRef } from '../claim/types';

/** Segments of one value on one line. */
const SEGMENTS_PER_LINE = 3;

/** Rules whose first line is `XY=YZ=ZX=6,\quad XY^{2}=36`: the sides they consume. */
const STATES_ITS_LENGTHS = new Set(['area.equilateral']);

interface GivenLength {
  readonly value: string;
  readonly segments: readonly LineRef[];
}

/** The consumed given lengths of these applications, grouped by value in the order they first appear. */
function givenLengths(applications: readonly Application[], consumed: ReadonlyMap<string, ReadonlySet<number>>): readonly GivenLength[] {
  const groups = new Map<string, LineRef[]>();
  const seen = new Set<string>();
  // A rule that writes the lengths it consumes in its own first line leaves them there.
  const stated = new Set(
    applications.filter((app) => STATES_ITS_LENGTHS.has(app.rule)).flatMap((app) => app.premises.map((ref) => `${ref.app}#${ref.output}`)),
  );
  for (const app of applications) {
    if (app.rule !== 'source.admit') continue;
    app.outputs.forEach((claim, at) => {
      if (claim.kind !== 'length-sq' || !consumed.get(app.id)?.has(at) || stated.has(`${app.id}#${at}`)) return;
      const key = stableKey(canonicalLine(claim.segment));
      if (seen.has(key)) return;
      seen.add(key);
      const value = rootValue(claim.value).tex;
      groups.set(value, [...(groups.get(value) ?? []), claim.segment]);
    });
  }
  return [...groups].map(([value, segments]) => ({ value, segments }));
}

export function givenLengthRows(applications: readonly Application[], consumed: ReadonlyMap<string, ReadonlySet<number>>): number {
  return givenLengths(applications, consumed).reduce((sum, group) => sum + Math.ceil(group.segments.length / SEGMENTS_PER_LINE), 0);
}

/**
 * A calculation that takes one row fewer when its step is full: the Pythagorean theorem (the root rides on
 * the substitution, `BD^{2}=16+16=32,\quad BD=4\sqrt{2}`), the half side of a square and the same half side
 * read from the radius rule (the letters and the substitution share a line).
 */
function compactable(app: Application, consumed: ReadonlyMap<string, ReadonlySet<number>>, applications: readonly Application[]): boolean {
  const binding = app.binding;
  if (binding.kind === 'regular.radius') {
    const radiusUsed = app.outputs.some(
      (claim, at) => claim.kind === 'length-sq' && consumed.get(app.id)?.has(at) && claim.segment.includes(binding.vertex),
    );
    return binding.cycle.length === 4 && !!binding.sideMidpoint && !radiusUsed;
  }
  // A median calculation may share its numerical root with the normal criterion it establishes;
  // standalone median/projection paragraphs retain their ordinary grouping.
  if (binding.kind === 'metric.isosceles-altitude')
    return (
      applications.some((member) => member.rule === 'perpendicular.two-directions') &&
      app.outputs.some((claim, at) => claim.kind === 'length-sq' && consumed.get(app.id)?.has(at))
    );
  return app.rule === 'metric.pythagoras' || app.rule === 'square.midpoint-radius';
}

/** The most rows a step may print. */
const STEP_ROWS = 9;

/**
 * Whether the calculations of a step take their shorter form. A step does so only where the lines of its
 * given lengths are what overflows it and the shorter form fits; `rows` counts the step in full, given
 * lengths included.
 */
function compactCalculations(
  applications: readonly Application[],
  rows: number,
  consumed: ReadonlyMap<string, ReadonlySet<number>>,
): boolean {
  const saved = applications.filter((app) => compactable(app, consumed, applications)).length;
  return rows > STEP_ROWS && rows - givenLengthRows(applications, consumed) <= STEP_ROWS && rows - saved <= STEP_ROWS;
}

/** Rows of a step: its full count, or the count of the shorter calculations where they make it fit. */
export function fittedRows(applications: readonly Application[], rows: number, consumed: ReadonlyMap<string, ReadonlySet<number>>): number {
  return compactCalculations(applications, rows, consumed)
    ? rows - applications.filter((app) => compactable(app, consumed, applications)).length
    : rows;
}
