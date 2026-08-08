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
- **Выбор бэкенда хранилища** — через `createSceneRepository` в `src/app/repository.ts`:
  это точка расширения, реализующая интерфейс `SceneRepository`. Приложение не зависит от
  конкретной реализации.

## Карта файлов

| Файл | Роль |
|---|---|
| `.firebaserc` | привязка к проекту `d-platform-bf8f2` |
| `firebase.json` | hosting (`public: dist`, SPA-rewrite, `app.html` исключён), firestore rules/indexes, эмуляторы |
| `firestore.rules` | доступ строго по `request.auth.uid == {uid}` в `users/{uid}/**` |
| `firestore.indexes.json` | пустой — запросы индексируются автоматически |
| `.env.example` / `.env.local` | шаблон / реальный публичный конфиг (второй gitignored) |
| `src/firebase/config.ts` | инициализация с предохранителем; экспорт `firebaseReady`, `app`, `auth`, `db`; эмуляторы по флагу |
| `src/auth/authService.ts` | обёртка над `firebase/auth`: `AuthUser`, вход email/Google, выход |
| `src/auth/useAuth.ts` | хук `useAuth()` → `{ user, status }` |
| `src/app/repository.ts` | интерфейс `SceneRepository` и `createSceneRepository` |

## Локальная разработка

- **Эмуляторы.** `firebase emulators:start` (Auth+Firestore); в `.env.local` выставить
  `VITE_FIREBASE_EMULATORS=true` — `config.ts` подключится к эмуляторам (порты в
  `firebase.json`), и `npm run dev` не трогает продакшен.
- **Офлайн-сборка.** `npm run build` без `VITE_FIREBASE_*` даёт `dist/app.html`, который
  работает через `file://` локально, без UI входа.
- Общие проверки — как в `AGENTS.md`.

## Ограничения

- Проект на плане **Spark**: Cloud Functions недоступны, исходящие сетевые запросы наружу
  заблокированы. Серверная логика, которой нужен внешний API, требует плана Blaze или
  внешнего хоста. Вход через VK по этой причине не реализован.
- Регион Firestore выбирается один раз и неизменен.
- `firebase` (клиентский SDK, локальная зависимость, бандлится Vite) и `firebase-tools`
  (глобальный CLI) — разные пакеты. Бинарник CLI лежит в `~/.local/lib/node-v<версия>/bin`;
  путь завязан на версию Node.

## Не реализовано

Вход через VK; Firestore-реализация `SceneRepository` и облачное сохранение; создание базы
Firestore; деплой на Hosting и CI-джоба; UI входа в интерфейсе.
