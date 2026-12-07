import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import Admin from '../src/models/Admin.js';
import { seedAdmin } from '../src/db.js';
import Lead from '../src/models/Lead.js';
import { ADMIN, login, setupApp, teardownApp } from './helpers.js';

let app;
let config;
beforeAll(async () => { ({ app, config } = await setupApp('t_admin')); });
afterAll(teardownApp);
beforeEach(async () => {
  await Lead.deleteMany({});
  await Admin.deleteMany({}); // undo password changes / lockouts from earlier tests
  await seedAdmin(config);
});

const mk = (over = {}) => Lead.create({ name: 'Ravi', phone: '9876543210', address: 'Sivakasi main road', scheme: 500, ...over });

describe('admin auth', () => {
  it('protects admin routes', async () => {
    expect((await request(app).get('/api/admin/leads')).status).toBe(401);
    expect((await request(app).get('/api/admin/stats')).status).toBe(401);
  });

  it('rejects bad credentials', async () => {
    const res = await request(app).post('/api/admin/login').send({ email: ADMIN.email, password: 'wrong-password' });
    expect(res.status).toBe(401);
  });

  it('logs in with an httpOnly cookie, /me works, logout clears it', async () => {
    const agent = request.agent(app);
    const res = await agent.post('/api/admin/login').send(ADMIN);
    expect(res.status).toBe(200);
    const cookie = res.headers['set-cookie'][0];
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
    expect((await agent.get('/api/admin/me')).body.admin.email).toBe(ADMIN.email);
    await agent.post('/api/admin/logout').expect(200);
    expect((await agent.get('/api/admin/me')).status).toBe(401);
  });

  it('logout revokes the session server-side (a copied cookie stops working)', async () => {
    const { app: a3 } = await setupApp('t_admin_logout');
    const res = await request(a3).post('/api/admin/login').send(ADMIN);
    const cookie = res.headers['set-cookie'][0].split(';')[0];
    await request(a3).get('/api/admin/me').set('Cookie', cookie).expect(200);
    await request(a3).post('/api/admin/logout').set('Cookie', cookie).expect(200);
    await request(a3).get('/api/admin/me').set('Cookie', cookie).expect(401);
  });

  it('locks the account after repeated failures', async () => {
    const { app: a2 } = await setupApp('t_admin_lock');
    for (let i = 0; i < 5; i++) await request(a2).post('/api/admin/login').send({ email: ADMIN.email, password: 'bad-password' }).expect(401);
    const res = await request(a2).post('/api/admin/login').send(ADMIN);
    expect(res.status).toBe(423);
  });

  it('changes password and invalidates old sessions', async () => {
    const { app: a3 } = await setupApp('t_admin_pw');
    const agent = await login(a3);
    const other = await login(a3);
    await agent.post('/api/admin/change-password').send({ currentPassword: ADMIN.password, newPassword: 'NewPassw0rd!9' }).expect(200);
    expect((await other.get('/api/admin/me')).status).toBe(401);
    expect((await agent.get('/api/admin/me')).status).toBe(200);
    await request(a3).post('/api/admin/login').send({ email: ADMIN.email, password: 'NewPassw0rd!9' }).expect(200);
  });
});

describe('admin leads', () => {
  it('lists with filters, search and pagination', async () => {
    const agent = await login(app);
    await mk(); await mk({ name: 'Mani', phone: '9000000001', scheme: 1000, status: 'contacted' }); await mk({ name: 'Old', phone: '9000000002', isArchived: true });
    let r = await agent.get('/api/admin/leads').expect(200);
    expect(r.body.total).toBe(2);
    r = await agent.get('/api/admin/leads?status=contacted').expect(200);
    expect(r.body.items.map((l) => l.name)).toEqual(['Mani']);
    r = await agent.get('/api/admin/leads?q=9876').expect(200);
    expect(r.body.total).toBe(1);
    r = await agent.get('/api/admin/leads?archived=true').expect(200);
    expect(r.body.items[0].name).toBe('Old');
    r = await agent.get('/api/admin/leads?limit=1&page=2').expect(200);
    expect(r.body.items).toHaveLength(1);
    expect(r.body.pages).toBe(2);
  });

  it('updates status (sets lastContactedAt), follow-up date and adds notes', async () => {
    const agent = await login(app);
    const l = await mk();
    const r = await agent.patch(`/api/admin/leads/${l._id}`).send({ status: 'follow_up', followUpDate: '2027-01-10' }).expect(200);
    expect(r.body.lead.status).toBe('follow_up');
    expect(r.body.lead.lastContactedAt).toBeTruthy();
    expect(r.body.lead.followUpDate).toBeTruthy();
    await agent.patch(`/api/admin/leads/${l._id}`).send({ status: 'bogus' }).expect(400);
    const n = await agent.post(`/api/admin/leads/${l._id}/notes`).send({ text: 'Called, will pay Monday' }).expect(201);
    expect(n.body.lead.notes[0].by).toBe(ADMIN.email);
  });

  it('archives, restores, and only permanently deletes archived leads', async () => {
    const agent = await login(app);
    const l = await mk();
    await agent.delete(`/api/admin/leads/${l._id}?permanent=true`).expect(409);
    await agent.delete(`/api/admin/leads/${l._id}`).expect(200);
    expect((await Lead.findById(l._id)).isArchived).toBe(true);
    await agent.post(`/api/admin/leads/${l._id}/restore`).expect(200);
    await agent.delete(`/api/admin/leads/${l._id}`).expect(200);
    await agent.delete(`/api/admin/leads/${l._id}?permanent=true`).expect(200);
    expect(await Lead.countDocuments()).toBe(0);
  });

  it('bulk updates status', async () => {
    const agent = await login(app);
    const a = await mk(); const b = await mk({ phone: '9000000003' });
    const r = await agent.post('/api/admin/leads/bulk').send({ ids: [a._id, b._id], action: 'status', status: 'contacted' }).expect(200);
    expect(r.body.modified).toBe(2);
    expect(await Lead.countDocuments({ status: 'contacted' })).toBe(2);
  });

  it('returns stats', async () => {
    const agent = await login(app);
    await mk(); await mk({ phone: '9000000004', status: 'converted' });
    const r = await agent.get('/api/admin/stats').expect(200);
    expect(r.body.stats.total).toBe(2);
    expect(r.body.stats.today).toBe(2);
    expect(r.body.stats.conversionRate).toBe(50);
    expect(r.body.stats.daily).toHaveLength(30);
  });
});

describe('CSV export', () => {
  it('exports filtered leads as UTF-8 with BOM, and neutralises formulas', async () => {
    const agent = await login(app);
    await mk({ name: 'முருகன்', address: 'சிவகாசி, தமிழ்நாடு' });
    await mk({ name: '=HYPERLINK("x")', phone: '9000000005', status: 'contacted' });
    const res = await agent.get('/api/admin/leads/export').buffer(true).parse((r, cb) => { const c = []; r.on('data', (d) => c.push(d)); r.on('end', () => cb(null, Buffer.concat(c))); });
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/csv/);
    expect(res.headers['content-disposition']).toMatch(/attachment/);
    const buf = res.body;
    expect([...buf.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const text = buf.toString('utf8');
    expect(text).toContain('முருகன்');
    expect(text).toContain("'=HYPERLINK");

    const filtered = await agent.get('/api/admin/leads/export?status=contacted').buffer(true).parse((r, cb) => { const c = []; r.on('data', (d) => c.push(d)); r.on('end', () => cb(null, Buffer.concat(c))); });
    const body = filtered.body.toString('utf8');
    expect(body).not.toContain('முருகன்');
    expect(body).toContain('9000000005');
  });
});
