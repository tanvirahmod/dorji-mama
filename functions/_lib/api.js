// Cloudflare Pages Function API: the same /api/* routes as server/index.js,
// written for the Workers runtime (Web Fetch API + WebCrypto + @libsql/client/web).

import { createClient } from '@libsql/client/web';
import { makeSeedSampleData } from './seed.js';

const COOKIE_NAME = 'db_session';
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

const GENDERS = ['Male', 'Female', 'Other'];
const FABRIC_SOURCES = ['Customer Supplied', 'Shop Fabric'];
const STATUSES = ['Measured', 'Cutting', 'Stitching', 'Trial/Ready', 'Delivered'];
const PAYMENT_METHODS = ['Cash', 'bKash', 'Nagad', 'Rocket', 'Bank/Card'];

// ---------------------------------------------------------------- helpers

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const nowIso = () => new Date().toISOString();
const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const num = (v, fallback = 0) => {
  if (v === null || v === undefined || v === '') return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : NaN;
};
const str = (v) => (v === null || v === undefined ? '' : String(v).trim());
const toInt = (v, fallback) => {
  const n = parseInt(String(v ?? ''), 10);
  return Number.isFinite(n) ? n : fallback;
};
const isDateStr = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v);
const normalizePhone = (v) => {
  const raw = str(v);
  if (!raw) return '';
  const digits = raw.replace(/\D/g, '');
  return `${raw.startsWith('+') ? '+' : ''}${digits}`;
};
const isPhone = (v) => /^\+?\d{6,15}$/.test(v);

function parseJson(text, fallback) {
  try {
    const v = JSON.parse(text);
    return v ?? fallback;
  } catch {
    return fallback;
  }
}

// ---------------------------------------------------------------- database

const NOW = "(strftime('%Y-%m-%dT%H:%M:%fZ','now'))";

const MIGRATIONS = [
  `CREATE TABLE IF NOT EXISTS customers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    phone TEXT NOT NULL,
    address TEXT,
    gender TEXT NOT NULL DEFAULT 'Male',
    weight_kg REAL,
    last_measured_at TEXT,
    notes TEXT,
    created_at TEXT NOT NULL DEFAULT ${NOW}
  )`,
  `CREATE INDEX IF NOT EXISTS idx_customers_phone ON customers(phone)`,
  `CREATE INDEX IF NOT EXISTS idx_customers_name ON customers(name)`,
  `CREATE TABLE IF NOT EXISTS measurement_profiles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
    garment_type TEXT NOT NULL,
    unit TEXT NOT NULL DEFAULT 'in' CHECK (unit IN ('in','cm')),
    measurements_json TEXT NOT NULL DEFAULT '{}',
    style_notes TEXT,
    weight_at_measure_kg REAL,
    created_at TEXT NOT NULL DEFAULT ${NOW},
    updated_at TEXT NOT NULL DEFAULT ${NOW}
  )`,
  `CREATE INDEX IF NOT EXISTS idx_profiles_customer ON measurement_profiles(customer_id)`,
  `CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_code TEXT NOT NULL UNIQUE,
    customer_id INTEGER NOT NULL REFERENCES customers(id),
    garment_type TEXT NOT NULL,
    fabric_source TEXT NOT NULL DEFAULT 'Customer Supplied'
      CHECK (fabric_source IN ('Customer Supplied','Shop Fabric')),
    measurement_snapshot_json TEXT NOT NULL DEFAULT '{}',
    style_notes TEXT,
    delivery_date TEXT,
    status TEXT NOT NULL DEFAULT 'Measured'
      CHECK (status IN ('Measured','Cutting','Stitching','Trial/Ready','Delivered')),
    total_amount REAL NOT NULL DEFAULT 0,
    discount REAL NOT NULL DEFAULT 0,
    advance_paid REAL NOT NULL DEFAULT 0,
    due_amount REAL NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT ${NOW}
  )`,
  `CREATE INDEX IF NOT EXISTS idx_orders_customer ON orders(customer_id)`,
  `CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status)`,
  `CREATE INDEX IF NOT EXISTS idx_orders_delivery ON orders(delivery_date)`,
  `CREATE TABLE IF NOT EXISTS payments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    amount REAL NOT NULL,
    method TEXT NOT NULL DEFAULT 'Cash'
      CHECK (method IN ('Cash','bKash','Nagad','Rocket','Bank/Card')),
    note TEXT,
    paid_at TEXT NOT NULL DEFAULT ${NOW}
  )`,
  `CREATE INDEX IF NOT EXISTS idx_payments_order ON payments(order_id)`,
  `CREATE INDEX IF NOT EXISTS idx_payments_paid_at ON payments(paid_at)`,
  `CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT ${NOW}
  )`,
  `CREATE TABLE IF NOT EXISTS garments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    category TEXT NOT NULL CHECK (category IN ('Men','Women')),
    name TEXT NOT NULL,
    bn TEXT,
    preset_key TEXT,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT ${NOW},
    updated_at TEXT NOT NULL DEFAULT ${NOW},
    fields_json TEXT,
    default_price REAL
  )`,
];

// One client per isolate (reused across requests). Works with libsql:// and https:// Turso URLs.
let dbCache = null;

// Trim spaces and matching quotes that can be pasted into dashboard env vars.
function cleanEnv(value) {
  let s = str(value);
  if (s.length >= 2 && ((s[0] === '"' && s[s.length - 1] === '"') || (s[0] === "'" && s[s.length - 1] === "'"))) {
    s = s.slice(1, -1).trim();
  }
  return s;
}

function getDb(env) {
  const url = cleanEnv(env.TURSO_DATABASE_URL);
  const authToken = cleanEnv(env.TURSO_AUTH_TOKEN);
  if (!url) throw new HttpError(500, 'TURSO_DATABASE_URL is not configured on the server.');
  if (!/^(libsql|https?):\/\//i.test(url)) {
    throw new HttpError(500, 'TURSO_DATABASE_URL must start with libsql:// or https://.');
  }
  if (url.startsWith('libsql://') && !authToken) {
    throw new HttpError(500, 'TURSO_AUTH_TOKEN is not configured on the server.');
  }
  const cacheKey = `${url}\n${authToken}`;
  if (!dbCache || dbCache.url !== cacheKey) {
    dbCache = {
      url: cacheKey,
      client: createClient({ url, authToken: authToken || undefined }),
      ready: null,
    };
  }
  return dbCache;
}

const DEFAULT_GARMENTS = [
  { key: 'panjabi_regular', category: 'Men', name: 'Panjabi (Regular)', bn: 'পাঞ্জাবি (রেগুলার)' },
  { key: 'panjabi_slim', category: 'Men', name: 'Panjabi (Slim)', bn: 'পাঞ্জাবি (স্লিম)' },
  { key: 'panjabi_short', category: 'Men', name: 'Panjabi (Short)', bn: 'পাঞ্জাবি (শর্ট)' },
  { key: 'kabli_set', category: 'Men', name: 'Kabli Set', bn: 'কাবলি সেট' },
  { key: 'fatua', category: 'Men', name: 'Fatua', bn: 'ফতুয়া' },
  { key: 'shirt', category: 'Men', name: 'Shirt', bn: 'শার্ট' },
  { key: 'trouser', category: 'Men', name: 'Trouser / Pant', bn: 'ট্রাউজার / প্যান্ট' },
  { key: 'pajama_drawstring', category: 'Men', name: 'Pajama (Drawstring)', bn: 'পায়জামা (ডোরি)' },
  { key: 'pajama_churidar', category: 'Men', name: 'Pajama (Churidar)', bn: 'পায়জামা (চুড়িদার)' },
  { key: 'blazer_suit', category: 'Men', name: 'Blazer / Suit', bn: 'ব্লেজার / স্যুট' },
  { key: 'salwar_kameez', category: 'Women', name: 'Salwar Kameez (3-Piece)', bn: 'সালোয়ার কামিজ (থ্রি-পিস)' },
  { key: 'kurti', category: 'Women', name: 'Kurti / Tunic', bn: 'কুর্তি / টিউনিক' },
  { key: 'blouse', category: 'Women', name: 'Blouse (for Sharee)', bn: 'ব্লাউজ (শাড়ি)' },
  { key: 'petticoat', category: 'Women', name: 'Petticoat / Saya', bn: 'পেটিকোট / সায়া' },
  { key: 'borka', category: 'Women', name: 'Borka / Abaya', bn: 'বোরকা / আবায়া' },
  { key: 'gown', category: 'Women', name: 'Gown / Maxi', bn: 'গাউন / ম্যাক্সি' },
];

async function seedDefaultGarments(client) {
  const row = await get(client, 'SELECT COUNT(*) AS n FROM garments');
  if (row && Number(row.n) > 0) return;
  const now = nowIso();
  let order = 0;
  for (const g of DEFAULT_GARMENTS) {
    await run(
      client,
      `INSERT INTO garments (category, name, bn, preset_key, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [g.category, g.name, g.bn, g.key, order++, now, now]
    );
  }
}

async function migrate(client) {
  for (const stmt of MIGRATIONS) {
    await client.execute(stmt);
  }
  try {
    await run(client, 'ALTER TABLE garments ADD COLUMN fields_json TEXT');
  } catch {
    // column already exists
  }
  try {
    await run(client, 'ALTER TABLE garments ADD COLUMN default_price REAL');
  } catch {
    // column already exists
  }
  await seedDefaultGarments(client);
}

async function migrateWithRetry(client, attempts = 4) {
  let lastError;
  for (let i = 0; i < attempts; i++) {
    try {
      await migrate(client);
      return;
    } catch (err) {
      lastError = err;
      await new Promise((r) => setTimeout(r, 1000 * (i + 1)));
    }
  }
  throw lastError;
}

async function getClient(env) {
  const db = getDb(env);
  if (!db.ready) {
    db.ready = migrateWithRetry(db.client).catch((err) => {
      db.ready = null;
      throw err;
    });
  }
  await db.ready;
  return db.client;
}

async function all(client, sql, args = []) {
  const res = await client.execute({ sql, args });
  return res.rows.map((row) => {
    const obj = {};
    res.columns.forEach((col, i) => {
      obj[col] = row[i];
    });
    return obj;
  });
}

async function get(client, sql, args = []) {
  const rows = await all(client, sql, args);
  return rows[0] ?? null;
}

async function run(client, sql, args = []) {
  return client.execute({ sql, args });
}

// ---------------------------------------------------------------- auth (WebCrypto)

const enc = new TextEncoder();
const dec = new TextDecoder();

function b64urlFromBytes(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function bytesFromB64url(s) {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function timingSafeEqualStr(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function timingSafeEqualBytes(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

async function hmac(secret, data) {
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(data));
  return b64urlFromBytes(new Uint8Array(sig));
}

async function sha256Bytes(text) {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(text)));
}

async function signToken(secret, payload) {
  const body = b64urlFromBytes(enc.encode(JSON.stringify(payload)));
  const sig = await hmac(secret, body);
  return `${body}.${sig}`;
}

async function verifyToken(secret, token) {
  if (!token || typeof token !== 'string' || !secret) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expected = await hmac(secret, body);
  if (!timingSafeEqualStr(sig, expected)) return null;
  try {
    const payload = JSON.parse(dec.decode(bytesFromB64url(body)));
    if (!payload || typeof payload.exp !== 'number' || payload.exp < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i === -1) continue;
    const k = part.slice(0, i).trim();
    const v = part.slice(i + 1).trim();
    if (!k) continue;
    try {
      out[k] = decodeURIComponent(v);
    } catch {
      out[k] = v;
    }
  }
  return out;
}

function getAuthToken(request) {
  const header = request.headers.get('authorization') || '';
  if (header.toLowerCase().startsWith('bearer ')) return header.slice(7).trim();
  const cookies = parseCookies(request.headers.get('cookie'));
  return cookies[COOKIE_NAME] || null;
}

function sessionCookie(value, { maxAge, secure }) {
  let c = `${COOKIE_NAME}=${value}; Max-Age=${maxAge}; Path=/; HttpOnly; SameSite=Lax`;
  if (secure) c += '; Secure';
  return c;
}

// Simple in-memory login rate limit per isolate: 10 failures per IP per 15 minutes.
const loginFailures = new Map();
const RATE_WINDOW_MS = 15 * 60 * 1000;
const RATE_MAX = 10;

function isRateLimited(ip) {
  const entry = loginFailures.get(ip);
  if (!entry) return false;
  if (Date.now() > entry.resetAt) {
    loginFailures.delete(ip);
    return false;
  }
  return entry.count >= RATE_MAX;
}
function recordFailure(ip) {
  const entry = loginFailures.get(ip);
  if (!entry || Date.now() > entry.resetAt) {
    loginFailures.set(ip, { count: 1, resetAt: Date.now() + RATE_WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

// ---------------------------------------------------------------- serializers & validation

function serializeProfile(row) {
  return {
    ...row,
    measurements: parseJson(row.measurements_json, {}),
  };
}

function serializeOrder(row) {
  const snapshot = parseJson(row.measurement_snapshot_json, {});
  const hasUnit = snapshot && typeof snapshot === 'object' && snapshot.measurements;
  return {
    ...row,
    measurement: hasUnit
      ? { unit: snapshot.unit === 'cm' ? 'cm' : 'in', measurements: snapshot.measurements || {} }
      : { unit: 'in', measurements: snapshot || {} },
  };
}

function cleanMeasurements(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new HttpError(400, 'Measurements must be an object of field values.');
  }
  const out = {};
  for (const [rawKey, rawVal] of Object.entries(input)) {
    const key = String(rawKey).trim();
    if (!key) continue;
    if (rawVal === null || rawVal === undefined || rawVal === '') continue;
    const s = String(rawVal).trim();
    if (s === '') continue;
    const n = Number(s);
    out[key] = Number.isFinite(n) ? n : s.slice(0, 60);
    if (Object.keys(out).length > 60) break;
  }
  return out;
}

function cleanUnit(unit) {
  return unit === 'cm' ? 'cm' : 'in';
}

function cleanDate(value, field) {
  const s = str(value);
  if (!s) return null;
  if (!isDateStr(s)) throw new HttpError(400, `${field} must be a date in YYYY-MM-DD format.`);
  return s;
}

function slugifyKey(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
}

function cleanGarmentFields(input) {
  if (input === undefined) return null;
  if (input === null) return null;
  if (!Array.isArray(input)) throw new HttpError(400, 'Fields must be a list.');
  const out = [];
  const seen = new Set();
  for (const raw of input) {
    if (!raw || typeof raw !== 'object') continue;
    const en = str(raw.en);
    if (!en) continue;
    let key = str(raw.key);
    if (!key) key = slugifyKey(en);
    if (!key) key = `field_${out.length + 1}`;
    let unique = key;
    let i = 2;
    while (seen.has(unique)) {
      unique = `${key}_${i++}`;
    }
    seen.add(unique);
    out.push({ key: unique, en, bn: str(raw.bn) || null });
    if (out.length >= 60) break;
  }
  return out;
}

function cleanGarmentPrice(input) {
  if (input === undefined || input === null || input === '') return null;
  const n = Number(input);
  if (!Number.isFinite(n) || n < 0) throw new HttpError(400, 'Default price must be a number.');
  return Math.round(n * 100) / 100;
}

// ---------------------------------------------------------------- response helpers

function json(data, status = 200, headers = {}) {
  const h = new Headers(headers);
  h.set('Content-Type', 'application/json; charset=utf-8');
  h.set('Cache-Control', 'no-store');
  return new Response(JSON.stringify(data), { status, headers: h });
}

async function readBody(request) {
  const text = await request.text();
  if (text.length > 1_000_000) throw new HttpError(413, 'Request body is too large.');
  if (!text) return {};
  try {
    const body = JSON.parse(text);
    return body && typeof body === 'object' ? body : {};
  } catch {
    throw new HttpError(400, 'Invalid JSON body.');
  }
}

// ---------------------------------------------------------------- route table

const routes = [];

function route(method, pattern, handler) {
  const keys = [];
  const src =
    '^' +
    pattern.replace(/:[A-Za-z]+/g, (m) => {
      keys.push(m.slice(1));
      return '([^/]+)';
    }) +
    '$';
  routes.push({ method, re: new RegExp(src), keys, handler });
}

async function nextOrderCode(client) {
  const row = await get(
    client,
    `SELECT MAX(CAST(SUBSTR(order_code, 4) AS INTEGER)) AS max_num FROM orders WHERE order_code LIKE 'DB-%'`
  );
  const next = Math.max(1000, Number(row?.max_num || 0)) + 1;
  return `DB-${next}`;
}

async function getOrderFull(client, id) {
  const order = await get(
    client,
    `SELECT o.*, c.name AS customer_name, c.phone AS customer_phone, c.address AS customer_address,
            c.gender AS customer_gender
     FROM orders o JOIN customers c ON c.id = o.customer_id WHERE o.id = ?`,
    [id]
  );
  if (!order) return null;
  const payments = await all(client, 'SELECT * FROM payments WHERE order_id = ? ORDER BY paid_at ASC, id ASC', [id]);
  const customer = await get(client, 'SELECT * FROM customers WHERE id = ?', [order.customer_id]);
  const profiles = (
    await all(
      client,
      'SELECT * FROM measurement_profiles WHERE customer_id = ? ORDER BY updated_at DESC, id DESC',
      [order.customer_id]
    )
  ).map(serializeProfile);
  return { ...serializeOrder(order), payments, customer, profiles };
}

// ----- dashboard

route('GET', '/api/me', async () => json({ ok: true }));

route('GET', '/api/dashboard', async ({ request, env }) => {
  const client = await getClient(env);
  const url = new URL(request.url);
  const dateParam = str(url.searchParams.get('date'));
  let from = isDateStr(str(url.searchParams.get('from'))) ? str(url.searchParams.get('from')) : (isDateStr(dateParam) ? dateParam : nowIso().slice(0, 10));
  let to = isDateStr(str(url.searchParams.get('to'))) ? str(url.searchParams.get('to')) : from;
  if (from > to) { const tmp = from; from = to; to = tmp; }

  const todayDeliveries = (
    await all(
      client,
      `SELECT o.*, c.name AS customer_name, c.phone AS customer_phone
       FROM orders o JOIN customers c ON c.id = o.customer_id
       WHERE o.delivery_date >= ? AND o.delivery_date <= ?
       ORDER BY CASE WHEN o.status = 'Delivered' THEN 1 ELSE 0 END, o.id ASC`,
      [from, to]
    )
  ).map(serializeOrder);

  const activeOrders = (
    await all(
      client,
      `SELECT o.*, c.name AS customer_name, c.phone AS customer_phone
       FROM orders o JOIN customers c ON c.id = o.customer_id
       WHERE o.status != 'Delivered'
       ORDER BY CASE WHEN o.delivery_date IS NULL THEN 1 ELSE 0 END, o.delivery_date ASC, o.id ASC
       LIMIT 100`
    )
  ).map(serializeOrder);

  const due = await get(client, 'SELECT COALESCE(SUM(due_amount), 0) AS total FROM orders');
  const collected = await get(
    client,
    'SELECT COALESCE(SUM(amount), 0) AS total FROM payments WHERE substr(paid_at, 1, 10) >= ? AND substr(paid_at, 1, 10) <= ?',
    [from, to]
  );
  const overdue = await get(
    client,
    `SELECT COUNT(*) AS n FROM orders WHERE status != 'Delivered' AND delivery_date IS NOT NULL AND delivery_date < ?`,
    [to]
  );
  const customers = await get(client, 'SELECT COUNT(*) AS n FROM customers');
  const orders = await get(client, 'SELECT COUNT(*) AS n FROM orders');

  const byStatus = {};
  for (const s of STATUSES) byStatus[s] = 0;
  const statusRows = await all(client, `SELECT status, COUNT(*) AS n FROM orders GROUP BY status`);
  for (const row of statusRows) byStatus[row.status] = Number(row.n);

  return json({
    date: from,
    from,
    to,
    todayDeliveries,
    activeOrders,
    stats: {
      totalDue: round2(Number(due?.total || 0)),
      todayCollected: round2(Number(collected?.total || 0)),
      activeCount: activeOrders.length,
      todayDeliveryCount: todayDeliveries.filter((o) => o.status !== 'Delivered').length,
      overdueCount: Number(overdue?.n || 0),
      totalCustomers: Number(customers?.n || 0),
      totalOrders: Number(orders?.n || 0),
      byStatus,
    },
  });
});

// ----- customers

route('GET', '/api/customers', async ({ request, env }) => {
  const client = await getClient(env);
  const params = new URL(request.url).searchParams;
  const q = str(params.get('q'));
  const like = `%${q}%`;
  const paginated = params.has('page') || params.has('limit');
  const limit = Math.min(Math.max(toInt(params.get('limit'), 30), 1), 100);
  const countRow = await get(
    client,
    `SELECT COUNT(*) AS n FROM customers c WHERE (? = '' OR c.name LIKE ? OR c.phone LIKE ?)`,
    [q, like, like]
  );
  const total = Number(countRow?.n ?? 0);
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const page = Math.min(Math.max(toInt(params.get('page'), 1), 1), totalPages);
  const rows = await all(
    client,
    `SELECT c.*,
       (SELECT COUNT(*) FROM orders o WHERE o.customer_id = c.id) AS order_count,
       (SELECT garment_type FROM measurement_profiles p WHERE p.customer_id = c.id
         ORDER BY updated_at DESC, id DESC LIMIT 1) AS last_garment_type
     FROM customers c
     WHERE (? = '' OR c.name LIKE ? OR c.phone LIKE ?)
     ORDER BY c.id DESC
     LIMIT ? OFFSET ?`,
    [q, like, like, limit, (page - 1) * limit]
  );
  if (!paginated) return json(rows);
  return json({ items: rows, total, page, limit, totalPages });
});

route('POST', '/api/customers', async ({ request, env }) => {
  const client = await getClient(env);
  const b = await readBody(request);
  const name = str(b.name);
  const phone = normalizePhone(b.phone);
  const address = str(b.address) || null;
  const gender = GENDERS.includes(b.gender) ? b.gender : 'Male';
  const notes = str(b.notes) || null;
  const weight = b.weight_kg === '' || b.weight_kg === null || b.weight_kg === undefined ? null : num(b.weight_kg);

  if (!name) throw new HttpError(400, 'Customer name is required.');
  if (!isPhone(phone)) throw new HttpError(400, 'Phone must be a valid phone number for any country, with or without the country code.');
  if (weight !== null && (Number.isNaN(weight) || weight <= 0 || weight > 400)) {
    throw new HttpError(400, 'Weight must be a number between 1 and 400 kg.');
  }

  const existing = await get(client, 'SELECT id, name FROM customers WHERE phone = ?', [phone]);
  if (existing) {
    throw new HttpError(409, `This phone number is already saved for ${existing.name}.`);
  }

  const now = nowIso();
  const result = await run(
    client,
    `INSERT INTO customers (name, phone, address, gender, weight_kg, last_measured_at, notes, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [name, phone, address, gender, weight, weight !== null ? now : null, notes, now]
  );
  const customer = await get(client, 'SELECT * FROM customers WHERE id = ?', [Number(result.lastInsertRowid)]);
  return json(customer, 201);
});

route('GET', '/api/customers/:id', async ({ params, env }) => {
  const client = await getClient(env);
  const id = Number(params.id);
  const customer = await get(client, 'SELECT * FROM customers WHERE id = ?', [id]);
  if (!customer) throw new HttpError(404, 'Customer not found.');

  const profiles = (
    await all(
      client,
      'SELECT * FROM measurement_profiles WHERE customer_id = ? ORDER BY updated_at DESC, id DESC',
      [id]
    )
  ).map(serializeProfile);

  const orders = (
    await all(client, 'SELECT * FROM orders WHERE customer_id = ? ORDER BY id DESC', [id])
  ).map(serializeOrder);

  return json({ customer, profiles, orders });
});

route('PUT', '/api/customers/:id', async ({ params, request, env }) => {
  const client = await getClient(env);
  const id = Number(params.id);
  const existing = await get(client, 'SELECT * FROM customers WHERE id = ?', [id]);
  if (!existing) throw new HttpError(404, 'Customer not found.');
  const b = await readBody(request);

  const name = b.name !== undefined ? str(b.name) : existing.name;
  const phone = b.phone !== undefined ? normalizePhone(b.phone) : existing.phone;
  const address = b.address !== undefined ? str(b.address) || null : existing.address;
  const gender = b.gender !== undefined && GENDERS.includes(b.gender) ? b.gender : existing.gender;
  const notes = b.notes !== undefined ? str(b.notes) || null : existing.notes;

  let weight = existing.weight_kg;
  let measuredAt = existing.last_measured_at;
  if (b.weight_kg !== undefined) {
    if (b.weight_kg === '' || b.weight_kg === null) {
      weight = null;
    } else {
      const w = num(b.weight_kg);
      if (Number.isNaN(w) || w <= 0 || w > 400) {
        throw new HttpError(400, 'Weight must be a number between 1 and 400 kg.');
      }
      weight = w;
      if (w !== existing.weight_kg) measuredAt = nowIso();
    }
  }

  if (!name) throw new HttpError(400, 'Customer name is required.');
  if (!isPhone(phone)) throw new HttpError(400, 'Phone must be a valid phone number for any country, with or without the country code.');
  if (phone !== existing.phone) {
    const dup = await get(client, 'SELECT id, name FROM customers WHERE phone = ? AND id != ?', [phone, id]);
    if (dup) throw new HttpError(409, `This phone number is already saved for ${dup.name}.`);
  }

  await run(
    client,
    `UPDATE customers SET name = ?, phone = ?, address = ?, gender = ?, weight_kg = ?, last_measured_at = ?, notes = ?
     WHERE id = ?`,
    [name, phone, address, gender, weight, measuredAt, notes, id]
  );
  return json(await get(client, 'SELECT * FROM customers WHERE id = ?', [id]));
});

route('DELETE', '/api/customers/:id', async ({ params, env }) => {
  const client = await getClient(env);
  const id = Number(params.id);
  const existing = await get(client, 'SELECT id FROM customers WHERE id = ?', [id]);
  if (!existing) throw new HttpError(404, 'Customer not found.');
  await run(client, 'DELETE FROM payments WHERE order_id IN (SELECT id FROM orders WHERE customer_id = ?)', [id]);
  await run(client, 'DELETE FROM orders WHERE customer_id = ?', [id]);
  await run(client, 'DELETE FROM measurement_profiles WHERE customer_id = ?', [id]);
  await run(client, 'DELETE FROM customers WHERE id = ?', [id]);
  return json({ ok: true });
});

// ----- measurement profiles

route('POST', '/api/customers/:id/profiles', async ({ params, request, env }) => {
  const client = await getClient(env);
  const customerId = Number(params.id);
  const customer = await get(client, 'SELECT * FROM customers WHERE id = ?', [customerId]);
  if (!customer) throw new HttpError(404, 'Customer not found.');
  const b = await readBody(request);

  const garmentType = str(b.garment_type);
  if (!garmentType) throw new HttpError(400, 'Garment type is required.');
  const unit = cleanUnit(b.unit);
  const measurements = cleanMeasurements(b.measurements);
  const styleNotes = str(b.style_notes) || null;
  let weight =
    b.weight_at_measure_kg === '' || b.weight_at_measure_kg === null || b.weight_at_measure_kg === undefined
      ? null
      : num(b.weight_at_measure_kg);
  if (weight !== null && (Number.isNaN(weight) || weight <= 0 || weight > 400)) {
    throw new HttpError(400, 'Weight must be a number between 1 and 400 kg.');
  }
  // Default to the customer's last saved weight when none is given.
  if (weight === null && customer.weight_kg !== null) weight = Number(customer.weight_kg);

  const now = nowIso();
  const result = await run(
    client,
    `INSERT INTO measurement_profiles
       (customer_id, garment_type, unit, measurements_json, style_notes, weight_at_measure_kg, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [customerId, garmentType, unit, JSON.stringify(measurements), styleNotes, weight, now, now]
  );

  // A fresh measurement updates the customer's weight and last-measured date.
  if (weight !== null) {
    await run(client, 'UPDATE customers SET weight_kg = ?, last_measured_at = ? WHERE id = ?', [
      weight,
      now,
      customerId,
    ]);
  } else {
    await run(client, 'UPDATE customers SET last_measured_at = ? WHERE id = ?', [now, customerId]);
  }

  const row = await get(client, 'SELECT * FROM measurement_profiles WHERE id = ?', [Number(result.lastInsertRowid)]);
  return json(serializeProfile(row), 201);
});

route('PUT', '/api/profiles/:id', async ({ params, request, env }) => {
  const client = await getClient(env);
  const id = Number(params.id);
  const existing = await get(client, 'SELECT * FROM measurement_profiles WHERE id = ?', [id]);
  if (!existing) throw new HttpError(404, 'Measurement profile not found.');
  const b = await readBody(request);

  const garmentType = b.garment_type !== undefined ? str(b.garment_type) : existing.garment_type;
  if (!garmentType) throw new HttpError(400, 'Garment type is required.');
  const unit = b.unit !== undefined ? cleanUnit(b.unit) : existing.unit;
  const measurements =
    b.measurements !== undefined ? cleanMeasurements(b.measurements) : parseJson(existing.measurements_json, {});
  const styleNotes = b.style_notes !== undefined ? str(b.style_notes) || null : existing.style_notes;
  let weight = existing.weight_at_measure_kg;
  if (b.weight_at_measure_kg !== undefined) {
    if (b.weight_at_measure_kg === '' || b.weight_at_measure_kg === null) {
      weight = null;
    } else {
      const w = num(b.weight_at_measure_kg);
      if (Number.isNaN(w) || w <= 0 || w > 400) {
        throw new HttpError(400, 'Weight must be a number between 1 and 400 kg.');
      }
      weight = w;
    }
  }
  const now = nowIso();
  await run(
    client,
    `UPDATE measurement_profiles
     SET garment_type = ?, unit = ?, measurements_json = ?, style_notes = ?, weight_at_measure_kg = ?, updated_at = ?
     WHERE id = ?`,
    [garmentType, unit, JSON.stringify(measurements), styleNotes, weight, now, id]
  );
  if (b.weight_at_measure_kg !== undefined && weight !== null) {
    await run(client, 'UPDATE customers SET weight_kg = ?, last_measured_at = ? WHERE id = ?', [
      weight,
      now,
      existing.customer_id,
    ]);
  }
  return json(serializeProfile(await get(client, 'SELECT * FROM measurement_profiles WHERE id = ?', [id])));
});

route('DELETE', '/api/profiles/:id', async ({ params, env }) => {
  const client = await getClient(env);
  const id = Number(params.id);
  const existing = await get(client, 'SELECT id FROM measurement_profiles WHERE id = ?', [id]);
  if (!existing) throw new HttpError(404, 'Measurement profile not found.');
  await run(client, 'DELETE FROM measurement_profiles WHERE id = ?', [id]);
  return json({ ok: true });
});

// ----- orders

route('GET', '/api/orders', async ({ request, env }) => {
  const client = await getClient(env);
  const sp = new URL(request.url).searchParams;
  const status = str(sp.get('status'));
  const q = str(sp.get('q'));
  const like = `%${q}%`;
  const rows = await all(
    client,
    `SELECT o.*, c.name AS customer_name, c.phone AS customer_phone
     FROM orders o JOIN customers c ON c.id = o.customer_id
     WHERE (? = '' OR o.status = ?)
       AND (? = '' OR o.order_code LIKE ? OR c.name LIKE ? OR c.phone LIKE ?)
     ORDER BY o.id DESC
     LIMIT 200`,
    [status, status, q, like, like, like]
  );
  return json(rows.map(serializeOrder));
});

route('POST', '/api/orders', async ({ request, env }) => {
  const client = await getClient(env);
  const b = await readBody(request);
  const customerId = Number(b.customer_id);
  if (!customerId) throw new HttpError(400, 'Please choose a customer.');
  const customer = await get(client, 'SELECT * FROM customers WHERE id = ?', [customerId]);
  if (!customer) throw new HttpError(404, 'Customer not found.');

  const garmentType = str(b.garment_type);
  if (!garmentType) throw new HttpError(400, 'Garment type is required.');
  const fabricSource = FABRIC_SOURCES.includes(b.fabric_source) ? b.fabric_source : 'Customer Supplied';
  const unit = cleanUnit(b.measurement_unit);
  const measurements = cleanMeasurements(b.measurements ?? {});
  const styleNotes = str(b.style_notes) || null;
  const deliveryDate = cleanDate(b.delivery_date, 'Delivery date');

  const total = num(b.total_amount, 0);
  const discount = num(b.discount, 0);
  const advance = num(b.advance_paid, 0);
  if ([total, discount, advance].some((n) => Number.isNaN(n) || n < 0)) {
    throw new HttpError(400, 'Total, discount and advance must be zero or positive numbers.');
  }
  if (discount > total) throw new HttpError(400, 'Discount cannot be more than the total amount.');
  const payable = round2(total - discount);
  if (advance > payable) throw new HttpError(400, 'Advance cannot be more than the payable amount.');

  // Validate weight before writing anything, so a bad value cannot leave a partial order.
  let weight = null;
  const weightProvided = b.weight_kg !== '' && b.weight_kg !== null && b.weight_kg !== undefined;
  if (weightProvided) {
    weight = num(b.weight_kg);
    if (Number.isNaN(weight) || weight <= 0 || weight > 400) {
      throw new HttpError(400, 'Weight must be a number between 1 and 400 kg.');
    }
  }

  const method = PAYMENT_METHODS.includes(b.payment_method) ? b.payment_method : 'Cash';
  const now = nowIso();
  const orderCode = await nextOrderCode(client);
  const snapshot = JSON.stringify({ unit, measurements });

  const result = await run(
    client,
    `INSERT INTO orders
       (order_code, customer_id, garment_type, fabric_source, measurement_snapshot_json, style_notes,
        delivery_date, status, total_amount, discount, advance_paid, due_amount, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'Measured', ?, ?, ?, ?, ?)`,
    [
      orderCode,
      customerId,
      garmentType,
      fabricSource,
      snapshot,
      styleNotes,
      deliveryDate,
      round2(total),
      round2(discount),
      round2(advance),
      round2(payable - advance),
      now,
    ]
  );
  const orderId = Number(result.lastInsertRowid);

  if (advance > 0) {
    await run(client, `INSERT INTO payments (order_id, amount, method, note, paid_at) VALUES (?, ?, ?, ?, ?)`, [
      orderId,
      round2(advance),
      method,
      'Advance at order',
      now,
    ]);
  }

  // Save the measurements as a reusable profile when asked.
  if (b.save_profile) {
    await run(
      client,
      `INSERT INTO measurement_profiles
         (customer_id, garment_type, unit, measurements_json, style_notes, weight_at_measure_kg, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [customerId, garmentType, unit, JSON.stringify(measurements), styleNotes, weight ?? customer.weight_kg ?? null, now, now]
    );
  }

  // Update the customer's weight / last measured date from the new order.
  if (weightProvided) {
    await run(client, 'UPDATE customers SET weight_kg = ?, last_measured_at = ? WHERE id = ?', [
      weight,
      now,
      customerId,
    ]);
  } else {
    await run(client, 'UPDATE customers SET last_measured_at = ? WHERE id = ?', [now, customerId]);
  }

  return json(await getOrderFull(client, orderId), 201);
});

route('GET', '/api/orders/:id', async ({ params, env }) => {
  const client = await getClient(env);
  const full = await getOrderFull(client, Number(params.id));
  if (!full) throw new HttpError(404, 'Order not found.');
  return json(full);
});

route('PUT', '/api/orders/:id', async ({ params, request, env }) => {
  const client = await getClient(env);
  const id = Number(params.id);
  const existing = await get(client, 'SELECT * FROM orders WHERE id = ?', [id]);
  if (!existing) throw new HttpError(404, 'Order not found.');
  const b = await readBody(request);

  const status = b.status !== undefined ? b.status : existing.status;
  if (!STATUSES.includes(status)) throw new HttpError(400, 'Invalid order status.');
  const deliveryDate =
    b.delivery_date !== undefined ? cleanDate(b.delivery_date, 'Delivery date') : existing.delivery_date;
  const styleNotes = b.style_notes !== undefined ? str(b.style_notes) || null : existing.style_notes;
  const fabricSource =
    b.fabric_source !== undefined && FABRIC_SOURCES.includes(b.fabric_source) ? b.fabric_source : existing.fabric_source;

  const total = b.total_amount !== undefined ? num(b.total_amount) : Number(existing.total_amount);
  const discount = b.discount !== undefined ? num(b.discount) : Number(existing.discount);
  if ([total, discount].some((n) => Number.isNaN(n) || n < 0)) {
    throw new HttpError(400, 'Total and discount must be zero or positive numbers.');
  }
  if (discount > total) throw new HttpError(400, 'Discount cannot be more than the total amount.');
  const paid = Number(existing.advance_paid);
  const due = round2(Math.max(0, total - discount - paid));

  await run(
    client,
    `UPDATE orders SET status = ?, delivery_date = ?, style_notes = ?, fabric_source = ?,
       total_amount = ?, discount = ?, due_amount = ? WHERE id = ?`,
    [status, deliveryDate, styleNotes, fabricSource, round2(total), round2(discount), due, id]
  );
  return json(await getOrderFull(client, id));
});

route('DELETE', '/api/orders/:id', async ({ params, env }) => {
  const client = await getClient(env);
  const id = Number(params.id);
  const existing = await get(client, 'SELECT id FROM orders WHERE id = ?', [id]);
  if (!existing) throw new HttpError(404, 'Order not found.');
  await run(client, 'DELETE FROM payments WHERE order_id = ?', [id]);
  await run(client, 'DELETE FROM orders WHERE id = ?', [id]);
  return json({ ok: true });
});

// ----- payments

route('POST', '/api/orders/:id/payments', async ({ params, request, env }) => {
  const client = await getClient(env);
  const id = Number(params.id);
  const order = await get(client, 'SELECT * FROM orders WHERE id = ?', [id]);
  if (!order) throw new HttpError(404, 'Order not found.');
  const b = await readBody(request);

  const amount = num(b.amount);
  if (Number.isNaN(amount) || amount <= 0) throw new HttpError(400, 'Payment amount must be more than ৳0.');
  const due = Number(order.due_amount);
  if (due <= 0) throw new HttpError(400, 'This order is already fully paid.');
  if (amount > due + 0.005) {
    throw new HttpError(400, `Payment cannot be more than the due amount (৳${due.toFixed(2)}).`);
  }
  const method = PAYMENT_METHODS.includes(b.method) ? b.method : 'Cash';
  const note = str(b.note) || null;

  await run(client, `INSERT INTO payments (order_id, amount, method, note, paid_at) VALUES (?, ?, ?, ?, ?)`, [
    id,
    round2(amount),
    method,
    note,
    nowIso(),
  ]);

  const paid = round2(Number(order.advance_paid) + amount);
  const newDue = round2(Math.max(0, Number(order.total_amount) - Number(order.discount) - paid));
  await run(client, 'UPDATE orders SET advance_paid = ?, due_amount = ? WHERE id = ?', [paid, newDue, id]);

  return json(await getOrderFull(client, id), 201);
});

// ----- payments delete

route('DELETE', '/api/payments/:id', async ({ params, env }) => {
  const client = await getClient(env);
  const paymentId = Number(params.id);
  const payment = await get(client, 'SELECT * FROM payments WHERE id = ?', [paymentId]);
  if (!payment) throw new HttpError(404, 'Payment not found.');
  const order = await get(client, 'SELECT * FROM orders WHERE id = ?', [payment.order_id]);
  if (!order) throw new HttpError(404, 'Order not found.');
  await run(client, 'DELETE FROM payments WHERE id = ?', [paymentId]);
  const sumRow = await get(client, 'SELECT COALESCE(SUM(amount), 0) AS total FROM payments WHERE order_id = ?', [order.id]);
  const paid = round2(Number(sumRow?.total || 0));
  const due = round2(Math.max(0, Number(order.total_amount) - Number(order.discount) - paid));
  await run(client, 'UPDATE orders SET advance_paid = ?, due_amount = ? WHERE id = ?', [paid, due, order.id]);
  return json(await getOrderFull(client, order.id));
});

// ----- settings

const SETTING_KEYS = ['show_women', 'show_weight'];

async function readSettings(client) {
  const out = { show_women: true, show_weight: true };
  const rows = await all(client, 'SELECT key, value FROM settings');
  for (const row of rows) {
    if (SETTING_KEYS.includes(row.key)) out[row.key] = row.value !== '0';
  }
  return out;
}

route('GET', '/api/settings', async ({ env }) => {
  const client = await getClient(env);
  return json(await readSettings(client));
});

route('PUT', '/api/settings', async ({ request, env }) => {
  const client = await getClient(env);
  const b = await readBody(request);
  const now = nowIso();
  for (const key of SETTING_KEYS) {
    if (b[key] === undefined) continue;
    if (typeof b[key] !== 'boolean') throw new HttpError(400, `${key} must be true or false.`);
    await run(
      client,
      `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      [key, b[key] ? '1' : '0', now]
    );
  }
  return json(await readSettings(client));
});

// ----- garments

route('GET', '/api/garments', async ({ request, env }) => {
  const client = await getClient(env);
  const sp = new URL(request.url).searchParams;
  const category = str(sp.get('category'));
  const rows = category
    ? await all(client, 'SELECT * FROM garments WHERE category = ? ORDER BY sort_order ASC, id ASC', [category])
    : await all(client, 'SELECT * FROM garments ORDER BY category ASC, sort_order ASC, id ASC');
  return json(rows);
});

route('POST', '/api/garments', async ({ request, env }) => {
  const client = await getClient(env);
  const b = await readBody(request);
  const category = ['Men', 'Women'].includes(b.category) ? b.category : null;
  const name = str(b.name);
  const bn = str(b.bn) || null;
  if (!category) throw new HttpError(400, 'Category must be Men or Women.');
  if (!name) throw new HttpError(400, 'Garment name is required.');
  const fields = cleanGarmentFields(b.fields);
  const fieldsJson = fields === null ? null : JSON.stringify(fields);
  const defaultPrice = cleanGarmentPrice(b.default_price);
  const now = nowIso();
  const maxRow = await get(client, 'SELECT COALESCE(MAX(sort_order), 0) AS m FROM garments WHERE category = ?', [category]);
  const sortOrder = Number(maxRow?.m ?? 0) + 1;
  const result = await run(
    client,
    `INSERT INTO garments (category, name, bn, preset_key, sort_order, created_at, updated_at, fields_json, default_price) VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?)`,
    [category, name, bn, sortOrder, now, now, fieldsJson, defaultPrice]
  );
  return json(await get(client, 'SELECT * FROM garments WHERE id = ?', [Number(result.lastInsertRowid)]), 201);
});

route('PUT', '/api/garments/:id', async ({ params, request, env }) => {
  const client = await getClient(env);
  const id = Number(params.id);
  const existing = await get(client, 'SELECT * FROM garments WHERE id = ?', [id]);
  if (!existing) throw new HttpError(404, 'Garment not found.');
  const b = await readBody(request);
  const category = b.category !== undefined && ['Men', 'Women'].includes(b.category) ? b.category : existing.category;
  const name = b.name !== undefined ? str(b.name) : existing.name;
  const bn = b.bn !== undefined ? str(b.bn) || null : existing.bn;
  if (!name) throw new HttpError(400, 'Garment name is required.');
  const fields = b.fields !== undefined ? cleanGarmentFields(b.fields) : null;
  const finalFieldsJson = b.fields !== undefined ? (fields === null ? null : JSON.stringify(fields)) : existing.fields_json;
  const defaultPrice = b.default_price !== undefined ? cleanGarmentPrice(b.default_price) : existing.default_price;
  const now = nowIso();
  await run(
    client,
    `UPDATE garments SET category = ?, name = ?, bn = ?, fields_json = ?, default_price = ?, updated_at = ? WHERE id = ?`,
    [category, name, bn, finalFieldsJson, defaultPrice, now, id]
  );
  return json(await get(client, 'SELECT * FROM garments WHERE id = ?', [id]));
});

route('DELETE', '/api/garments/:id', async ({ params, env }) => {
  const client = await getClient(env);
  const id = Number(params.id);
  const existing = await get(client, 'SELECT id FROM garments WHERE id = ?', [id]);
  if (!existing) throw new HttpError(404, 'Garment not found.');
  await run(client, 'DELETE FROM garments WHERE id = ?', [id]);
  return json({ ok: true });
});

// ----- backup & seed

route('GET', '/api/backup', async ({ env }) => {
  const client = await getClient(env);
  const [customers, measurement_profiles, orders, payments] = await Promise.all([
    all(client, 'SELECT * FROM customers ORDER BY id'),
    all(client, 'SELECT * FROM measurement_profiles ORDER BY id'),
    all(client, 'SELECT * FROM orders ORDER BY id'),
    all(client, 'SELECT * FROM payments ORDER BY id'),
  ]);
  const payload = {
    shop: 'AL MUSA TAILOR',
    owner: 'MD SALAM, MD ARSAD',
    exported_at: nowIso(),
    counts: {
      customers: customers.length,
      measurement_profiles: measurement_profiles.length,
      orders: orders.length,
      payments: payments.length,
    },
    tables: { customers, measurement_profiles, orders, payments },
  };
  const filename = `dorji-mama-backup-${nowIso().slice(0, 10)}.json`;
  return new Response(JSON.stringify(payload, null, 2), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'no-store',
    },
  });
});

route('POST', '/api/seed', async ({ env }) => {
  const client = await getClient(env);
  const seedSampleData = makeSeedSampleData({
    get: (sql, args) => get(client, sql, args),
    run: (sql, args) => run(client, sql, args),
    all: (sql, args) => all(client, sql, args),
  });
  const result = await seedSampleData();
  if (!result.seeded) {
    throw new HttpError(409, 'Sample data was not loaded because the database already has customers.');
  }
  return json(result, 201);
});

// ---------------------------------------------------------------- entry point

export async function handleApi(request, env) {
  const url = new URL(request.url);
  const path = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, '') : url.pathname;
  const method = request.method.toUpperCase();
  const secure = url.protocol === 'https:';

  try {
    // Public routes: health and login.
    if (method === 'GET' && path === '/api/health') {
      try {
        const client = await getClient(env);
        await get(client, 'SELECT 1 AS ok');
        return json({ ok: true, time: nowIso() });
      } catch (err) {
        if (err instanceof HttpError) throw err;
        console.error('[api] health database error:', err);
        const detail = String(err?.message || err || 'Unknown database error').slice(0, 240);
        return json({ ok: false, error: 'Database connection failed.', detail }, 500);
      }
    }

    if (method === 'POST' && path === '/api/login') {
      const adminPin = str(env.ADMIN_PIN);
      if (!adminPin) throw new HttpError(500, 'ADMIN_PIN is not configured on the server.');
      const secret = str(env.SESSION_SECRET);
      if (!secret) throw new HttpError(500, 'SESSION_SECRET is not configured on the server.');

      const ip = request.headers.get('cf-connecting-ip') || 'unknown';
      if (isRateLimited(ip)) {
        throw new HttpError(429, 'Too many wrong attempts. Try again in 15 minutes.');
      }
      const b = await readBody(request);
      const pin = str(b.pin);
      const same = timingSafeEqualBytes(await sha256Bytes(pin), await sha256Bytes(adminPin));
      if (!same) {
        recordFailure(ip);
        throw new HttpError(401, 'Wrong PIN. Please try again.');
      }
      loginFailures.delete(ip);
      const token = await signToken(secret, { exp: Date.now() + SESSION_TTL_MS });
      const headers = new Headers();
      headers.append(
        'Set-Cookie',
        sessionCookie(token, { maxAge: Math.floor(SESSION_TTL_MS / 1000), secure })
      );
      return json({ ok: true, token }, 200, headers);
    }

    // Auth guard for all other /api routes.
    const payload = await verifyToken(str(env.SESSION_SECRET), getAuthToken(request));
    if (!payload) {
      return json({ error: 'Not signed in. Please enter the shop PIN.' }, 401);
    }

    if (method === 'POST' && path === '/api/logout') {
      const headers = new Headers();
      headers.append('Set-Cookie', sessionCookie('', { maxAge: 0, secure }));
      return json({ ok: true }, 200, headers);
    }

    for (const r of routes) {
      if (r.method !== method) continue;
      const m = r.re.exec(path);
      if (!m) continue;
      const params = {};
      r.keys.forEach((k, i) => {
        params[k] = decodeURIComponent(m[i + 1]);
      });
      return await r.handler({ request, env, params, url });
    }

    return json({ error: 'API endpoint not found.' }, 404);
  } catch (err) {
    if (err instanceof HttpError) {
      return json({ error: err.message }, err.status);
    }
    console.error('[api] unhandled error:', err);
    return json({ error: 'Something went wrong on the server. Please try again.' }, 500);
  }
}
