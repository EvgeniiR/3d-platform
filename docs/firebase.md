# Firebase: аутентификация, облачные сохранения, хостинг

Firebase — опциональный онлайн-слой поверх офлайнового по умолчанию приложения: вход в
аккаунт (email+пароль, Google) и облачные сохранения сцен в Firestore, веб-версия на
Firebase Hosting. Без конфигурации Firebase приложение работает локально, как самодостаточная
офлайн-страница.

## Проект и окружение

- **Project ID:** `d-platform-bf8f2` (в `.firebaserc`).
- **Web-приложение:** App ID `1:970564444031:web:a3ff5847f3fbad85d8844a`.
- **Провайдеры входа** (Authentication → Sign-in method): Email/Password, Google.
- **Firestore:** база и регион ещё не заданы. Регион выбирается один раз и неизменен; у
  Firebase нет региона в России.
- **Конфиг** (`VITE_FIREBASE_*`) — публичные клиентские ключи, не секреты: доступ
  ограничивают Firestore-правила и Auth. Реальные значения в `.env.local` (gitignored),
  шаблон в `.env.example`. Получить заново:
  `firebase apps:sdkconfig WEB 1:970564444031:web:a3ff5847f3fbad85d8844a`.

## Как устроено

- **Предохранитель офлайн-режима.** `src/firebase/config.ts` инициализирует Firebase только
  при заданном `VITE_FIREBASE_API_KEY`. Иначе `firebaseReady === false`, `auth`/`db` равны
  `null`, UI входа скрыт. Потребители обязаны проверять `firebaseReady`/`null`.
- **Единственная точка контакта с `firebase/auth`** — `src/auth/authService.ts` (тип
  `AuthUser`, вход по email/Google, выход). UI и хук работают через него, не импортируя
  `firebase/auth` напрямую.
- **Текущий пользователь** — хук `useAuth()` (`src/auth/useAuth.ts`), возвращает
  `{ user, status }`, где `status` ∈ `unavailable | loading | signed-in | signed-out`.
  Композируется в `App.tsx` как сессионное состояние, отдельно от reducer'а `store.ts`.
- **Формат данных.** Сцены хранятся как `DocumentEnvelope` (`src/app/document.ts`) — тот же
  JSON, что в IndexedDB и в export/import, с теми же валидаторами (`src/app/persist.ts`).
  В записи Firestore документ лежит **строкой JSON** в поле `payload`: Firestore не
  поддерживает массив внутри массива, а `scene.faces` — это список списков. Поля, по которым
  идёт список сцен (`title`, `revision`, `updatedAt`, `source`), вынесены рядом отдельно.
- **Локальное хранилище остаётся основным.** Облако — слой поверх него, а не замена:
  запись идёт сначала в IndexedDB и очередь `outbox`, отправка происходит потом (D-022).
  Логика обмена — `CloudSync` в `src/app/cloud.ts`, она проверяется тестами без сети.
- **`CloudBackend`** — узкий интерфейс между обменом и Firestore: `putScene`, `deleteScene`,
  `listScenes`, `publishShare`, `fetchShare`. Реализация — `src/firebase/firestoreBackend.ts`,
  единственное место, знающее про `firebase/firestore`.
- **Время.** `createdAt`/`updatedAt` принадлежат документу и приходят с устройства — по ним
  идёт сортировка и разрешение расхождений. Серверное `syncedAt` фиксирует приём и на
  поведение не влияет.
- **Коллекции.** `users/{uid}/scenes/{documentId}` — рабочие сцены владельца.
  `shares/{shareId}` — неизменяемые снимки для ссылок: читаются кем угодно, пишутся только
  автором. `shareId` случайный и не равен `documentId` (D-023).

## Карта файлов

| Файл | Роль |
|---|---|
| `.firebaserc` | привязка к проекту `d-platform-bf8f2` |
| `firebase.json` | hosting (`public: dist`, SPA-rewrite, `app.html` исключён), firestore rules/indexes, эмуляторы |
| `firestore.rules` | `users/{uid}/**` — строго по `request.auth.uid`; `shares/{shareId}` — публичное чтение, запись только владельцем |
| `firestore.indexes.json` | пустой — запросы индексируются автоматически |
| `.env.example` / `.env.local` | шаблон / реальный публичный конфиг (второй gitignored) |
| `src/firebase/config.ts` | инициализация с предохранителем; экспорт `firebaseReady`, `app`, `auth`, `db`; эмуляторы по флагу |
| `src/auth/authService.ts` | обёртка над `firebase/auth`: `AuthUser`, вход email/Google, выход |
| `src/auth/useAuth.ts` | хук `useAuth()` → `{ user, status }` |
| `src/app/repository.ts` | интерфейс `SceneRepository`, локальный IndexedDB-адаптер и очередь `outbox` |
| `src/app/cloud.ts` | `CloudBackend`, обмен `CloudSync`, состояние синхронизации |
| `src/app/useCloud.ts` | композиция обмена с сессией входа; поводы для запуска обмена |
| `src/app/saveState.ts` | что показать пользователю о сохранности работы |
| `src/app/share.ts` | ссылки на сцену: облачный снимок и встроенная форма |
| `src/firebase/firestoreBackend.ts` | перевод оболочки документа в записи Firestore |
| `src/ui/Account.tsx` | кнопка аккаунта, вход и состояние синхронизации |

## Локальная разработка

- **Эмуляторы.** `firebase emulators:start` (Auth+Firestore); в `.env.local` выставить
  `VITE_FIREBASE_EMULATORS=true` — `config.ts` подключится к эмуляторам (порты в
  `firebase.json`), и `npm run dev` не трогает продакшен.
- **Офлайн-сборка.** `npm run build` без `VITE_FIREBASE_*` даёт `dist/app.html`, который
  работает через `file://` локально, без UI входа.
- Общие проверки — как в `AGENTS.md`. Playwright собирает страницу с пустым
  `VITE_FIREBASE_API_KEY`, поэтому браузерный прогон не зависит от наличия `.env.local`
  и проверяет офлайновое поведение; облачный слой покрыт модульно поддельным бэкендом.

## Ограничения

- Проект на плане **Spark**: Cloud Functions недоступны, исходящие сетевые запросы наружу
  заблокированы. Серверная логика, которой нужен внешний API, требует плана Blaze или
  внешнего хоста. Вход через VK по этой причине не реализован.
- Регион Firestore выбирается один раз и неизменен.
- `firebase` (клиентский SDK, локальная зависимость, бандлится Vite) и `firebase-tools`
  (глобальный CLI) — разные пакеты. Бинарник CLI лежит в `~/.local/lib/node-v<версия>/bin`;
  путь завязан на версию Node.

## Что ещё не проверено на живой базе

Код облачного слоя написан целиком и покрыт тестами с поддельным бэкендом, но база
Firestore ещё не создана (регион не выбран), поэтому `FirestoreBackend` ни разу не работал
против настоящего сервиса. Перед первым включением стоит:

1. создать базу и выбрать регион (выбирается один раз и неизменен);
2. выкатить `firestore.rules` и проверить их эмулятором: чужое поддерево `users/{uid}`
   недоступно, `shares/{shareId}` читается без входа;
3. прогнать сценарий «сохранил — вышел — вошёл на другом устройстве» и сценарий расхождения
   (правка в двух местах даёт две сцены, а не потерю одной);
4. проверить размер записи на самой тяжёлой сцене: лимит документа Firestore — 1 МиБ.

## Не реализовано

Вход через VK; деплой на Hosting и CI-джоба; создание базы Firestore.
