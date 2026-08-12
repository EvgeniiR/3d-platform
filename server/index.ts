import { createApp } from './app';
import { loadConfig } from './config';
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
const app = await createApp({ db, config });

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
