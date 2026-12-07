import mongoose from 'mongoose';
import { loadConfigFromEnvFile } from './config.js';
import { connectDB, seedAdmin } from './db.js';
import { createApp } from './app.js';
import Lead from './models/Lead.js';
import { log } from './utils/logger.js';

let config;
try {
  config = loadConfigFromEnvFile(); // fails fast with a clear message
} catch (e) {
  console.error(`\n${e.message}\n`);
  process.exit(1);
}

try {
  await connectDB(config);
  await Lead.init(); // make sure indexes exist
  await seedAdmin(config);
} catch (e) {
  log.error(e.message);
  process.exit(1);
}

const app = createApp(config);
const server = app.listen(config.port, () => log.info(`API listening on :${config.port} (${config.nodeEnv})`));

let closing = false;
async function shutdown(signal) {
  if (closing) return;
  closing = true;
  log.info(`${signal} received, shutting down…`);
  const force = setTimeout(() => process.exit(1), 10000);
  force.unref();
  server.close(async () => {
    await mongoose.connection.close().catch(() => {});
    log.info('Shutdown complete');
    process.exit(0);
  });
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('unhandledRejection', (r) => log.error('Unhandled rejection:', r instanceof Error ? r : String(r)));
