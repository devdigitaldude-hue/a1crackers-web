// Usage: npm run admin:reset  (resets the password of ADMIN_EMAIL to ADMIN_PASSWORD from api/.env)
//        npm run admin:reset -- someone@x.com NewPassw0rd   (explicit email + password)
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { loadConfigFromEnvFile } from '../config.js';
import { connectDB } from '../db.js';
import Admin from '../models/Admin.js';

const config = loadConfigFromEnvFile();
const email = (process.argv[2] || config.adminEmail).toLowerCase();
const password = process.argv[3] || config.adminPassword;
if (password.length < 8) { console.error('Password must be at least 8 characters'); process.exit(1); }

await connectDB(config, { retries: 3 });
const passwordHash = await bcrypt.hash(password, 12);
const admin = await Admin.findOneAndUpdate(
  { email },
  { $set: { passwordHash, failedLogins: 0 }, $unset: { lockUntil: 1 }, $inc: { tokenVersion: 1 }, $setOnInsert: { role: 'superadmin' } },
  { upsert: true, returnDocument: 'after' },
);
console.log(`Password reset for ${admin.email}. All existing sessions were signed out.`);
await mongoose.connection.close();
