import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = path.resolve(__dirname, '..', '..');

const REQUIRED = ['MONGODB_URI', 'JWT_SECRET', 'ADMIN_EMAIL', 'ADMIN_PASSWORD', 'CLIENT_ORIGIN'];

/** Validate env and return a config object. Throws one clear error listing everything that is wrong. */
export function loadConfig(env = process.env) {
  const problems = [];
  for (const k of REQUIRED) if (!env[k] || !String(env[k]).trim()) problems.push(`${k} is missing`);
  if (env.JWT_SECRET && env.JWT_SECRET.length < 32) problems.push('JWT_SECRET must be at least 32 characters');
  if (env.ADMIN_PASSWORD && env.ADMIN_PASSWORD.length < 8) problems.push('ADMIN_PASSWORD must be at least 8 characters');
  if (env.MONGODB_URI && !/^mongodb(\+srv)?:\/\//.test(env.MONGODB_URI)) problems.push('MONGODB_URI must start with mongodb:// or mongodb+srv://');
  if (problems.length) {
    throw new Error(`Invalid environment configuration:\n  - ${problems.join('\n  - ')}\nSee api/.env.example`);
  }
  const nodeEnv = env.NODE_ENV || 'development';
  const isProd = nodeEnv === 'production';
  return {
    nodeEnv,
    isProd,
    isTest: nodeEnv === 'test',
    port: Number(env.PORT) || 5000,
    mongoUri: env.MONGODB_URI.trim(),
    mongoDb: env.MONGODB_DB || 'a1crackers',
    jwtSecret: env.JWT_SECRET,
    adminEmail: env.ADMIN_EMAIL.trim().toLowerCase(),
    adminPassword: env.ADMIN_PASSWORD,
    clientOrigins: env.CLIENT_ORIGIN.split(',').map((s) => s.trim()).filter(Boolean),
    trustProxy: env.TRUST_PROXY !== undefined ? Number(env.TRUST_PROXY) : isProd ? 1 : 0,
    leadRateLimit: { windowMs: 10 * 60 * 1000, max: 5 },
    loginRateLimit: { windowMs: 15 * 60 * 1000, max: 20 },
    serveStatic: isProd,
    staticDir: path.join(ROOT_DIR, 'web', 'dist'),
  };
}

/** Load api/.env (if present) into process.env, then validate. */
export function loadConfigFromEnvFile() {
  dotenv.config({ path: path.join(__dirname, '..', '.env') });
  return loadConfig(process.env);
}
