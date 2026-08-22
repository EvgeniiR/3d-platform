/**
 * Хранение и проверка паролей.
 *
 * Алгоритм — `scrypt` из стандартной библиотеки Node. Выбран не как лучший из возможных
 * (argon2id считается предпочтительнее), а как достаточный и не требующий зависимости с
 * нативной сборкой: пакет с бинарным модулем пришлось бы собирать в образе и обновлять
 * отдельно, и это ровно та работа, которой у площадки с одним обслуживающим человеком
 * быть не должно. `scrypt` в stdlib проверен, не ломается при смене версии Node и требует
 * памяти, что и делает перебор дорогим.
 *
 * Параметры записываются в саму строку хеша. Это не украшение формата: когда через
 * несколько лет `COST` вырастет, старые хеши обязаны продолжать проверяться прежними
 * параметрами, иначе выкат новой стоимости отрежет всех, кто не менял пароль.
 */

import { type ScryptOptions, randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';

// Своя обёртка вместо `promisify`: та выбирает перегрузку без параметров стоимости, и
// хеш молча считался бы значениями по умолчанию, а не теми, что заданы ниже.
function scrypt(password: string, salt: Buffer, keyLength: number, options: ScryptOptions): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCallback(password, salt, keyLength, options, (error, key) => {
      if (error) reject(error); else resolve(key);
    });
  });
}

/** 2^15 — примерно 32 МиБ памяти и десятки миллисекунд на проверку. */
const COST = 2 ** 15;
const BLOCK_SIZE = 8;
const PARALLELISM = 1;
const KEY_BYTES = 32;
const SALT_BYTES = 16;
/** Вдвое больше требуемого `128 * N * r`: без запаса Node отказывает по `maxmem`. */
const MAX_MEMORY = 2 * 128 * COST * BLOCK_SIZE;

/**
 * Нижняя граница — длина, а не набор символов. Требование «заглавная, цифра и знак»
 * заставляет людей писать `Password1!` и записывать пароли на бумажке, а стойкости почти
 * не добавляет. Верхняя граница нужна не ради стойкости, а чтобы мегабайтная строка не
 * заняла процессор на функции, которая по замыслу медленная.
 */
export const PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_MAX_LENGTH = 200;

export function passwordProblem(password: string): string | null {
  const length = [...password].length;
  if (length < PASSWORD_MIN_LENGTH) {
    return `Пароль короче ${PASSWORD_MIN_LENGTH} символов. Длина здесь важнее сложности: возьмите несколько слов подряд.`;
  }
  if (length > PASSWORD_MAX_LENGTH) return `Пароль длиннее ${PASSWORD_MAX_LENGTH} символов.`;
  return null;
}

/** Строка вида `scrypt$32768$8$1$<соль>$<ключ>`; сам пароль в неё не попадает никогда. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_BYTES);
  const key = await scrypt(password, salt, KEY_BYTES, {
    N: COST, r: BLOCK_SIZE, p: PARALLELISM, maxmem: MAX_MEMORY,
  });
  return ['scrypt', COST, BLOCK_SIZE, PARALLELISM, salt.toString('base64url'), key.toString('base64url')].join('$');
}

/**
 * Хеш, которому не соответствует ни один пароль.
 *
 * Нужен там, где проверять нечего: адреса нет вовсе или у аккаунта не заведён пароль.
 * Без него отказ возвращался бы мгновенно, а успех — через десятки миллисекунд `scrypt`,
 * и разница во времени ответа рассказывала бы любому желающему, есть ли у этого учителя
 * здесь аккаунт. Ровно то, ради чего форма отвечает одинаковым текстом.
 *
 * Считается один раз при первом обращении и переиспользуется: своей стойкости у него нет
 * и быть не должно — он существует только чтобы потратить столько же времени.
 */
let dummy: Promise<string> | null = null;

export function dummyPasswordHash(): Promise<string> {
  dummy ??= hashPassword(randomBytes(32).toString('base64url'));
  return dummy;
}

/**
 * Проверка пароля. Любая неисправность строки хеша — это `false`, а не исключение:
 * повреждённая или чужого формата запись означает ровно то же, что неверный пароль, и
 * различать эти исходы наружу нельзя.
 */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [, cost, blockSize, parallelism, salt, key] = parts;
  const expected = Buffer.from(key, 'base64url');
  if (expected.length === 0) return false;

  let actual: Buffer;
  try {
    actual = await scrypt(password, Buffer.from(salt, 'base64url'), expected.length, {
      N: Number(cost), r: Number(blockSize), p: Number(parallelism), maxmem: MAX_MEMORY,
    });
  } catch {
    return false;
  }
  // Сравнение постоянного времени: обычное `===` на буферах выдаёт длину общего префикса
  // временем ответа, а это подсказка подбирающему.
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
