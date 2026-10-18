/** Checked algebra consumes only the original stated volume and active known dimensions. */
import { radSquare, RAD_ZERO } from '../../math/rad';
import { factKey } from '../claim/identity';
import type { Claim, RuleRegistry } from '../claim/types';
import { makeRule, result } from '../rules/pilotIncidence';
import { inverseSource, recoveredInverseLength } from './source';

const inverseVolumeSource = makeRule({
  id: 'inverse.volume-source',
  family: 'definition',
  chapter: 'foundations',
  cost: 0,
  print: 'step',
  *bindings(view) {
    for (const source of Object.keys(view.snapshot.sources).sort()) yield { kind: 'inverse.volume-source', source };
  },
  bound: {
    domain: (view, binding) => Object.hasOwn(view.snapshot.sources, binding.source),
    *select() {
      yield [];
    },
  },
  hypotheses: () => [],
  conclude(snapshot, binding) {
    return inverseSource(snapshot) && snapshot.sources[binding.source] ? result(snapshot.sources[binding.source].claim) : null;
  },
});
const inverseVolumeLength = makeRule({
  id: 'inverse.volume-length',
  family: 'formula',
  chapter: 'volumes',
  cost: 3,
  print: 'step',
  *bindings(view) {
    const selected = view.snapshot.admission?.selected;
    if (selected?.length === 2) yield { kind: 'inverse.volume-length', segment: [selected[0], selected[1]] };
  },
  hypotheses(snapshot, binding) {
    const source = inverseSource(snapshot);
    if (
      !source ||
      factKey({ kind: 'length-sq', segment: binding.segment, value: RAD_ZERO }) !==
        factKey({ kind: 'length-sq', segment: source.segment, value: RAD_ZERO })
    )
      return null;
    return source.sourceKeys.map((key): Claim => snapshot.sources[key].claim);
  },
  conclude(snapshot, binding) {
    const source = inverseSource(snapshot),
      value = source && recoveredInverseLength(source);
    return value ? result({ kind: 'length-sq', segment: binding.segment, value: radSquare(value) }) : null;
  },
});
export const INVERSE_VOLUME_RULES: RuleRegistry = Object.freeze([inverseVolumeSource, inverseVolumeLength]);
