/** Semantic projection-area stages over one retained checked program, independent of its producer. */
import { plainName } from '../../math/format';
import { radAdd, radEq } from '../../math/rad';
import { factKey } from '../claim/identity';
import { planeReference, planeDependencies } from '../claim/planes';
import type { Application, NamingContext, ProofSnapshot, ReplayedProof } from '../claim/types';
import { colonDivisorTex, quotientSubstitutionTex } from '../helpers';
import type { NamedWitnesses } from '../templates/witnesses';
import { sectionTeachingPhase, type SectionTeachingPhase } from './teachingPhases';
import { faceTraceTeachingModel } from './faceTraceTeaching';
import { checkedTraceTeaching, sameLine } from './retainedTraceTeachingCore';
import { createSectionRuleFragment } from './templates';
import type { SectionTeachingModel, TeachingRow, TeachingStage } from './teachingModel';

type Names = Parameters<TeachingRow['emit']>[0];
const METRIC = /^(metric\.|length\.|section\.scale-length$)/;
const physicalRows = (text: string) => 1 + (text.match(/\\\\/g)?.length ?? 0);

/** Existing rule fragments retain their symbolic formulas, substitutions and signed external-foot arithmetic. */
function fragmentRows(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  app: Application,
  row: ReturnType<typeof checkedTraceTeaching>['row'],
  fragment: ReturnType<typeof createSectionRuleFragment>,
) {
  const emit = (names: Names) => {
    const point = (id: string) => ({ id, name: plainName(names.plain(id)), position: proof.points[id] });
    const naming: NamingContext = {
      names: {},
      point,
      plane: (id) => planeDependencies(snapshot, id).map(point),
      planeRef: (id) => planeReference(snapshot.planes[id]),
      forApplication: () => naming,
    };
    const text = fragment(app, { block: { id: app.id, applications: [app], dependsOn: [] }, naming });
    if (!text) throw Error(`Unsupported projection metric ${app.rule}`);
    return text.lines;
  };
  const dummy = {
    plain: () => 'P',
    tex: () => 'P',
    line: () => 'PP',
    plainLine: () => 'PP',
    plane: () => 'alpha',
    plainPlane: () => 'alpha',
    uses: () => [],
  };
  const lines = emit(dummy);
  if (!lines.length) throw Error(`A projection metric has no displayed arithmetic: ${app.rule}`);
  const consumed = app.outputs.filter(
    (_, output) =>
      (proof.root.app === app.id && proof.root.output === output) ||
      proof.applications.some((child) => child.premises.some((ref) => ref.app === app.id && ref.output === output)),
  );
  return lines.map((_, index) =>
    row(
      app,
      (names) => {
        const actual = emit(names);
        if (actual.length !== lines.length) throw Error('Projection fragment row shape needs ordinary rendering for these labels');
        return actual[index];
      },
      index === 0 ? consumed : [],
    ),
  );
}

export function projectedPolygonAreaTeachingModel(snapshot: ProofSnapshot, proof: ReplayedProof): SectionTeachingModel | null {
  const model = projectedPolygonAreaTeachingPhases(snapshot, proof);
  return model?.stageOf.size === proof.applications.length ? model : null;
}

/** Each optional phase can decline without discarding independent checked phases. */
export function projectedPolygonAreaTeachingPhases(snapshot: ProofSnapshot, proof: ReplayedProof): SectionTeachingModel | null {
  if (!proof.applications.some((app) => app.rule === 'section.area-projection')) return null;
  try {
    const b = checkedTraceTeaching(
      snapshot,
      proof,
      [
        'section.parallelogram-trace-direction',
        'section.parallelogram-trace-division',
        'position.parallel-apart',
        'polygon.projection-convex',
        'section.area-rectangle',
        'section.area-corner-cuts',
        'section.area-projection',
        'angle.right-ratio',
        'angle.right-tangent',
        'angle.linear-dihedral',
        'angle.planes',
        'area.base-altitude',
        'area.triangle-polygon',
        'section.area-partition',
        'section.polygon-partition',
      ],
      1,
      'phases',
    );
    const { one, row, root, literal } = b;
    const fragments = createSectionRuleFragment(snapshot, proof, { linearScale: true });
    const projection = one('section.area-projection'),
      boundary = one('section.boundary');
    const p = projection.binding;
    const sameCycle = (first: readonly string[], second: readonly string[]) =>
      factKey({ kind: 'convex-polygon', cycle: first }) === factKey({ kind: 'convex-polygon', cycle: second });
    if (!sameCycle(p.cycle, boundary.binding.cycle) || p.first !== boundary.binding.plane) return null;
    const projectedRef = projection.premises.find((ref) => {
      const claim = b.output(ref);
      return claim.kind === 'polygon-area-sq' && sameCycle(claim.cycle, p.projected);
    });
    if (!projectedRef) return null;
    const projectedArea = b.output(projectedRef);
    if (projectedArea.kind !== 'polygon-area-sq') return null;
    const areaRoot = b.archive.get(projectedRef.app)!;
    const cuts =
      areaRoot.binding.kind === 'section.area-corner-cuts' && areaRoot.binding.cuts.length === 1
        ? (areaRoot as import('./retainedTraceTeachingCore').AppOf<'section.area-corner-cuts'>)
        : null;
    const angle = one('angle.planes', (app) => app.binding.first === p.first && app.binding.second === p.second);
    const geometry = (() => {
      try {
        const angleAncestors = new Set<string>();
        const angleVisit = (app: Application) => {
          if (angleAncestors.has(app.id)) return;
          angleAncestors.add(app.id);
          app.premises.forEach((ref) => angleVisit(b.archive.get(ref.app)!));
        };
        angleVisit(angle);
        const linear = one('angle.linear-dihedral', (app) => angleAncestors.has(app.id) && sameLine(app.binding.edge, angle.binding.edge));
        const ratioAncestor = (app: Application): Application | null => {
          if (app.binding.kind === 'angle.right-ratio' || app.binding.kind === 'angle.right-tangent') return app;
          for (const ref of app.premises) {
            if (b.output(ref).kind !== 'angle') continue;
            const found = ratioAncestor(b.archive.get(ref.app)!);
            if (found) return found;
          }
          return null;
        };
        const ratio = ratioAncestor(linear);
        if (!ratio || (ratio.binding.kind !== 'angle.right-ratio' && ratio.binding.kind !== 'angle.right-tangent')) return null;
        const r = ratio.binding,
          far = r.a === r.right ? r.b : r.a;
        if (
          r.at !== linear.binding.firstFoot ||
          r.at !== linear.binding.secondFoot ||
          r.right === r.at ||
          linear.binding.first !== far ||
          linear.binding.second !== r.right ||
          linear.binding.translated !== r.right ||
          angle.binding.firstSide !== far ||
          angle.binding.secondSide !== r.right ||
          !radEq(b.claim(ratio, 'angle').value.cosSquared, b.claim(angle, 'angle').value.cosSquared)
        )
          return null;
        const three = one(
          'perpendicular.three',
          (app) => app.binding.foot === r.at && app.binding.point === far && app.binding.projection === r.right,
        );
        return { linear, ratio, r, far, three };
      } catch {
        return null;
      }
    })();
    const ordered = b.topological();
    const phases: SectionTeachingPhase[] = [];
    const closure = (roots: readonly Application[]): Application[] => {
      const needed = new Set<string>();
      const visit = (app: Application) => {
        if (b.assigned(app.id) || needed.has(app.id)) return;
        needed.add(app.id);
        app.premises.forEach((ref) => visit(b.archive.get(ref.app)!));
      };
      roots.forEach(visit);
      return ordered.filter((app) => needed.has(app.id));
    };
    const stage = (
      id: string,
      title: string,
      note: string,
      roots: readonly Application[],
      rows: readonly TeachingRow[],
      witnesses?: NamedWitnesses,
      titlePoints?: readonly string[],
    ) => {
      const phase = b.phase(roots, () => b.stage(id, title, note, 340, roots, rows), 16);
      if (phase.applications.length)
        phases.push(
          sectionTeachingPhase(
            proof,
            id,
            id.includes('contour') || id.startsWith('face-')
              ? 'contour'
              : id.includes('length')
                ? 'metrics'
                : id.includes('area')
                  ? 'area'
                  : 'geometry',
            phase.admitted ? 'compact' : 'ordinary',
            phase.applications,
          ),
        );
      if (witnesses) witnessesByStage.set(id, witnesses);
      if (titlePoints) titlePointsByStage.set(id, titlePoints);
    };
    const witnessesByStage = new Map<string, NamedWitnesses>();
    const titlePointsByStage = new Map<string, readonly string[]>();
    const ancestors = new Set(closure([boundary]).map((app) => app.id));
    const events = faceTraceTeachingModel(snapshot, proof);
    for (const event of events?.stages ?? []) {
      if (event.applications.includes(boundary.id) || !event.applications.every((id) => ancestors.has(id))) continue;
      const roots = event.applications.map((id) => b.archive.get(id)!);
      const rows = event.rows.map((item) => row(b.archive.get(item.app)!, item.emit, item.conclusions));
      stage(event.id, event.title, event.note, roots, rows, event.witnesses, event.titlePoints);
    }
    const contourRows = events?.stages.find((event) => event.applications.includes(boundary.id))?.rows ?? [
      row(boundary, (names) => `\\Sigma=${p.cycle.map(names.tex).join('')}`),
    ];
    stage(
      'projection-contour',
      'Полный контур сечения',
      'Все вершины принадлежат секущей плоскости. Полные отрезки пересечения с гранями образуют замкнутый контур; выпуклость многогранника гарантирует, что это всё сечение.',
      [boundary],
      contourRows.map((item) => row(b.archive.get(item.app)!, item.emit, item.conclusions)),
      { polygons: [{ cycle: p.cycle, color: 'result', filled: true }] },
    );

    const feet = ordered.filter((app) => app.binding.kind === 'projection.foot-plane' && app.binding.plane === p.second);
    const projected = proof.applications.find(
      (app) =>
        app.binding.kind === 'polygon.projection-convex' &&
        sameCycle(app.binding.cycle, p.cycle) &&
        sameCycle(app.binding.projected, p.projected),
    );
    stage(
      'projection-outline',
      'Проекция контура сечения',
      'Каждый указанный отрезок перпендикулярен плоскости проекции. Его конец в этой плоскости является ортогональной проекцией вершины. Вершины в плоскости остаются на месте; соответствие вершин задаёт весь проецируемый контур.',
      feet,
      [
        ...feet.map((app) =>
          row(
            app,
            (names) => {
              if (app.binding.kind !== 'projection.foot-plane') throw Error('Expected projection foot');
              const d = app.binding;
              return `${names.tex(d.point)}\\longmapsto ${names.tex(d.foot)},\\quad ${names.line([d.point, d.foot])}\\perp (${names.plane(d.plane)})`;
            },
            b.consumed(app),
          ),
        ),
      ],
      {
        polygons: [
          { cycle: p.cycle, color: 'a' },
          { cycle: p.projected, color: 'b', filled: true },
        ],
      },
    );

    let metricIndex = 0;
    const metricRows = (app: Application): TeachingRow[] => {
      if (app.binding.kind === 'metric.pythagoras') return [b.pythagorasRow(app as Parameters<typeof b.pythagorasRow>[0])];
      if (app.binding.kind === 'metric.division-length') return b.divisionRows(app as Parameters<typeof b.divisionRows>[0]);
      return fragmentRows(snapshot, proof, app, row, fragments);
    };
    // Independent checked length work precedes the area/angle that consumes it; a constructed foot is announced first.
    const dummyNames = {
      plain: () => 'P',
      tex: () => 'P',
      line: () => 'PP',
      plainLine: () => 'PP',
      plane: () => 'alpha',
      plainPlane: () => 'alpha',
      uses: () => [],
    };
    let metricRoots: Application[] = [];
    const metricGroupRows = (roots: readonly Application[]) =>
      closure(roots).flatMap((member) =>
        member.introduces.length ? [b.intro(member)] : METRIC.test(member.rule) ? metricRows(member) : [],
      );
    const flushMetrics = () => {
      if (!metricRoots.length) return;
      stage(
        `projection-length-${metricIndex++}`,
        'Длины для площади и угла',
        closure(metricRoots).some((app) => app.rule === 'metric.foot-line-lengths')
          ? 'Вычитаем равенства Пифагора для треугольников с общей высотой, находим направленную долю основания перпендикуляра и затем высоту. Знак доли сохраняет положение основания на продолжении.'
          : 'Находим длины по доказанным долям и равенствам отрезков. В указанных прямоугольных треугольниках используем теорему Пифагора; формулы показывают каждую числовую подстановку.',
        metricRoots,
        metricGroupRows(metricRoots),
      );
      metricRoots = [];
    };
    for (const app of ordered) {
      if (b.assigned(app.id) || !METRIC.test(app.rule)) continue;
      const roots = [...metricRoots, app],
        members = closure(roots);
      if (
        members.some(
          (member) => member.rule.startsWith('angle.') || member.rule.startsWith('area.') || member.rule.startsWith('section.area-'),
        )
      ) {
        flushMetrics();
        const applications = b.reserve([app]);
        if (applications.length) phases.push(sectionTeachingPhase(proof, `ordinary-metric:${app.id}`, 'metrics', 'ordinary', applications));
        continue;
      }
      let rows: TeachingRow[], physical: number;
      try {
        rows = metricGroupRows(roots);
        physical = rows.reduce((sum, item) => sum + physicalRows(item.emit(dummyNames)), 0);
      } catch {
        flushMetrics();
        const applications = b.reserve([app]);
        if (applications.length) phases.push(sectionTeachingPhase(proof, `ordinary-metric:${app.id}`, 'metrics', 'ordinary', applications));
        continue;
      }
      if (!rows.length) continue;
      if (metricRoots.length && (physical > 9 || members.filter((member) => member.introduces.length).length > 1)) flushMetrics();
      metricRoots.push(app);
    }
    flushMetrics();

    const cosine = b.claim(angle, 'angle').value.cosSquared;
    if (geometry) {
      const { linear, ratio, r, far, three } = geometry;
      const horizontal = b.inputLength(ratio, [r.at, r.right]),
        vertical = b.inputLength(ratio, [r.right, far]);
      stage(
        'projection-plane-angle',
        'Угол между сечением и основанием',
        'Перпендикуляр к плоскости и теорема о трёх перпендикулярах задают линейный угол при общем следе. В прямоугольном треугольнике квадрат косинуса равен квадрату прилежащего катета, делённому на сумму квадратов катетов.',
        [angle, ...(projected ? [projected] : [])],
        [
          row(
            three,
            (names) =>
              `${names.line([far, r.right])}\\perp (${names.plane(p.second)}),\\quad ${names.line([far, r.at])}\\perp ${names.line(linear.binding.edge)}`,
          ),
          row(linear, (names) => `\\theta=\\angle ${[far, r.at, r.right].map(names.tex).join('')}`),
          row(
            ratio,
            (names) =>
              `\\cos^{2}\\theta=\\dfrac{${names.line([r.at, r.right])}^{2}}{${names.line([r.at, r.right])}^{2}+${names.line([r.right, far])}^{2}}`,
          ),
          row(
            ratio,
            () =>
              `\\cos^{2}\\theta=${literal(horizontal)}:${colonDivisorTex(literal(radAdd(horizontal, vertical)))}=${literal(b.claim(ratio, 'angle').value.cosSquared)}`,
          ),
          row(angle, () => `\\cos\\varphi=|\\cos\\theta|=${root(cosine)}`),
          ...(projected
            ? [row(projected, (names) => `\\operatorname{pr}(${p.cycle.map(names.tex).join('')})=${p.projected.map(names.tex).join('')}`)]
            : []),
        ],
        {
          polygons: [{ cycle: [far, r.at, r.right], color: 'a' }],
          segments: [{ line: linear.binding.edge, color: 'b' }],
          planes: [{ plane: p.second, color: 'aux' }],
        },
      );
    } else {
      const applications = b.reserve([angle, ...(projected ? [projected] : [])]);
      if (applications.length) phases.push(sectionTeachingPhase(proof, 'projection-ordinary-angle', 'geometry', 'ordinary', applications));
    }
    const areaMembers = closure([areaRoot]);
    const ordinaryArea = areaMembers.some(
      (app) =>
        (app.rule.startsWith('area.') && !['area.right-triangle', 'area.base-altitude', 'area.triangle-polygon'].includes(app.rule)) ||
        (!cuts && app.rule.startsWith('section.area-') && !['section.area-fan', 'section.area-partition'].includes(app.rule)),
    );
    try {
      if (ordinaryArea) {
        const applications = b.reserve([areaRoot]);
        if (applications.length) phases.push(sectionTeachingPhase(proof, 'projection-ordinary-area', 'area', 'ordinary', applications));
      } else if (cuts) {
        const cut = cuts.binding,
          corner = cut.cuts[0],
          at = cut.rectangle[corner.corner];
        const rectangle = one('section.area-rectangle', (app) => sameCycle(app.binding.cycle, cut.rectangle));
        const triangle = one(
          'area.right-triangle',
          (app) => app.binding.rightVertex === at && sameCycle(app.binding.triangle, [at, corner.incoming, corner.outgoing]),
        );
        const rectangleValue = b.claim(rectangle, 'polygon-area-sq').value,
          triangleValue = b.claim(triangle, 'triangle-area-sq').value;
        stage(
          'projection-polygon-area',
          'Площадь проекции сечения',
          'Проецируемый выпуклый многоугольник получается из прямоугольника удалением указанного углового прямоугольного треугольника. Находим площадь прямоугольника и половину произведения катетов треугольника, затем вычитаем.',
          [cuts],
          [
            row(
              rectangle,
              (names) =>
                `S_{0}=${names.line([cut.rectangle[0], cut.rectangle[1]])}\\cdot ${names.line([cut.rectangle[1], cut.rectangle[2]])}`,
            ),
            row(
              rectangle,
              () =>
                `S_{0}=${root(b.inputLength(rectangle, [cut.rectangle[0], cut.rectangle[1]]))}\\cdot ${root(b.inputLength(rectangle, [cut.rectangle[1], cut.rectangle[2]]))}=${root(rectangleValue)}`,
            ),
            row(triangle, (names) => `S_{1}=\\dfrac{${names.line([at, corner.incoming])}\\cdot ${names.line([at, corner.outgoing])}}2`),
            row(
              triangle,
              () =>
                `S_{1}=${quotientSubstitutionTex([{ tex: `${root(b.inputLength(triangle, [at, corner.incoming]))}\\cdot ${root(b.inputLength(triangle, [at, corner.outgoing]))}` }], ['2'])}=${root(triangleValue)}`,
            ),
            row(
              cuts,
              () => `S_{\\mathrm{pr}}=S_{0}-S_{1}=${root(rectangleValue)}-${root(triangleValue)}=${root(projectedArea.value)}`,
              b.consumed(cuts),
            ),
          ],
          {
            polygons: [
              { cycle: cut.rectangle, color: 'aux' },
              { cycle: triangle.binding.triangle, color: 'a', filled: true },
              { cycle: p.projected, color: 'result' },
            ],
          },
        );
      } else {
        const roots: Application[] = [];
        let areaIndex = 0;
        const areaRows = (apps: readonly Application[]) =>
          closure(apps).flatMap((member) =>
            /^(area\.|section\.area-)/.test(member.rule) || member.rule === 'section.polygon-partition'
              ? fragmentRows(snapshot, proof, member, row, fragments)
              : [],
          );
        const flush = () => {
          if (!roots.length) return;
          stage(
            `projection-area-parts-${areaIndex++}`,
            'Площадь проекции сечения',
            'Разбиваем проецируемый выпуклый многоугольник на указанные части. Площадь прямоугольного треугольника равна половине произведения катетов; площадь другого треугольника — половине произведения основания на высоту. Складываем площади частей без перекрытий.',
            roots,
            areaRows(roots),
            {
              polygons: [
                { cycle: p.projected, color: 'result', filled: true },
                ...closure(roots).flatMap((app) => {
                  const d = app.binding;
                  const cycles =
                    d.kind === 'section.polygon-partition' || d.kind === 'section.area-partition'
                      ? d.parts
                      : d.kind === 'section.area-fan'
                        ? d.triangles
                        : d.kind === 'area.right-triangle' || d.kind === 'area.base-altitude'
                          ? [d.triangle]
                          : [];
                  return cycles.map((cycle) => ({ cycle, color: 'a' as const }));
                }),
              ],
            },
          );
          roots.length = 0;
        };
        for (const app of closure([areaRoot])) {
          if (!/^(area\.|section\.area-)/.test(app.rule) && app.rule !== 'section.polygon-partition') continue;
          const joined = [...roots, app],
            rows = areaRows(joined);
          if (roots.length && rows.reduce((sum, item) => sum + physicalRows(item.emit(dummyNames)), 0) > 9) flush();
          roots.push(app);
        }
        flush();
      }
    } catch {
      const applications = b.reserve([areaRoot]);
      if (applications.length)
        phases.push(sectionTeachingPhase(proof, 'projection-ordinary-area-remainder', 'area', 'ordinary', applications));
    }
    const goal = one('section.area-goal');
    stage(
      'projection-section-area',
      'Площадь сечения через проекцию',
      'Площадь ортогональной проекции равна площади исходного многоугольника, умноженной на положительный косинус угла между плоскостями. Делим найденную площадь проекции на этот косинус.',
      [goal],
      [
        row(projection, () => 'S_{\\mathrm{pr}}=S\\cos\\varphi'),
        row(
          projection,
          () => `S=${root(projectedArea.value)}:${colonDivisorTex(root(cosine))}=${root(b.claim(projection, 'polygon-area-sq').value)}`,
        ),
        row(goal, () => `S=${root(b.claim(goal, 'section-area-sq').value)}`),
      ],
      {
        polygons: [
          { cycle: p.cycle, color: 'a', filled: true },
          { cycle: p.projected, color: 'b' },
        ],
      },
    );
    const model = b.finish(16, true);
    const dummy = {
      plain: () => 'P',
      tex: () => 'P',
      line: () => 'PP',
      plainLine: () => 'PP',
      plane: () => 'alpha',
      plainPlane: () => 'alpha',
      uses: () => [],
    };
    if (model.stages.some((item) => item.rows.reduce((sum, item) => sum + physicalRows(item.emit(dummy)), 0) > 9)) return null;
    return {
      ...model,
      phases,
      stages: model.stages.map((item): TeachingStage => ({
        ...item,
        witnesses: witnessesByStage.get(item.id) ?? item.witnesses,
        titlePoints: titlePointsByStage.get(item.id) ?? item.titlePoints,
      })),
    };
  } catch {
    return null;
  }
}
