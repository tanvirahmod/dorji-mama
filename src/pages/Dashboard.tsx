import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { dueLabel, fmtDate, taka, todayLocal } from '../lib/format';
import { statusBadgeClass } from '../lib/garments';
import { useBn } from '../lib/prefs';
import type { DashboardData, Order } from '../lib/types';

function StatCard({
  label,
  bn,
  value,
  hint,
  tone,
  to,
}: {
  label: string;
  bn: string;
  value: string;
  hint: string;
  tone: 'amber' | 'indigo' | 'rose' | 'emerald';
  to?: string;
}) {
  const tones: Record<string, string> = {
    amber: 'from-amber-500 to-orange-500',
    indigo: 'from-indigo-500 to-violet-500',
    rose: 'from-rose-500 to-red-500',
    emerald: 'from-emerald-600 to-teal-500',
  };
  const body = (
    <div className="card relative overflow-hidden p-4">
      <div className={`absolute inset-x-0 top-0 h-1 bg-gradient-to-r ${tones[tone]}`} />
      <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">{label}</p>
      <p className="bn-muted">{bn}</p>
      <p className="mt-1.5 text-2xl font-extrabold tracking-tight text-stone-900">{value}</p>
      <p className="mt-0.5 text-xs text-stone-500">{hint}</p>
    </div>
  );
  return to ? (
    <Link to={to} className="block transition hover:-translate-y-0.5">
      {body}
    </Link>
  ) : (
    body
  );
}

function OrderRow({ order, showDue = true }: { order: Order; showDue?: boolean }) {
  const { showBn } = useBn();
  const due = dueLabel(order.delivery_date);
  const toneClass =
    order.status === 'Delivered'
      ? 'text-stone-400'
      : due.tone === 'overdue'
        ? 'text-red-600 font-semibold'
        : due.tone === 'today'
          ? 'text-amber-700 font-semibold'
          : 'text-stone-500';

  return (
    <Link
      to={`/orders/${order.id}`}
      className="flex items-center justify-between gap-3 rounded-xl border border-stone-200 bg-white px-3.5 py-3 transition hover:border-emerald-300 hover:bg-emerald-50/40"
    >
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-sm font-bold text-stone-900">{order.order_code}</span>
          <span className="text-sm font-medium text-stone-700">{order.customer_name}</span>
        </div>
        <p className="mt-0.5 truncate text-xs text-stone-500">
          {order.garment_type} · {fmtDate(order.delivery_date)}
          {showBn && <span className="ml-1 text-stone-400">· {due.text}</span>}
          {!showBn && <span className={`ml-1 ${toneClass}`}>· {due.text}</span>}
          {order.customer_phone && <span className="ml-1.5">· {order.customer_phone}</span>}
        </p>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1">
        <span className={`badge ${statusBadgeClass(order.status)}`}>{order.status}</span>
        {showDue && (
          <span className={`text-xs font-semibold ${order.due_amount > 0 ? 'text-rose-600' : 'text-emerald-700'}`}>
            {order.due_amount > 0 ? `Due ${taka(order.due_amount)}` : 'Paid'}
          </span>
        )}
      </div>
    </Link>
  );
}

export { OrderRow };

function localDateStr(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function rangeForPreset(preset: string): { from: string; to: string } | null {
  const t = new Date();
  t.setHours(0, 0, 0, 0);
  const fmt = localDateStr;
  if (preset === 'today') {
    const s = fmt(t);
    return { from: s, to: s };
  }
  if (preset === 'yesterday') {
    const d = new Date(t);
    d.setDate(d.getDate() - 1);
    const s = fmt(d);
    return { from: s, to: s };
  }
  if (preset === 'last7') {
    const d = new Date(t);
    d.setDate(d.getDate() - 6);
    return { from: fmt(d), to: fmt(t) };
  }
  if (preset === 'last15') {
    const d = new Date(t);
    d.setDate(d.getDate() - 14);
    return { from: fmt(d), to: fmt(t) };
  }
  if (preset === 'thisMonth') {
    const d = new Date(t.getFullYear(), t.getMonth(), 1);
    return { from: fmt(d), to: fmt(t) };
  }
  if (preset === 'lastMonth') {
    const first = new Date(t.getFullYear(), t.getMonth() - 1, 1);
    const last = new Date(t.getFullYear(), t.getMonth(), 0);
    return { from: fmt(first), to: fmt(last) };
  }
  return null;
}

export default function Dashboard() {
  const { showBn } = useBn();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);
  const [seedMsg, setSeedMsg] = useState<string | null>(null);
  const [preset, setPreset] = useState('today');
  const [fromDate, setFromDate] = useState(todayLocal());
  const [toDate, setToDate] = useState(todayLocal());

  useEffect(() => {
    if (preset === 'custom') return;
    const r = rangeForPreset(preset);
    if (r) {
      setFromDate(r.from);
      setToDate(r.to);
    }
  }, [preset]);

  const load = useCallback(async () => {
    try {
      setError(null);
      const d = await api.get<DashboardData>(
        `/api/dashboard?from=${fromDate}&to=${toDate}`
      );
      setData(d);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load the dashboard.');
    } finally {
      setLoading(false);
    }
  }, [fromDate, toDate]);

  useEffect(() => {
    setLoading(true);
    load();
  }, [load]);

  async function handleSeed() {
    if (!window.confirm('Load 3 sample customers and 4 sample orders into the database?')) return;
    setSeeding(true);
    setSeedMsg(null);
    try {
      await api.post('/api/seed');
      await load();
    } catch (err) {
      setSeedMsg(err instanceof Error ? err.message : 'Could not load sample data.');
    } finally {
      setSeeding(false);
    }
  }

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-7 w-40 animate-pulse rounded-lg bg-stone-200" />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="card h-28 animate-pulse bg-stone-50" />
          ))}
        </div>
        <div className="card h-48 animate-pulse bg-stone-50" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="card p-6 text-center">
        <p className="text-sm font-semibold text-red-700">{error}</p>
        <button type="button" className="btn-primary mt-4" onClick={() => { setLoading(true); load(); }}>
          Try again
        </button>
      </div>
    );
  }
  if (!data) return null;

  const { stats } = data;
  const isEmpty = stats.totalCustomers === 0 && stats.totalOrders === 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-stone-900 sm:text-2xl">Dashboard</h1>
          <p className="text-xs text-stone-500 sm:text-sm">
            {new Date().toLocaleDateString('en-GB', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' })}
          </p>
        </div>
        <Link to="/orders/new" className="btn-primary">
          + New Order
        </Link>
      </div>

      <div className="card p-3">
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-[160px] flex-1">
            <label className="label" htmlFor="report-range">Report period</label>
            <select
              id="report-range"
              className="input"
              value={preset}
              onChange={(e) => setPreset(e.target.value)}
            >
              <option value="today">Today</option>
              <option value="yesterday">Yesterday</option>
              <option value="last7">Last 7 Days</option>
              <option value="last15">Last 15 Days</option>
              <option value="thisMonth">This Month</option>
              <option value="lastMonth">Last Month</option>
              <option value="custom">Date range</option>
            </select>
          </div>
          {preset === 'custom' && (
            <>
              <div className="min-w-[140px] flex-1">
                <label className="label" htmlFor="from-date">From</label>
                <input
                  id="from-date"
                  type="date"
                  className="input"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                />
              </div>
              <div className="min-w-[140px] flex-1">
                <label className="label" htmlFor="to-date">To</label>
                <input
                  id="to-date"
                  type="date"
                  className="input"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                />
              </div>
            </>
          )}
          <div className="text-xs text-stone-500">
            {fromDate} to {toDate}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label={preset === 'today' ? "Today's Deliveries" : 'Deliveries in Period'}
          bn="আজকের ডেলিভারি"
          value={String(stats.todayDeliveryCount)}
          hint="Due today, not delivered"
          tone="amber"
        />
        <StatCard
          label="In-Progress Orders"
          bn="চলমান অর্ডার"
          value={String(stats.activeCount)}
          hint={stats.overdueCount > 0 ? `${stats.overdueCount} overdue` : 'Nothing overdue'}
          tone="indigo"
        />
        <StatCard
          label="Total Due"
          bn="মোট বাকি"
          value={taka(stats.totalDue)}
          hint="Across all orders"
          tone="rose"
        />
        <StatCard
          label={preset === 'today' ? "Today's Collected" : 'Collected in Period'}
          bn="আজকের আদায়"
          value={taka(stats.todayCollected)}
          hint="Payments received in period"
          tone="emerald"
        />
      </div>

      <section>
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <h2 className="min-w-0 text-sm font-bold text-stone-900 sm:text-base">
            {preset === 'today' ? "Today's Deliveries" : 'Deliveries in Period'} {showBn && <span className="bn ml-1">ডেলিভারি</span>}
          </h2>
          <span className="shrink-0 text-xs font-semibold text-stone-500">{data.todayDeliveries.length} order(s)</span>
        </div>
        {data.todayDeliveries.length === 0 ? (
          <div className="card px-4 py-6 text-center text-sm text-stone-500">
            No deliveries scheduled for today.
          </div>
        ) : (
          <div className="space-y-2">
            {data.todayDeliveries.map((o) => (
              <OrderRow key={o.id} order={o} />
            ))}
          </div>
        )}
      </section>

      <section>
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <h2 className="min-w-0 text-sm font-bold text-stone-900 sm:text-base">
            Pending / In-Progress Orders {showBn && <span className="bn ml-1">চলমান অর্ডার</span>}
          </h2>
          <span className="shrink-0 text-xs font-semibold text-stone-500">{data.activeOrders.length} order(s)</span>
        </div>
        {data.activeOrders.length === 0 ? (
          <div className="card px-4 py-6 text-center text-sm text-stone-500">No pending orders. All caught up!</div>
        ) : (
          <div className="space-y-2">
            {data.activeOrders.map((o) => (
              <OrderRow key={o.id} order={o} />
            ))}
          </div>
        )}
      </section>

      {isEmpty && (
        <section className="card border-dashed p-5 text-center">
          <h3 className="text-base font-bold text-stone-900">Fresh shop database</h3>
          <p className="mx-auto mt-1 max-w-md text-sm text-stone-500">
            Add your first customer, or load sample data to try the app. Sample data adds 3 customers, their
            measurements, 4 orders and payments.
          </p>
          {seedMsg && <p className="mt-2 text-sm font-medium text-red-600">{seedMsg}</p>}
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <Link to="/customers" className="btn-secondary">
              Add a customer
            </Link>
            <button type="button" onClick={handleSeed} disabled={seeding} className="btn-primary">
              {seeding ? 'Loading…' : 'Seed Sample Data'}
            </button>
          </div>
        </section>
      )}
    </div>
  );
}

