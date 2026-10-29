/**
 * The textbook perpendicular of a division point: the line through M parallel to a known perpendicular BF meets
 * the plane at H, is perpendicular to it as a parallel of a perpendicular, and the similar triangles give MH.
 * The fold follows consumed evidence — the similarity, the transfer that consumes it and the foot read from it —
 * never a figure or a task label.
 */
import { tr } from '../../i18n/messages';
import { CONSTRUCTOR_DECLARATION_RULES } from '../definitions/declarations';
import { radToTex, rootValue, valueInContextTex } from '../../math/format';
import { RAD_ONE, radAbs, radSign, radSub } from '../../math/rad';
import type { AppId, Application, Claim, RenderBlock, ReplayedProof } from '../claim/types';
import type { AngleFragmentProfile, AngleTemplateFactory } from './angleTypes';
import { consumedSlots, createMathNames } from './math';

export interface TextbookPerpendicular {
  readonly division: Application;
  readonly similarity: Application;
  readonly normal: Application;
  readonly foot: Application;
}

/** Every similarity whose parallel is transferred into a perpendicular whose foot is then read. */
export function textbookPerpendiculars(proof: ReplayedProof): TextbookPerpendicular[] {
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  const found: TextbookPerpendicular[] = [];
  for (const similarity of proof.applications) {
    const b = similarity.binding;
    if (b.kind !== 'similarity.parallel-division') continue;
    const normal = proof.applications.find(
      (app) => app.binding.kind === 'perpendicular.parallel-normal' && app.premises[0]?.app === similarity.id,
    );
    const foot = proof.applications.find(
      (app) =>
        app.binding.kind === 'projection.foot-plane' &&
        app.binding.point === b.point &&
        app.binding.foot === b.image &&
        normal &&
        app.premises.some((ref) => ref.app === normal.id),
    );
    const division = archive.get(similarity.premises[1]?.app);
    if (
      normal &&
      foot &&
      (division?.binding.kind === 'construction.division' || division?.binding.kind === 'construction.midpoint') &&
      division.binding.point === b.image
    )
      found.push({ division, similarity, normal, foot });
  }
  return found;
}

/** The blocks of one textbook perpendicular are a single step (with the reading of its distance); the rest stay as planned. */
export function groupTextbookBlocks(blocks: readonly RenderBlock[], proof: ReplayedProof): AppId[][] {
  const folds = textbookPerpendiculars(proof).map((fold) => [fold.division, fold.similarity, fold.normal, fold.foot]);
  const groups: AppId[][] = [];
  const joined = new Map<(typeof folds)[number], AppId[]>();
  for (const block of blocks) {
    const ids = block.applications.map((app) => app.id);
    const fold = folds.find((members) => members.some((app) => ids.includes(app.id)));
    if (!fold) groups.push(ids);
    else if (joined.has(fold)) joined.get(fold)!.push(...ids);
    else {
      joined.set(fold, [...ids]);
      groups.push(joined.get(fold)!);
    }
  }
  return groups;
}

/** The perpendicular is one step; reading the distance from its foot is the next. */
export function splitTextbookBlock(block: RenderBlock, proof: ReplayedProof): AppId[][] | null {
  if (!block.grouped || !textbookPerpendiculars(proof).some((fold) => block.applications.includes(fold.normal))) return null;
  const reading = block.applications.filter((app) => app.rule === 'distance.from-foot');
  return [block.applications.filter((app) => !reading.includes(app)), reading]
    .filter((apps) => apps.length)
    .map((apps) => apps.map((app) => app.id));
}

/** Printed rows of the fold: the transfer prints both of its rows, the rest is said by them. */
export const textbookPerpendicularProfile: AngleFragmentProfile = (app) => {
  switch (app.binding.kind) {
    case 'similarity.parallel-division':
      return 1;
    case 'perpendicular.parallel-normal':
      return 2;
    default:
      return null;
  }
};

/** Rows the fold's other applications contribute to the shared profile but do not print inside the fold. */
export const TEXTBOOK_UNPRINTED = { 'similarity.parallel-division': 1, 'construction.division': 1, 'projection.foot-plane': 2 } as const;

export const createTextbookPerpendicularTemplate: AngleTemplateFactory = (snapshot, proof, math) => {
  if (proof.snapshot !== snapshot.id) throw new Error('Textbook perpendicular template needs its checked snapshot');
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  const folds = textbookPerpendiculars(proof);
  const consumed = consumedSlots(proof);
  return (app, context) => {
    if (archive.get(app.id) !== app) throw new Error('Textbook perpendicular template received an application outside its checked proof');
    const fold = folds.find((candidate) => context.block.applications.includes(candidate.normal));
    if (!fold) return null;
    const member = [fold.division, fold.similarity, fold.normal, fold.foot].includes(app);
    const given = app.rule === 'source.admit' || (!app.introduces.length && CONSTRUCTOR_DECLARATION_RULES.includes(app.rule));
    if (!member && !given) return null;
    const names = createMathNames(context.naming, context.onUse);
    const { plain, plainLine, plainPlane, line, uses } = names;
    const b = fold.similarity.binding;
    if (b.kind !== 'similarity.parallel-division' || fold.normal.binding.kind !== 'perpendicular.parallel-normal') return null;
    const { vertex, first, second, point, image } = b;
    const empty = (title = '') => ({ title, lines: [], notes: [], segments: [], planes: [], uses: uses() });
    // The name of the step is taken at its first application; the rest only join it.
    if (app === fold.division) {
      plain(image); // The step draws the foot, so its fragment names it.
      return empty(tr('Перпендикуляр из {{0}}', [plain(point)]));
    }
    // The share of M is a given the step uses; the step itself is not the place to restate it.
    if (given && app.outputs.every((claim, at) => claim.kind === 'division' || !consumed.get(app.id)?.has(at))) return empty();
    if (app !== fold.normal) return empty();
    const premises = math.premises(fold.similarity);
    const share = premises.find(
      (claim): claim is Extract<Claim, { kind: 'division' }> => claim.kind === 'division' && claim.point === point,
    );
    const base = premises.find((claim): claim is Extract<Claim, { kind: 'length-sq' }> => claim.kind === 'length-sq');
    const output = fold.similarity.outputs.find((claim): claim is Extract<Claim, { kind: 'length-sq' }> => claim.kind === 'length-sq');
    if (!share || !base || !output) throw new Error('Textbook perpendicular template needs its checked share and lengths');
    const t = share.a === vertex ? share.t : radSub(RAD_ONE, share.t);
    const plane = fold.normal.binding.plane;
    const angle = radSign(t) < 0 ? tr('по вертикальным углам при {{0}}', [plain(vertex)]) : tr('по общему углу при {{0}}', [plain(vertex)]);
    const perpendicular = plainLine(point, image),
      height = plainLine(first, second);
    return {
      title: '',
      lines: [
        `${line([point, image])}\\parallel ${line([first, second])},\\qquad ${line([point, image])}\\perp (${names.plane(plane)})`,
        `${line([point, image])}=\\dfrac{${line([vertex, point])}}{${line([vertex, first])}}\\cdot ${line([first, second])}=${valueInContextTex(radToTex(radAbs(t)), 'factor')}\\cdot ${valueInContextTex(rootValue(base.value), 'factor')}=${rootValue(output.value).tex}`,
      ],
      notes: [
        tr(
          'Через {{0}} проводим прямую, параллельную {{1}}: она лежит в плоскости {{11}} и пересекает прямую {{2}} в точке {{3}}. Прямая {{4}} параллельна перпендикуляру {{1}}, поэтому тоже перпендикулярна плоскости {{5}}. Прямоугольные треугольники {{6}} и {{7}} подобны ({{8}}), значит, {{4}} : {{1}} = {{9}} : {{10}}.',
          [
            plain(point),
            height,
            plainLine(vertex, second),
            plain(image),
            perpendicular,
            plainPlane(plane),
            [vertex, point, image].map(plain).join(''),
            [vertex, first, second].map(plain).join(''),
            angle,
            plainLine(vertex, point),
            plainLine(vertex, first),
            [vertex, first, second].map(plain).join(''),
          ],
        ),
      ],
      segments: [
        [first, second],
        [vertex, first],
        [point, image],
      ],
      planes: [plane],
      uses: uses(),
    };
  };
};
