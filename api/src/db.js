import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import Admin from './models/Admin.js';
import { log } from './utils/logger.js';

let listenersAttached = false;
function attachListeners() {
  if (listenersAttached) return;
  listenersAttached = true;
  const c = mongoose.connection;
  c.on('connected', () => log.info('MongoDB connected'));
  c.on('disconnected', () => log.warn('MongoDB disconnected'));
  c.on('reconnected', () => log.info('MongoDB reconnected'));
  c.on('error', (e) => log.error('MongoDB error:', e.message));
}

/** Connect with timeouts and retry/backoff. Never logs the URI. */
export async function connectDB(config, { retries = 5 } = {}) {
  attachListeners();
  mongoose.set('strictQuery', true);
  let delay = 1500;
  for (let attempt = 1; ; attempt++) {
    try {
      await mongoose.connect(config.mongoUri, {
        dbName: config.mongoDb,
        serverSelectionTimeoutMS: 10000,
        connectTimeoutMS: 10000,
        socketTimeoutMS: 45000,
        maxPoolSize: 10,
      });
      return;
    } catch (e) {
      log.error(`MongoDB connect attempt ${attempt}/${retries} failed: ${e.message}`);
      if (attempt >= retries) throw new Error('Could not connect to MongoDB. Check MONGODB_URI and the Atlas IP allow-list.');
      await new Promise((r) => setTimeout(r, delay));
      delay *= 2;
    }
  }
}

/** Create the admin from ADMIN_EMAIL/ADMIN_PASSWORD on first start. Never overwrites an existing password. */
export async function seedAdmin(config) {
  if (await Admin.exists({ email: config.adminEmail })) return false;
  const passwordHash = await bcrypt.hash(config.adminPassword, 12);
  await Admin.create({ email: config.adminEmail, passwordHash });
  log.info(`Admin account created for ${config.adminEmail}`);
  return true;
}
