import { ratioSubstitutionTex } from '../helpers';
import { radDiv, radEq, radFromInt } from '../../math/rad';
import { directedScaleValue } from '../rules/sectionRatios';
import { factKey } from '../claim/identity';
/** Complete semantic stages for three checked median/Thales chains and their right-trihedral consumer. */
import { tr } from '../../i18n/messages';
import { rootValue } from '../../math/format';
import type { Application, ReplayedProof } from '../claim/types';
import { createMathNames, type MathApplicationContext, type MathFragment } from '../templates/math';

type Role =
  | 'given-centroid'
  | 'given-length'
  | 'given-right-angle'
  | 'midpoint'
  | 'median'
  | 'thales'
  | 'scale'
  | 'height'
  | 'incidence'
  | 'noncollinear'
  | 'native-outside'
  | 'original-perpendicular'
  | 'intermediate-perpendicular'
  | 'final-perpendicular'
  | 'volume';
interface CentroidAssembly {
  readonly stages: readonly (readonly Application[])[];
  readonly roles: ReadonlyMap<string, Role>;
}
/** Each suppressed application has a closed theorem role and a named consuming chain. */
function centroidAssembly(proof: ReplayedProof): CentroidAssembly | null {
  const apps = proof.applications,
    archive = new Map(apps.map((app) => [app.id, app])),
    root = archive.get(proof.root.app),
    scales = apps.filter((app) => app.binding.kind === 'section.scale-length');
  if (root?.binding.kind !== 'volume.trirectangular' || scales.length !== 3) return null;
  const vertex = root.binding.vertex,
    ends = root.binding.ends,
    third = radDiv(radFromInt(1), radFromInt(3))!,
    twoThirds = radDiv(radFromInt(2), radFromInt(3))!;
  const roles = new Map<string, Role>(),
    midpoints = new Set<string>(),
    medians = new Set<string>(),
    thales = new Set<string>(),
    originals = new Set<string>(),
    finalPerpendicular = new Set(root.premises.slice(3).map((ref) => ref.app));
  const key = (line: readonly [string, string]) => factKey({ kind: 'length-sq', segment: line, value: third });
  const read = (ref: Application['premises'][number]) => {
    const app = archive.get(ref.app),
      claim = app?.outputs[ref.output];
    return app && claim && factKey(claim) === ref.fact ? { app, claim } : null;
  };
  const parents = (app: Application) => app.premises.map(read);
  const mark = (app: Application, role: Role) => {
    if (app.rule !== app.binding.kind) return false;
    const old = roles.get(app.id);
    if (old && old !== role) return false;
    roles.set(app.id, role);
    return true;
  };
  for (const app of scales) {
    const b = app.binding;
    if (b.kind !== 'section.scale-length' || !b.first.includes(vertex) || !b.first.some((p) => ends.includes(p))) return null;
    originals.add(key(b.second));
  }
  if (
    originals.size !== 3 ||
    new Set(scales.map((app) => (app.binding.kind === 'section.scale-length' ? key(app.binding.first) : ''))).size !== 3
  )
    return null;
  // Source lengths can fold only into a scale's actual original-side reading. A different metric producer disables compaction.
  const originalLength = (app: Application): boolean => {
    if (app.binding.kind === 'source.admit')
      return (
        app.outputs.length === 1 &&
        app.outputs[0].kind === 'length-sq' &&
        originals.has(key(app.outputs[0].segment)) &&
        mark(app, 'given-length')
      );
    if (
      app.binding.kind !== 'definition.general-height' ||
      !originals.has(key([app.binding.apex, app.binding.foot])) ||
      !mark(app, 'height')
    )
      return false;
    return parents(app).every((p) => p && incidence(p.app));
  };
  const midpoint = (app: Application): boolean =>
    app.binding.kind === 'construction.midpoint' && midpoints.has(app.binding.point) && app.premises.length === 0 && mark(app, 'midpoint');
  const incidence = (app: Application): boolean => {
    if (app.binding.kind === 'construction.midpoint') return midpoint(app);
    if (app.binding.kind === 'source.admit') return originalLength(app);
    if (app.binding.kind === 'incidence.definition' || app.binding.kind === 'incidence.affine') {
      if (app.outputs.length !== 1 || app.outputs[0].kind !== 'in-plane' || !mark(app, 'incidence')) return false;
      return parents(app).every((p) => p && incidence(p.app));
    }
    if (app.binding.kind === 'incidence.line-in-plane')
      return (
        app.outputs.length === 1 &&
        app.outputs[0].kind === 'line-in-plane' &&
        mark(app, 'incidence') &&
        parents(app).every((p) => p && incidence(p.app))
      );
    if (app.binding.kind === 'position.native-outside')
      return app.outputs.length === 1 && app.outputs[0].kind === 'not-in-plane' && app.premises.length === 0 && mark(app, 'native-outside');
    return false;
  };
  // Collect the precise auxiliary identities before traversing their incidence producers.
  for (const scale of scales) {
    const pair = parents(scale);
    if (pair.some((p) => !p) || pair.length !== 2) return null;
    const t = pair.find((p) => p!.claim.kind === 'directed-scale')!,
      length = pair.find((p) => p!.claim.kind === 'length-sq')!;
    if (!t || !length || t.app.binding.kind !== 'section.thales-converse') return null;
    const b = scale.binding;
    if (b.kind !== 'section.scale-length' || t.claim.kind !== 'directed-scale') return null;
    const ratio = directedScaleValue(t.claim, b.first, b.second);
    if (!ratio || !radEq(ratio, third)) return null;
    const tp = parents(t.app);
    if (tp.length !== 3 || tp.some((p) => !p)) return null;
    for (const p of tp.filter((p) => p!.claim.kind === 'division')) {
      if (
        p!.app.binding.kind !== 'centre.triangle-median' ||
        p!.claim.kind !== 'division' ||
        !radEq(p!.claim.t, twoThirds) ||
        p!.app.binding.midpoint !== t.app.binding.apex
      )
        return null;
      midpoints.add(p!.app.binding.midpoint);
      medians.add(p!.app.id);
    }
    thales.add(t.app.id);
  }
  if (midpoints.size !== 3 || medians.size !== 6 || thales.size !== 3) return null;
  for (const id of medians) {
    const app = archive.get(id)!,
      pair = parents(app);
    if (app.binding.kind !== 'centre.triangle-median' || pair.length !== 2 || pair.some((p) => !p)) return null;
    const centroid = pair[0]!,
      mid = pair[1]!;
    if (
      centroid.app.binding.kind !== 'source.admit' ||
      centroid.app.outputs.length !== 1 ||
      centroid.claim.kind !== 'triangle-centroid' ||
      (centroid.claim.kind === 'triangle-centroid' &&
        factKey(centroid.claim) !== factKey({ kind: 'triangle-centroid', point: app.binding.centre, triangle: app.binding.triangle })) ||
      app.outputs.length !== 1 ||
      app.outputs[0].kind !== 'division' ||
      (app.outputs[0].kind === 'division' &&
        (app.outputs[0].a !== app.binding.triangle[0] ||
          app.outputs[0].b !== app.binding.midpoint ||
          app.outputs[0].point !== app.binding.centre)) ||
      !mark(centroid.app, 'given-centroid') ||
      !midpoint(mid.app) ||
      !mark(app, 'median')
    )
      return null;
  }
  for (const scale of scales) {
    if (!mark(scale, 'scale')) return null;
    for (const p of parents(scale)) {
      if (!p) return null;
      if (p.claim.kind === 'length-sq') {
        if (!originalLength(p.app)) return null;
        continue;
      }
      if (p.app.binding.kind !== 'section.thales-converse' || !mark(p.app, 'thales')) return null;
      for (const premise of parents(p.app)) {
        if (!premise) return null;
        if (premise.app.binding.kind === 'centre.triangle-median') {
          if (!medians.has(premise.app.id)) return null;
          continue;
        }
        if (
          premise.app.binding.kind !== 'incidence.noncollinear-plane' ||
          premise.claim.kind !== 'noncollinear' ||
          !mark(premise.app, 'noncollinear') ||
          !parents(premise.app).every((x) => x && incidence(x.app))
        )
          return null;
      }
    }
  }
  const perpendicular = (app: Application): boolean => {
    if (app.binding.kind === 'source.admit')
      return (
        app.outputs.length === 1 &&
        app.outputs[0].kind === 'orthogonal-directions' &&
        originals.has(key(app.outputs[0].first)) &&
        originals.has(key(app.outputs[0].second)) &&
        mark(app, 'given-right-angle')
      );
    if (app.binding.kind === 'perpendicular.plane-direction') {
      if (!originals.has(key(app.binding.normal)) || !originals.has(key(app.binding.line)) || !mark(app, 'original-perpendicular'))
        return false;
      return parents(app).every((p) => p && (p.claim.kind === 'line-perp-plane' ? originalLength(p.app) : incidence(p.app)));
    }
    if (
      app.binding.kind !== 'parallel.perpendicular-transfer' ||
      !mark(app, finalPerpendicular.has(app.id) ? 'final-perpendicular' : 'intermediate-perpendicular')
    )
      return false;
    const pair = parents(app);
    if (pair.length !== 2 || pair.some((p) => !p)) return false;
    return pair.every((p) =>
      p!.claim.kind === 'parallel-directions' ? thales.has(p!.app.id) : p!.claim.kind === 'orthogonal-directions' && perpendicular(p!.app),
    );
  };
  if (root.premises.length !== 6 || !mark(root, 'volume')) return null;
  for (const p of parents(root))
    if (!p || (p.claim.kind === 'length-sq' ? !scales.includes(p.app) : p.claim.kind !== 'orthogonal-directions' || !perpendicular(p.app)))
      return null;
  if (roles.size !== apps.length || apps.flatMap((app) => app.introduces).length !== 3) return null;
  const owners = new Map<string, number>();
  const visit = (id: string, stage: number) => {
    if (owners.has(id)) return;
    const app = archive.get(id)!;
    owners.set(id, stage);
    app.premises.forEach((ref) => visit(ref.app, stage));
  };
  scales.sort((a, b) => a.id.localeCompare(b.id)).forEach((app, i) => visit(app.id, i));
  visit(root.id, 3);
  if (owners.size !== apps.length) return null;
  return { roles, stages: Array.from({ length: 4 }, (_, i) => apps.filter((app) => owners.get(app.id) === i)) };
}
export function centroidStages(proof: ReplayedProof): readonly (readonly Application[])[] | null {
  return centroidAssembly(proof)?.stages ?? null;
}

export function centroidRows(app: Application, proof: ReplayedProof): number | null {
  const assembly = centroidAssembly(proof);
  if (!assembly) return null;
  if (app.binding.kind === 'source.admit') return null;
  if (
    app.binding.kind === 'construction.midpoint' ||
    app.binding.kind === 'centre.triangle-median' ||
    app.binding.kind === 'section.thales-converse' ||
    app.binding.kind === 'section.scale-length'
  )
    return 1;
  if (app.binding.kind === 'parallel.perpendicular-transfer') {
    const root = proof.applications.find((a) => a.id === proof.root.app)!;
    return root.binding.kind === 'volume.trirectangular' && app.binding.normal.includes(root.binding.vertex) ? 1 : 0;
  }
  if (app.binding.kind === 'volume.trirectangular') return 2;
  if (app.binding.kind === 'definition.general-height') return 3;
  if (app.binding.kind === 'perpendicular.plane-direction') return 1;
  return ['given-centroid', 'given-right-angle', 'incidence', 'noncollinear', 'native-outside', 'intermediate-perpendicular'].includes(
    assembly.roles.get(app.id)!,
  )
    ? 0
    : null;
}
const MEDIAN_NOTE =
  'Центроид делит медиану от вершины в отношении 2:1, значит его доля от середины равна 1/3. Две такие доли в треугольнике дают по обратной теореме Фалеса параллельный отрезок длиной в треть стороны.';
const PERP_NOTE =
  'Заданные катеты основания перпендикулярны, а высота перпендикулярна обоим. Параллельность доказанных отрезков этим трём рёбрам переносит все три прямых угла.';
export function compactCentroidFragment(
  app: Application,
  context: MathApplicationContext,
  fragment: MathFragment,
  proof: ReplayedProof,
): MathFragment {
  if (!centroidStages(proof)) return fragment;
  const names = createMathNames(context.naming, context.onUse),
    b = app.binding;
  const make = (lines: string[], note: string, title = fragment.title) => ({ ...fragment, lines, notes: note ? [tr(note)] : [], title });
  if (b.kind === 'construction.midpoint')
    return make(
      [`${names.tex(b.point)}\\in ${names.line([b.a, b.b])},\\quad ${names.line([b.a, b.point])}=${names.line([b.point, b.b])}`],
      MEDIAN_NOTE,
    );
  if (b.kind === 'centre.triangle-median')
    return make(
      [
        `${names.line([b.triangle[0], b.centre])}:${names.line([b.centre, b.midpoint])}=2:1\\Rightarrow \\dfrac{${names.line([b.midpoint, b.centre])}}{${names.line([b.midpoint, b.triangle[0]])}}=\\dfrac{1}{3}`,
      ],
      MEDIAN_NOTE,
    );
  if (b.kind === 'section.thales-converse')
    return make(
      [`${names.line(b.second)}\\parallel ${names.line(b.first)},\\quad ${names.line(b.second)}=\\dfrac13\\cdot ${names.line(b.first)}`],
      MEDIAN_NOTE,
      tr('Длины отрезков {{0}}', [names.plainLine(...b.second)]),
    );
  if (b.kind === 'section.scale-length') {
    const out = app.outputs[0];
    if (out.kind !== 'length-sq') throw Error('Centroid scale needs checked length');
    const archive = new Map(proof.applications.map((parent) => [parent.id, parent]));
    const whole = app.premises.map((ref) => archive.get(ref.app)!.outputs[ref.output]).find((claim) => claim.kind === 'length-sq');
    if (whole?.kind !== 'length-sq') throw Error('Centroid scale needs the checked length it scales');
    return make(
      [
        `${names.line(b.first)}=\\dfrac13\\cdot ${names.line(b.second)}=\\dfrac13\\cdot ${rootValue(whole.value).tex}=${rootValue(out.value).tex}`,
      ],
      MEDIAN_NOTE,
      tr('Длина отрезка {{0}}', [names.plainLine(...b.first)]),
    );
  }
  if (b.kind === 'parallel.perpendicular-transfer')
    return make(centroidRows(app, proof) ? [`${names.line(b.second)}\\perp ${names.line(b.normal)}`] : [], PERP_NOTE);
  if (b.kind === 'perpendicular.plane-direction') return make([`${names.line(b.normal)}\\perp ${names.line(b.line)}`], PERP_NOTE);
  if (b.kind === 'volume.trirectangular') {
    const archive = new Map(proof.applications.map((app) => [app.id, app]));
    const lengths = app.premises.slice(0, 3).map((ref) => archive.get(ref.app)!.outputs[ref.output]);
    const output = app.outputs[0];
    if (lengths.some((claim) => claim.kind !== 'length-sq') || output.kind !== 'tetra-volume-sq')
      throw Error('Centroid volume needs its three checked lengths and volume');
    const volume = `V_{${[b.vertex, ...b.ends].map(names.tex).join('')}}`,
      edges = b.ends.map((end) => names.line([b.vertex, end]));
    return {
      ...fragment,
      lines: [
        `${volume}=\\dfrac16 ${edges.join('\\cdot ')}`,
        `${volume}=${ratioSubstitutionTex(
          lengths.map((claim) => rootValue((claim as Extract<typeof claim, { kind: 'length-sq' }>).value)),
          rootValue(radFromInt(36)),
        )}=${rootValue(output.value).tex}`,
      ],
    };
  }
  if (b.kind === 'definition.general-height') return { ...fragment, notes: [tr('Высота задана и перпендикулярна плоскости основания.')] };
  if (b.kind === 'source.admit') return { ...fragment, lines: [], notes: [] };
  const role = centroidAssembly(proof)?.roles.get(app.id);
  return role && ['incidence', 'noncollinear', 'native-outside'].includes(role) ? make([], '') : fragment;
}
