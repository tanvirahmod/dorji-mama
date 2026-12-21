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
];

/** Idempotent migrations, run on every server start. */
export async function migrate() {
  for (const stmt of MIGRATIONS) {
    await db.execute(stmt);
  }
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
