import { expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { parseExact as q } from '../../math/parse';
import { radDiv, radEq, radFromInt, radMul, radSquare } from '../../math/rad';
import { application, ref } from '../claim/core.testSupport';
import { factKey } from '../claim/identity';
import { replay } from '../claim/replay';
import type { Application, Claim } from '../claim/types';
import { createFigureSnapshot, FIGURE_AUTHORITY } from './figureSources';
import { sourceAdmit } from './pilotSources';
import { definitionRegularBase } from './definitionRegular';
import { sourceDeclarationPlanes } from './definitionBoxPrism';
import { regularHexagonArea } from './regularHexagonArea';

it.each(['2/3', '4', 'sqrt(2)'])('replays the standard hexagon area theorem across source families at scale %s', (a) => {
  for (const family of ['prism', 'pyramid'] as const) {
    const scene = templateScene(family, { n: '6', a, h: '3' });
    const snapshot = createFigureSnapshot(scene, [], {}, {})!;
    if (!snapshot || !snapshot.figure) throw Error('Invalid regular source fixture');
    const native =
      snapshot.figure.kind === 'regular-prism'
        ? snapshot.figure.bottom
        : snapshot.figure.kind === 'regular-pyramid'
          ? snapshot.figure.base
          : [];
    for (const cycle of [native, [native[1], native[0], ...native.slice(2).reverse()]]) {
      const apps: Application[] = [];
      const regularSource = Object.entries(snapshot.sources).find(
        ([, source]) => factKey(source.claim) === factKey({ kind: 'regular-polygon', cycle }),
      );
      const regularBinding = regularSource
        ? { kind: 'source.admit' as const, source: regularSource[0] }
        : { kind: 'definition.regular-base' as const, source: 'figure' as const, cycle, planes: sourceDeclarationPlanes(snapshot) };
      const regularRule = regularSource ? sourceAdmit : definitionRegularBase;
      const regular = regularRule.check(snapshot, regularBinding, []);
      if (!regular) throw Error('Missing original regularity declaration');
      const regularApp = application(snapshot, regularBinding, [], regular.outputs);
      apps.push(regularApp);
      const sideSource = Object.entries(snapshot.sources).find(
        ([, source]) => factKey(source.claim) === factKey({ kind: 'length-sq', segment: [cycle[0], cycle[1]], value: radSquare(q(a)) }),
      );
      if (!sideSource) throw Error('Missing stated side');
      const sideBinding = { kind: 'source.admit' as const, source: sideSource[0] };
      const side = sourceAdmit.check(snapshot, sideBinding, [])!;
      const sideApp = application(snapshot, sideBinding, [], side.outputs);
      apps.push(sideApp);
      const polygon = regular.outputs.find((claim) => claim.kind === 'regular-polygon')!;
      const length = side.outputs[0];
      const binding = { kind: 'area.regular-hexagon' as const, cycle };
      const premises: Claim[] = [polygon, length];
      const checked = regularHexagonArea.check(snapshot, binding, premises);
      expect(checked).not.toBeNull();
      if (!checked || checked.outputs[0].kind !== 'polygon-area-sq') throw Error('Missing original area output');
      expect(radEq(checked.outputs[0].value, radDiv(radMul(radFromInt(27), radSquare(radSquare(q(a)))), radFromInt(4))!)).toBe(true);
      for (let missing = 0; missing < premises.length; missing++)
        expect(
          regularHexagonArea.check(
            snapshot,
            binding,
            premises.filter((_claim, index) => index !== missing),
          ),
        ).toBeNull();
      expect(regularHexagonArea.check(snapshot, { ...binding, cycle: cycle.slice(1) }, premises)).toBeNull();
      const area = application(snapshot, binding, [ref(regularApp, regular.outputs.indexOf(polygon)), ref(sideApp)], checked.outputs);
      apps.push(area);
      const checkedReplay = replay(
        snapshot,
        { root: ref(area), applications: apps.map((app) => app.id) },
        Object.fromEntries(apps.map((app) => [app.id, app])),
        [definitionRegularBase, sourceAdmit, regularHexagonArea],
        {},
        FIGURE_AUTHORITY,
        {
          context: { chapter: 'polyhedra', method: 'synthetic', allowBeyondSyllabus: false },
          goalPolicy: { id: 'test.standard-regular-hexagon-area', accept: (_snapshot, proof) => proof.root.fact === ref(area).fact },
        },
      );
      expect(checkedReplay.ok, checkedReplay.ok ? '' : checkedReplay.error).toBe(true);
    }
  }
});
