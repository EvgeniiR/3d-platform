/** Fresh arena-bound section witness authority; source-only receipts use a distinct issuer. */
import { appLocale, type AppLocale } from '../../i18n/locale';
import { decodeFiniteSupportModel, type FiniteSupportModel } from '../claim/finiteSupportArena';
import type { PresentationRecord } from '../claim/presentationFinalize';
import type { ApplicationStore, Candidate, ObjectiveRating, ReplayedProof, SearchLimits } from '../claim/types';
import type { Solution } from '../types';
import type { SectionPlanRecipe } from './types';
import { sectionRootValueProfileView, type SectionRootValueProfile, type SectionRootValueProfileView } from './sectionRootValueProfile';
import { prepareSectionIncumbent, type SectionIncumbentLimits } from './sectionIncumbentCore';
export type { SectionIncumbentLimits } from './sectionIncumbentCore';

export interface SectionIncumbentEmbedding {
  readonly profile: 'current-section-incumbent-v1';
}
export interface SectionIncumbentRequest {
  readonly profile: SectionRootValueProfile;
  readonly recipe: SectionPlanRecipe;
  readonly candidate: Candidate;
  /** Exactly the selected candidate Applications; an archive is not donated into the arena. */
  readonly store: ApplicationStore;
  readonly replayLimits?: Partial<SearchLimits>;
}
export interface SectionIncumbentView {
  readonly profile: SectionRootValueProfile;
  readonly rootProfile: SectionRootValueProfileView;
  readonly recipe: SectionPlanRecipe;
  readonly proof: ReplayedProof;
  readonly membership: { readonly status: 'decoded-original-arena'; readonly model: FiniteSupportModel };
  readonly replayDomain: {
    readonly provenance: 'owned-declared-current-section-defaults-v1';
    readonly baseline: SearchLimits;
    readonly limits: SearchLimits;
  };
  readonly rating: Readonly<ObjectiveRating>;
  readonly cost: number;
  readonly features: Readonly<{ ideas: number; transitions: number; arithmetic: number; construction: number }>;
  readonly repeatedFactApplications: number;
  readonly publication: {
    readonly profile: 'current-default-section-v1';
    readonly locale: AppLocale;
    readonly solution: Solution;
    readonly audit: PresentationRecord;
    readonly local: PresentationRecord;
  };
  readonly factUniverseBound: 'not-certified';
  readonly grammarCompleteness: 'not-certified';
  readonly optimization: 'not-authorized-by-incumbent-alone';
}
export type SectionIncumbentResult =
  | { readonly status: 'embedded'; readonly incumbent: SectionIncumbentEmbedding }
  | { readonly status: 'unsupported'; readonly reason: string }
  | { readonly status: 'inconclusive'; readonly reason: string };
const embeddings = new WeakMap<
  SectionIncumbentEmbedding,
  { readonly view: SectionIncumbentView; readonly valid: () => boolean; readonly runtime: unknown }
>();
/** Only evidence issued by the original arena-bound replay/rating/publication path is accepted. */
export function sectionIncumbentEmbeddingView(handle: SectionIncumbentEmbedding): SectionIncumbentView {
  const owned = embeddings.get(handle);
  if (!owned || !owned.valid()) throw Error('Unknown or changed current section incumbent');
  return owned.view;
}
export function embedSectionIncumbent(
  request: SectionIncumbentRequest,
  overrides: Partial<SectionIncumbentLimits> = {},
): SectionIncumbentResult {
  try {
    const profile = request.profile,
      rootProfile = sectionRootValueProfileView(profile),
      locale = appLocale();
    const current = () => sectionRootValueProfileView(profile) === rootProfile;
    const prepared = prepareSectionIncumbent(
      { ...request, rootProfile },
      {
        current,
        membership(model) {
          const result = decodeFiniteSupportModel(rootProfile.arena, model);
          return result.status === 'decoded' ? { status: 'accepted', evidence: result } : result;
        },
      },
      overrides,
    );
    if (prepared.status !== 'prepared') return prepared;
    const valid = () => current() && appLocale() === locale;
    if (!valid()) return { status: 'unsupported', reason: 'Source/profile/locale changed during publication' };
    const view: SectionIncumbentView = Object.freeze({
      ...prepared.view,
      profile,
      rootProfile,
      membership: Object.freeze({ status: 'decoded-original-arena', model: prepared.view.membership.model }),
    });
    const incumbent: SectionIncumbentEmbedding = Object.freeze({ profile: 'current-section-incumbent-v1' });
    embeddings.set(incumbent, { view, valid, runtime: prepared.runtime });
    return { status: 'embedded', incumbent };
  } catch (error) {
    return { status: 'unsupported', reason: error instanceof Error ? error.message : String(error) };
  }
}
