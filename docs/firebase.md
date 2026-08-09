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
- **App Check:** reCAPTCHA Enterprise site key также публичен. Hosted-сборка включает его
  только при `VITE_FIREBASE_APP_CHECK_ENABLED=true` и непустом
  `VITE_FIREBASE_APP_CHECK_SITE_KEY`; enforcement переключается отдельно в Firebase Console.

## Как устроено

- **Предохранитель офлайн-режима.** `src/firebase/config.ts` инициализирует Firebase только
  при заданном `VITE_FIREBASE_API_KEY`. Иначе `firebaseReady === false`, `auth`/`db` равны
  `null`, UI входа скрыт. Потребители обязаны проверять `firebaseReady`/`null`.
- **Единственная точка контакта с `firebase/auth`** — `src/auth/authService.ts` (тип
  `AuthUser`, вход по email/Google, verification email, выход). UI и хук работают через
  него, не импортируя `firebase/auth` напрямую. Регистрация email/password сразу отправляет
  письмо; cloud write/delete запускаются только при `emailVerified === true`. Владелец по
  rules сохраняет право чтения своих данных с неподтверждённым token.
- **Текущий пользователь** — хук `useAuth()` (`src/auth/useAuth.ts`), возвращает
  `{ user, status }`, где `status` ∈ `unavailable | loading | signed-in | signed-out`.
  Композируется в `App.tsx` как сессионное состояние, отдельно от reducer'а `store.ts`.
- **Формат данных.** Сцены и account draft хранятся как `DocumentEnvelope` (`src/app/document.ts`) — тот же
  JSON, что в IndexedDB и в export/import, с теми же валидаторами (`src/app/persist.ts`).
  В записи Firestore документ лежит **строкой JSON** в поле `payload`: Firestore не
  поддерживает массив внутри массива, а `scene.faces` — это список списков. Поля, по которым
  идёт список сцен (`title`, `revision`, `updatedAt`, `source`), вынесены рядом отдельно.
  Rules не имеют `JSON.parse`, поэтому содержимое строки нельзя проверить серверно. Внешний
  row строго ограничен allowlist полей и типов, дублирует envelope/payload format+version,
  связывает `documentId`/`shareId` с id пути и ограничивает `payload.toUtf8().size()`.
  Клиент до записи и после чтения повторяет rules-границы revision `1..2147483647` и
  строк времени до 64 байт UTF-8; Rules намеренно не разбирают календарный формат строки.
  После чтения полный документ всё равно проходит `parseDocument`.
- **Cloud-first, offline-capable.** При входе владельцем библиотеки является аккаунт, а
  IndexedDB — его кэш, recovery и очередь. Запись всё равно идёт сначала в локальную
  транзакцию, чтобы сеть не блокировала работу. `device` и каждый `account:<uid>` имеют
  отдельные draft, recovery, scenes, outbox и sync metadata; смена аккаунта только меняет
  namespace. Логика обмена — `CloudSync` в `src/app/cloud.ts`.
- **Авторитетный pull.** Списки и отдельные документы для обмена читаются явно с
  Firestore server. Внутренний SDK-кэш не используется как свидетельство о состоянии
  другого устройства: при недоступном server обмен падает, а локальный outbox сохраняется.
- **`CloudBackend`** — узкий интерфейс между обменом и Firestore: именованные сцены,
  отдельный account draft и share snapshots. `listScenes` возвращает документы, все
  увиденные id и полноту ответа, поэтому corrupt/partial/error не выглядят удалением.
  Чтение share возвращает типизированный outcome `ready / not-found / invalid`; отсутствие
  Firebase-клиента, offline и временная ошибка сети остаются состояниями сессии/UI и не
  выдаются за удалённый снимок. `listPublishedShares` делает обязательный запрос
  `owner == uid` и возвращает только `shareId/title/createdAt`; `deletePublishedShare`
  отзывает снимок удалением.
  Реализация — `src/firebase/firestoreBackend.ts`,
  единственное место, знающее про `firebase/firestore`.
- **Время.** `createdAt`/`updatedAt` принадлежат документу и приходят с устройства — по ним
  идёт сортировка и разрешение расхождений. Серверное `syncedAt` фиксирует приём и на
  поведение не влияет.
- **Статус открытой задачи.** UI запрашивает у repository durable state конкретной записи
  `documentId+revision` (`device / queued / synced / failed`). Ошибка хранится на операции
  outbox, поэтому сбой другой задачи не меняет верхнюю подпись; общий CloudStatus остаётся
  в окне аккаунта.
- **Device-данные после входа.** Они не отправляются автоматически. Раздел «На этом
  устройстве» читает namespace `device`, а «Добавить в аккаунт» создаёт независимую
  именованную копию с новым UUID и не удаляет исходник.
- **Коллекции.** `users/{uid}/scenes/{documentId}` — именованные сцены владельца;
  `users/{uid}/draft/current` — синхронизируемый account draft.
  `shares/{shareId}` — неизменяемые снимки для ссылок: читаются кем угодно, пишутся только
  автором. Публичен только `get` известного id; список доступен владельцу только через
  owner-filtered query. Обновление запрещено, отзыв — удаление владельцем. `shareId`
  случайный и не равен `documentId` (D-023, D-026).
- **Точные пути.** Других документов под `users/{uid}` нет: sync metadata остаётся только
  в IndexedDB, wildcard `users/{uid}/**` запрещён отсутствием matching allow.
- **App Check bootstrap.** `src/firebase/config.ts` активирует reCAPTCHA Enterprise до Auth
  и Firestore только при явном флаге на реальном HTTPS-host. `file:`, localhost/loopback,
  emulator и test безопасно остаются без App Check и без debug bypass.

## Карта файлов

| Файл | Роль |
|---|---|
| `.firebaserc` | привязка к проекту `d-platform-bf8f2` |
| `firebase.json` | hosting (`public: dist`, SPA-rewrite, `app.html` исключён), firestore rules/indexes, эмуляторы |
| `firestore.rules` | точные scene/draft/share paths, verified writes, внешняя schema и byte limit; публичный только share `get` |
| `firestore.indexes.json` | composite indexes не нужны; крупный `payload` исключён из single-field indexes |
| `.env.example` / `.env.local` | шаблон / реальный публичный Firebase и App Check конфиг (второй gitignored) |
| `src/firebase/config.ts` | offline-предохранитель, hosted-only App Check, Auth/Firestore и эмуляторы |
| `src/firebase/firestoreSchema.ts` | общий клиентский UTF-8 лимит payload/title до сетевого вызова |
| `src/firebase/firestore.rules.test.ts` | исполняемый emulator abuse/security suite |
| `src/firebase/firestoreSchema.test.ts` | измеренный тяжёлый валидный документ и запас payload budget |
| `src/auth/authService.ts` | AuthUser, email/Google, verification email/refresh, выход |
| `src/auth/useAuth.ts` | хук `useAuth()` → `{ user, status }` |
| `src/app/repository.ts` | scoped `SceneRepository`, локальный IndexedDB-кэш, recovery, sync metadata и `outbox` |
| `src/app/cloud.ts` | `CloudBackend`, обмен `CloudSync`, состояние синхронизации |
| `src/app/useCloud.ts` | композиция обмена с сессией входа; поводы для запуска обмена |
| `src/app/saveState.ts` | что показать пользователю о сохранности работы |
| `src/app/share.ts` | создание и открытие ссылок: state machine, meaningful-проверка, hash consumption и предел длины |
| `src/firebase/firestoreBackend.ts` | перевод оболочки документа в записи Firestore |
| `src/ui/Account.tsx` | вход, состояние синхронизации и управление опубликованными ссылками |

## Локальная разработка

- **Эмуляторы.** `firebase emulators:start` (Auth+Firestore); в `.env.local` выставить
  `VITE_FIREBASE_EMULATORS=true` — `config.ts` подключится к эмуляторам (порты в
  `firebase.json`), и `npm run dev` не трогает продакшен. App Check при этом всегда выключен.
- **Rules suite:** `npm run test:rules` поднимает только Firestore emulator для demo-project
  и запускает `@firebase/rules-unit-testing`. Проверяются no-auth/foreign/unverified writes,
  unknown path, schema/type/id/UTF-8 limit, owner reads/lists, публичный share get,
  anonymous/unbounded/foreign list, immutable snapshot и revoke ownership.
- **Cloud UI browser suite:**
  `npm exec -- playwright test --config playwright.cloud.config.ts` собирает отдельный
  mode `cloud-e2e` в `dist-cloud-e2e`, не перезаписывая production `dist`, и не обращается
  к Firebase. В нём настоящими остаются Account/Share UI,
  scoped IndexedDB и `CloudSync`, а `src/testing/cloudE2e.ts` реализует только существующие
  Auth/`CloudBackend` интерфейсы. Два независимых compile-time условия — mode
  `cloud-e2e` и `VITE_CLOUD_E2E=true` — не дают seam включиться в обычной production-сборке.
  Покрыты signed-out/signed-in/unverified, верхний durable status против глобальной очереди,
  online-share по умолчанию, offline embedded fallback, публикация/revoke, uid isolation
  без кадра чужого draft и явное device→account копирование.
- **Production live smoke:** отдельный `playwright.live.config.ts` не поднимает локальный
  сервер и не использует fake seam. До входа и любой записи он делает анонимный read-only
  `get` случайного отсутствующего share и допускает mutation-capable часть только после
  успешного App Check exchange для ожидаемых Project ID/App ID. Harness требует
  два verified Email/Password smoke-аккаунта из ignored `.env.live.local` и разовое
  подтверждение mutation-capable запуска. Сценарий покрывает два uid/два устройства,
  account draft и scene sync, offline queue, draft conflict→recovery, public get/list/revoke
  и успешный App Check Enterprise exchange без debug token. Порядок, cleanup и граница
  между готовностью harness и фактическим live результатом описаны в
  [firebase-live-smoke.md](firebase-live-smoke.md).
- **Офлайн-сборка.** `npm run build` без `VITE_FIREBASE_*` даёт `dist/app.html`, который
  работает через `file://` локально, без UI входа. В шеринге «Онлайн» в такой сборке
  отключён; «Данные в адресе» несут документ, но не сам `app.html` и не обещают, что
  получатель откроет адрес без доступной площадки.
- Общие проверки — как в `AGENTS.md`. Playwright собирает страницу с пустым
  `VITE_FIREBASE_API_KEY`, поэтому браузерный прогон не зависит от наличия `.env.local`
  и проверяет офлайновое поведение; облачный слой покрыт модульно поддельным бэкендом.

## Ограничения

- Проект на плане **Spark**: Cloud Functions недоступны, исходящие сетевые запросы наружу
  заблокированы. Серверная логика, которой нужен внешний API, требует плана Blaze или
  внешнего хоста. Вход через VK по этой причине не реализован.
- Регион Firestore выбирается один раз и неизменен.
- Cloud payload ограничен **196 608 байт UTF-8 (192 КиБ)**. Измерительный fixture —
  замкнутая выпуклая 20-гранная призма: 40 вершин, 22 грани, все 780 пар построений,
  780 оформлений и насыщенное условие — **147 313 байт**, запас **33,46%**. Это тяжёлый
  реалистичный документ в product scope, не формальный максимум: валидатор не ограничивает
  длину всех текстов и массивов. Oversized документ продолжает локально сохраняться и
  экспортироваться, но cloud write отклоняется до сети с объяснением.
- App Check снижает автоматизированный abuse, но пользователь с валидными Auth/App Check
  всё ещё может исчерпать Spark quota: собственного rate limiter и per-user hard quota нет.
- `firebase` (клиентский SDK, локальная зависимость, бандлится Vite) и `firebase-tools`
  (глобальный CLI) — разные пакеты. Бинарник CLI лежит в `~/.local/lib/node-v<версия>/bin`;
  путь завязан на версию Node.

## Production rollout и наблюдение

Проект остаётся на Spark. База `(default)` уже создана как Standard/Native в неизменяемом
multi-region `eur3`, защита от удаления включена. `firebase.json` фиксирует database и
location, а текущие `firestore.rules` и `firestore.indexes.json` развернуты после зелёного
emulator suite. Два уникальных административно verified Email/Password smoke-аккаунта
созданы, их реальный вход проверен, credentials лежат только в ignored `.env.live.local`.
Перед каждым следующим релизом emulator suite и deploy повторяются.

Перед первым доступом класса:

1. создать score-based reCAPTCHA Enterprise key для разрешённых hosted domains,
   зарегистрировать web app в App Check, выставить два env-поля и выкатить клиент при
   **выключенном Firestore enforcement**;
2. не менее учебного цикла смотреть App Check metrics (`valid`, `invalid`, `unknown`) и
   отдельно проверить школьные managed browsers, privacy extensions/ad blockers и мобильную
   сеть. Local/offline/CI не должны появляться в production metrics;
3. только после приемлемой доли valid requests включить Firestore enforcement в App Check.
   При массовом отказе сначала вернуть enforcement в monitor/off, исследовать браузеры и
   score threshold, не добавлять production debug token;
4. раз в неделю в Firebase Console → Firestore → Usage проверять reads/writes/deletes/storage,
   в App Check — invalid/unknown requests, в Hosting Usage — storage/data transfer. Перед
   уроком и после релиза сравнивать с обычным baseline; неожиданный рост фиксировать с
   датой/релизом, временно ограничивать публичное использование и при необходимости
   откатывать Hosting/rules. Spark не создаст неограниченный счёт, но исчерпание квоты
   временно отключит облачные функции.

Полезные первичные инструкции: [App Check reCAPTCHA Enterprise](https://firebase.google.com/docs/app-check/web/recaptcha-enterprise-provider),
[Firestore usage/quotas](https://firebase.google.com/docs/firestore/quotas),
[размер хранения](https://firebase.google.com/docs/firestore/storage-size).

## Что ещё не проверено на живой базе

Код облачного слоя написан целиком и покрыт unit-тестами и отдельным browser/integration
прогоном с поддельными внешними границами. База и развернутые rules/indexes теперь есть,
но `FirestoreBackend` ещё не проходил mutation-capable live smoke против настоящего
сервиса. Browser suite доказывает композицию UI + IndexedDB + `CloudSync`, но не реальные
Firebase SDK/Auth token claims, App Check exchange, два физических устройства или сетевые
особенности. Перед первым включением остаётся:

1. настроить App Check observe-mode и выкатить текущий production client на подтверждённый
   Hosting site;
2. прогнать два uid на общем устройстве, account draft на двух устройствах и расхождения
   (для сцены остаются две сцены, для draft удалённая ветка попадает в recovery);
3. пройти observe-then-enforce App Check runbook выше на реальном hosted origin.

Для этого подготовлен fail-closed live harness, но его наличие не меняет статус раздела:
до успешного явного прогона реальные SDK/rules/Auth/App Check остаются непроверенными.

## Не реализовано

Вход через VK; актуальный production deploy на Hosting и CI-джоба.
