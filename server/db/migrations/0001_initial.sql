-- Базовая схема собственного бэкенда: аккаунты, сессии, документы, публикации.
--
-- Правило, по которому расставлены (и не расставлены) ограничения: `CHECK` защищает
-- хранилище — байтовые пределы, диапазоны, безопасные для адреса идентификаторы. Смысл
-- содержимого проверяет `parseDocument` на сервере до записи. Поэтому здесь нет ни одной
-- проверки, которая пыталась бы понять документ.
--
-- Числа в `CHECK` дублируют `src/app/cloudLimits.ts`. Связку держит тест
-- `server/db/migrationLimits.test.ts`: он читает этот файл и сверяет литералы с
-- константами. Кодогенерация SQL сознательно не заводится — тест дешевле.

create table users (
  id           uuid primary key default gen_random_uuid(),
  display_name text,
  -- Почта хранится только для показа: аккаунты не связываются по адресу, поэтому она
  -- не уникальна и не является идентичностью (иначе провайдер, не проверяющий адрес,
  -- позволил бы заявить чужой аккаунт).
  email        text,
  photo_url    text,
  -- Счётчик изменений библиотеки пользователя. Двигается в той же транзакции, что и
  -- запись документа, и решает сразу две задачи: ETag строки (`If-Match`) и курсор
  -- инкрементального pull (`?since=`).
  doc_seq      bigint not null default 0,
  created_at   timestamptz not null default now()
);

create table identities (
  provider         text not null check (provider in ('google', 'vk', 'yandex')),
  provider_user_id text not null,
  user_id          uuid not null references users on delete cascade,
  created_at       timestamptz not null default now(),
  -- Пара «провайдер + идентификатор у провайдера» и есть идентичность. Первичный ключ
  -- по ней запрещает второй аккаунт на тот же внешний профиль.
  primary key (provider, provider_user_id)
);

create table sessions (
  -- В базе лежит только sha256 от 256-битного случайного токена: утечка дампа не даёт
  -- возможности предъявить cookie.
  token_hash bytea primary key,
  user_id    uuid not null references users on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index sessions_by_user on sessions (user_id);
create index sessions_by_expiry on sessions (expires_at);

-- Сцены и account draft — одна таблица с дискриминатором `kind`: у Firestore это были две
-- коллекции только потому, что у draft другой путь, а не потому, что это разные сущности.
create table documents (
  user_id     uuid not null references users on delete cascade,
  kind        text not null check (kind in ('scene', 'draft')),
  document_id text not null check (document_id ~ '^[A-Za-z0-9_-]{1,128}$'),
  -- Значение `users.doc_seq` на момент последней записи этой строки.
  seq         bigint not null,
  -- Tombstone: удалённая сцена остаётся строкой, иначе инкрементальный pull не смог бы
  -- отличить «удалено там» от «не менялось». Draft tombstone не получает никогда.
  deleted_at  timestamptz,
  title       text not null check (octet_length(title) <= 2048),
  revision    int  not null check (revision between 1 and 2147483647),
  -- `created_at`/`updated_at` документа — строки с устройства: по ним идут сортировка и
  -- разрешение расхождений. Серверное время фиксируется отдельно, в `synced_at`.
  created_at  text not null check (octet_length(created_at) <= 64),
  updated_at  text not null check (octet_length(updated_at) <= 64),
  -- Перечисления здесь нет намеренно: колонка денормализована ради списка, авторитет у
  -- `payload`, а `CHECK` со списком значений превратил бы расширение `DocumentSource` в
  -- отказ записи во время выката.
  source      text not null,
  payload     text check (octet_length(payload) <= 1048576),
  synced_at   timestamptz not null default now(),
  primary key (user_id, kind, document_id),
  -- Живая строка обязана нести payload, tombstone обязан быть пуст: место освобождается
  -- сразу, а «удалено, но содержимое ещё лежит» не является достижимым состоянием.
  constraint payload_present_unless_deleted check ((payload is null) = (deleted_at is not null))
);
-- Draft ровно один на пользователя. Инвариант держит частичный индекс, а не код: замена
-- draft — это удаление старой строки и вставка новой в одной транзакции, потому что у
-- draft меняется `documentId`.
create unique index documents_one_draft on documents (user_id) where kind = 'draft' and deleted_at is null;
create index documents_by_seq on documents (user_id, seq);

-- Публикация неизменяема и неотзываема: отметки отзыва нет и не будет, эндпоинта удаления
-- не существует. Ссылка, отданная классу, не может перестать работать посреди урока.
create table shares (
  -- Формат из `isShareId()` (`src/app/share.ts`): 16 символов base64url.
  share_id   text primary key check (share_id ~ '^[A-Za-z0-9_-]{16}$'),
  owner_id   uuid not null references users on delete cascade,
  title      text not null check (octet_length(title) <= 2048),
  payload    text not null check (octet_length(payload) <= 1048576),
  created_at text not null check (octet_length(created_at) <= 64)
);
create index shares_by_owner on shares (owner_id, created_at desc);

-- Неизменяемость обеспечивается базой, а не договорённостью «мы не пишем UPDATE».
create function shares_reject_update() returns trigger language plpgsql as $$
begin
  raise exception 'shares is immutable: published snapshot cannot be updated';
end;
$$;

create trigger shares_no_update before update on shares
  for each row execute function shares_reject_update();
