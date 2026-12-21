// Shared sample-data seeder. Used by both the local Express server and the
// Cloudflare Pages Function, with each runtime passing its own db helpers.

const iso = (d) => d.toISOString();
const daysFromNow = (n, hour = 12) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  d.setHours(hour, 0, 0, 0);
  return d;
};
const dateStr = (n) => {
  const d = daysFromNow(n);
  const off = d.getTimezoneOffset();
  return new Date(d.getTime() - off * 60000).toISOString().slice(0, 10);
};

export function makeSeedSampleData({ get, run, all }) {
  async function insertCustomer(c) {
    const res = await run(
      `INSERT INTO customers (name, phone, address, gender, weight_kg, last_measured_at, notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [c.name, c.phone, c.address, c.gender, c.weight_kg, c.measured_at, c.notes ?? null, c.created_at]
    );
    return Number(res.lastInsertRowid);
  }

  async function insertProfile(p) {
    const res = await run(
      `INSERT INTO measurement_profiles
         (customer_id, garment_type, unit, measurements_json, style_notes, weight_at_measure_kg, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        p.customer_id,
        p.garment_type,
        p.unit,
        JSON.stringify(p.measurements),
        p.style_notes ?? null,
        p.weight,
        p.created_at,
        p.created_at,
      ]
    );
    return Number(res.lastInsertRowid);
  }

  async function insertOrder(o) {
    const discount = o.discount ?? 0;
    const due = Math.max(0, o.total_amount - discount - o.advance_paid);
    const res = await run(
      `INSERT INTO orders
         (order_code, customer_id, garment_type, fabric_source, measurement_snapshot_json, style_notes,
          delivery_date, status, total_amount, discount, advance_paid, due_amount, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        o.order_code,
        o.customer_id,
        o.garment_type,
        o.fabric_source,
        JSON.stringify({ unit: o.unit, measurements: o.measurements }),
        o.style_notes ?? null,
        o.delivery_date,
        o.status,
        o.total_amount,
        discount,
        o.advance_paid,
        due,
        o.created_at,
      ]
    );
    return Number(res.lastInsertRowid);
  }

  async function insertPayment(orderId, amount, method, note, paidAt) {
    await run(
      `INSERT INTO payments (order_id, amount, method, note, paid_at) VALUES (?, ?, ?, ?, ?)`,
      [orderId, amount, method, note, paidAt]
    );
  }

  /** Loads 3 realistic Bangladeshi customers with profiles, orders and payments. */
  return async function seedSampleData() {
    const existing = await get('SELECT COUNT(*) AS n FROM customers');
    if (existing && Number(existing.n) > 0) {
      return { seeded: false, reason: 'Database already has data.' };
    }

    const now = new Date();
    const today = dateStr(0);

    // ---------- Customer 1: Rahim Uddin ----------
    const rahim = await insertCustomer({
      name: 'Rahim Uddin',
      phone: '01712345678',
      address: 'House 12, Road 4, Mirpur 10, Dhaka',
      gender: 'Male',
      weight_kg: 72,
      measured_at: iso(daysFromNow(-20, 11)),
      notes: 'Prefers loose fit. Regular customer.',
      created_at: iso(daysFromNow(-60, 11)),
    });

    const panjabi = {
      length: 40.5, chest: 42, waist: 40, hip: 42,
      shoulder: 18, sleeve: 24, collar: 15.5, cuff: 11,
    };
    await insertProfile({
      customer_id: rahim,
      garment_type: 'Panjabi (Regular)',
      unit: 'in',
      measurements: panjabi,
      style_notes: 'Mandarin collar, hidden placket, 1 chest pocket',
      weight: 72,
      created_at: iso(daysFromNow(-20, 11)),
    });
    await insertProfile({
      customer_id: rahim,
      garment_type: 'Trouser / Pant',
      unit: 'in',
      measurements: { waist: 36, hip: 42, thigh: 25, length: 39.5, inseam: 29, rise: 11, bottom: 16 },
      style_notes: '2 side pockets, 2 back pockets',
      weight: 72,
      created_at: iso(daysFromNow(-20, 11)),
    });

    const o1 = await insertOrder({
      order_code: 'DB-1001',
      customer_id: rahim,
      garment_type: 'Panjabi (Regular)',
      fabric_source: 'Shop Fabric',
      unit: 'in',
      measurements: panjabi,
      style_notes: 'Mandarin collar, karchupi work on collar, 2 side pockets',
      delivery_date: dateStr(-2),
      status: 'Delivered',
      total_amount: 2200,
      discount: 200,
      advance_paid: 2000,
      created_at: iso(daysFromNow(-14, 10)),
    });
    await insertPayment(o1, 1000, 'bKash', 'Advance at order', iso(daysFromNow(-14, 10)));
    await insertPayment(o1, 1000, 'Cash', 'Final payment on delivery', iso(daysFromNow(-2, 17)));

    // ---------- Customer 2: Nasrin Akter ----------
    const nasrin = await insertCustomer({
      name: 'Nasrin Akter',
      phone: '01812345678',
      address: 'Sector 7, Road 15, Uttara, Dhaka',
      gender: 'Female',
      weight_kg: 58,
      measured_at: iso(daysFromNow(-9, 16)),
      notes: 'Eid order. Likes simple embroidery.',
      created_at: iso(daysFromNow(-40, 16)),
    });
    const salwar = {
      kameez_length: 40, bust: 38, waist: 34, hip: 40,
      shoulder: 14.5, sleeve: 19, armhole: 16, kameez_bottom: 44,
      salwar_length: 39, salwar_waist: 32, salwar_bottom: 14,
    };
    await insertProfile({
      customer_id: nasrin,
      garment_type: 'Salwar Kameez (3-Piece)',
      unit: 'in',
      measurements: salwar,
      style_notes: 'Ban collar, side slit 12", 2 side pockets',
      weight: 58,
      created_at: iso(daysFromNow(-9, 16)),
    });

    const o2 = await insertOrder({
      order_code: 'DB-1002',
      customer_id: nasrin,
      garment_type: 'Salwar Kameez (3-Piece)',
      fabric_source: 'Customer Supplied',
      unit: 'in',
      measurements: salwar,
      style_notes: 'Ban collar, machine embroidery on neck, side slit 12"',
      delivery_date: today,
      status: 'Trial/Ready',
      total_amount: 2500,
      discount: 0,
      advance_paid: 1000,
      created_at: iso(daysFromNow(-9, 16)),
    });
    await insertPayment(o2, 1000, 'Nagad', 'Advance at order', iso(daysFromNow(-9, 16)));

    // ---------- Customer 3: Karim Sheikh ----------
    const karim = await insertCustomer({
      name: 'Karim Sheikh',
      phone: '01912345678',
      address: 'Flat 3B, Road 27, Dhanmondi, Dhaka',
      gender: 'Male',
      weight_kg: 80,
      measured_at: iso(daysFromNow(-4, 18)),
      notes: 'Office shirts. Slightly broad shoulders.',
      created_at: iso(daysFromNow(-30, 18)),
    });
    const shirt = {
      length: 29.5, chest: 44, waist: 42, hip: 44,
      shoulder: 18.5, sleeve: 24.5, collar: 16, cuff: 11.5,
    };
    await insertProfile({
      customer_id: karim,
      garment_type: 'Shirt',
      unit: 'in',
      measurements: shirt,
      style_notes: 'Spread collar, 1 chest pocket',
      weight: 80,
      created_at: iso(daysFromNow(-4, 18)),
    });

    const o3 = await insertOrder({
      order_code: 'DB-1003',
      customer_id: karim,
      garment_type: 'Shirt',
      fabric_source: 'Customer Supplied',
      unit: 'in',
      measurements: shirt,
      style_notes: 'Spread collar, 1 chest pocket, slim fit',
      delivery_date: dateStr(4),
      status: 'Cutting',
      total_amount: 900,
      discount: 0,
      advance_paid: 300,
      created_at: iso(daysFromNow(-2, 11)),
    });
    await insertPayment(o3, 300, 'Cash', 'Advance at order', iso(now));

    const o4 = await insertOrder({
      order_code: 'DB-1004',
      customer_id: karim,
      garment_type: 'Blazer / Suit',
      fabric_source: 'Shop Fabric',
      unit: 'in',
      measurements: {
        length: 30, chest: 44, waist: 41, hip: 44, shoulder: 18.5,
        sleeve: 24.5, collar: 16, back_width: 17.5, cuff: 11,
      },
      style_notes: 'Spread collar, 2 side pockets, slim fit',
      delivery_date: dateStr(10),
      status: 'Stitching',
      total_amount: 6500,
      discount: 500,
      advance_paid: 2000,
      created_at: iso(daysFromNow(-4, 18)),
    });
    await insertPayment(o4, 2000, 'Bank/Card', 'Advance at order', iso(daysFromNow(-4, 18)));

    const rows = await all('SELECT order_code FROM orders ORDER BY id');
    return { seeded: true, customers: 3, orders: rows.length };
  };
}
