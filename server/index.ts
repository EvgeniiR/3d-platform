import { createApp } from './app';
import { loadConfig } from './config';
import { noLocation, openLocator, type Locator } from './geo';
import { migrate } from './db/migrate';
import { PgDatabase } from './db/pgDatabase';
import { startMaintenance } from './maintenance/maintenance';

/**
 * Точка входа боевого сервера: конфигурация → база → миграции → прослушивание порта.
 *
 * Миграции применяются при старте, а не отдельным шагом выката. Это допустимо ровно
 * потому, что развёртывание — один контейнер на одной машине: runner идемпотентен и
 * транзакционен, а «применить миграции» и «поднять код, который их ждёт» перестают быть
 * двумя действиями, между которыми можно забыть первое. При переходе на несколько
 * экземпляров этот вызов придётся вынести в отдельный шаг.
 */
const config = loadConfig();
const db = PgDatabase.fromUrl(config.databaseUrl);

/**
 * The image carries the location database only when its build could download it, so a
 * missing or unreadable file costs the dashboard its geography, never the server its start.
 */
let locate: Locator = noLocation;
let locationProblem: unknown = null;
if (config.geoDatabase !== null) {
  try {
    locate = openLocator(config.geoDatabase);
  } catch (error) {
    locationProblem = error;
  }
}

const app = await createApp({ db, config, locate });
if (locationProblem !== null) {
  app.log.warn({ err: locationProblem, path: config.geoDatabase }, 'Location database unavailable; visitors are counted without country and region');
}

const applied = await migrate(db);
if (applied.length > 0) app.log.info({ applied }, 'применены миграции');

/**
 * Фоновое обслуживание базы заводится здесь, а не в фабрике приложения: расписание — часть
 * боевого процесса, а не приложения как такового, и тестовое приложение не должно ничего
 * запускать по таймеру. Почему таймер, а не cron — в `maintenance/maintenance.ts`.
 */
const maintenance = startMaintenance({ db, log: app.log });

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    // Сначала перестаём принимать запросы, потом отпускаем пул: незавершённая транзакция
    // не должна оборваться на середине записи документа. Расписание снимается первым,
    // чтобы новый прогон не начался уже после закрытия пула.
    maintenance.stop();
    void app.close().then(() => db.close()).then(() => process.exit(0));
  });
}

await app.listen({ host: config.host, port: config.port });
