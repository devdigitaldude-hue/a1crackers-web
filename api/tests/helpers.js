import mongoose from 'mongoose';
import request from 'supertest';
import { loadConfig } from '../src/config.js';
import { createApp } from '../src/app.js';
import Admin from '../src/models/Admin.js';
import { seedAdmin } from '../src/db.js';
import { setSilent } from '../src/utils/logger.js';

export const ADMIN = { email: 'admin@test.com', password: 'Passw0rd!123' };
export const validLead = (over = {}) => ({ name: 'Ravi Kumar', phone: '9876543210', address: '12 Main Street, Sivakasi', scheme: '500', ...over });

export async function setupApp(dbName, overrides = {}) {
  setSilent(true);
  const config = {
    ...loadConfig({
      NODE_ENV: 'test',
      MONGODB_URI: process.env.TEST_MONGO_URI,
      MONGODB_DB: dbName,
      JWT_SECRET: 'x'.repeat(40),
      ADMIN_EMAIL: ADMIN.email,
      ADMIN_PASSWORD: ADMIN.password,
      CLIENT_ORIGIN: 'http://localhost:5173',
    }),
    ...overrides,
  };
  if (mongoose.connection.readyState === 0) {
    await mongoose.connect(config.mongoUri, { dbName });
    await mongoose.connection.dropDatabase();
  }
  await Admin.deleteMany({}); // fresh admin (resets lockout / password) on every call
  await seedAdmin(config);
  return { app: createApp(config), config };
}

export async function login(app) {
  const agent = request.agent(app);
  const res = await agent.post('/api/admin/login').send(ADMIN);
  if (res.status !== 200) throw new Error(`login failed: ${res.status}`);
  return agent;
}

export const teardownApp = () => mongoose.disconnect();
