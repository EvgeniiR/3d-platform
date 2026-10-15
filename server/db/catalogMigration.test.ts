import { readFile } from 'node:fs/promises';
import { expect, it } from 'vitest';
import {
  normalizePublicName,
  CATALOG_TITLE_MAX_LENGTH,
  CATALOG_DESCRIPTION_MAX_LENGTH,
  TASKBOOK_COMMENT_MAX_LENGTH,
} from '../../src/app/catalog';
import { PgliteDatabase } from '../testing/pgliteDatabase';

it('upgrades populated private sharing without publishing existing shares or manufacturing public names', async () => {
  const db = await PgliteDatabase.createInMemory();
  try {
    for (const file of ['0001_initial.sql', '0002_share_payloads.sql', '0003_shares_outlive_accounts.sql', '0004_tombstone_horizon.sql']) {
      await db.exec(await readFile(new URL(`./migrations/${file}`, import.meta.url), 'utf8'));
    }
    const inserted = await db.query<{ id: string }>(
      "insert into users (email, email_verified) values ('teacher@example.test', true) returning id",
    );
    const owner = inserted.rows[0].id;
    await db.query("insert into share_payloads (payload_hash, payload) values (sha256(convert_to('snapshot', 'UTF8')), 'snapshot')");
    await db.query(
      "insert into shares (share_id, owner_id, title, payload_hash, created_at) values ('abcdefghijklmnop', $1, 'Сцена', sha256(convert_to('snapshot', 'UTF8')), '2026-01-01')",
      [owner],
    );
    for (const file of ['0005_catalog.sql', '0006_taskbook_discussion.sql']) {
      await db.exec(await readFile(new URL(`./migrations/${file}`, import.meta.url), 'utf8'));
    }
    expect((await db.query('select public_name from users')).rows).toEqual([{ public_name: null }]);
    expect((await db.query('select * from catalog_publications')).rowCount).toBe(0);
    expect((await db.query('select * from taskbook_targets')).rowCount).toBe(0);
    expect((await db.query('select * from catalog_view_receipts')).rowCount).toBe(0);
    expect((await db.query('select s.share_id, p.payload from shares s join share_payloads p using (payload_hash)')).rows).toEqual([
      { share_id: 'abcdefghijklmnop', payload: 'snapshot' },
    ]);
    await expect(db.query("update shares set title = 'Changed'")).rejects.toThrow('immutable');
    await db.query('delete from users where id = $1', [owner]);
    expect((await db.query('select owner_id from shares')).rows).toEqual([{ owner_id: null }]);
  } finally {
    await db.close();
  }
});

it('keeps catalog SQL text boundaries aligned with shared validation over Unicode lengths', async () => {
  const db = await PgliteDatabase.createInMemory();
  try {
    await db.exec(await readFile(new URL('./migrations/0001_initial.sql', import.meta.url), 'utf8'));
    await db.exec(await readFile(new URL('./migrations/0002_share_payloads.sql', import.meta.url), 'utf8'));
    await db.exec(await readFile(new URL('./migrations/0005_catalog.sql', import.meta.url), 'utf8'));
    await db.exec(await readFile(new URL('./migrations/0006_taskbook_discussion.sql', import.meta.url), 'utf8'));
    const row = (await db.query<{ id: string }>("insert into users (email) values ('teacher@example.test') returning id")).rows[0];
    for (const length of [1, 2, 3, 79, 80, 81]) {
      const name = '😀'.repeat(length);
      const attempt = db.query('update users set public_name = $2 where id = $1', [row.id, name]);
      if (normalizePublicName(name)) await expect(attempt).resolves.toMatchObject({ rowCount: 1 });
      else await expect(attempt).rejects.toThrow();
    }
    await db.query("insert into share_payloads (payload_hash, payload) values (sha256(convert_to('snapshot', 'UTF8')), 'snapshot')");
    const insert = (id: string, title: string, description: string) =>
      db.query(
        "insert into catalog_publications (publication_id, owner_id, title, description, payload_hash, task_kind) values ($1, $2, $3, $4, sha256(convert_to('snapshot', 'UTF8')), 'angle-lines')",
        [id, row.id, title, description],
      );
    await expect(
      insert('abcdefghijklmnop', '😀'.repeat(CATALOG_TITLE_MAX_LENGTH), '😀'.repeat(CATALOG_DESCRIPTION_MAX_LENGTH)),
    ).resolves.toMatchObject({ rowCount: 1 });
    await expect(insert('1234567890123456', '😀'.repeat(CATALOG_TITLE_MAX_LENGTH + 1), '')).rejects.toThrow();
    await expect(insert('1234567890123456', 'Title', '😀'.repeat(CATALOG_DESCRIPTION_MAX_LENGTH + 1))).rejects.toThrow();
    await db.query("insert into taskbook_targets (source, target_id) values ('builtin', 'test-task')");
    const insertComment = (id: string, text: string) =>
      db.query(
        "insert into taskbook_comments (comment_id, source, target_id, owner_id, text) values ($1, 'builtin', 'test-task', $2, $3)",
        [id, row.id, text],
      );
    await expect(insertComment('abcdefghijklmnop', '😀'.repeat(TASKBOOK_COMMENT_MAX_LENGTH))).resolves.toMatchObject({ rowCount: 1 });
    await expect(insertComment('1234567890123456', '😀'.repeat(TASKBOOK_COMMENT_MAX_LENGTH + 1))).rejects.toThrow();
  } finally {
    await db.close();
  }
});
