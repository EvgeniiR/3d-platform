/**
 * Единая точка инициализации Firebase — с «предохранителем».
 *
 * Приложение задумано как самодостаточное и офлайновое: собранный dist/app.html
 * открывается двойным кликом без сервера и интернета. Поэтому Firebase здесь —
 * опциональный онлайн-слой, а не обязательный фундамент.
 *
 * Если VITE_FIREBASE_API_KEY не задан (офлайн-сборка, форк без секретов, CI без
 * ключей) — ничего не инициализируется, экспортируемые auth/db равны null, а
 * `firebaseReady` — false. Каждый потребитель обязан это проверять и вести себя как
 * раньше: без входа и облачных сохранений, чисто локально. Так один и тот же код
 * работает и как офлайн-страница, и как онлайн-приложение.
 */
import { initializeApp, getApps, getApp, type FirebaseApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, type Auth } from 'firebase/auth';
import { getFirestore, connectFirestoreEmulator, type Firestore } from 'firebase/firestore';

/** Firebase доступен только если задан хотя бы API-ключ клиентского конфига. */
export const firebaseReady = Boolean(import.meta.env.VITE_FIREBASE_API_KEY);

function readConfig() {
  return {
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
    storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    appId: import.meta.env.VITE_FIREBASE_APP_ID,
  };
}

// getApps().length — защита от повторной инициализации при HMR в dev-режиме.
export const app: FirebaseApp | null = firebaseReady
  ? getApps().length
    ? getApp()
    : initializeApp(readConfig())
  : null;

export const auth: Auth | null = app ? getAuth(app) : null;
export const db: Firestore | null = app ? getFirestore(app) : null;

/**
 * Локальная разработка против эмуляторов вместо продакшена — включается флагом
 * VITE_FIREBASE_EMULATORS=true в .env.local. Порты совпадают с firebase.json.
 * Флаг на модуле не даёт подключиться дважды при HMR.
 */
let emulatorsConnected = false;
if (auth && db && import.meta.env.VITE_FIREBASE_EMULATORS === 'true' && !emulatorsConnected) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
  emulatorsConnected = true;
}
