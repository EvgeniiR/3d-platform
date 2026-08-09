# Выполнение аудита сохранений и шеринга

Источник: локальный аудит `docs/save-share-ux-audit-2026-08-08.md.local`, составленный
для коммита `9818942`. Этот файл хранит только устойчивый прогресс и результаты проверок;
детали каждого пункта и принятые продуктовые решения остаются в аудите.

## Порядок работ

1. [x] A1–A3 — безопасный сценарий ответа и новый document/runtime contract.
2. [x] B1, B2, B4, F2 — account-scoped persistence, draft sync и безопасный remote list.
3. [x] B3, E1–E3 — durable status, сохранение и библиотека задач.
4. [x] C1–C3 — явное создание online/embedded ссылок.
5. [x] D1–D3 — надёжное открытие входящих ссылок.
6. [x] C4, C5 — жизненный цикл публикаций и безопасные rules.
7. [x] F4 — App Check, строгая внешняя схема rules и security tests.
8. [x] F3 — browser/integration покрытие облачного UI.
9. [ ] F1 — production Firebase gate и полный регресс.

Пакеты выполняются последовательно отдельными агентами. Следующий пакет начинается после
ревью diff и обязательных проверок предыдущего.

## Завершённые пакеты

### Корректирующее ревью после F3/F4

- IndexedDB сохраняет последнюю синхронизированную ревизию при локальном обновлении
  именованной задачи: старый remote snapshot больше не превращается в ложную conflict-copy.
- `CloudSync` повторяет проход, если новая операция попала в outbox во время уже идущей
  синхронизации. Ошибка завершает drain, а ожидающее удаление служит локальным tombstone и
  не позволяет устаревшей облачной записи воскреснуть до отправки delete.
- Клиентская запись и чтение используют те же пределы revision и timestamp, что и Rules;
  некорректный online share id отклоняется как invalid до сетевого запроса.
- Обычный Playwright всегда поднимает собственную offline-сборку, а cloud seam собирается
  в отдельный каталог и исключён из production bundle.
- Live harness сначала без входа и записей доказывает ожидаемые Firebase Project ID,
  App ID, Firestore request и App Check exchange. Проверка изоляции второго uid повторяется
  после его заведомо успешной синхронизации.

Эти выводы покрыты unit и browser regression. Production live smoke по-прежнему относится
к незавершённому F1.

Итоговая локальная регрессия после корректирующего ревью:

- `npm run typecheck`, `npm test` и `npm run build` — успешно;
- emulator security suite и отдельный cloud browser suite — успешно;
- полный штатный Playwright для desktop и интерактивной доски — успешно;
- cloud seam в production bundle отсутствует, `git diff --check` — успешно.

### F3

- Отдельная `cloud-e2e` сборка подменяет только внешние Auth и `CloudBackend`; Account/Share
  UI, scoped IndexedDB repository и `CloudSync` остаются настоящими. Gate требует сразу
  Vite mode и env-флаг, а production bundle не содержит seam.
- Browser-сценарии проверяют signed-out/unverified/verified, разделение durable статуса
  текущей ревизии и глобальной очереди, online default/offline embedded fallback,
  публикацию и отзыв, смену uid без кадра чужого draft и явный device-to-account copy.
- Fake не моделирует отдельную конфликтную систему: реальная сеть, SDK/rules/token wiring,
  два устройства и cloud draft conflict остаются live smoke пакета F1.

Проверки после ревью основным агентом:

- `npm run typecheck` — успешно;
- `npm test` — успешно;
- `npm run build` — успешно, seam-маркеры в `dist` отсутствуют;
- `npm exec -- playwright test --config playwright.cloud.config.ts` — успешно;
- `npm exec playwright test e2e/documents.spec.ts` — успешно;
- `git diff --check` — успешно.

### F4

- Firestore закрыт точными путями именованных сцен и `draft/current`; неизвестные
  подколлекции не имеют allow. Записи и удаления требуют подтверждённую почту.
- Rules и клиентский adapter проверяют внешний format/version/id/type contract и предел
  JSON payload 192 КиБ по UTF-8. Внутренняя семантика JSON остаётся честно обозначенной
  клиентской границей, потому что Rules не умеют разбирать JSON-строку.
- Предел измерен валидной замкнутой 20-гранной призмой с 40 вершинами и полным набором
  построений: 147 313 байт, запас 33,46%. Oversized работа остаётся локальной.
- Hosted-only App Check reCAPTCHA Enterprise подготовлен для observe-then-enforce;
  offline/file, localhost, emulator и tests его не включают.
- Добавлен исполняемый emulator abuse-suite и runbook Spark-квот/метрик.

Проверки после ревью основным агентом:

- `npm run typecheck` — успешно;
- `npm test` — успешно;
- `npm run test:rules` — успешно;
- `npm run build` — успешно;
- `npm audit --omit=dev --offline` — production-уязвимостей не найдено;
- `git diff --check` — успешно.

### C4, C5

- Online-share публикуется как отдельный неизменяемый снимок со случайным `shareId`.
  Публично разрешён только точечный `get`; список требует owner-filtered query,
  `update` запрещён, удалить снимок может только владелец.
- Firestore adapter запрашивает публикации с `where('owner', '==', uid)` и сортирует их
  на клиенте, не требуя composite index.
- В аккаунте появился список опубликованных ссылок с состояниями загрузки и ошибки,
  копированием адреса и подтверждаемым необратимым отключением.

Проверки после ревью основным агентом:

- `npm run typecheck` — успешно;
- `npm test` — успешно;
- `npm exec playwright test e2e/documents.spec.ts e2e/layout.spec.ts e2e/targets.spec.ts`
  — успешно;
- `git diff --check` — успешно.

### A1–A3

- `DocumentState` повышен до v6; runtime-поля `expected` и
  `presentation.answerHidden` удалены без миграции прежних документов.
- `expected` остался только oracle в fixtures задачника и тестах решателей.
- Каждый `solve` начинает со скрытого ответа. Раскрытие доступно только в готовом решении
  и не сохраняется в документе или ссылке.
- Удалены предварительный переключатель ответа и настройка ответа в окне шеринга.
- Обновлены README, встроенная справка, архитектура и решения D-016/D-019/D-023/D-024.

Проверки после ревью основным агентом:

- `npm run typecheck` — успешно;
- `npm test` — успешно;
- `npm exec playwright test e2e/documents.spec.ts e2e/solution.spec.ts e2e/targets.spec.ts`
  — успешно;
- `git diff --check` — успешно.

### D1–D3

- Embedded и online-share проходят одну state machine. Чистая стартовая работа заменяется
  автоматически без пустой recovery; meaningful работа остаётся до контекстного выбора
  с названиями входящей и текущей задач.
- После принятия или явного «Оставить текущую» share hash удаляется через
  `history.replaceState` с сохранением pathname/search. Ошибка оставляет hash для retry;
  окончательные состояния дают явное действие очистки адреса.
- Online-fetch различает loading, unavailable client, offline/temporary error, not found,
  invalid и ready. Локальная ошибка применения хранит уже загруженный снимок и позволяет
  повторить без сети.

Проверки после ревью основным агентом:

- `npm run typecheck` — успешно;
- `npm test` — успешно;
- `npm exec playwright test e2e/documents.spec.ts e2e/targets.spec.ts` — успешно;
- `git diff --check` — успешно.

### C1–C3

- До создания ссылки выбран явный режим «Онлайн / Данные в адресе». Онлайн становится
  значением по умолчанию только при доступных publisher, аккаунте и сети; причина
  недоступности показана без hover.
- Embedded-адрес описан точно: он содержит документ, но не приложение и не гарантирует
  открытие без сети. При отказе онлайн-публикации доступен явный embedded fallback.
- Длина embedded URL проверяется до результата. Адрес длиннее `LONG_LINK_LIMIT` не
  показывается и не копируется; предлагаются онлайн-публикация или экспорт JSON-файла.

Проверки после ревью основным агентом:

- `npm run typecheck` — успешно;
- `npm test` — успешно;
- `npm exec playwright test e2e/documents.spec.ts e2e/layout.spec.ts e2e/targets.spec.ts`
  — успешно;
- `git diff --check` — успешно.

### B3, E1–E3

- Верхний статус вычисляется из durable state конкретных `documentId + revision` и
  различает device, queued, synced и failed. Ошибка закрепляется за outbox-операцией
  текущей версии; действие в статусе запускает retry.
- Первая запись называется «Добавить в мои задачи» и спрашивает имя. Именованная задача
  обновляется одним действием «Сохранить изменения»; Ctrl/Cmd+S повторяет основной flow,
  а копия остаётся отдельной задачей с новым UUID.
- Окно «Задачи» разделено верхними вкладками «Мои задачи» и «Задачник». В «Моих» видны
  текущая работа, именованные задачи, recovery и отдельные device-записи.
- Device draft/scene добавляется в account namespace только явным действием, с новым UUID
  и свободным именем; оригинал не удаляется.

Проверки после ревью основным агентом:

- `npm run typecheck` — успешно;
- `npm test` — успешно;
- `npm exec playwright test e2e/documents.spec.ts e2e/layout.spec.ts e2e/targets.spec.ts`
  — успешно;
- `git diff --check` — успешно.

### B1, B2, B4, F2

- IndexedDB и memory repository разделены на `device` и `account:<uid>` для draft,
  recovery, именованных сцен, outbox и sync metadata. Смена Auth remount-ит всю
  документную сессию и не очищает кэш другого namespace.
- Стартовая гидрация account scope ждёт Auth и начальный cloud pull; фоновый pull не
  заменяет открытую работу, а сохраняет конкурирующий remote draft в recovery.
- Account draft синхронизируется отдельным документом `users/{uid}/draft/current`.
  Ожидающие `put-draft` атомарно сворачиваются до последнего снимка своего namespace.
- `CloudBackend.listScenes` возвращает валидные документы, все увиденные path id и
  признак полноты. Удаление по отсутствию выполняется только для полного списка;
  corrupt, partial и error не удаляют исправную локальную сцену.
- Device-данные не отправляются автоматически; явный перенос остаётся частью следующего
  пользовательского пакета.

Проверки после ревью основным агентом:

- `npm run typecheck` — успешно;
- `npm test` — успешно;
- `npm exec playwright test e2e/documents.spec.ts` — успешно;
- `git diff --check` — успешно.

## Внешние gates

F1 создал Standard/Native базу `(default)` проекта `d-platform-bf8f2` в неизменяемом
multi-region `eur3` с защитой от удаления. `firebase.json` закрепляет database/location;
текущие rules и indexes развернуты после зелёного emulator suite. Два Hosting site и
ожидаемый Web App ID подтверждены read-only. Локальный env содержит Firebase web config,
но не App Check config.

Подготовлен fail-closed live harness без fake seam: deployed HTTPS bundle, реальные
Auth/Firestore SDK, deployed rules и App Check; два verified uid и два чистых browser
context; scene/draft sync, offline очередь, draft conflict/recovery, public share/list/revoke.
Credentials читаются только из ignored `.env.live.local`, артефакты браузера выключены,
а запуск требует разового `LIVE_FIREBASE_RUN=d-platform-bf8f2`. Без него harness ожидаемо
завершается ошибкой до браузера и не считается пройденным.

Два уникальных административно verified smoke-аккаунта созданы, реальный вход обоих
проверен, credentials хранятся только в ignored `.env.live.local`. Для завершения F1
остаются внешние действия владельца: подтвердить Hosting target, настроить App Check
observe-mode, deploy production client, выполнить live harness и проверить метрики. До
этих действий пункт F1 остаётся незавершённым.
