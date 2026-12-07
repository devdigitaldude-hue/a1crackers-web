import jwt from 'jsonwebtoken';
import Admin from '../models/Admin.js';
import { AppError, asyncHandler } from '../utils/http.js';

export const COOKIE_NAME = 'a1_admin';
const SEVEN_DAYS_MS = 7 * 24 * 3600 * 1000;

const cookieOptions = (config) => ({
  httpOnly: true,
  secure: config.isProd,
  sameSite: 'lax',
  path: '/',
  maxAge: SEVEN_DAYS_MS,
});

export function issueSession(res, config, admin) {
  const token = jwt.sign({ sub: String(admin._id), tv: admin.tokenVersion }, config.jwtSecret, { expiresIn: '7d' });
  res.cookie(COOKIE_NAME, token, cookieOptions(config));
}

export function clearSession(res, config) {
  const { maxAge, ...opts } = cookieOptions(config);
  res.clearCookie(COOKIE_NAME, opts);
}

export const requireAdmin = (config) =>
  asyncHandler(async (req, _res, next) => {
    const token = req.cookies?.[COOKIE_NAME];
    if (!token) throw new AppError(401, 'Please log in');
    let payload;
    try {
      payload = jwt.verify(token, config.jwtSecret);
    } catch {
      throw new AppError(401, 'Session expired. Please log in again');
    }
    const admin = await Admin.findById(payload.sub);
    if (!admin || admin.tokenVersion !== payload.tv) throw new AppError(401, 'Session expired. Please log in again');
    req.admin = admin;
    next();
  });
