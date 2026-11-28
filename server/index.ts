import { createApp } from './app';
import { loadConfig } from './config';
import { noLocation, openLocator, type Locator } from './geo';
import { migrate } from './db/migrate';
import { PgDatabase } from './db/pgDatabase';
import { startMaintenance } from './maintenance/maintenance';

/**
 * Entry point of the production server: configuration → database → migrations → listening on the port.
 *
 * Migrations are applied at startup rather than as a separate deployment step. That is
 * acceptable precisely because the deployment is one container on one machine: the runner is
 * idempotent and transactional, and "apply the migrations" and "start the code that expects
 * them" stop being two actions where the first could be forgotten. When moving to several
 * instances this call will have to become a separate step.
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
if (app.mailer === null) app.log.warn('SMTP is not configured; registration and password recovery by email are disabled');
if (locationProblem !== null) {
  app.log.warn(
    { err: locationProblem, path: config.geoDatabase },
    'Location database unavailable; visitors are counted without country and region',
  );
}

const applied = await migrate(db);
if (applied.length > 0) app.log.info({ applied }, 'migrations applied');

/**
 * Background database maintenance is started here rather than in the application factory: the
 * schedule is part of the production process, not of the application as such, and the test
 * application must not start anything on a timer. Why a timer and not cron is explained in
 * `maintenance/maintenance.ts`.
 */
const maintenance = startMaintenance({ db, log: app.log });

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    // Stop accepting requests first, then release the pool: an unfinished transaction must not
    // be cut off in the middle of writing a document. The schedule is cancelled first so that a
    // new run does not begin after the pool has been closed.
    maintenance.stop();
    void app
      .close()
      .then(() => db.close())
      .then(() => process.exit(0));
  });
}

await app.listen({ host: config.host, port: config.port });
