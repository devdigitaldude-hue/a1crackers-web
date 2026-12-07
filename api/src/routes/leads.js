import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import Lead, { SCHEMES } from '../models/Lead.js';
import { asyncHandler } from '../utils/http.js';
import { cleanText, normalizePhone, PHONE_RE } from '../utils/text.js';

const opt = (max) => z.preprocess((v) => (typeof v === 'string' ? cleanText(v).slice(0, max) || undefined : undefined), z.string().optional());

export const leadSchema = z.object({
  name: z.preprocess((v) => cleanText(v), z.string({ error: 'Please enter your name' }).min(2, 'Please enter your name').max(80, 'Name is too long')),
  phone: z.preprocess((v) => normalizePhone(v), z.string().regex(PHONE_RE, 'Enter a valid 10-digit mobile number')),
  address: z.preprocess((v) => cleanText(v, { multiline: true }), z.string({ error: 'Please enter your address' }).min(5, 'Please enter your address').max(500, 'Address is too long')),
  scheme: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() !== '' ? Number(v) : v),
    z.number({ error: 'Please select a scheme' }).refine((n) => SCHEMES.includes(n), 'Please select a valid scheme'),
  ),
  website: z.any().optional(), // honeypot
  source: opt(60),
  utm_source: opt(200), utm_medium: opt(200), utm_campaign: opt(200), utm_content: opt(200), utm_term: opt(200),
  referrer: opt(500), landingUrl: opt(500),
});

export function leadsRouter(config) {
  const r = Router();
  const limiter = rateLimit({
    windowMs: config.leadRateLimit.windowMs,
    limit: config.leadRateLimit.max,
    standardHeaders: true,
    legacyHeaders: false,
    skipFailedRequests: true, // typos / validation errors (4xx) don't use up the quota, only accepted submissions do
    handler: (_req, res) => res.status(429).json({ success: false, message: 'Too many submissions. Please try again in a few minutes or call us.' }),
  });

  r.post('/', limiter, asyncHandler(async (req, res) => {
    const d = leadSchema.parse(req.body ?? {});

    // Honeypot: real users never see/fill this field. Pretend success, store nothing.
    if (typeof d.website === 'string' && d.website.trim() !== '') return res.status(201).json({ success: true });

    const now = new Date();
    const dayAgo = new Date(now.getTime() - 24 * 3600 * 1000);
    const dupe = await Lead.findOneAndUpdate(
      { phone: d.phone, lastSubmittedAt: { $gte: dayAgo } },
      { $inc: { submissionCount: 1 }, $set: { lastSubmittedAt: now } },
      { sort: { lastSubmittedAt: -1 }, returnDocument: 'after' },
    );
    if (dupe) {
      if (dupe.scheme !== d.scheme) {
        dupe.notes.push({ text: `Re-submitted the form choosing Scheme ${d.scheme} (earlier: Scheme ${dupe.scheme}).`, by: 'system' });
        await dupe.save();
      }
      return res.status(200).json({ success: true });
    }

    await Lead.create({
      name: d.name, phone: d.phone, address: d.address, scheme: d.scheme,
      ctaSource: d.source,
      utm_source: d.utm_source, utm_medium: d.utm_medium, utm_campaign: d.utm_campaign, utm_content: d.utm_content, utm_term: d.utm_term,
      referrer: d.referrer, landingUrl: d.landingUrl,
      userAgent: (req.get('user-agent') || '').slice(0, 400),
      ip: req.ip,
      lastSubmittedAt: now,
    });
    res.status(201).json({ success: true });
  }));

  return r;
}
