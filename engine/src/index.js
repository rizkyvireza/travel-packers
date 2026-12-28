// Travel Packers server.
import { DurableObject } from 'cloudflare:workers';
import { b64u, newVapidKeys, sendPush } from './push.js';

// Every person has their own private object ("user:<id>") with their lists, trips
// and reminders. One extra object ("directory") knows who has an account.
const at = (env, name) => env.PACKER.get(env.PACKER.idFromName(name));

export default {
  async fetch(req, env) {
    try {
      const url = new URL(req.url), path = url.pathname.replace('/api/', ''), dir = at(env, 'directory');
      const token = /(?:^|; )tp=([\w-]+)/.exec(req.headers.get('Cookie') || '')?.[1] || '';
      if (req.method === 'GET' && path === 'status') return json(await dir.status(token));
      if (req.method !== 'POST') return json({ error: 'Not found' }, 404);
      const origin = req.headers.get('Origin');
      if (origin && origin !== url.origin) return json({ error: 'Blocked' }, 403);
      if (!(req.headers.get('Content-Type') || '').startsWith('application/json')) return json({ error: 'Bad request' }, 415);
      const text = await req.text();
      if (text.length > 1e6) return json({ error: 'Too much data' }, 413);
      const body = JSON.parse(text || '{}') || {};

      if (['setup', 'join', 'login', 'reset'].includes(path)) {
        const r = await dir.enter(path, body, req.headers.get('CF-Connecting-IP') || 'local');
        if (r.error) return json({ error: r.error }, r.status);
        return json({ me: r.me }, 200, { 'Set-Cookie': `tp=${r.token}; Path=/; Max-Age=34560000; HttpOnly; Secure; SameSite=Strict` });
      }
      const me = await dir.who(token);
      if (!me) return json({ error: 'Sign in again' }, 401);
      const r = /^(sync|push\/\w+)$/.test(path) ? await at(env, 'user:' + me.id).mine(path, body, url.origin)
        : path.startsWith('people') && !me.owner ? { error: 'Only the owner can do that', status: 403 }
        : await dir.account(path, body, token, me);
      if (path === 'people/remove' && r.removed) await at(env, 'user:' + r.removed).wipe();
      return json(r, r.error ? r.status || 400 : 200);
    } catch (e) {
      console.error(e);
      return json({ error: e instanceof SyntaxError ? 'Bad request' : 'Server error' }, e instanceof SyntaxError ? 400 : 500);
    }
  },
};

const GRACE = 10 * 60e3;
const DEFAULT_REMINDERS = [720, 60]; // minutes before leaving home, until changed in Settings
const span = (m) => { const [n, w] = m % 1440 === 0 ? [m / 1440, 'day'] : m % 60 === 0 ? [m / 60, 'hour'] : [m, 'minute']; return `${n} ${w}${n === 1 ? '' : 's'}`; };
const te = new TextEncoder();
const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers } });
const sha = async (s) => b64u(await crypto.subtle.digest('SHA-256', te.encode(s)));
const random = () => b64u(crypto.getRandomValues(new Uint8Array(32)));
const hashCode = async (code, salt) => {
  const key = await crypto.subtle.importKey('raw', te.encode(code), 'PBKDF2', false, ['deriveBits']);
  return b64u(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: te.encode(salt), iterations: 100000 }, key, 256));
};

export class Packer extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.tables();
  }
  tables() {
    for (const t of ['meta(k TEXT PRIMARY KEY, v TEXT)', 'rec(k TEXT PRIMARY KEY, v TEXT, t INTEGER, rev INTEGER)',
      'sub(endpoint TEXT PRIMARY KEY, v TEXT)', 'sent(k TEXT PRIMARY KEY)',
      // used by the directory only
      'person(id TEXT PRIMARY KEY, key TEXT UNIQUE, name TEXT, salt TEXT, hash TEXT, owner INTEGER, at INTEGER)',
      'login(h TEXT PRIMARY KEY, id TEXT, at INTEGER)', 'link(h TEXT PRIMARY KEY, id TEXT, till INTEGER)',
      'fail(ip TEXT PRIMARY KEY, n INTEGER, at INTEGER)']) this.sql.exec('CREATE TABLE IF NOT EXISTS ' + t);
    this.sql.exec('CREATE INDEX IF NOT EXISTS rec_rev ON rec(rev)');
  }
  rows(q, ...a) { return this.sql.exec(q, ...a).toArray(); }
  meta(k, v) {
    if (v !== undefined) this.sql.exec('INSERT OR REPLACE INTO meta VALUES(?,?)', k, JSON.stringify(v));
    const r = this.rows('SELECT v FROM meta WHERE k=?', k)[0];
    return r ? JSON.parse(r.v) : null;
  }

  /* ---------- directory: accounts and sign-in ---------- */
  async who(token) {
    if (!token) return null;
    const r = this.rows('SELECT p.id, p.name, p.owner FROM login l JOIN person p ON p.id=l.id WHERE l.h=?', await sha(token))[0];
    return r ? { id: r.id, name: r.name, owner: !!r.owner } : null;
  }
  async status(token) {
    return { setup: this.rows('SELECT id FROM person LIMIT 1').length > 0, me: await this.who(token) };
  }
  invite(fresh) { return (!fresh && this.meta('invite')) || this.meta('invite', random().slice(0, 22)); }

  async enter(path, { name = '', code = '', link = '' }, ip) {
    name = String(name).normalize('NFC').trim().replace(/\s+/g, ' ');
    code = String(code).slice(0, 200); link = String(link).slice(0, 100);
    const key = name.toLowerCase(), now = Date.now(), no = (error, status = 400) => ({ error, status });
    // Count tries per network and per name before checking, so guessing is slow either way.
    this.sql.exec('DELETE FROM fail WHERE at<?', now - 15 * 60e3);
    const marks = [['ip:' + ip, 12], ...(path === 'login' ? [['name:' + key.slice(0, 40), 30]] : [])];
    for (const [k, max] of marks) if ((this.rows('SELECT n FROM fail WHERE ip=?', k)[0]?.n || 0) >= max) return no('Too many tries. Wait 15 minutes.', 429);
    for (const [k] of marks) this.sql.exec('INSERT INTO fail VALUES(?,1,?) ON CONFLICT(ip) DO UPDATE SET n=n+1, at=excluded.at', k, now);

    let id;
    if (path === 'login') {
      const p = this.rows('SELECT * FROM person WHERE key=?', key)[0], hash = await hashCode(code, p?.salt || 'none'), rescue = this.env.RESET_CODE;
      if (!p || (hash !== p.hash && !(p.owner && rescue && (await sha(code)) === (await sha(rescue))))) return no('That name and password do not match', 401);
      id = p.id;
    } else {
      if (code.length < 8) return no('Use at least 8 characters for the password');
      const salt = random(), hash = await hashCode(code, salt), linkHash = await sha(link);
      if (path === 'reset') {
        const r = this.rows('SELECT id FROM link WHERE h=? AND till>?', linkHash, now)[0];
        if (!r) return no('This reset link has expired or was already used. Ask for a new one.', 403);
        id = r.id;
        this.sql.exec('DELETE FROM link WHERE id=?', id);
        this.sql.exec('DELETE FROM login WHERE id=?', id);
        this.sql.exec('UPDATE person SET salt=?, hash=? WHERE id=?', salt, hash, id);
      } else {
        if (!/^[\p{L}\p{N}][\p{L}\p{N} _.'-]{1,23}$/u.test(name)) return no('Use a name with 2 to 24 letters or numbers');
        const count = this.rows('SELECT COUNT(*) n FROM person')[0].n;
        if (path === 'setup' && count) return no('This app already has an owner. Ask them for an invite link.', 409);
        if (path === 'join' && (!count || linkHash !== (await sha(this.invite())))) return no('This invite link no longer works. Ask for a new one.', 403);
        if (count >= 50) return no('This app is full (50 people).', 403);
        if (this.rows('SELECT id FROM person WHERE key=?', key).length) return no('That name is taken. Try another one.', 409);
        id = random().slice(0, 16);
        this.sql.exec('INSERT INTO person VALUES(?,?,?,?,?,?,?)', id, key, name, salt, hash, path === 'setup' ? 1 : 0, now);
      }
    }
    for (const [k] of marks) this.sql.exec('DELETE FROM fail WHERE ip=?', k);
    const token = random();
    this.sql.exec('INSERT INTO login VALUES(?,?,?)', await sha(token), id, now);
    return { token, me: await this.who(token) };
  }

  async account(path, body, token, me) {
    const h = await sha(token);
    if (path === 'logout') { this.sql.exec('DELETE FROM login WHERE h=?', h); return { ok: 1 }; }
    if (path === 'password') {
      const code = String(body.code || '').slice(0, 200);
      if (code.length < 8) return { error: 'Use at least 8 characters' };
      const salt = random();
      this.sql.exec('UPDATE person SET salt=?, hash=? WHERE id=?', salt, await hashCode(code, salt), me.id);
      this.sql.exec('DELETE FROM login WHERE id=? AND h<>?', me.id, h);
      return { ok: 1 };
    }
    if (path === 'people' || path === 'people/invite') {
      return { invite: this.invite(path === 'people/invite'), people: this.rows('SELECT id, name, owner FROM person ORDER BY at') };
    }
    const p = this.rows('SELECT id, owner FROM person WHERE id=?', String(body.id))[0];
    if (!p) return { error: 'That person is not here any more', status: 404 };
    if (path === 'people/remove') {
      if (p.owner) return { error: 'The owner cannot be removed' };
      for (const t of ['person', 'login', 'link']) this.sql.exec(`DELETE FROM ${t} WHERE id=?`, p.id);
      return { removed: p.id };
    }
    if (path === 'people/reset') {
      const link = random().slice(0, 22);
      this.sql.exec('DELETE FROM link WHERE id=?', p.id);
      this.sql.exec('INSERT INTO link VALUES(?,?,?)', await sha(link), p.id, Date.now() + 24 * 3600e3);
      return { link };
    }
    return { error: 'Not found', status: 404 };
  }

  /* ---------- one person's lists, trips and reminders ---------- */
  async wipe() { await this.ctx.storage.deleteAlarm(); await this.ctx.storage.deleteAll(); this.tables(); }

  async mine(path, body, origin) {
    if (path === 'sync') return this.sync(body);
    if (path === 'push/key') return { key: (await this.vapid()).pub };
    if (path === 'push/subscribe') {
      const s = body.sub;
      if (!s?.keys?.p256dh || !s.keys.auth || !/^https:\/\//.test(s.endpoint || '')) return { error: 'Bad subscription' };
      this.meta('contact', origin);
      this.sql.exec('INSERT OR REPLACE INTO sub VALUES(?,?)', s.endpoint, JSON.stringify({ endpoint: s.endpoint, keys: { p256dh: s.keys.p256dh, auth: s.keys.auth } }));
      return { ok: 1 };
    }
    if (path === 'push/unsubscribe') { this.sql.exec('DELETE FROM sub WHERE endpoint=?', String(body.endpoint)); return { ok: 1 }; }
    if (path === 'push/test') {
      const mins = this.reminders();
      const n = await this.push({ title: 'Reminders are on', body: mins.length ? `Set for ${mins.map(span).join(', ')} before you leave home.` : 'You have not set any reminder times yet.', url: '/' }, 600);
      return n ? { ok: 1 } : { error: 'The test could not be delivered. Turn reminders off and on again.', status: 502 };
    }
    return { error: 'Not found', status: 404 };
  }

  // Each cat/list/trip/item is its own record; the latest edit of a record wins.
  async sync({ since = 0, changes = [] }) {
    if (!Array.isArray(changes) || changes.length > 500) return { error: 'Bad request' };
    const now = Date.now(), lost = [];
    let rev = this.meta('rev') || 0;
    for (const c of changes) {
      const v = c.v == null ? null : JSON.stringify(c.v);
      if (!/^(cat|list|trip|item|set):[\w-]{1,40}$/.test(c.k) || (v && v.length > 4000)) continue;
      const t = Math.min(Number(c.t) || now, now + 60e3);
      const cur = this.rows('SELECT v,t FROM rec WHERE k=?', c.k)[0];
      if (cur && cur.t > t) { lost.push({ k: c.k, v: JSON.parse(cur.v), t: cur.t }); continue; }
      if (cur && cur.t === t && cur.v === (v ?? 'null')) continue;
      this.sql.exec('INSERT OR REPLACE INTO rec VALUES(?,?,?,?)', c.k, v ?? 'null', t, ++rev);
    }
    this.meta('rev', rev);
    const fresh = this.rows('SELECT k,v,t FROM rec WHERE rev>? ORDER BY rev', Number(since) || 0).map((r) => ({ ...r, v: JSON.parse(r.v) }));
    if (changes.some((c) => /^(trip|set):/.test(c.k))) await this.schedule();
    return { rev, records: [...lost, ...fresh] };
  }

  reminders() {
    const r = this.rows("SELECT v FROM rec WHERE k='set:remind'")[0], v = r && JSON.parse(r.v);
    const list = Array.isArray(v?.mins) ? v.mins : DEFAULT_REMINDERS;
    return [...new Set(list.map(Number))].filter((m) => m >= 1 && m <= 43200).sort((a, b) => b - a).slice(0, 8);
  }

  due() {
    const now = Date.now(), out = [], reminders = this.reminders();
    for (const r of this.rows("SELECT k,v FROM rec WHERE k LIKE 'trip:%' AND v<>'null'")) {
      const trip = JSON.parse(r.v);
      if (!trip.leave || trip.done) continue;
      for (const m of reminders) {
        const at = trip.leave - m * 60e3, key = `${r.k}|${trip.leave}|${m}m`;
        if (at > now - GRACE && !this.rows('SELECT k FROM sent WHERE k=?', key).length) out.push({ at, m, key, trip, id: r.k });
      }
    }
    return out.sort((a, b) => a.at - b.at);
  }
  async schedule() {
    const next = this.due()[0];
    if (next) await this.ctx.storage.setAlarm(Math.max(next.at, Date.now() + 500));
    else await this.ctx.storage.deleteAlarm();
  }

  async alarm() {
    for (const { at, m, key, trip, id } of this.due()) {
      if (at > Date.now()) break;
      this.sql.exec('INSERT OR IGNORE INTO sent VALUES(?)', key);
      const items = this.rows("SELECT v FROM rec WHERE k LIKE 'item:%' AND v<>'null'").map((r) => JSON.parse(r.v)).filter((i) => i.p === id);
      const left = items.filter((i) => !i.d).map((i) => i.n);
      const body = !items.length ? 'Your packing list is still empty.'
        : !left.length ? `All ${items.length} items are packed. Have a good trip!`
        : `${left.length} still to pack: ${left.slice(0, 4).join(', ')}${left.length > 4 ? ` and ${left.length - 4} more` : ''}.`;
      await this.push({ title: `${trip.name}: leaving in ${span(m)}`, body, url: '/#' + id.replace(':', '-'), tag: id }, Math.min(m * 50, 6 * 3600));
    }
    await this.schedule();
  }

  async vapid() { return this.meta('vapid') || this.meta('vapid', await newVapidKeys()); }

  async push(payload, ttl) {
    const vapid = await this.vapid(), contact = this.meta('contact');
    const results = await Promise.all(this.rows('SELECT v FROM sub').map(async (r) => {
      const sub = JSON.parse(r.v);
      for (let i = 0; i < 3; i++) {
        const res = await sendPush(sub, vapid, contact, payload, ttl).catch((e) => (console.error(e), 'retry'));
        if (res === 'ok') return 1;
        if (res === 'gone') { this.sql.exec('DELETE FROM sub WHERE endpoint=?', sub.endpoint); return 0; }
        await new Promise((f) => setTimeout(f, 1000 * (i + 1)));
      }
      return 0;
    }));
    return results.reduce((a, b) => a + b, 0);
  }
}
