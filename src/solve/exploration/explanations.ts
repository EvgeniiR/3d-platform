/** Performed school steps reuse the ordinary templates on their original checked applications. */
import { appLocale, type AppLocale } from '../../i18n/locale';
import { tr } from '../../i18n/messages';
import { dimensionalEquationTex, PLAIN_SCALE, scaleLabelPlain, type MeasureScale } from '../../math/dimension';
import { radToTex, rootValue } from '../../math/format';
import { factKey, immutable, stableKey } from '../claim/identity';
import type { Application, Claim, EvidenceRef, NamingContext, ReplayedProof } from '../claim/types';
import { createElementaryMetricTemplate } from '../templates/elementaryMetric';
import { createMathNames, createMathTemplate } from '../templates/math';
import type { ApqMacro, ApqProjection } from './apqProjection';
import type { ExplorationStepExplanation } from './types';

/** This view only selects a checked dependency closure for presentation; it is not a new certificate. */
function actionView(proof: ReplayedProof, root: EvidenceRef): ReplayedProof {
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  const retained = new Set<string>();
  const visit = (ref: EvidenceRef) => {
    const app = archive.get(ref.app);
    if (!app || !app.outputs[ref.output] || factKey(app.outputs[ref.output]) !== ref.fact)
      throw Error('Explanation needs an original checked output');
    if (retained.has(app.id)) return;
    retained.add(app.id);
    app.premises.forEach(visit);
  };
  visit(root);
  return { ...proof, root, applications: proof.applications.filter((app) => retained.has(app.id)) };
}

/** Called privately after session readiness, with the actual macro of one compatible proof world. */
export function explainPerformedApq(
  projection: ApqProjection,
  macro: ApqMacro,
  known: ReadonlySet<string>,
  locale: AppLocale,
  scale: MeasureScale = PLAIN_SCALE,
): ExplorationStepExplanation {
  if (appLocale() !== locale || !projection.macros.includes(macro)) throw Error('Explanation binding changed');
  if (!macro.requires.every((port) => known.has(factKey(port.claim)))) throw Error('Explanation has an unproved premise');
  const { snapshot, proof } = projection.checked;
  if (snapshot.id !== projection.world || proof.snapshot !== snapshot.id) throw Error('Explanation has a foreign proof world');
  const app = proof.applications.find((entry) => entry.id === macro.selectedOutput.app);
  if (!app || macro.applications.length !== 1 || macro.applications[0] !== app.id) throw Error('Explanation has no checked application');
  const claimAt = (ref: EvidenceRef): Claim => {
    const found = proof.applications.find((entry) => entry.id === ref.app)?.outputs[ref.output];
    if (!found || factKey(found) !== ref.fact) throw Error('Explanation output binding changed');
    return found;
  };
  if (stableKey(app.premises) !== stableKey(macro.requires.map((port) => port.ref))) throw Error('Explanation premise roles changed');
  for (const port of [...macro.requires, ...macro.produces])
    if (stableKey(claimAt(port.ref)) !== stableKey(port.claim)) throw Error('Explanation claim binding changed');
  if (!macro.produces.some((port) => stableKey(port.ref) === stableKey(macro.selectedOutput)))
    throw Error('Explanation target output is inactive');
  const names = Object.fromEntries(Object.entries(snapshot.points).map(([id, point]) => [id, point.name ?? point.preferredName ?? '']));
  const naming: NamingContext = {
    names,
    point(id) {
      if (!names[id] || !proof.points[id]) throw Error('Explanation point is outside its checked world');
      return { id, name: names[id], position: proof.points[id] };
    },
    plane() {
      throw Error('APQ explanations do not introduce planes');
    },
    planeRef() {
      throw Error('APQ explanations do not introduce planes');
    },
    forApplication() {
      return naming;
    },
  };
  const { tex, plain, line } = createMathNames(naming);
  const area = (ids: readonly string[]) => `S_{${ids.map(tex).join('')}}`;
  const factTex = (claim: Claim, result = false): string => {
    if (claim.kind === 'length-sq')
      return result
        ? dimensionalEquationTex(`${line(claim.segment)}=${rootValue(claim.value).tex}`, 1, scale)
        : `${line(claim.segment)}^{2}=${radToTex(claim.value)}`;
    if (claim.kind === 'triangle-area-sq') {
      const equation = `${area(claim.triangle)}=${rootValue(claim.value).tex}`;
      return result ? dimensionalEquationTex(equation, 2, scale) : equation;
    }
    if (claim.kind === 'division')
      return `${tex(claim.point)}\\in(${line([claim.a, claim.b])}),\\quad \\frac{${line([claim.a, claim.point])}}{${line([claim.a, claim.b])}}=${radToTex(claim.t)}`;
    throw Error('Unsupported APQ explanation premise');
  };
  const lines: string[] = [],
    notes: string[] = [];
  const append = (target: EvidenceRef, application: Application) => {
    const view = actionView(proof, target),
      math = createMathTemplate(snapshot, view);
    const context = { block: { id: application.id, applications: [application], dependsOn: [] }, naming };
    const fragment = application.rule.startsWith('metric.')
      ? createElementaryMetricTemplate(snapshot, view, math)(application, context)
      : math.renderApplication(application, context);
    if (!fragment?.lines.length || !fragment.notes.length) throw Error('Missing checked school explanation');
    lines.push(...fragment.lines);
    notes.push(...fragment.notes);
  };
  // A root-specific view activates only this macro's proved ports, never unused raw cooutputs.
  for (const port of macro.produces) {
    if (port.ref.app !== app.id) throw Error('Explanation has a foreign cooutput');
    append(port.ref, app);
  }
  if (app.binding.kind === 'area.edge-scale') {
    const binding = app.binding;
    const output = claimAt(macro.selectedOutput);
    if (output.kind !== 'triangle-area-sq') throw Error('Explanation needs its area output');
    const end = output.triangle.includes(binding.a) ? binding.a : binding.b;
    notes.splice(
      0,
      notes.length,
      tr(
        'Основания {{0}} и {{1}} лежат на одной прямой; высота из вершины {{2}} общая. Поэтому отношение площадей равно отношению длин этих оснований.',
        [[end, binding.point].map(plain).join(''), [binding.a, binding.b].map(plain).join(''), plain(binding.fixed)],
        locale,
      ),
    );
    const parent = macro.requires[1].claim;
    if (parent.kind !== 'triangle-area-sq') throw Error('Explanation needs its consumed parent area');
    lines.unshift(
      `\\frac{${area(output.triangle)}}{${area(parent.triangle)}}=\\frac{${line([end, binding.point])}}{${line([binding.a, binding.b])}}`,
    );
  }
  if (scale.kind !== 'plain')
    notes.unshift(
      tr(
        'В промежуточных формулах длины выражены в единицах {{0}}, площади — в {{0}}². Последнее равенство возвращает размерную величину.',
        [scaleLabelPlain(scale, 1)],
        locale,
      ),
    );
  if (app.rule === 'area.heron')
    notes.push(tr('Площадь треугольника положительна, поэтому из её квадрата извлекаем положительный корень.', [], locale));
  // Heron's ordinary fragment keeps S² exact; an interactive completed area action also states S.
  if (app.rule === 'area.heron' || scale.kind !== 'plain')
    for (const port of macro.produces) {
      const result = factTex(port.claim, true);
      if (lines.at(-1) !== result) lines.push(result);
    }
  if (appLocale() !== locale) throw Error('Explanation locale changed');
  return immutable({ note: [...new Set(notes)].join(' '), premises: macro.requires.map((port) => factTex(port.claim)), lines });
}
