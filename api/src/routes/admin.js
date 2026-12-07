import { Router } from 'express';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import Admin from '../models/Admin.js';
import Lead, { STATUSES, SCHEMES } from '../models/Lead.js';
import jwt from 'jsonwebtoken';
import { requireAdmin, issueSession, clearSession, COOKIE_NAME } from '../middleware/auth.js';
import { AppError, asyncHandler } from '../utils/http.js';
import { cleanText, normalizePhone, PHONE_RE, escapeRegex } from '../utils/text.js';
import { csvRow } from '../utils/csv.js';
import { addDays, istDateKey, parseISTDate, startOfISTDay } from '../utils/time.js';
import { log } from '../utils/logger.js';

const MAX_FAILS = 5;
const LOCK_MS = 15 * 60 * 1000;
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 10);

const objectId = (v) => {
  if (!mongoose.isValidObjectId(v)) throw new AppError(400, 'Invalid lead id');
  return v;
};

const str = (max, min = 1) => z.preprocess((v) => cleanText(v), z.string().min(min).max(max));
const patchSchema = z.object({
  status: z.enum(STATUSES),
  followUpDate: z.union([z.string().datetime({ offset: true }), z.string().regex(/^\d{4}-\d{2}-\d{2}$/), z.null()]),
  name: str(80, 2),
  phone: z.preprocess(normalizePhone, z.string().regex(PHONE_RE, 'Invalid phone number')),
  address: z.preprocess((v) => cleanText(v, { multiline: true }), z.string().min(5).max(500)),
  scheme: z.coerce.number().refine((n) => SCHEMES.includes(n), 'Invalid scheme'),
}).partial().strict();

const bulkSchema = z.object({
  ids: z.array(z.string()).min(1).max(200),
  action: z.enum(['status', 'archive', 'restore']),
  status: z.enum(STATUSES).optional(),
});

/** Build a Mongo filter from admin query params (shared by list + export). */
function buildFilter(q) {
  const f = {};
  f.isArchived = q.archived === 'true';
  const csv = (v) => String(v ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  const statuses = csv(q.status).filter((s) => STATUSES.includes(s));
  if (statuses.length) f.status = { $in: statuses };
  const schemes = csv(q.scheme).map(Number).filter((n) => SCHEMES.includes(n));
  if (schemes.length) f.scheme = { $in: schemes };
  if (q.campaign) f.utm_campaign = String(q.campaign).slice(0, 200);
  const from = parseISTDate(q.from);
  const to = parseISTDate(q.to);
  if (from || to) f.createdAt = { ...(from && { $gte: from }), ...(to && { $lt: addDays(to, 1) }) };
  if (q.followUpDue === 'true') {
    f.followUpDate = { $lt: addDays(startOfISTDay(), 1) };
    f.status = { ...(f.status || {}), $nin: ['converted', 'not_interested'] };
  }
  const search = cleanText(String(q.q ?? '')).slice(0, 100);
  if (search) {
    const rx = new RegExp(escapeRegex(search), 'i');
    f.$or = [{ name: rx }, { phone: rx }, { address: rx }];
  }
  return f;
}

const SORTABLE = ['createdAt', 'name', 'status', 'scheme', 'followUpDate', 'lastSubmittedAt', 'updatedAt'];
const buildSort = (q) => {
  const field = SORTABLE.includes(q.sort) ? q.sort : 'createdAt';
  return { [field]: q.order === 'asc' ? 1 : -1, _id: -1 };
};

export function adminRouter(config) {
  const r = Router();
  const auth = requireAdmin(config);

  const loginLimiter = rateLimit({
    windowMs: config.loginRateLimit.windowMs,
    limit: config.loginRateLimit.max,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req, res) => res.status(429).json({ success: false, message: 'Too many login attempts. Try again later.' }),
  });

  // ---------- auth ----------
  r.post('/login', loginLimiter, asyncHandler(async (req, res) => {
    const { email, password } = z.object({ email: z.string().email().max(200), password: z.string().min(1).max(200) })
      .parse({ email: String(req.body?.email ?? '').trim().toLowerCase(), password: req.body?.password });
    const admin = await Admin.findOne({ email }).select('+passwordHash');
    const fail = () => new AppError(401, 'Invalid email or password');

    if (admin?.lockUntil && admin.lockUntil > new Date()) {
      throw new AppError(423, 'Account temporarily locked after repeated failed attempts. Try again in a few minutes.');
    }
    const ok = await bcrypt.compare(password, admin?.passwordHash || DUMMY_HASH);
    if (!admin || !ok) {
      if (admin) {
        admin.failedLogins += 1;
        if (admin.failedLogins >= MAX_FAILS) { admin.lockUntil = new Date(Date.now() + LOCK_MS); admin.failedLogins = 0; log.warn('Admin account locked after failed logins'); }
        await admin.save();
      }
      throw fail();
    }
    admin.failedLogins = 0; admin.lockUntil = undefined; admin.lastLoginAt = new Date();
    await admin.save();
    issueSession(res, config, admin);
    res.json({ success: true, admin: { email: admin.email, role: admin.role } });
  }));

  // Logout also revokes the session server-side (bumps tokenVersion), so a copied cookie stops working.
  r.post('/logout', asyncHandler(async (req, res) => {
    const token = req.cookies?.[COOKIE_NAME];
    if (token) {
      try {
        const { sub } = jwt.verify(token, config.jwtSecret);
        if (mongoose.isValidObjectId(sub)) await Admin.updateOne({ _id: sub }, { $inc: { tokenVersion: 1 } });
      } catch { /* expired / invalid token: nothing to revoke */ }
    }
    clearSession(res, config);
    res.json({ success: true });
  }));

  // everything below requires a valid session
  r.use(auth);

  r.get('/me', (req, res) => res.json({ success: true, admin: { email: req.admin.email, role: req.admin.role } }));

  r.post('/change-password', asyncHandler(async (req, res) => {
    const { currentPassword, newPassword } = z.object({
      currentPassword: z.string().min(1).max(200),
      newPassword: z.string().min(8, 'New password must be at least 8 characters').max(200),
    }).parse(req.body ?? {});
    const admin = await Admin.findById(req.admin._id).select('+passwordHash');
    if (!(await bcrypt.compare(currentPassword, admin.passwordHash))) throw new AppError(400, 'Current password is incorrect', { errors: { currentPassword: 'Current password is incorrect' } });
    admin.passwordHash = await bcrypt.hash(newPassword, 12);
    admin.tokenVersion += 1; // logs out every other session
    await admin.save();
    issueSession(res, config, admin);
    res.json({ success: true });
  }));

  // ---------- stats ----------
  r.get('/stats', asyncHandler(async (_req, res) => {
    const now = new Date();
    const today = startOfISTDay(now);
    const d7 = addDays(today, -6);
    const d30 = addDays(today, -29);
    const live = { isArchived: false };
    const [agg] = await Lead.aggregate([
      { $match: live },
      {
        $facet: {
          total: [{ $count: 'n' }],
          today: [{ $match: { createdAt: { $gte: today } } }, { $count: 'n' }],
          last7: [{ $match: { createdAt: { $gte: d7 } } }, { $count: 'n' }],
          last30: [{ $match: { createdAt: { $gte: d30 } } }, { $count: 'n' }],
          byStatus: [{ $group: { _id: '$status', n: { $sum: 1 } } }],
          byScheme: [{ $group: { _id: '$scheme', n: { $sum: 1 } } }],
          byCampaign: [{ $group: { _id: { $ifNull: ['$utm_campaign', '(direct / none)'] }, n: { $sum: 1 } } }, { $sort: { n: -1 } }, { $limit: 10 }],
          daily: [
            { $match: { createdAt: { $gte: d30 } } },
            { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'Asia/Kolkata' } }, n: { $sum: 1 } } },
          ],
          followUpsDue: [
            { $match: { followUpDate: { $lt: addDays(today, 1) }, status: { $nin: ['converted', 'not_interested'] } } },
            { $count: 'n' },
          ],
        },
      },
    ]);
    const n = (a) => a[0]?.n ?? 0;
    const total = n(agg.total);
    const byStatus = Object.fromEntries(STATUSES.map((s) => [s, 0]));
    agg.byStatus.forEach((x) => { byStatus[x._id] = x.n; });
    const byScheme = Object.fromEntries(SCHEMES.map((s) => [s, 0]));
    agg.byScheme.forEach((x) => { byScheme[x._id] = x.n; });
    const dailyMap = Object.fromEntries(agg.daily.map((x) => [x._id, x.n]));
    const daily = Array.from({ length: 30 }, (_, i) => {
      const k = istDateKey(addDays(d30, i));
      return { date: k, count: dailyMap[k] || 0 };
    });
    res.json({
      success: true,
      stats: {
        total, today: n(agg.today), last7Days: n(agg.last7), last30Days: n(agg.last30),
        newLeads: byStatus.new, converted: byStatus.converted, followUpsDue: n(agg.followUpsDue),
        conversionRate: total ? Math.round((byStatus.converted / total) * 1000) / 10 : 0,
        byStatus, byScheme,
        byCampaign: agg.byCampaign.map((x) => ({ campaign: x._id, count: x.n })),
        daily,
      },
    });
  }));

  // ---------- leads ----------
  r.get('/leads', asyncHandler(async (req, res) => {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const filter = buildFilter(req.query);
    const [items, total] = await Promise.all([
      Lead.find(filter).sort(buildSort(req.query)).skip((page - 1) * limit).limit(limit).select('-userAgent -ip').lean(),
      Lead.countDocuments(filter),
    ]);
    res.json({ success: true, items, page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) });
  }));

  r.get('/leads/export', asyncHandler(async (req, res) => {
    const filter = buildFilter(req.query);
    const stamp = istDateKey(new Date());
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="a1-leads-${stamp}.csv"`);
    res.write('﻿'); // BOM so Excel reads Tamil (UTF-8) correctly
    res.write(csvRow(['Name', 'Phone', 'Scheme', 'Address', 'Status', 'Follow-up date', 'Last contacted', 'Submissions', 'Campaign', 'Source', 'Medium', 'Referrer', 'Notes', 'Created (IST)']));
    const ist = (d) => (d ? new Date(d).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) : '');
    const cursor = Lead.find(filter).sort(buildSort(req.query)).limit(50000).lean().cursor();
    for await (const l of cursor) {
      res.write(csvRow([
        l.name, l.phone, l.scheme, l.address, l.status, l.followUpDate ? istDateKey(l.followUpDate) : '', ist(l.lastContactedAt),
        l.submissionCount, l.utm_campaign, l.utm_source, l.utm_medium, l.referrer,
        (l.notes || []).map((n) => n.text).join(' | '), ist(l.createdAt),
      ]));
    }
    res.end();
  }));

  r.post('/leads/bulk', asyncHandler(async (req, res) => {
    const b = bulkSchema.parse(req.body ?? {});
    b.ids.forEach(objectId);
    let update;
    if (b.action === 'status') {
      if (!b.status) throw new AppError(400, 'Status is required');
      update = { status: b.status, ...(b.status !== 'new' && { lastContactedAt: new Date() }) };
    } else update = { isArchived: b.action === 'archive' };
    const result = await Lead.updateMany({ _id: { $in: b.ids } }, { $set: update });
    res.json({ success: true, modified: result.modifiedCount });
  }));

  r.get('/leads/:id', asyncHandler(async (req, res) => {
    const lead = await Lead.findById(objectId(req.params.id)).lean();
    if (!lead) throw new AppError(404, 'Lead not found');
    res.json({ success: true, lead });
  }));

  r.patch('/leads/:id', asyncHandler(async (req, res) => {
    const body = patchSchema.parse(req.body ?? {});
    const lead = await Lead.findById(objectId(req.params.id));
    if (!lead) throw new AppError(404, 'Lead not found');
    const { followUpDate, status, ...rest } = body;
    Object.assign(lead, rest);
    if (followUpDate !== undefined) lead.followUpDate = followUpDate === null ? undefined : followUpDate.length === 10 ? parseISTDate(followUpDate) : new Date(followUpDate);
    if (status && status !== lead.status) {
      if (status !== 'new') lead.lastContactedAt = new Date();
      lead.status = status;
    }
    await lead.save();
    res.json({ success: true, lead });
  }));

  r.post('/leads/:id/notes', asyncHandler(async (req, res) => {
    const { text } = z.object({ text: z.preprocess((v) => cleanText(v, { multiline: true }), z.string().min(1, 'Note cannot be empty').max(1000)) }).parse(req.body ?? {});
    const lead = await Lead.findByIdAndUpdate(objectId(req.params.id), { $push: { notes: { text, by: req.admin.email } } }, { returnDocument: 'after' });
    if (!lead) throw new AppError(404, 'Lead not found');
    res.status(201).json({ success: true, lead });
  }));

  r.post('/leads/:id/restore', asyncHandler(async (req, res) => {
    const lead = await Lead.findByIdAndUpdate(objectId(req.params.id), { isArchived: false }, { returnDocument: 'after' });
    if (!lead) throw new AppError(404, 'Lead not found');
    res.json({ success: true, lead });
  }));

  r.delete('/leads/:id', asyncHandler(async (req, res) => {
    const id = objectId(req.params.id);
    if (req.query.permanent === 'true') {
      const del = await Lead.deleteOne({ _id: id, isArchived: true }); // only archived leads can be erased
      if (!del.deletedCount) throw new AppError(409, 'Only archived leads can be permanently deleted');
      return res.json({ success: true });
    }
    const lead = await Lead.findByIdAndUpdate(id, { isArchived: true }, { returnDocument: 'after' });
    if (!lead) throw new AppError(404, 'Lead not found');
    res.json({ success: true });
  }));

  return r;
}
