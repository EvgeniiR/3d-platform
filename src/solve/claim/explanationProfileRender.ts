/**
 * Finite renderer over the existing checked school display nodes. Metric rows use the
 * registered school templates; the missing qualitative clauses have closed profile templates.
 * The final-artifact audit is a separate reader, not this renderer's attestation.
 */
import { appLocale, type AppLocale } from '../../i18n/locale';
import { tr } from '../../i18n/messages';
import { radToTex } from '../../math/format';
import { createMathNames, createMathTemplate } from '../templates/math';
import { createElementaryMetricTemplate } from '../templates/elementaryMetric';
import { witnessCues } from '../templates/witnesses';
import type { SolutionStep } from '../types';
import { createSchoolScalarEmitter } from '../templates/schoolScalarFragments';
import { immutable } from './identity';
import type { CheckedSchoolPresentation, SchoolPresentationNode } from './schoolPresentationTypes';
import { EXPLANATION_PROFILE, EXPLANATION_PROFILE_SPEC } from './explanationProfileObligations';
import { planeReference } from './planes';
import { renderGraphProof } from './renderGraph';
import type { GraphRenderPlan, RenderGraph } from './renderGraphTypes';
import { schoolPresentationGraph } from './schoolPresentation';
import type { Claim, ProofSnapshot, RenderBlock } from './types';
import { boxAdjacentNote, isCubeFigure } from '../boxWording';

export interface ExplanationProfileArtifact {
  readonly profile: typeof EXPLANATION_PROFILE;
  readonly locale: AppLocale;
  /** Actual final proof stages and answer; no claimed coverage or emitter evidence accompanies them. */
  readonly steps: readonly SolutionStep[];
  readonly answerTex: string;
  readonly names: Readonly<Record<string, string>>;
  readonly diagnostics: Readonly<Record<string, readonly string[]>>;
}

/** Internal projection accepts an existing checker result; it never returns the stored frame. */
export function renderCheckedExplanationProfile(
  snapshot: ProofSnapshot,
  checked: CheckedSchoolPresentation,
  graph: RenderGraph<SchoolPresentationNode>,
  plan: GraphRenderPlan<SchoolPresentationNode>,
): ExplanationProfileArtifact {
  const proof = checked.proof;
  if (graph !== schoolPresentationGraph(checked)) throw Error('Explanation profile: foreign prepared graph');
  const math = createMathTemplate(snapshot, proof);
  const elementary = createElementaryMetricTemplate(snapshot, proof, math);
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  const scalar = createSchoolScalarEmitter(checked);
  const rendered = renderGraphProof(
    graph,
    {
      points: Object.fromEntries(Object.entries(snapshot.points).map(([id, p]) => [id, { origin: p.origin, name: p.name, parents: [] }])),
      positions: proof.points,
      planes: Object.fromEntries(
        Object.entries(snapshot.planes).map(([id, plane]) => [
          id,
          { ref: planeReference(plane), through: 'triple' in plane ? (plane.displayOrder ?? plane.triple) : undefined },
        ]),
      ),
      reservedNames: snapshot.reservedNames,
    },
    plan,
    (block, naming) => {
      const node = block.applications[0];
      if (block.applications.length !== 1 || node.payload.kind !== 'operation' || node.payload.phase !== 'whole' || !node.explanation)
        throw Error('Explanation profile: only whole singleton stages are supported');
      const obligation = node.explanation;
      const app = archive.get(node.owner)!;
      const names = createMathNames(naming);
      const read = (ref: typeof proof.root) => archive.get(ref.app)!.outputs[ref.output];
      const relation = (claim: Claim): string => {
        switch (claim.kind) {
          case 'in-plane':
            return `${names.tex(claim.point)}\\in (${names.plane(claim.plane)})`;
          case 'on-line':
            return `${names.tex(claim.point)}\\in ${names.line(claim.line)}`;
          case 'line-in-plane':
            return `${names.line(claim.line)}\\subset (${names.plane(claim.plane)})`;
          case 'line-perp-plane':
            return `${names.line(claim.line)}\\perp (${names.plane(claim.plane)})`;
          case 'orthogonal-directions':
            return `${names.line(claim.first)}\\perp ${names.line(claim.second)}`;
          case 'equal-directed-segments':
            return `\\overrightarrow{${names.line(claim.first)}}=\\overrightarrow{${names.line(claim.second)}}`;
          case 'length-sq':
            return `${names.line(claim.segment)}^{2}=${radToTex(claim.value)}`;
          default:
            throw Error(`Explanation profile: no clause for ${claim.kind}`);
        }
      };
      const conclusions = obligation.conclusions.map(read);
      const qualitative = [...app.premises.map(read), ...(app.rule === 'metric.pythagoras-converse' ? [] : conclusions)].filter(
        (claim) => claim.kind !== 'length-sq' && claim.kind !== 'distance-sq',
      );
      const lines = [...new Set(qualitative.map(relation))];
      const b = app.binding;
      let note: string;
      let title: string;
      switch (b.kind) {
        case 'source.admit':
          lines.push(...conclusions.filter((claim) => claim.kind === 'length-sq').map(relation));
          note = tr('По условию');
          title = `${tr('Данные')} · ${conclusions
            .map((claim) => (claim.kind === 'length-sq' ? names.plainLine(...claim.segment) : ''))
            .filter(Boolean)
            .join(', ')}`;
          break;
        case 'definition.box':
          note = boxAdjacentNote(isCubeFigure(snapshot.figure), ';');
          title = isCubeFigure(snapshot.figure) ? tr('Куб') : tr('Прямоугольный параллелепипед');
          break;
        case 'incidence.definition':
          note = tr('Принадлежность точек и прямых следует из определений плоскостей и построенных точек.');
          title =
            b.carrier.kind === 'plane'
              ? tr('Точка {{0}} лежит в плоскости {{1}}', [names.plain(b.point), names.plainPlane(b.carrier.plane)])
              : tr('Точка {{0}} лежит на прямой {{1}}', [names.plain(b.point), names.plainLine(...b.carrier.line)]);
          break;
        case 'incidence.line-in-plane':
          note = tr('Принадлежность точек и прямых следует из определений плоскостей и построенных точек.');
          title = tr('Прямая {{0}} лежит в плоскости {{1}}', [names.plainLine(...b.line), names.plainPlane(b.plane)]);
          break;
        case 'perpendicular.two-directions':
          note = tr('Прямая перпендикулярна двум пересекающимся прямым плоскости, поэтому перпендикулярна этой плоскости.');
          title = `${tr('Перпендикуляр к плоскости')} · ${names.plainLine(...b.line)}`;
          break;
        case 'metric.pythagoras':
        case 'metric.pythagoras-converse':
        case 'distance.perpendicular': {
          const legacyBlock: RenderBlock = { ...block, applications: [app] };
          const fragment = elementary(app, { block: legacyBlock, naming }) ?? math.renderApplication(app, { block: legacyBlock, naming });
          if (!fragment) throw Error('Explanation profile: missing registered metric template');
          lines.push(...fragment.lines);
          note =
            b.kind === 'distance.perpendicular'
              ? tr('Расстояние до плоскости равно длине перпендикуляра с основанием в этой плоскости.')
              : fragment.notes.join(' ');
          title =
            b.kind === 'distance.perpendicular'
              ? `${tr('Расстояние до плоскости')} · ${names.plain(b.point)}`
              : `${tr(b.kind === 'metric.pythagoras-converse' ? 'Обратная теорема Пифагора' : 'Теорема Пифагора')} · ${[b.a, b.at, b.b].map(names.plain).join('')}`;
          break;
        }
        default:
          throw Error(`Explanation profile: no registered template for ${b.kind}`);
      }
      const uniqueLines = [...new Set(lines)];
      if (
        uniqueLines.length > EXPLANATION_PROFILE_SPEC.maxRows ||
        lines.some((line) => line.length > EXPLANATION_PROFILE_SPEC.maxRowCharacters)
      )
        throw Error('Explanation profile: physical row envelope exceeded');
      const cues = witnessCues(snapshot, naming, {
        points: obligation.witnesses.points,
        segments: obligation.witnesses.segments.map((line) => ({ line, color: 'a' as const })),
        planes: obligation.witnesses.planes.map((plane) => ({ plane, color: 'aux' as const })),
      });
      return { title, note, lines: uniqueLines, cues, uses: obligation.witnesses.points };
    },
  );
  const diagnostics = Object.fromEntries(
    Object.entries(rendered.diagnostics).map(([stage, ids]) => [stage, ids.map((id) => graph.applications.get(id)!.owner)]),
  );
  return immutable({ profile: EXPLANATION_PROFILE, locale: appLocale(), ...rendered, diagnostics, answerTex: scalar.answer().tex });
}
