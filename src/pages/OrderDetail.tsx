import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../lib/api';
import { dueLabel, fmtDate, fmtDateTime, kg, taka } from '../lib/format';
import { ORDER_STATUSES, PAYMENT_METHODS, findPreset, statusBadgeClass } from '../lib/garments';
import { useBn } from '../lib/prefs';
import { useGarments } from '../lib/garments-context';
import { findGarmentByName } from '../lib/garments';
import { Field, MeasurementsView } from '../components/MeasurementParts';
import type { OrderFull, OrderStatus, PaymentMethod } from '../lib/types';

export default function OrderDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { showBn } = useBn();
  const { garments } = useGarments();

  const [order, setOrder] = useState<OrderFull | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [statusBusy, setStatusBusy] = useState(false);

  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<PaymentMethod>('Cash');
  const [payNote, setPayNote] = useState('');
  const [payBusy, setPayBusy] = useState(false);
  const [payMsg, setPayMsg] = useState<string | null>(null);
  const [deletingPaymentId, setDeletingPaymentId] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      const data = await api.get<OrderFull>(`/api/orders/${id}`);
      setOrder(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load the order.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  // Pre-fill the payment amount with the current due.
  useEffect(() => {
    if (order && order.due_amount > 0) setPayAmount(String(order.due_amount));
    else setPayAmount('');
  }, [order]);

  async function changeStatus(status: OrderStatus) {
    if (!order || order.status === status) return;
    setStatusBusy(true);
    setActionError(null);
    setPayMsg(null);
    try {
      const updated = await api.put<OrderFull>(`/api/orders/${order.id}`, { status });
      setOrder(updated);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not update the status.');
    } finally {
      setStatusBusy(false);
    }
  }

  async function recordPayment(e: FormEvent) {
    e.preventDefault();
    if (!order) return;
    setPayBusy(true);
    setActionError(null);
    setPayMsg(null);
    try {
      const updated = await api.post<OrderFull>(`/api/orders/${order.id}/payments`, {
        amount: Number(payAmount),
        method: payMethod,
        note: payNote,
      });
      setOrder(updated);
      setPayNote('');
      setPayMsg('Payment recorded.');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not record the payment.');
    } finally {
      setPayBusy(false);
    }
  }

  async function deletePayment(paymentId: number) {
    if (!order) return;
    if (!window.confirm('Delete this payment? The due amount will be restored.')) return;
    setDeletingPaymentId(paymentId);
    setActionError(null);
    setPayMsg(null);
    try {
      const updated = await api.del<OrderFull>(`/api/payments/${paymentId}`);
      setOrder(updated);
      setPayMsg('Payment deleted.');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not delete the payment.');
    } finally {
      setDeletingPaymentId(null);
    }
  }

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="card h-24 animate-pulse bg-stone-50" />
        <div className="card h-56 animate-pulse bg-stone-50" />
      </div>
    );
  }

  if (error || !order) {
    return (
      <div className="card p-6 text-center">
        <p className="text-sm font-semibold text-red-700">{error ?? 'Order not found.'}</p>
        <Link to="/" className="btn-secondary mt-4">
          Back to dashboard
        </Link>
      </div>
    );
  }

  const preset = findGarmentByName(garments, order.garment_type) ?? findPreset(order.garment_type);
  const dueInfo = dueLabel(order.delivery_date);
  const measurementEntries = Object.entries(order.measurement.measurements);
  const paid = Number(order.advance_paid);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button type="button" onClick={() => navigate(-1)} className="text-sm font-semibold text-emerald-800 hover:underline">
          ← Back
        </button>
        <div className="flex gap-2">
          <button type="button" onClick={() => navigate(`/orders/${order.id}/slip`)} className="btn-primary">
            Print Slip
          </button>
        </div>
      </div>

      {/* Header card */}
      <section className="card p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-stone-500">Order</p>
            <h1 className="text-xl font-extrabold tracking-tight text-stone-900 sm:text-2xl">{order.order_code}</h1>
            <p className="mt-1 text-sm text-stone-600">
              {order.garment_type}
              {preset && showBn && <span className="bn ml-1.5">{preset.bn}</span>}
              {' · '}
              {order.fabric_source}
            </p>
          </div>
          <div className="text-right">
            <span className={`badge ${statusBadgeClass(order.status)} text-sm`}>{order.status}</span>
            <p className="mt-1.5 text-xs text-stone-500">
              Delivery: <span className="font-semibold text-stone-800">{fmtDate(order.delivery_date)}</span>
            </p>
            {order.status !== 'Delivered' && (
              <p
                className={`text-xs font-semibold ${
                  dueInfo.tone === 'overdue' ? 'text-red-600' : dueInfo.tone === 'today' ? 'text-amber-700' : 'text-stone-500'
                }`}
              >
                {dueInfo.text}
              </p>
            )}
          </div>
        </div>

        <div className="mt-4 border-t border-dashed border-stone-200 pt-4">
          <span className="label">Update Status (স্ট্যাটাস)</span>
          <div className="flex flex-wrap gap-1.5">
            {ORDER_STATUSES.map((s) => (
              <button
                key={s}
                type="button"
                disabled={statusBusy || order.status === s}
                onClick={() => changeStatus(s)}
                className={`rounded-xl border px-3 py-2 text-xs font-semibold transition active:scale-[0.97] ${
                  order.status === s
                    ? `${statusBadgeClass(s)} ring-2 ring-offset-1 ring-stone-300`
                    : 'border-stone-200 bg-white text-stone-600 hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-800'
                }`}
              >
                {s}
              </button>
            ))}
          </div>
        </div>

        {actionError && (
          <p className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-700">
            {actionError}
          </p>
        )}
      </section>

      <div className="grid gap-5 lg:grid-cols-5">
        {/* Left column */}
        <div className="space-y-5 lg:col-span-3">
          {/* Customer */}
          <section className="card p-4 sm:p-5">
            <h2 className="text-base font-bold text-stone-900">
              Customer {showBn && <span className="bn ml-1">কাস্টমার</span>}
            </h2>
            {order.customer ? (
              <div className="mt-3 space-y-1 text-sm">
                <p className="text-base font-bold text-stone-900">
                  <Link to={`/customers/${order.customer.id}`} className="hover:text-emerald-800 hover:underline">
                    {order.customer.name}
                  </Link>
                </p>
                <p className="text-stone-600">
                  <a href={`tel:${order.customer.phone}`} className="font-semibold text-emerald-800 hover:underline">
                    {order.customer.phone}
                  </a>
                  {' · '}
                  {order.customer.gender}
                </p>
                {order.customer.address && <p className="text-stone-600">{order.customer.address}</p>}
                <p className="text-xs text-stone-500">
                  Weight: <span className="font-semibold">{kg(order.customer.weight_kg)}</span>
                  {' · '}Last measured: {fmtDate(order.customer.last_measured_at)}
                </p>
              </div>
            ) : (
              <p className="mt-2 text-sm text-stone-500">Customer record not found.</p>
            )}
          </section>

          {/* Measurements snapshot */}
          <section className="card p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-stone-900">
                Measurements {showBn && <span className="bn ml-1">মাপ</span>}
              </h2>
              <span className="rounded-full bg-stone-100 px-2.5 py-0.5 text-xs font-semibold text-stone-600">
                Unit: {order.measurement.unit} · saved with this order
              </span>
            </div>
            <div className="mt-3">
              {measurementEntries.length === 0 ? (
                <p className="text-sm text-stone-500">No measurements saved with this order.</p>
              ) : (
                <MeasurementsView values={order.measurement.measurements} unit={order.measurement.unit} showBn={showBn} />
              )}
            </div>
            {order.style_notes && (
              <p className="mt-4 rounded-xl bg-amber-50 px-3 py-2.5 text-sm text-amber-900">
                <span className="font-semibold">Style notes:</span> {order.style_notes}
              </p>
            )}
            <p className="mt-3 text-xs text-stone-400">
              This is a snapshot taken when the order was created. Later edits to the customer's profiles do not change it.
            </p>
          </section>
        </div>

        {/* Right column */}
        <div className="space-y-5 lg:col-span-2">
          {/* Payment summary */}
          <section className="card p-4 sm:p-5">
            <h2 className="text-base font-bold text-stone-900">
              Payment {showBn && <span className="bn ml-1">পেমেন্ট</span>}
            </h2>
            <dl className="mt-3 space-y-1.5 text-sm">
              <div className="flex justify-between">
                <dt className="text-stone-500">Total</dt>
                <dd className="font-semibold text-stone-900">{taka(order.total_amount)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-stone-500">Discount</dt>
                <dd className="font-semibold text-stone-900">− {taka(order.discount)}</dd>
              </div>
              <div className="flex justify-between border-t border-dashed border-stone-200 pt-1.5">
                <dt className="text-stone-500">Paid</dt>
                <dd className="font-semibold text-emerald-700">{taka(paid)}</dd>
              </div>
              <div className="flex justify-between rounded-xl bg-stone-50 px-3 py-2">
                <dt className="font-semibold text-stone-700">Due</dt>
                <dd className={`text-lg font-extrabold ${order.due_amount > 0 ? 'text-rose-600' : 'text-emerald-700'}`}>
                  {taka(order.due_amount)}
                </dd>
              </div>
            </dl>

            {order.due_amount > 0 ? (
              <form onSubmit={recordPayment} className="mt-4 space-y-3 border-t border-dashed border-stone-200 pt-4">
                <h3 className="text-sm font-bold text-stone-900">Record a Payment</h3>
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Amount (৳)">
                    <input
                      className="input"
                      value={payAmount}
                      onChange={(e) => setPayAmount(e.target.value.replace(/[^0-9.]/g, ''))}
                      inputMode="decimal"
                      required
                    />
                  </Field>
                  <Field label="Method">
                    <select className="input" value={payMethod} onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}>
                      {PAYMENT_METHODS.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </Field>
                </div>
                <Field label="Note (optional)">
                  <input
                    className="input"
                    value={payNote}
                    onChange={(e) => setPayNote(e.target.value)}
                    placeholder="e.g. Part payment, final payment"
                  />
                </Field>
                <div className="flex gap-2">
                  <button type="submit" disabled={payBusy} className="btn-primary flex-1">
                    {payBusy ? 'Saving…' : 'Add Payment'}
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => setPayAmount(String(order.due_amount))}
                    title="Set amount to full due"
                  >
                    Full Due
                  </button>
                </div>
                {payMsg && <p className="text-sm font-medium text-emerald-700">{payMsg}</p>}
              </form>
            ) : (
              <p className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-800">
                ✓ Fully paid. Due is ৳0.
              </p>
            )}
          </section>

          {/* Payment history */}
          <section className="card p-4 sm:p-5">
            <h2 className="text-base font-bold text-stone-900">
              Payment History {showBn && <span className="bn ml-1">লেনদেন</span>}
            </h2>
            {order.payments.length === 0 ? (
              <p className="mt-2 text-sm text-stone-500">No payments recorded yet.</p>
            ) : (
              <ul className="mt-3 space-y-2">
                {order.payments.map((p) => (
                  <li key={p.id} className="flex items-start justify-between gap-3 rounded-xl bg-stone-50 px-3 py-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-stone-800">{p.method}</p>
                      <p className="text-xs text-stone-500">
                        {fmtDateTime(p.paid_at)}
                        {p.note ? ` · ${p.note}` : ''}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="text-sm font-bold text-emerald-700">+ {taka(p.amount)}</span>
                      <button
                        type="button"
                        onClick={() => deletePayment(p.id)}
                        disabled={deletingPaymentId === p.id}
                        className="rounded-lg p-1 text-stone-400 hover:bg-red-50 hover:text-red-600"
                        title="Delete this payment"
                        aria-label="Delete this payment"
                      >
                        {deletingPaymentId === p.id ? (
                          <span className="text-xs">…</span>
                        ) : (
                          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4">
                            <polyline points="3 6 5 6 21 6" />
                            <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                            <path d="M10 11v6M14 11v6" />
                            <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
                          </svg>
                        )}
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <p className="px-1 text-xs text-stone-400">Order created {fmtDateTime(order.created_at)}</p>
        </div>
      </div>
    </div>
  );
}
