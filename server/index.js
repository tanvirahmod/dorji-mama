import 'dotenv/config';
import express from 'express';
import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { all, get, run, migrateWithRetry } from './db.js';
import { seedSampleData } from './seed.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const DIST = path.join(ROOT, 'dist');

const PORT = Number(process.env.PORT) > 0 ? Number(process.env.PORT) : 3000;
const HOST = process.env.HOST || '0.0.0.0';
const IS_PROD =
  process.env.NODE_ENV === 'production' ||
  Boolean(process.env.RENDER) ||
  Boolean(process.env.COOLIFY_URL || process.env.COOLIFY_FQDN);

// In production the PIN must be configured. In development only, fall back to 1234.
const ADMIN_PIN = (process.env.ADMIN_PIN || (IS_PROD ? '' : '1234')).trim();
// Fallback secret keeps local dev working; production should always set SESSION_SECRET.
const SESSION_SECRET = process.env.SESSION_SECRET || 'dorji-mama-dev-secret';
if (IS_PROD && !process.env.SESSION_SECRET) {
  console.warn('[warn] SESSION_SECRET is not set. Set it in your hosting environment variables.');
}

const COOKIE_NAME = 'db_session';
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

const GENDERS = ['Male', 'Female', 'Other'];
const FABRIC_SOURCES = ['Customer Supplied', 'Shop Fabric'];
const STATUSES = ['Measured', 'Cutting', 'Stitching', 'Trial/Ready', 'Delivered'];
const PAYMENT_METHODS = ['Cash', 'bKash', 'Nagad', 'Rocket', 'Bank/Card'];

// ---------------------------------------------------------------- helpers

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

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// ---------------------------------------------------------------- auth

const b64url = (buf) => Buffer.from(buf).toString('base64url');

function signToken(payload) {
  const body = b64url(JSON.stringify(payload));
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function verifyToken(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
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
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

function getAuthToken(req) {
  const header = req.headers.authorization || '';
  if (header.toLowerCase().startsWith('bearer ')) return header.slice(7).trim();
  const cookies = parseCookies(req.headers.cookie);
  return cookies[COOKIE_NAME] || null;
}

// Simple in-memory login rate limit: 10 failures per IP per 15 minutes.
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

// ---------------------------------------------------------------- serializers

function parseJson(text, fallback) {
  try {
    const v = JSON.parse(text);
    return v ?? fallback;
  } catch {
    return fallback;
  }
}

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

// ---------------------------------------------------------------- validation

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

// ---------------------------------------------------------------- app

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));

// ----- public routes

app.get(
  '/api/health',
  ah(async (_req, res) => {
    await get('SELECT 1 AS ok');
    res.json({ ok: true, time: nowIso() });
  })
);

app.post(
  '/api/login',
  ah(async (req, res) => {
    if (!ADMIN_PIN) {
      throw new HttpError(500, 'ADMIN_PIN is not configured on the server.');
    }
    const ip = req.ip || 'unknown';
    if (isRateLimited(ip)) {
      throw new HttpError(429, 'Too many wrong attempts. Try again in 15 minutes.');
    }
    const pin = str(req.body?.pin);
    const pinBuf = crypto.createHash('sha256').update(pin).digest();
    const expectedBuf = crypto.createHash('sha256').update(ADMIN_PIN).digest();
    if (!crypto.timingSafeEqual(pinBuf, expectedBuf)) {
      recordFailure(ip);
      throw new HttpError(401, 'Wrong PIN. Please try again.');
    }
    loginFailures.delete(ip);
    const token = signToken({ exp: Date.now() + SESSION_TTL_MS });
    res.cookie(COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: IS_PROD,
      maxAge: SESSION_TTL_MS,
      path: '/',
    });
    res.json({ ok: true, token });
  })
);

// ----- auth guard for all other /api routes

app.use('/api', (req, res, next) => {
  const payload = verifyToken(getAuthToken(req));
  if (!payload) {
    res.status(401).json({ error: 'Not signed in. Please enter the shop PIN.' });
    return;
  }
  req.auth = payload;
  next();
});

app.post('/api/logout', (_req, res) => {
  res.clearCookie(COOKIE_NAME, { path: '/' });
  res.json({ ok: true });
});

app.get('/api/me', (_req, res) => {
  res.json({ ok: true });
});

// ----- dashboard

app.get(
  '/api/dashboard',
  ah(async (req, res) => {
    const dateParam = str(req.query.date);
    let from = isDateStr(str(req.query.from)) ? str(req.query.from) : (isDateStr(dateParam) ? dateParam : nowIso().slice(0, 10));
    let to = isDateStr(str(req.query.to)) ? str(req.query.to) : from;
    if (from > to) { const tmp = from; from = to; to = tmp; }

    const todayDeliveries = (
      await all(
        `SELECT o.*, c.name AS customer_name, c.phone AS customer_phone
         FROM orders o JOIN customers c ON c.id = o.customer_id
         WHERE o.delivery_date >= ? AND o.delivery_date <= ?
         ORDER BY CASE WHEN o.status = 'Delivered' THEN 1 ELSE 0 END, o.id ASC`,
        [from, to]
      )
    ).map(serializeOrder);

    const activeOrders = (
      await all(
        `SELECT o.*, c.name AS customer_name, c.phone AS customer_phone
         FROM orders o JOIN customers c ON c.id = o.customer_id
         WHERE o.status != 'Delivered'
         ORDER BY CASE WHEN o.delivery_date IS NULL THEN 1 ELSE 0 END, o.delivery_date ASC, o.id ASC
         LIMIT 100`
      )
    ).map(serializeOrder);

    const due = await get('SELECT COALESCE(SUM(due_amount), 0) AS total FROM orders');
    const collected = await get(
      'SELECT COALESCE(SUM(amount), 0) AS total FROM payments WHERE substr(paid_at, 1, 10) >= ? AND substr(paid_at, 1, 10) <= ?',
      [from, to]
    );
    const overdue = await get(
      `SELECT COUNT(*) AS n FROM orders WHERE status != 'Delivered' AND delivery_date IS NOT NULL AND delivery_date < ?`,
      [to]
    );
    const customers = await get('SELECT COUNT(*) AS n FROM customers');
    const orders = await get('SELECT COUNT(*) AS n FROM orders');

    const byStatus = {};
    for (const s of STATUSES) byStatus[s] = 0;
    const statusRows = await all(`SELECT status, COUNT(*) AS n FROM orders GROUP BY status`);
    for (const row of statusRows) byStatus[row.status] = Number(row.n);

    res.json({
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
  })
);

// ----- customers

app.get(
  '/api/customers',
  ah(async (req, res) => {
    const q = str(req.query.q);
    const like = `%${q}%`;
    const paginated = req.query.page !== undefined || req.query.limit !== undefined;
    const limit = Math.min(Math.max(toInt(req.query.limit, 30), 1), 100);
    const countRow = await get(
      `SELECT COUNT(*) AS n FROM customers c WHERE (? = '' OR c.name LIKE ? OR c.phone LIKE ?)`,
      [q, like, like]
    );
    const total = Number(countRow?.n ?? 0);
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const page = Math.min(Math.max(toInt(req.query.page, 1), 1), totalPages);
    const rows = await all(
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
    if (!paginated) return res.json(rows);
    res.json({ items: rows, total, page, limit, totalPages });
  })
);

app.post(
  '/api/customers',
  ah(async (req, res) => {
    const b = req.body || {};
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

    const existing = await get('SELECT id, name FROM customers WHERE phone = ?', [phone]);
    if (existing) {
      throw new HttpError(409, `This phone number is already saved for ${existing.name}.`);
    }

    const now = nowIso();
    const result = await run(
      `INSERT INTO customers (name, phone, address, gender, weight_kg, last_measured_at, notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [name, phone, address, gender, weight, weight !== null ? now : null, notes, now]
    );
    const customer = await get('SELECT * FROM customers WHERE id = ?', [Number(result.lastInsertRowid)]);
    res.status(201).json(customer);
  })
);

app.get(
  '/api/customers/:id',
  ah(async (req, res) => {
    const id = Number(req.params.id);
    const customer = await get('SELECT * FROM customers WHERE id = ?', [id]);
    if (!customer) throw new HttpError(404, 'Customer not found.');

    const profiles = (
      await all(
        'SELECT * FROM measurement_profiles WHERE customer_id = ? ORDER BY updated_at DESC, id DESC',
        [id]
      )
    ).map(serializeProfile);

    const orders = (
      await all('SELECT * FROM orders WHERE customer_id = ? ORDER BY id DESC', [id])
    ).map(serializeOrder);

    res.json({ customer, profiles, orders });
  })
);

app.put(
  '/api/customers/:id',
  ah(async (req, res) => {
    const id = Number(req.params.id);
    const existing = await get('SELECT * FROM customers WHERE id = ?', [id]);
    if (!existing) throw new HttpError(404, 'Customer not found.');
    const b = req.body || {};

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
      const dup = await get('SELECT id, name FROM customers WHERE phone = ? AND id != ?', [phone, id]);
      if (dup) throw new HttpError(409, `This phone number is already saved for ${dup.name}.`);
    }

    await run(
      `UPDATE customers SET name = ?, phone = ?, address = ?, gender = ?, weight_kg = ?, last_measured_at = ?, notes = ?
       WHERE id = ?`,
      [name, phone, address, gender, weight, measuredAt, notes, id]
    );
    res.json(await get('SELECT * FROM customers WHERE id = ?', [id]));
  })
);

app.delete(
  '/api/customers/:id',
  ah(async (req, res) => {
    const id = Number(req.params.id);
    const existing = await get('SELECT id FROM customers WHERE id = ?', [id]);
    if (!existing) throw new HttpError(404, 'Customer not found.');
    await run('DELETE FROM payments WHERE order_id IN (SELECT id FROM orders WHERE customer_id = ?)', [id]);
    await run('DELETE FROM orders WHERE customer_id = ?', [id]);
    await run('DELETE FROM measurement_profiles WHERE customer_id = ?', [id]);
    await run('DELETE FROM customers WHERE id = ?', [id]);
    res.json({ ok: true });
  })
);

// ----- measurement profiles

app.post(
  '/api/customers/:id/profiles',
  ah(async (req, res) => {
    const customerId = Number(req.params.id);
    const customer = await get('SELECT * FROM customers WHERE id = ?', [customerId]);
    if (!customer) throw new HttpError(404, 'Customer not found.');
    const b = req.body || {};

    const garmentType = str(b.garment_type);
    if (!garmentType) throw new HttpError(400, 'Garment type is required.');
    const unit = cleanUnit(b.unit);
    const measurements = cleanMeasurements(b.measurements);
    const styleNotes = str(b.style_notes) || null;
    let weight = b.weight_at_measure_kg === '' || b.weight_at_measure_kg === null || b.weight_at_measure_kg === undefined
      ? null
      : num(b.weight_at_measure_kg);
    if (weight !== null && (Number.isNaN(weight) || weight <= 0 || weight > 400)) {
      throw new HttpError(400, 'Weight must be a number between 1 and 400 kg.');
    }
    // Default to the customer's last saved weight when none is given.
    if (weight === null && customer.weight_kg !== null) weight = Number(customer.weight_kg);

    const now = nowIso();
    const result = await run(
      `INSERT INTO measurement_profiles
         (customer_id, garment_type, unit, measurements_json, style_notes, weight_at_measure_kg, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [customerId, garmentType, unit, JSON.stringify(measurements), styleNotes, weight, now, now]
    );

    // A fresh measurement updates the customer's weight and last-measured date.
    if (weight !== null) {
      await run('UPDATE customers SET weight_kg = ?, last_measured_at = ? WHERE id = ?', [weight, now, customerId]);
    } else {
      await run('UPDATE customers SET last_measured_at = ? WHERE id = ?', [now, customerId]);
    }

    const row = await get('SELECT * FROM measurement_profiles WHERE id = ?', [Number(result.lastInsertRowid)]);
    res.status(201).json(serializeProfile(row));
  })
);

app.put(
  '/api/profiles/:id',
  ah(async (req, res) => {
    const id = Number(req.params.id);
    const existing = await get('SELECT * FROM measurement_profiles WHERE id = ?', [id]);
    if (!existing) throw new HttpError(404, 'Measurement profile not found.');
    const b = req.body || {};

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
      `UPDATE measurement_profiles
       SET garment_type = ?, unit = ?, measurements_json = ?, style_notes = ?, weight_at_measure_kg = ?, updated_at = ?
       WHERE id = ?`,
      [garmentType, unit, JSON.stringify(measurements), styleNotes, weight, now, id]
    );
    if (b.weight_at_measure_kg !== undefined && weight !== null) {
      await run('UPDATE customers SET weight_kg = ?, last_measured_at = ? WHERE id = ?', [
        weight,
        now,
        existing.customer_id,
      ]);
    }
    res.json(serializeProfile(await get('SELECT * FROM measurement_profiles WHERE id = ?', [id])));
  })
);

app.delete(
  '/api/profiles/:id',
  ah(async (req, res) => {
    const id = Number(req.params.id);
    const existing = await get('SELECT id FROM measurement_profiles WHERE id = ?', [id]);
    if (!existing) throw new HttpError(404, 'Measurement profile not found.');
    await run('DELETE FROM measurement_profiles WHERE id = ?', [id]);
    res.json({ ok: true });
  })
);

// ----- orders

async function nextOrderCode() {
  const row = await get(
    `SELECT MAX(CAST(SUBSTR(order_code, 4) AS INTEGER)) AS max_num FROM orders WHERE order_code LIKE 'DB-%'`
  );
  const next = Math.max(1000, Number(row?.max_num || 0)) + 1;
  return `DB-${next}`;
}

async function getOrderFull(id) {
  const order = await get(
    `SELECT o.*, c.name AS customer_name, c.phone AS customer_phone, c.address AS customer_address,
            c.gender AS customer_gender
     FROM orders o JOIN customers c ON c.id = o.customer_id WHERE o.id = ?`,
    [id]
  );
  if (!order) return null;
  const payments = await all('SELECT * FROM payments WHERE order_id = ? ORDER BY paid_at ASC, id ASC', [id]);
  const customer = await get('SELECT * FROM customers WHERE id = ?', [order.customer_id]);
  const profiles = (
    await all(
      'SELECT * FROM measurement_profiles WHERE customer_id = ? ORDER BY updated_at DESC, id DESC',
      [order.customer_id]
    )
  ).map(serializeProfile);
  return { ...serializeOrder(order), payments, customer, profiles };
}

app.get(
  '/api/orders',
  ah(async (req, res) => {
    const status = str(req.query.status);
    const q = str(req.query.q);
    const like = `%${q}%`;
    const rows = await all(
      `SELECT o.*, c.name AS customer_name, c.phone AS customer_phone
       FROM orders o JOIN customers c ON c.id = o.customer_id
       WHERE (? = '' OR o.status = ?)
         AND (? = '' OR o.order_code LIKE ? OR c.name LIKE ? OR c.phone LIKE ?)
       ORDER BY o.id DESC
       LIMIT 200`,
      [status, status, q, like, like, like]
    );
    res.json(rows.map(serializeOrder));
  })
);

app.post(
  '/api/orders',
  ah(async (req, res) => {
    const b = req.body || {};
    const customerId = Number(b.customer_id);
    if (!customerId) throw new HttpError(400, 'Please choose a customer.');
    const customer = await get('SELECT * FROM customers WHERE id = ?', [customerId]);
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

    const method = PAYMENT_METHODS.includes(b.payment_method) ? b.payment_method : 'Cash';
    const now = nowIso();
    const orderCode = await nextOrderCode();
    const snapshot = JSON.stringify({ unit, measurements });

    const result = await run(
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
      await run(`INSERT INTO payments (order_id, amount, method, note, paid_at) VALUES (?, ?, ?, ?, ?)`, [
        orderId,
        round2(advance),
        method,
        'Advance at order',
        now,
      ]);
    }

    // Save the measurements as a reusable profile when asked.
    if (b.save_profile) {
      const w = b.weight_kg === '' || b.weight_kg === null || b.weight_kg === undefined ? null : num(b.weight_kg);
      if (w !== null && (Number.isNaN(w) || w <= 0 || w > 400)) {
        throw new HttpError(400, 'Weight must be a number between 1 and 400 kg.');
      }
      await run(
        `INSERT INTO measurement_profiles
           (customer_id, garment_type, unit, measurements_json, style_notes, weight_at_measure_kg, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [customerId, garmentType, unit, JSON.stringify(measurements), styleNotes, w ?? customer.weight_kg ?? null, now, now]
      );
    }

    // Update the customer's weight / last measured date from the new order.
    if (b.weight_kg !== '' && b.weight_kg !== null && b.weight_kg !== undefined) {
      const w = num(b.weight_kg);
      if (Number.isNaN(w) || w <= 0 || w > 400) {
        throw new HttpError(400, 'Weight must be a number between 1 and 400 kg.');
      }
      await run('UPDATE customers SET weight_kg = ?, last_measured_at = ? WHERE id = ?', [w, now, customerId]);
    } else {
      await run('UPDATE customers SET last_measured_at = ? WHERE id = ?', [now, customerId]);
    }

    res.status(201).json(await getOrderFull(orderId));
  })
);

app.get(
  '/api/orders/:id',
  ah(async (req, res) => {
    const full = await getOrderFull(Number(req.params.id));
    if (!full) throw new HttpError(404, 'Order not found.');
    res.json(full);
  })
);

app.put(
  '/api/orders/:id',
  ah(async (req, res) => {
    const id = Number(req.params.id);
    const existing = await get('SELECT * FROM orders WHERE id = ?', [id]);
    if (!existing) throw new HttpError(404, 'Order not found.');
    const b = req.body || {};

    const status = b.status !== undefined ? b.status : existing.status;
    if (!STATUSES.includes(status)) throw new HttpError(400, 'Invalid order status.');
    const deliveryDate = b.delivery_date !== undefined ? cleanDate(b.delivery_date, 'Delivery date') : existing.delivery_date;
    const styleNotes = b.style_notes !== undefined ? str(b.style_notes) || null : existing.style_notes;
    const fabricSource =
      b.fabric_source !== undefined && FABRIC_SOURCES.includes(b.fabric_source)
        ? b.fabric_source
        : existing.fabric_source;

    const total = b.total_amount !== undefined ? num(b.total_amount) : Number(existing.total_amount);
    const discount = b.discount !== undefined ? num(b.discount) : Number(existing.discount);
    if ([total, discount].some((n) => Number.isNaN(n) || n < 0)) {
      throw new HttpError(400, 'Total and discount must be zero or positive numbers.');
    }
    if (discount > total) throw new HttpError(400, 'Discount cannot be more than the total amount.');
    const paid = Number(existing.advance_paid);
    const due = round2(Math.max(0, total - discount - paid));

    await run(
      `UPDATE orders SET status = ?, delivery_date = ?, style_notes = ?, fabric_source = ?,
         total_amount = ?, discount = ?, due_amount = ? WHERE id = ?`,
      [status, deliveryDate, styleNotes, fabricSource, round2(total), round2(discount), due, id]
    );
    res.json(await getOrderFull(id));
  })
);

app.delete(
  '/api/orders/:id',
  ah(async (req, res) => {
    const id = Number(req.params.id);
    const existing = await get('SELECT id FROM orders WHERE id = ?', [id]);
    if (!existing) throw new HttpError(404, 'Order not found.');
    await run('DELETE FROM payments WHERE order_id = ?', [id]);
    await run('DELETE FROM orders WHERE id = ?', [id]);
    res.json({ ok: true });
  })
);

// ----- payments

app.post(
  '/api/orders/:id/payments',
  ah(async (req, res) => {
    const id = Number(req.params.id);
    const order = await get('SELECT * FROM orders WHERE id = ?', [id]);
    if (!order) throw new HttpError(404, 'Order not found.');
    const b = req.body || {};

    const amount = num(b.amount);
    if (Number.isNaN(amount) || amount <= 0) throw new HttpError(400, 'Payment amount must be more than ৳0.');
    const due = Number(order.due_amount);
    if (due <= 0) throw new HttpError(400, 'This order is already fully paid.');
    if (amount > due + 0.005) {
      throw new HttpError(400, `Payment cannot be more than the due amount (৳${due.toFixed(2)}).`);
    }
    const method = PAYMENT_METHODS.includes(b.method) ? b.method : 'Cash';
    const note = str(b.note) || null;

    await run(`INSERT INTO payments (order_id, amount, method, note, paid_at) VALUES (?, ?, ?, ?, ?)`, [
      id,
      round2(amount),
      method,
      note,
      nowIso(),
    ]);

    const paid = round2(Number(order.advance_paid) + amount);
    const newDue = round2(Math.max(0, Number(order.total_amount) - Number(order.discount) - paid));
    await run('UPDATE orders SET advance_paid = ?, due_amount = ? WHERE id = ?', [paid, newDue, id]);

    res.status(201).json(await getOrderFull(id));
  })
);

// ----- payments delete

app.delete(
  '/api/payments/:id',
  ah(async (req, res) => {
    const paymentId = Number(req.params.id);
    const payment = await get('SELECT * FROM payments WHERE id = ?', [paymentId]);
    if (!payment) throw new HttpError(404, 'Payment not found.');
    const order = await get('SELECT * FROM orders WHERE id = ?', [payment.order_id]);
    if (!order) throw new HttpError(404, 'Order not found.');
    await run('DELETE FROM payments WHERE id = ?', [paymentId]);
    const sumRow = await get('SELECT COALESCE(SUM(amount), 0) AS total FROM payments WHERE order_id = ?', [order.id]);
    const paid = round2(Number(sumRow?.total || 0));
    const due = round2(Math.max(0, Number(order.total_amount) - Number(order.discount) - paid));
    await run('UPDATE orders SET advance_paid = ?, due_amount = ? WHERE id = ?', [paid, due, order.id]);
    res.json(await getOrderFull(order.id));
  })
);

// ----- settings

const SETTING_KEYS = ['show_women', 'show_weight'];

async function readSettings() {
  const out = { show_women: true, show_weight: true };
  const rows = await all('SELECT key, value FROM settings');
  for (const row of rows) {
    if (SETTING_KEYS.includes(row.key)) out[row.key] = row.value !== '0';
  }
  return out;
}

app.get(
  '/api/settings',
  ah(async (_req, res) => {
    res.json(await readSettings());
  })
);

app.put(
  '/api/settings',
  ah(async (req, res) => {
    const b = req.body || {};
    const now = nowIso();
    for (const key of SETTING_KEYS) {
      if (b[key] === undefined) continue;
      if (typeof b[key] !== 'boolean') throw new HttpError(400, `${key} must be true or false.`);
      await run(
        `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
        [key, b[key] ? '1' : '0', now]
      );
    }
    res.json(await readSettings());
  })
);

// ----- garments

app.get(
  '/api/garments',
  ah(async (req, res) => {
    const category = str(req.query.category);
    const rows = category
      ? await all('SELECT * FROM garments WHERE category = ? ORDER BY sort_order ASC, id ASC', [category])
      : await all('SELECT * FROM garments ORDER BY category ASC, sort_order ASC, id ASC');
    res.json(rows);
  })
);

app.post(
  '/api/garments',
  ah(async (req, res) => {
    const b = req.body || {};
    const category = ['Men', 'Women'].includes(b.category) ? b.category : null;
    const name = str(b.name);
    const bn = str(b.bn) || null;
    if (!category) throw new HttpError(400, 'Category must be Men or Women.');
    if (!name) throw new HttpError(400, 'Garment name is required.');
    const fields = cleanGarmentFields(b.fields);
    const fieldsJson = fields === null ? null : JSON.stringify(fields);
    const defaultPrice = cleanGarmentPrice(b.default_price);
    const now = nowIso();
    const maxRow = await get('SELECT COALESCE(MAX(sort_order), 0) AS m FROM garments WHERE category = ?', [category]);
    const sortOrder = Number(maxRow?.m ?? 0) + 1;
    const result = await run(
      `INSERT INTO garments (category, name, bn, preset_key, sort_order, created_at, updated_at, fields_json, default_price) VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?)`,
      [category, name, bn, sortOrder, now, now, fieldsJson, defaultPrice]
    );
    res.status(201).json(await get('SELECT * FROM garments WHERE id = ?', [Number(result.lastInsertRowid)]));
  })
);

app.put(
  '/api/garments/:id',
  ah(async (req, res) => {
    const id = Number(req.params.id);
    const existing = await get('SELECT * FROM garments WHERE id = ?', [id]);
    if (!existing) throw new HttpError(404, 'Garment not found.');
    const b = req.body || {};
    const category = b.category !== undefined && ['Men', 'Women'].includes(b.category) ? b.category : existing.category;
    const name = b.name !== undefined ? str(b.name) : existing.name;
    const bn = b.bn !== undefined ? str(b.bn) || null : existing.bn;
    if (!name) throw new HttpError(400, 'Garment name is required.');
    const fields = b.fields !== undefined ? cleanGarmentFields(b.fields) : null;
    const fieldsJson = fields === null ? (b.fields !== undefined ? null : existing.fields_json) : JSON.stringify(fields);
    // If fields not provided, keep existing
    const finalFieldsJson = b.fields !== undefined ? fieldsJson : existing.fields_json;
    const defaultPrice = b.default_price !== undefined ? cleanGarmentPrice(b.default_price) : existing.default_price;
    const now = nowIso();
    await run(
      `UPDATE garments SET category = ?, name = ?, bn = ?, fields_json = ?, default_price = ?, updated_at = ? WHERE id = ?`,
      [category, name, bn, finalFieldsJson, defaultPrice, now, id]
    );
    res.json(await get('SELECT * FROM garments WHERE id = ?', [id]));
  })
);

app.delete(
  '/api/garments/:id',
  ah(async (req, res) => {
    const id = Number(req.params.id);
    const existing = await get('SELECT id FROM garments WHERE id = ?', [id]);
    if (!existing) throw new HttpError(404, 'Garment not found.');
    await run('DELETE FROM garments WHERE id = ?', [id]);
    res.json({ ok: true });
  })
);

// ----- backup & seed

app.get(
  '/api/backup',
  ah(async (_req, res) => {
    const [customers, measurement_profiles, orders, payments] = await Promise.all([
      all('SELECT * FROM customers ORDER BY id'),
      all('SELECT * FROM measurement_profiles ORDER BY id'),
      all('SELECT * FROM orders ORDER BY id'),
      all('SELECT * FROM payments ORDER BY id'),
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
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(JSON.stringify(payload, null, 2));
  })
);

app.post(
  '/api/seed',
  ah(async (_req, res) => {
    const result = await seedSampleData();
    if (!result.seeded) {
      throw new HttpError(409, 'Sample data was not loaded because the database already has customers.');
    }
    res.status(201).json(result);
  })
);

// ----- api 404 (never fall through to the SPA)

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

// ----- static frontend + SPA fallback

if (fs.existsSync(DIST)) {
  app.use(express.static(DIST, { index: false, maxAge: '1h' }));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(DIST, 'index.html'));
  });
} else {
  app.get('*', (_req, res) => {
    res
      .status(503)
      .type('text/plain')
      .send('Frontend is not built yet. Run "npm run build" first (the Docker image builds it automatically).');
  });
}

// ----- error handler

// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  const status = err instanceof HttpError ? err.status : err?.type === 'entity.parse.failed' ? 400 : 500;
  const message =
    err instanceof HttpError
      ? err.message
      : err?.type === 'entity.parse.failed'
        ? 'Invalid JSON body.'
        : 'Something went wrong on the server. Please try again.';
  if (status >= 500) console.error('[error]', err);
  res.status(status).json({ error: message });
});

// ----- startup

async function start() {
  try {
    await migrateWithRetry();
    console.log('[db] migrations OK');
  } catch (err) {
    console.error('[db] migration failed:', err?.message || err);
    // Keep the server up: /api/health will fail clearly and the UI shows an error.
  }
  const server = app.listen(PORT, HOST, () => {
    console.log(`[server] AL MUSA TAILOR listening on http://${HOST}:${PORT} (${IS_PROD ? 'production' : 'development'})`);
  });

  // Graceful shutdown for containers (Coolify / Docker send SIGTERM on redeploy).
  const shutdown = () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 5000).unref();
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

start();
