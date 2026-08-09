import { readFile } from 'node:fs/promises';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import firebase from 'firebase/compat/app';
import 'firebase/compat/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import { CLOUD_PAYLOAD_MAX_BYTES } from './firestoreSchema';

const emulatorHost = process.env.FIRESTORE_EMULATOR_HOST;
const describeWithEmulator = emulatorHost ? describe : describe.skip;
let environment: RulesTestEnvironment;

function verified(uid: string) {
  return environment.authenticatedContext(uid, {
    email: `${uid}@example.test`,
    email_verified: true,
  }).firestore();
}

function unverified(uid: string) {
  return environment.authenticatedContext(uid, {
    email: `${uid}@example.test`,
    email_verified: false,
  }).firestore();
}

function envelope(documentId: string, overrides: Record<string, unknown> = {}) {
  return {
    format: 'stereometry-envelope',
    version: 1,
    payloadFormat: 'stereometry-document',
    payloadVersion: 6,
    documentId,
    revision: 1,
    createdAt: '2026-08-09T00:00:00.000Z',
    updatedAt: '2026-08-09T00:00:00.000Z',
    source: 'user',
    title: 'Сцена',
    // Rules не умеют JSON.parse: семантика этой строки — клиентская граница.
    payload: '{"format":"stereometry-document","version":6}',
    syncedAt: firebase.firestore.FieldValue.serverTimestamp(),
    ...overrides,
  };
}

function share(shareId: string, owner: string, overrides: Record<string, unknown> = {}) {
  return {
    format: 'stereometry-share',
    version: 1,
    payloadFormat: 'stereometry-document',
    payloadVersion: 6,
    shareId,
    createdAt: '2026-08-09T00:00:00.000Z',
    title: 'Публикация',
    payload: '{"format":"stereometry-document","version":6}',
    owner,
    publishedAt: firebase.firestore.FieldValue.serverTimestamp(),
    ...overrides,
  };
}

async function seedShare(shareId = 'AbCdEfGhIjKlMnOp', owner = 'alice'): Promise<void> {
  await environment.withSecurityRulesDisabled(async (context) => {
    await context.firestore().doc(`shares/${shareId}`).set(share(shareId, owner));
  });
}

describeWithEmulator('Firestore abuse/security rules', () => {
  beforeAll(async () => {
    const [host, portText] = (emulatorHost as string).split(':');
    environment = await initializeTestEnvironment({
      projectId: 'demo-d-platform-rules',
      firestore: {
        host,
        port: Number(portText),
        rules: await readFile(new URL('../../firestore.rules', import.meta.url), 'utf8'),
      },
    });
  });

  beforeEach(async () => {
    await environment.clearFirestore();
  });

  afterAll(async () => {
    await environment.cleanup();
  });

  it('запрещает user write без Auth', async () => {
    const db = environment.unauthenticatedContext().firestore();
    await environment.withSecurityRulesDisabled(async (context) => {
      await context.firestore().doc('users/alice/scenes/scene-0').set(envelope('scene-0'));
    });
    await assertFails(db.doc('users/alice/scenes/scene-0').get());
    await assertFails(db.doc('users/alice/scenes/scene-1').set(envelope('scene-1')));
  });

  it('не даёт читать или писать чужой uid', async () => {
    const alice = verified('alice');
    const bob = verified('bob');
    await assertSucceeds(alice.doc('users/alice/scenes/scene-1').set(envelope('scene-1')));
    await assertFails(bob.doc('users/alice/scenes/scene-2').set(envelope('scene-2')));
    await assertFails(bob.doc('users/alice/scenes/scene-1').get());
  });

  it('разрешает владельцу чтение, но запрещает запись с неподтверждённой почтой', async () => {
    await environment.withSecurityRulesDisabled(async (context) => {
      await context.firestore().doc('users/alice/scenes/scene-1').set(envelope('scene-1'));
    });
    const db = unverified('alice');
    await assertSucceeds(db.doc('users/alice/scenes/scene-1').get());
    await assertFails(db.doc('users/alice/scenes/scene-2').set(envelope('scene-2')));
  });

  it('запрещает неизвестный account path', async () => {
    const db = verified('alice');
    await assertFails(db.doc('users/alice/metadata/sync').set({ revision: 1 }));
    await assertFails(db.doc('users/alice/draft/other').set(envelope('scene-1')));
  });

  it('запрещает extra field и неверный внешний тип', async () => {
    const db = verified('alice');
    await assertFails(db.doc('users/alice/scenes/scene-1').set(envelope('scene-1', { extra: true })));
    await assertFails(db.doc('users/alice/scenes/scene-1').set(envelope('scene-1', { revision: '1' })));
  });

  it('считает предел payload в UTF-8 bytes', async () => {
    const db = verified('alice');
    await assertSucceeds(db.doc('users/alice/scenes/scene-1').set(envelope('scene-1', {
      payload: 'я'.repeat(CLOUD_PAYLOAD_MAX_BYTES / 2),
    })));
    await assertFails(db.doc('users/alice/scenes/scene-2').set(envelope('scene-2', {
      payload: `${'я'.repeat(CLOUD_PAYLOAD_MAX_BYTES / 2)}я`,
    })));
  });

  it('запрещает несовпадающий documentId, но принимает непрозрачную JSON-строку допустимого размера', async () => {
    const db = verified('alice');
    await assertFails(db.doc('users/alice/scenes/scene-1').set(envelope('scene-2')));
    await assertSucceeds(db.doc('users/alice/scenes/scene-1').set(envelope('scene-1', { payload: 'not-json' })));
  });

  it('разрешает owner list сцен и точный account draft', async () => {
    const db = verified('alice');
    await assertSucceeds(db.doc('users/alice/scenes/scene-1').set(envelope('scene-1')));
    await assertSucceeds(db.collection('users/alice/scenes').get());
    await assertSucceeds(db.doc('users/alice/draft/current').set(envelope('draft-document')));
    await assertSucceeds(db.doc('users/alice/draft/current').get());
  });

  it('разрешает публичный get известного snapshot', async () => {
    await seedShare();
    const db = environment.unauthenticatedContext().firestore();
    await assertSucceeds(db.doc('shares/AbCdEfGhIjKlMnOp').get());
    await assertFails(db.doc('shares/not-a-share-id').get());
  });

  it('запрещает anonymous, unbounded и foreign list, разрешая owner-filtered list', async () => {
    await seedShare();
    const anonymous = environment.unauthenticatedContext().firestore();
    const alice = verified('alice');
    const bob = verified('bob');
    await assertFails(anonymous.collection('shares').get());
    await assertFails(alice.collection('shares').get());
    await assertFails(bob.collection('shares').where('owner', '==', 'alice').get());
    await assertSucceeds(alice.collection('shares').where('owner', '==', 'alice').get());
  });

  it('запрещает update snapshot и delete не владельцем', async () => {
    await seedShare();
    const alice = verified('alice');
    const bob = verified('bob');
    await assertFails(alice.doc('shares/AbCdEfGhIjKlMnOp').update({ title: 'Новое имя' }));
    await assertFails(bob.doc('shares/AbCdEfGhIjKlMnOp').delete());
    await assertSucceeds(alice.doc('shares/AbCdEfGhIjKlMnOp').delete());
  });
});
