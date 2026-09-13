import type { TaskKind } from '../solve/types';
import type { DocumentState } from './document';
import { createShareId, isShareId } from './share';

/** Catalog publications have their own identity and never expose private scene owners. */
export interface PublicProfile {
  publicName: string | null;
}

export const PUBLIC_NAME_MIN_LENGTH = 2;
export const PUBLIC_NAME_MAX_LENGTH = 80;
export const CATALOG_TITLE_MAX_LENGTH = 160;
export const CATALOG_DESCRIPTION_MAX_LENGTH = 1200;
export const CATALOG_PAGE_SIZE = 24;
export const CATALOG_PAGE_MAX_SIZE = 48;

export function normalizePublicName(raw: unknown): string | null {
  if (typeof raw !== 'string' || /[\p{Cc}\p{Cf}]/u.test(raw)) return null;
  const name = raw.normalize('NFC').trim().replace(/\s+/gu, ' ');
  const length = [...name].length;
  return length >= PUBLIC_NAME_MIN_LENGTH && length <= PUBLIC_NAME_MAX_LENGTH ? name : null;
}

export interface CatalogPublication {
  publicationId: string;
  title: string;
  description: string;
  authorName: string | null;
  publishedAt: string;
  taskKind: TaskKind;
  templateId: string | null;
  views: number;
  status: 'published' | 'withdrawn';
}

export interface CatalogDetail extends CatalogPublication {
  payload: DocumentState;
}

export interface CatalogPage {
  publications: CatalogPublication[];
  nextCursor: string | null;
}

export interface CatalogQuery {
  q?: string;
  taskKind?: TaskKind;
  templateId?: string;
  cursor?: string;
  limit?: number;
}

export interface CatalogSubmission {
  publicationId: string;
  title: string;
  description: string;
  payload: DocumentState;
}

export interface CatalogViewResult {
  counted: boolean;
  views: number;
}

export const isPublicationId = isShareId;
export const createPublicationId = createShareId;

export function publicationUrl(publicationId: string): string {
  return `${location.origin}${location.pathname}#p=${publicationId}`;
}

export interface CatalogBackend {
  getProfile(): Promise<PublicProfile>;
  updateProfile(publicName: string): Promise<PublicProfile>;
  listCatalog(query?: CatalogQuery): Promise<CatalogPage>;
  listOwnPublications(query?: CatalogQuery): Promise<CatalogPage>;
  publish(submission: CatalogSubmission): Promise<CatalogDetail>;
  getPublication(id: string): Promise<CatalogDetail>;
  setListed(id: string, listed: boolean): Promise<CatalogDetail>;
  recordView(id: string, token: string): Promise<CatalogViewResult>;
  /** The whole personal list at once: every card in the taskbook needs to know its mark. */
  listFavorites(): Promise<FavoriteEntry[]>;
  setFavorite(target: TaskbookTarget, favorite: boolean): Promise<void>;
  /** Marked publications, ordered by the mark — the built-in list needs no server. */
  listFavoritePublications(query?: CatalogQuery): Promise<CatalogPage>;
  getDiscussion(target: TaskbookTarget, cursor?: string): Promise<TaskbookDiscussion>;
  vote(target: TaskbookTarget, value: TaskbookVote): Promise<SocialSummary>;
  addComment(target: TaskbookTarget, input: { commentId: string; text: string }): Promise<TaskbookComment>;
  deleteComment(target: TaskbookTarget, commentId: string): Promise<void>;
}

export type TaskbookTarget = { source: 'builtin' | 'publication'; id: string };
/** One private mark on a taskbook address; the model around it lives in `favorites.ts`. */
export interface FavoriteEntry {
  source: TaskbookTarget['source'];
  id: string;
  addedAt: string;
}
export type TaskbookVote = -1 | 0 | 1;
export interface SocialSummary {
  likes: number;
  dislikes: number;
  myVote: TaskbookVote;
  commentCount: number;
}
export interface TaskbookComment {
  commentId: string;
  authorName: string | null;
  text: string;
  createdAt: string;
  canDelete: boolean;
}
export interface TaskbookDiscussion {
  summary: SocialSummary;
  comments: TaskbookComment[];
  nextCursor: string | null;
}
export const TASKBOOK_COMMENT_MAX_LENGTH = 2000;
export const TASKBOOK_COMMENTS_PAGE_SIZE = 30;
