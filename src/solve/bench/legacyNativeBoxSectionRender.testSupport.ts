/** Detached V1 rendering, using the shared teaching machinery and single final tail. */
import { appLocale } from '../../i18n/locale';
import { buildRenderPlan, renderProof } from '../claim/render';
import type { ProofSnapshot, RenderPlan, RenderPolicy, ReplayedProof, RuleRegistry } from '../claim/types';
import { withoutRestatedLines } from '../restatedLines';
import type { NativeSectionRulePlan } from '../sections/nativeSectionRuleRender';
import { sectionRenderRoot, sectionRenderingFromProof } from '../sections/sectionRendering';
import { createTeachingTemplate } from '../sections/teachingTemplate';
import type { SectionPlanRecipe } from '../sections/types';
import {
  nativeBoxSectionExplanationModel,
  NATIVE_BOX_SECTION_PROFILE,
  type SectionExplanationProfile,
} from './legacyNativeBoxSectionExplanation.testSupport';

// Retired narration belongs only to these detached bilingual renderer controls.
const historicalEnglish: Readonly<Record<string, string>> = {
  'Указанные размеры относятся к рёбрам исходного параллелепипеда. Равные сонаправленные рёбра имеют равные длины; смежные рёбра перпендикулярны, а боковое ребро перпендикулярно основанию.':
    'These dimensions belong to edges of the original cuboid. Equal codirected edges have equal lengths; adjacent edges are perpendicular, and a lateral edge is perpendicular to the base.',
  'Определяющие точки лежат в секущей плоскости. Прямая через две её точки лежит в ней. Через точку плоскости проводим параллель к этой прямой; вся параллель, а значит и указанная вершина, лежит в плоскости.':
    'The defining points lie in the cutting plane. The line through two of its points lies in the plane. A parallel through a point of the plane lies in it, so the indicated vertex also lies in the plane.',
  'Две точки лежат в основании, а третья вне его, поэтому они неколлинеарны. Равные сонаправленные противоположные стороны невырожденного четырёхугольника задают параллелограмм.':
    'Two points lie in the base and the third lies outside it, so they are noncollinear. Equal codirected opposite sides of a nondegenerate quadrilateral determine a parallelogram.',
  'На каждой пересечённой грани указан полный отрезок пересечения. Неколлинеарные вершины и замкнутая цепь этих отрезков определяют всё сечение выпуклого многогранника.':
    'Each intersected face contributes its complete intersection segment. Noncollinear vertices and a closed chain of these segments determine the whole section of the convex polyhedron.',
  'Прямая, перпендикулярная плоскости, перпендикулярна каждой прямой этой плоскости. Доказанный параллелограмм с прямым углом является прямоугольником.':
    'A line perpendicular to a plane is perpendicular to every line in that plane. A proved parallelogram with a right angle is a rectangle.',
  'Площадь доказанного прямоугольника равна произведению длин двух смежных сторон. Его контур совпадает с полным сечением, поэтому полученная площадь является площадью сечения.':
    'The area of the proved rectangle is the product of two adjacent side lengths. Its contour is the complete section, so this is the area of the section.',
  'Размеры и свойства параллелепипеда': 'Cuboid dimensions and properties',
  'Точки секущей плоскости': 'Points of the cutting plane',
  '{{0}}{{1}}{{2}}{{3}} — параллелограмм': '{{0}}{{1}}{{2}}{{3}} — parallelogram',
  '{{0}}{{1}}{{2}}{{3}} — прямоугольник': '{{0}}{{1}}{{2}}{{3}} — rectangle',
};

export function renderLegacyNativeBoxSection(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  rules: RuleRegistry,
  recipe: Pick<SectionPlanRecipe, 'question' | 'cycle'>,
  _policy: RenderPolicy,
  suppliedPlan?: RenderPlan | NativeSectionRulePlan,
  fixedNames: Readonly<Record<string, string>> = {},
  profile: SectionExplanationProfile = NATIVE_BOX_SECTION_PROFILE,
) {
  sectionRenderRoot(proof, recipe);
  if (profile !== NATIVE_BOX_SECTION_PROFILE) throw Error('Unknown section explanation profile');
  if (suppliedPlan && 'kind' in suppliedPlan && suppliedPlan.kind === 'native-section-rule-plan')
    throw Error('A native rule display plan cannot be used as an ordinary application plan');
  const sourceModel = nativeBoxSectionExplanationModel(snapshot, proof, profile);
  const localize = (source: string): string => (appLocale() === 'en' ? (historicalEnglish[source] ?? source) : source);
  const strictModel = {
    ...sourceModel,
    stages: sourceModel.stages.map((stage) => ({ ...stage, title: localize(stage.title), note: localize(stage.note) })),
  };
  const plan = buildRenderPlan(snapshot, proof, rules, {
    policy: {
      id: profile,
      priority: (apps) => strictModel.stageOf.get(apps[0].id)!,
      partition: () => strictModel.stages.map((stage) => stage.applications),
      split: (block) => [block.applications.map((app) => app.id)],
    },
  });
  const complete = renderProof(snapshot, proof, plan, createTeachingTemplate(snapshot, proof, strictModel), fixedNames);
  const rendered = { ...complete, steps: withoutRestatedLines(complete.steps) };
  return sectionRenderingFromProof(snapshot, proof, recipe, plan, rendered);
}
