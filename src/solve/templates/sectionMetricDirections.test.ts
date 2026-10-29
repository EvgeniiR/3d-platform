import { expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { application, fixed, ref } from '../claim/core.testSupport';
import { freezeSnapshot } from '../claim/identity';
import type { Claim, NamingContext, ReplayedProof, RenderBlock } from '../claim/types';
import { parallelOnLine } from '../rules/angleMetric';
import { perpendicularParallelNormal } from '../rules/parallelTransport';
import { createSectionMetricDirectionTemplate } from './sectionMetricDirections';
import { createMathTemplate } from './math';

it('states the checked coincident carrier instead of parallel distinct lines when transferring a normal', () => {
  const snapshot = freezeSnapshot({
    points: { A: fixed(0, 0, 0), N: fixed(0, 0, 3), H: fixed(0, 0, 1), K: fixed(0, 0, 2), B: fixed(1, 0, 0), C: fixed(0, 1, 0) },
    planes: { p: { triple: ['A', 'B', 'C'] } },
    sources: {},
    reservedNames: [],
  });
  for (const line of [
    ['A', 'H'],
    ['H', 'A'],
    ['H', 'K'],
  ] as const) {
    const carrier = { kind: 'parallel.on-line' as const, first: line, second: ['A', 'N'] as const };
    const premises: Claim[] = line.map((point) => ({ kind: 'on-line', point, line: carrier.second }));
    const relation = parallelOnLine.check(snapshot, carrier, premises)!;
    expect(relation).not.toBeNull();
    const relationApp = application(snapshot, carrier, [], relation.outputs);
    const binding = { kind: 'perpendicular.parallel-normal' as const, line, normal: carrier.second, plane: 'p' };
    const checked = perpendicularParallelNormal.check(snapshot, binding, [
      relation.outputs[0],
      { kind: 'line-perp-plane', line: carrier.second, plane: 'p' },
    ])!;
    expect(checked).not.toBeNull();
    const transfer = application(snapshot, binding, [ref(relationApp)], checked.outputs);
    const proof = {
      snapshot: snapshot.id,
      applications: [relationApp, transfer],
      root: ref(transfer),
      points: Object.fromEntries(
        Object.entries(snapshot.points).map(([id, p]) => [id, p.definition.kind === 'fixed' ? p.definition.position : null]),
      ),
    } as unknown as ReplayedProof;
    const naming: NamingContext = {
      names: Object.fromEntries(Object.keys(snapshot.points).map((id) => [id, id])),
      point: (id) => ({ id, name: id, position: proof.points[id] }),
      planeRef: () => ({ refs: ['A', 'B', 'C'] }),
      plane: () => ['A', 'B', 'C'].map((id) => naming.point(id)),
      forApplication: () => naming,
    };
    const block = { applications: [transfer] } as unknown as RenderBlock;
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const rendered = createSectionMetricDirectionTemplate(
        snapshot,
        proof,
        createMathTemplate(snapshot, proof),
      )(transfer, { naming, block })!;
      expect(rendered.lines.join(' ')).not.toContain('\\parallel');
      expect(rendered.lines).toContain(`${line.join(',')}\\in AN`);
      expect(rendered.lines).toContain(`${line.join('')}\\perp (ABC)`);
      expect(rendered.notes.join(' ')).toContain(locale === 'en' ? 'same line' : 'одной прямой');
    }
  }
  setAppLocale('ru');
});
