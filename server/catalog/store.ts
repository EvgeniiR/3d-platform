import type { CatalogDetail, CatalogPage, CatalogPublication, CatalogViewResult, PublicProfile } from '../../src/app/catalog';
import type { Database, Queryable } from '../db/database';
import { ApiError } from '../errors';
import { sha256 } from '../shares/shareRecord';
import type { ParsedCatalogQuery, ParsedCatalogSubmission } from './record';

export async function readProfile(db: Queryable, ownerId: string): Promise<PublicProfile> {
  const result = await db.query<{ public_name: string | null }>('select public_name from users where id = $1', [ownerId]);
  return { publicName: result.rows[0]?.public_name ?? null };
}

export async function requirePublicName(db: Queryable, ownerId: string): Promise<void> {
  if (!(await readProfile(db, ownerId)).publicName) {
    throw new ApiError(
      409,
      'profile-required',
      'Укажите публичное имя в профиле. Оно будет подписью ко всем вашим публикациям и комментариям.',
    );
  }
}

function publicationNotFound(): ApiError {
  return new ApiError(404, 'not-found', 'Такой публикации нет в задачнике.');
}

interface PublicationRow {
  publication_id: string;
  title: string;
  description: string;
  public_name: string | null;
  published_at: Date;
  task_kind: CatalogPublication['taskKind'];
  template_id: string | null;
  views: number;
  listed: boolean;
}
const COLUMNS = 'c.publication_id, c.title, c.description, u.public_name, c.published_at, c.task_kind, c.template_id, c.views, c.listed';
function metadata(row: PublicationRow): CatalogPublication {
  return {
    publicationId: row.publication_id,
    title: row.title,
    description: row.description,
    authorName: row.public_name,
    publishedAt: row.published_at.toISOString(),
    taskKind: row.task_kind,
    templateId: row.template_id,
    views: row.views,
    status: row.listed ? 'published' : 'withdrawn',
  };
}

const LISTED = 'c.listed and c.owner_id is not null';
const PUBLIC_ORDER = 'c.published_at desc, c.publication_id desc';

export async function countListed(db: Queryable) {
  const result = await db.query<{ total: string }>(`select count(*) as total from catalog_publications c where ${LISTED}`);
  return Number(result.rows[0].total);
}

export async function listedIds(db: Queryable, limit: number, offset: number) {
  const result = await db.query<{ id: string }>(
    `select c.publication_id as id from catalog_publications c
    where ${LISTED} order by ${PUBLIC_ORDER} limit $1 offset $2`,
    [limit, offset],
  );
  return result.rows.map((row) => row.id);
}

export async function listedSummaries(db: Queryable, limit: number, offset: number) {
  const result = await db.query<{ id: string; title: string; author: string | null }>(
    `select c.publication_id as id,c.title,u.public_name as author
    from catalog_publications c left join users u on u.id=c.owner_id
    where ${LISTED} order by ${PUBLIC_ORDER} limit $1 offset $2`,
    [limit, offset],
  );
  return result.rows;
}

export async function readPublication(db: Queryable, id: string): Promise<CatalogDetail> {
  const item = await findPublication(db, id, 'link');
  if (!item) throw publicationNotFound();
  return item;
}

export async function findPublication(db: Queryable, id: string, access: 'link' | 'listed'): Promise<CatalogDetail | undefined> {
  const result = await db.query<PublicationRow & { payload: string }>(
    `select ${COLUMNS}, p.payload from catalog_publications c
     left join users u on u.id = c.owner_id join share_payloads p on p.payload_hash = c.payload_hash
     where c.publication_id = $1 ${access === 'listed' ? 'and ' + LISTED : ''}`,
    [id],
  );
  if (!result.rows[0]) return;
  const row = result.rows[0];
  return { ...metadata(row), payload: JSON.parse(row.payload) as CatalogDetail['payload'] };
}

export async function listPublications(db: Queryable, query: ParsedCatalogQuery, ownerId: string | null): Promise<CatalogPage> {
  const result = await db.query<PublicationRow>(
    `select ${COLUMNS} from catalog_publications c left join users u on u.id = c.owner_id
     where (($1::uuid is null and ${LISTED}) or c.owner_id = $1)
       and ($2::text = '' or position(lower($2) in lower(c.title || ' ' || c.description || ' ' || coalesce(u.public_name, ''))) > 0)
       and ($3::text is null or c.task_kind = $3)
       and ($4::text is null or c.template_id = $4)
       and ($5::timestamptz is null or (c.published_at, c.publication_id) < ($5, $6::text))
     order by ${PUBLIC_ORDER} limit $7`,
    [ownerId, query.q, query.taskKind, query.templateId, query.cursor?.at ?? null, query.cursor?.publicationId ?? null, query.limit + 1],
  );
  const publications = result.rows.slice(0, query.limit).map(metadata);
  const last = publications.at(-1);
  const nextCursor =
    result.rows.length > query.limit && last
      ? Buffer.from(JSON.stringify([last.publishedAt, last.publicationId, query.fingerprint])).toString('base64url')
      : null;
  return { publications, nextCursor };
}

/**
 * The teacher's own marked publications, ordered by the mark rather than by the date the
 * author published them: the list answers "what did I put aside", and its first row must
 * be the one just marked.
 *
 * A withdrawn publication stays in the list. Its known address keeps working, and a mark
 * is a known address; the card says it left the shared taskbook instead of vanishing from
 * a list the teacher assembled by hand.
 */
export async function listFavoritePublications(db: Queryable, query: ParsedCatalogQuery, ownerId: string): Promise<CatalogPage> {
  const result = await db.query<PublicationRow & { added_at: Date }>(
    `select ${COLUMNS}, f.added_at from catalog_publications c
     left join users u on u.id = c.owner_id
     join taskbook_favorites f
       on f.user_id = $1 and f.source = 'publication' and f.target_id = c.publication_id
     where ($2::text = '' or position(lower($2) in lower(c.title || ' ' || c.description || ' ' || coalesce(u.public_name, ''))) > 0)
       and ($3::text is null or c.task_kind = $3)
       and ($4::text is null or c.template_id = $4)
       and ($5::timestamptz is null or (f.added_at, c.publication_id) < ($5, $6::text))
     order by f.added_at desc, c.publication_id desc limit $7`,
    [ownerId, query.q, query.taskKind, query.templateId, query.cursor?.at ?? null, query.cursor?.publicationId ?? null, query.limit + 1],
  );
  const rows = result.rows.slice(0, query.limit);
  const last = rows.at(-1);
  const nextCursor =
    result.rows.length > query.limit && last
      ? Buffer.from(JSON.stringify([last.added_at.toISOString(), last.publication_id, query.fingerprint])).toString('base64url')
      : null;
  return { publications: rows.map(metadata), nextCursor };
}

export async function publishCatalog(db: Database, ownerId: string, publication: ParsedCatalogSubmission): Promise<CatalogDetail> {
  return db.transaction(async (tx) => {
    await tx.query('select id from users where id = $1 for update', [ownerId]);
    await requirePublicName(tx, ownerId);
    const { publicationId, title, description, payloadHash, payload, taskKind, templateId } = publication;
    const same = async () => {
      const result = await tx.query<{ same: boolean }>(
        `select (owner_id is not distinct from $2 and title = $3 and description = $4 and payload_hash = $5) as same
         from catalog_publications where publication_id = $1`,
        [publicationId, ownerId, title, description, payloadHash],
      );
      return result.rows[0]?.same;
    };
    const conflict = () =>
      new ApiError(409, 'publication-exists', 'Адрес уже занят другой публикацией. Повторите публикацию с новым адресом.');
    const existing = await same();
    if (existing === false) throw conflict();
    if (existing === true) return readPublication(tx, publicationId);
    await tx.query('insert into share_payloads (payload_hash, payload) values ($1, $2) on conflict do nothing', [payloadHash, payload]);
    const inserted = await tx.query(
      `insert into catalog_publications (publication_id, owner_id, title, description, payload_hash, task_kind, template_id)
       values ($1, $2, $3, $4, $5, $6, $7) on conflict do nothing returning publication_id`,
      [publicationId, ownerId, title, description, payloadHash, taskKind, templateId],
    );
    // Throwing inside the transaction also rolls back a payload inserted by a losing request.
    if (!inserted.rowCount && !(await same())) throw conflict();
    return readPublication(tx, publicationId);
  });
}

export async function setPublicationListed(db: Database, ownerId: string, id: string, listed: boolean): Promise<CatalogDetail> {
  return db.transaction(async (tx) => {
    const result = await tx.query(
      'update catalog_publications set listed = $3 where publication_id = $1 and owner_id = $2 returning publication_id',
      [id, ownerId, listed],
    );
    if (!result.rowCount) throw publicationNotFound();
    return readPublication(tx, id);
  });
}

export async function recordPublicationView(db: Database, id: string, viewerId: string | null, token: string): Promise<CatalogViewResult> {
  return db.transaction(async (tx) => {
    const found = await tx.query<{ owner_id: string | null; views: number; view_day: string }>(
      `select owner_id, views, (now() at time zone 'UTC')::date::text as view_day
       from catalog_publications where publication_id = $1 for update`,
      [id],
    );
    const row = found.rows[0];
    if (!row) throw publicationNotFound();
    if (viewerId !== null && row.owner_id === viewerId) return { counted: false, views: row.views };
    const receipt = await tx.query(
      `insert into catalog_view_receipts (publication_id, view_day, token_hash)
       values ($1, $2, $3) on conflict do nothing returning publication_id`,
      [id, row.view_day, sha256(`${id}\n${row.view_day}\n${token}`)],
    );
    if (!receipt.rowCount) return { counted: false, views: row.views };
    const updated = await tx.query<{ views: number }>(
      'update catalog_publications set views = least(views + 1, 9007199254740991) where publication_id = $1 returning views',
      [id],
    );
    return { counted: updated.rows[0].views > row.views, views: updated.rows[0].views };
  });
}

/** Keep the current and previous UTC day; totals are independent of receipts. */
export async function collectViewReceipts(db: Queryable): Promise<number> {
  const result = await db.query(`delete from catalog_view_receipts where view_day < (now() at time zone 'UTC')::date - 1`);
  return result.rowCount;
}
