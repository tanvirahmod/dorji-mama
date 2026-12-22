import { createClient } from '@libsql/client';

const url = process.env.TURSO_DATABASE_URL || 'file:local.db';
const authToken = process.env.TURSO_AUTH_TOKEN || undefined;

export const db = createClient({ url, authToken });

/** Run a SELECT and return plain objects. */
export async function all(sql, args = []) {
  const res = await db.execute({ sql, args });
  return res.rows.map((row) => {
    const obj = {};
    res.columns.forEach((col, i) => {
      obj[col] = row[i];
    });
    return obj;
  });
}

/** Run a SELECT and return the first row (or null). */
export async function get(sql, args = []) {
  const rows = await all(sql, args);
  return rows[0] ?? null;
}

/** Run an INSERT/UPDATE/DELETE. */
export async function run(sql, args = []) {
  return db.execute({ sql, args });
}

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

async function seedDefaultGarments() {
  const row = await get('SELECT COUNT(*) AS n FROM garments');
  if (row && Number(row.n) > 0) return;
  const now = new Date().toISOString();
  let order = 0;
  for (const g of DEFAULT_GARMENTS) {
    await run(
      `INSERT INTO garments (category, name, bn, preset_key, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [g.category, g.name, g.bn, g.key, order++, now, now]
    );
  }
}

/** Idempotent migrations, run on every server start. */
export async function migrate() {
  for (const stmt of MIGRATIONS) {
    await db.execute(stmt);
  }
  try {
    await db.execute('ALTER TABLE garments ADD COLUMN fields_json TEXT');
  } catch {
    // column already exists
  }
  try {
    await db.execute('ALTER TABLE garments ADD COLUMN default_price REAL');
  } catch {
    // column already exists
  }
  await seedDefaultGarments();
}

export async function migrateWithRetry(attempts = 4) {
  let lastError;
  for (let i = 0; i < attempts; i++) {
    try {
      await migrate();
      return;
    } catch (err) {
      lastError = err;
      await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
    }
  }
  throw lastError;
}
