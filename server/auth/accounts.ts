/**
 * Аккаунт: адрес почты и способы в него войти.
 *
 * Идентичность здесь — **подтверждённый адрес почты**, а не запись у провайдера. Учитель
 * входит паролем, Google или Яндекс ID и обязан попасть в одну и ту же библиотеку: адрес —
 * единственное, что у этих трёх путей общее.
 *
 * Отсюда главное правило модуля, от которого зависит вся безопасность входа: **сливается
 * только подтверждённое с подтверждённым**. Наш адрес считается подтверждённым, если по
 * ссылке из письма перешли; адрес провайдера — если провайдер назвал его проверенным.
 * Слияние по неподтверждённому адресу — известный способ захвата: достаточно завести
 * аккаунт на чужую почту у провайдера, который её не проверяет, и войти в чужую
 * библиотеку. Неподтверждённый адрес не даёт прав ни на что, включая сам адрес.
 */

import type { Database, Queryable } from '../db/database';
import { normalizeEmail } from './email';
import type { ProviderName, ProviderProfile } from './oauthProviders';

export interface AccountUser {
  readonly uid: string;
  readonly email: string;
  readonly emailVerified: boolean;
  /** Заведён ли пароль. У аккаунта, созданного входом через провайдера, его нет. */
  readonly hasPassword: boolean;
  /** Привязанные внешние способы входа — для показа в окне аккаунта. */
  readonly providers: readonly ProviderName[];
}

export interface AccountRecord {
  readonly id: string;
  readonly email: string;
  readonly emailVerified: boolean;
  readonly passwordHash: string | null;
}

interface AccountRow {
  readonly id: string;
  readonly email: string;
  readonly email_verified: boolean;
  readonly password_hash: string | null;
}

function toRecord(row: AccountRow): AccountRecord {
  return {
    id: row.id,
    email: row.email,
    emailVerified: row.email_verified,
    passwordHash: row.password_hash,
  };
}

export async function findByEmail(db: Queryable, email: string): Promise<AccountRecord | null> {
  const found = await db.query<AccountRow>(
    'select id, email, email_verified, password_hash from users where lower(email) = lower($1)',
    [normalizeEmail(email)],
  );
  const row = found.rows[0];
  return row ? toRecord(row) : null;
}

export async function findById(db: Queryable, userId: string): Promise<AccountRecord | null> {
  const found = await db.query<AccountRow>(
    'select id, email, email_verified, password_hash from users where id = $1',
    [userId],
  );
  const row = found.rows[0];
  return row ? toRecord(row) : null;
}

/**
 * Заводит аккаунт по адресу. Ни пароля, ни подтверждения у него пока нет: и то и другое
 * появится, когда владелец ящика перейдёт по ссылке из письма. До этого войти таким
 * аккаунтом нельзя, и прав на адрес он не имеет.
 *
 * `null` — адрес занят; решение, что ответить, принимает маршрут, и оно одинаково для
 * занятого и свободного адреса (иначе форма превращается в способ проверять, есть ли у
 * человека здесь аккаунт).
 */
export async function createPasswordAccount(db: Queryable, email: string): Promise<string | null> {
  // `on conflict` вместо проверки перед вставкой: между `select` и `insert` адрес успевает
  // занять параллельный запрос — двойной щелчок по кнопке этого достаточно, — и тогда
  // нарушение уникальности вылетало бы наружу как `500 «не удалось связаться с облаком»`.
  // Условие уникальности задано выражением (`users_email` по `lower(email)`), поэтому
  // конфликт называется тем же выражением.
  const created = await db.query<{ id: string }>(
    'insert into users (email, email_verified) values ($1, false)'
    + ' on conflict (lower(email)) do nothing returning id',
    [normalizeEmail(email)],
  );
  return created.rows[0]?.id ?? null;
}

/**
 * Вход через провайдера. Возвращает идентификатор аккаунта, в который попал учитель.
 *
 * Четыре случая, и порядок между ними существенный:
 *
 * 1. Эта запись провайдера уже привязана — вход в свой аккаунт, ничего не меняется.
 * 1а. Запись свободна, а запрос пришёл с действующей сессией — учитель добавляет себе
 *    способ входа в **свой** аккаунт. Проверять адрес здесь не нужно и нечем: доказательства
 *    дают сессия и согласие у провайдера, а не совпадение почты.
 * 2. Провайдер назвал адрес подтверждённым, и такой адрес у нас есть. Если тот аккаунт
 *    тоже подтверждён — привязываем к нему: оба доказательства владения настоящие, это
 *    один человек. Если тот аккаунт **не** подтверждён, значит адрес занят тем, кто
 *    владение не доказал; настоящий владелец забирает его, а чужой пароль обнуляется —
 *    иначе заведённый на чужую почту пароль остался бы вторым ключом от библиотеки.
 * 3. Иначе — новый аккаунт.
 *
 * Провайдер, не подтвердивший адрес, не сливается ни с чем и в занятый адрес не проходит:
 * для него остаётся только третий случай, а при занятом адресе — отказ по уникальности,
 * который маршрут показывает как невозможность войти этим способом.
 */
export async function findOrCreateOAuthUser(
  db: Database,
  provider: ProviderName,
  profile: ProviderProfile,
  sessionUserId: string | null = null,
): Promise<string> {
  return db.transaction(async (tx) => {
    const linked = await tx.query<{ user_id: string }>(
      'select user_id from identities where provider = $1 and provider_user_id = $2',
      [provider, profile.providerUserId],
    );
    const existingIdentity = linked.rows[0];
    if (existingIdentity) return existingIdentity.user_id;

    // Учитель уже внутри аккаунта и добавляет себе способ входа. Адрес здесь ни при чём:
    // владение аккаунтом доказывает сессия, владение записью у провайдера — только что
    // пройденное согласие. Это единственный путь привязать провайдера, который адрес не
    // подтверждает, — без него такой учитель терял бы кнопку «Через Google» навсегда.
    if (sessionUserId !== null) {
      await tx.query(
        'insert into identities (provider, provider_user_id, user_id) values ($1, $2, $3)',
        [provider, profile.providerUserId, sessionUserId],
      );
      return sessionUserId;
    }

    const email = normalizeEmail(profile.email);
    const sameAddress = profile.emailVerified ? await findByEmail(tx, email) : null;

    if (sameAddress) {
      // Адрес забирает тот, кто доказал владение: всё, чем мог войти прежний держатель,
      // перестаёт существовать. Своя запись добавляется после очистки.
      await claimUnverifiedAccount(tx, sameAddress.id);
      await tx.query(
        'insert into identities (provider, provider_user_id, user_id) values ($1, $2, $3)',
        [provider, profile.providerUserId, sameAddress.id],
      );
      return sameAddress.id;
    }

    const created = await tx.query<{ id: string }>(
      'insert into users (email, email_verified) values ($1, $2) returning id',
      [email, profile.emailVerified],
    );
    const userId = created.rows[0].id;
    await tx.query(
      'insert into identities (provider, provider_user_id, user_id) values ($1, $2, $3)',
      [provider, profile.providerUserId, userId],
    );
    return userId;
  });
}

/**
 * Адрес переходит к тому, кто доказал владение.
 *
 * Вызывается в обоих местах, где недоказанный держатель адреса вытесняется настоящим
 * владельцем: при входе через провайдера, подтвердившего адрес, и при переходе по ссылке
 * из письма. Забирается всё, чем прежний держатель мог бы войти, — пароль и привязанные
 * записи провайдеров: он завёл их на чужой ящик, и владения ими не доказал никто.
 *
 * Оставить хоть один такой способ — значит оставить чужому человеку ключ от библиотеки,
 * то есть не сделать ничего. Именно это и было дырой: подтверждение адреса настоящим
 * владельцем прежде **узаконивало** пароль того, кто занял адрес первым.
 *
 * Для уже подтверждённого аккаунта не делает ничего: там доказательство владения есть, и
 * отбирать нечего. Отдельной функции «просто пометить адрес подтверждённым» нет намеренно:
 * подтверждение и появляется ровно в этот момент — когда владелец ящика задаёт пароль.
 */
export async function claimUnverifiedAccount(db: Queryable, userId: string): Promise<void> {
  const claimed = await db.query<{ id: string }>(
    'update users set email_verified = true, password_hash = null where id = $1 and email_verified = false returning id',
    [userId],
  );
  if (claimed.rows.length === 0) return;

  await db.query('delete from identities where user_id = $1', [userId]);
}

/**
 * Ставит новый пароль. Сессии не трогает: их судьбу решает вызывающий, и решает по-разному
 * — при восстановлении чужие сессии обязаны умереть, при обычной смене пароля свою текущую
 * сессию учитель терять не должен.
 */
export async function setPassword(db: Queryable, userId: string, passwordHash: string): Promise<void> {
  await db.query('update users set password_hash = $2 where id = $1', [userId, passwordHash]);
}

/**
 * Убирает брошенные заготовки аккаунтов.
 *
 * «Пришлите ссылку» на незнакомый адрес заводит строку `users` заранее — без пароля, без
 * подтверждения и без привязок. Если по ссылке так и не перешли, она остаётся навсегда, а
 * заводить такие строки может кто угодно, зная чужой адрес. Через сутки заготовка теряет
 * смысл: ссылка живёт час, и позже по ней уже не войти.
 *
 * Удаляется только то, чем нельзя воспользоваться ни одним способом: адрес не подтверждён,
 * пароля нет, привязок нет. Аккаунт, у которого есть хоть одна дверь, не трогается никогда,
 * даже пустой, — за ней может быть библиотека.
 *
 * Ещё два условия оборонительные, и оба про возраст строки. `created_at` — это время
 * заведения, а не последней просьбы: повторное «пришлите ссылку» переиспользует ту же
 * строку, и трёхдневная заготовка со свежим письмом иначе исчезала бы вместе с токеном,
 * выданным минуту назад. Пока непогашенный токен есть, заготовка не брошена. Документы же
 * не появляются у аккаунта, в который нельзя войти, — но если такое состояние всё-таки
 * возникнет из-за ошибки где-то ещё, уборка не должна доводить его до потери работы.
 */
export async function deleteAbandonedAccounts(db: Queryable, olderThanMs: number): Promise<number> {
  const deleted = await db.query<{ id: string }>(
    'delete from users where email_verified = false and password_hash is null'
    + ' and created_at < $1'
    + ' and not exists (select 1 from identities where identities.user_id = users.id)'
    + ' and not exists (select 1 from email_tokens where email_tokens.user_id = users.id)'
    + ' and not exists (select 1 from documents where documents.user_id = users.id)'
    + ' returning id',
    [new Date(Date.now() - olderThanMs)],
  );
  return deleted.rows.length;
}

/**
 * Отвязывает способ входа. `false` — он и так не привязан.
 *
 * Отказывает, если это последний способ войти: аккаунт без пароля и без единой привязки
 * недостижим, а библиотека в нём остаётся. Восстановление по письму формально вернуло бы
 * доступ, но обещать это молча, забрав последний ключ, нельзя.
 */
export async function unlinkProvider(
  db: Database,
  userId: string,
  provider: ProviderName,
): Promise<'unlinked' | 'not-linked' | 'last-way-in'> {
  return db.transaction(async (tx) => {
    // Блокировка строки аккаунта на время подсчёта: без неё два одновременных запроса на
    // разные провайдеры оба увидят «способов больше одного» и оба выполнятся, оставив
    // аккаунт без единого входа.
    await tx.query('select id from users where id = $1 for update', [userId]);

    const account = await findById(tx, userId);
    const linked = await tx.query<{ provider: ProviderName }>(
      'select provider from identities where user_id = $1',
      [userId],
    );
    if (!linked.rows.some((identity) => identity.provider === provider)) return 'not-linked';

    // Считается то, что **останется**, а не то, сколько строк было. У одного аккаунта
    // бывает две записи одного провайдера — привязать можно и рабочий, и личный, — а
    // удаление снимает их разом. Подсчёт по числу строк видел бы в этом два способа входа
    // и разрешал бы снять последний.
    const remaining = linked.rows.filter((identity) => identity.provider !== provider).length
      + (account?.passwordHash != null ? 1 : 0);
    if (remaining === 0) return 'last-way-in';

    await tx.query('delete from identities where user_id = $1 and provider = $2', [userId, provider]);
    return 'unlinked';
  });
}

/**
 * Профиль для `GET /api/auth/me` в форме `AuthUser` (`src/auth/authService.ts`).
 * `null` — сессия ссылается на удалённого пользователя; для вызывающего это `401`.
 */
export async function readAccountUser(db: Queryable, userId: string): Promise<AccountUser | null> {
  const found = await db.query<AccountRow>(
    'select id, email, email_verified, password_hash from users where id = $1',
    [userId],
  );
  const row = found.rows[0];
  if (!row) return null;

  const linked = await db.query<{ provider: ProviderName }>(
    'select provider from identities where user_id = $1 order by created_at',
    [userId],
  );
  return {
    uid: row.id,
    email: row.email,
    emailVerified: row.email_verified,
    hasPassword: row.password_hash !== null,
    providers: linked.rows.map((identity) => identity.provider),
  };
}
