import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import Lead from '../src/models/Lead.js';
import { setupApp, teardownApp, validLead } from './helpers.js';

let app;
beforeAll(async () => { ({ app } = await setupApp('t_leads', { leadRateLimit: { windowMs: 60000, max: 1000 } })); });
afterAll(teardownApp);
beforeEach(async () => { await Lead.deleteMany({}); });

describe('POST /api/leads validation', () => {
  it('stores a valid lead and captures server-side attribution', async () => {
    const res = await request(app).post('/api/leads').set('User-Agent', 'vitest').send(validLead({ utm_campaign: 'diwali', referrer: 'https://fb.com' }));
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ success: true });
    const l = await Lead.findOne({ phone: '9876543210' });
    expect(l.scheme).toBe(500);
    expect(l.status).toBe('new');
    expect(l.utm_campaign).toBe('diwali');
    expect(l.userAgent).toBe('vitest');
    expect(l.ip).toBeTruthy();
  });

  it('normalises +91 phone numbers', async () => {
    await request(app).post('/api/leads').send(validLead({ phone: '+91 98765 43210' })).expect(201);
    expect(await Lead.countDocuments({ phone: '9876543210' })).toBe(1);
  });

  it.each([
    [{ name: 'A' }, 'name'],
    [{ phone: '1234567890' }, 'phone'],
    [{ phone: '98765' }, 'phone'],
    [{ address: 'abc' }, 'address'],
    [{ scheme: '999' }, 'scheme'],
    [{ scheme: undefined }, 'scheme'],
  ])('rejects invalid input %j with 400', async (over, field) => {
    const res = await request(app).post('/api/leads').send(validLead(over));
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.errors[field]).toBeTruthy();
    expect(await Lead.countDocuments()).toBe(0);
  });

  it('strips HTML from text fields', async () => {
    await request(app).post('/api/leads').send(validLead({ name: '<script>alert(1)</script>Ravi' })).expect(201);
    const l = await Lead.findOne();
    expect(l.name).not.toMatch(/[<>]/);
    expect(l.name).toContain('Ravi');
  });

  it('blocks NoSQL operator injection', async () => {
    const res = await request(app).post('/api/leads').send(validLead({ phone: { $gt: '' } }));
    expect(res.status).toBe(400);
  });

  it('silently ignores honeypot submissions', async () => {
    const res = await request(app).post('/api/leads').send(validLead({ website: 'http://spam.example' }));
    expect(res.status).toBe(201);
    expect(await Lead.countDocuments()).toBe(0);
  });
});

describe('duplicate handling', () => {
  it('same phone within 24h updates the existing lead', async () => {
    await request(app).post('/api/leads').send(validLead()).expect(201);
    const res = await request(app).post('/api/leads').send(validLead({ scheme: '1000' }));
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(await Lead.countDocuments()).toBe(1);
    const l = await Lead.findOne();
    expect(l.submissionCount).toBe(2);
    expect(l.notes[0].text).toMatch(/1000/);
  });

  it('same phone after 24h creates a new lead', async () => {
    await request(app).post('/api/leads').send(validLead()).expect(201);
    await Lead.updateMany({}, { lastSubmittedAt: new Date(Date.now() - 25 * 3600 * 1000) });
    await request(app).post('/api/leads').send(validLead()).expect(201);
    expect(await Lead.countDocuments()).toBe(2);
  });
});

describe('rate limiting', () => {
  it('returns 429 after 5 submissions per IP', async () => {
    const { app: limited } = await setupApp('t_leads_rl');
    for (let i = 0; i < 5; i++) await request(limited).post('/api/leads').send(validLead({ phone: `98765432${10 + i}` })).expect(201);
    const res = await request(limited).post('/api/leads').send(validLead({ phone: '9876543299' }));
    expect(res.status).toBe(429);
    expect(res.body.success).toBe(false);
  });
});

describe('rate limiting ignores rejected submissions', () => {
  it('invalid submissions do not use up the quota', async () => {
    const { app: limited } = await setupApp('t_leads_rl2');
    for (let i = 0; i < 7; i++) await request(limited).post('/api/leads').send(validLead({ phone: '123' })).expect(400);
    await request(limited).post('/api/leads').send(validLead({ phone: '9876543288' })).expect(201);
  });
});

describe('health', () => {
  it('GET /api/health', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
  });
});
