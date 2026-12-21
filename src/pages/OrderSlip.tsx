import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../lib/api';
import { fmtDate, fmtDateTime, taka } from '../lib/format';
import { fieldLabel } from '../lib/garments';
import type { OrderFull } from '../lib/types';

export default function OrderSlip() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [order, setOrder] = useState<OrderFull | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      setOrder(await api.get<OrderFull>(`/api/orders/${id}`));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load the order.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6 text-sm text-stone-500">
        Preparing the order slip…
      </div>
    );
  }

  if (error || !order) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 p-6">
        <p className="text-sm font-semibold text-red-700">{error ?? 'Order not found.'}</p>
        <Link to="/" className="btn-secondary">
          Back to dashboard
        </Link>
      </div>
    );
  }

  const entries = Object.entries(order.measurement.measurements);
  const paid = Number(order.advance_paid);
  const payable = Number(order.total_amount) - Number(order.discount);

  return (
    <div className="min-h-screen bg-stone-200 py-6 print:bg-white print:py-0">
      {/* Toolbar (hidden on print) */}
      <div className="no-print mx-auto mb-4 flex max-w-[80mm] items-center justify-between gap-2 px-3">
        <button type="button" onClick={() => navigate(`/orders/${order.id}`)} className="btn-secondary btn-sm">
          ← Back
        </button>
        <button type="button" onClick={() => window.print()} className="btn-primary btn-sm">
          Print Slip
        </button>
      </div>

      {/* Slip: 80mm thermal width, also fine on A5 / A4 */}
      <article className="mx-auto w-[80mm] max-w-[calc(100%-1.5rem)] bg-white p-3 text-[11px] leading-snug text-black shadow-lg print:max-w-[80mm] print:p-0 print:shadow-none">
        <header className="border-b border-dashed border-black pb-2 text-center">
          <h1 className="text-lg font-extrabold tracking-tight">AL MUSA TAILOR</h1>
          <p className="text-[12px] font-bold uppercase tracking-[0.15em]">Owner: MD SALAM, MD ARSAD</p>
          <p className="text-[10px]">Tailoring &amp; Fashion · Order Slip</p>
        </header>

        <section className="mt-2 flex items-start justify-between gap-2">
          <div>
            <p className="text-[10px] uppercase tracking-wide">Order No</p>
            <p className="text-base font-extrabold">{order.order_code}</p>
          </div>
          <div className="text-right">
            <p className="text-[10px] uppercase tracking-wide">Order Date</p>
            <p className="font-semibold">{fmtDate(order.created_at.slice(0, 10))}</p>
          </div>
        </section>

        <section className="mt-2 border-t border-dashed border-black pt-2">
          <p>
            <span className="font-bold">Customer:</span> {order.customer?.name ?? order.customer_name ?? '—'}
          </p>
          <p>
            <span className="font-bold">Phone:</span> {order.customer?.phone ?? order.customer_phone ?? '—'}
          </p>
          {order.customer?.address && (
            <p>
              <span className="font-bold">Address:</span> {order.customer.address}
            </p>
          )}
        </section>

        <section className="mt-2 border-t border-dashed border-black pt-2">
          <table className="w-full">
            <tbody>
              <tr>
                <td className="w-[35%] align-top">Garment</td>
                <td className="font-bold">{order.garment_type}</td>
              </tr>
              <tr>
                <td className="align-top">Fabric</td>
                <td className="font-semibold">{order.fabric_source}</td>
              </tr>
              <tr>
                <td className="align-top">Delivery</td>
                <td className="font-extrabold">{fmtDate(order.delivery_date)}</td>
              </tr>
              <tr>
                <td className="align-top">Status</td>
                <td className="font-semibold">{order.status}</td>
              </tr>
            </tbody>
          </table>
        </section>

        <section className="mt-2 border-t border-dashed border-black pt-2">
          <p className="mb-1 font-extrabold uppercase tracking-wide">
            Measurements ({order.measurement.unit})
          </p>
          {entries.length === 0 ? (
            <p>No measurements saved.</p>
          ) : (
            <table className="w-full">
              <tbody>
                {entries.map(([key, value], i) =>
                  i % 2 === 0 ? (
                    <tr key={key}>
                      <td className="w-[25%] py-[1px] align-top">{fieldLabel(key).en}</td>
                      <td className="w-[25%] py-[1px] align-top font-bold">
                        {String(value)} {order.measurement.unit}
                      </td>
                      {entries[i + 1] ? (
                        <>
                          <td className="w-[25%] py-[1px] pl-1 align-top">{fieldLabel(entries[i + 1][0]).en}</td>
                          <td className="w-[25%] py-[1px] align-top font-bold">
                            {String(entries[i + 1][1])} {order.measurement.unit}
                          </td>
                        </>
                      ) : (
                        <>
                          <td className="w-[25%]" />
                          <td className="w-[25%]" />
                        </>
                      )}
                    </tr>
                  ) : null
                )}
              </tbody>
            </table>
          )}
        </section>

        {order.style_notes && (
          <section className="mt-2 border-t border-dashed border-black pt-2">
            <p>
              <span className="font-bold">Style Notes:</span> {order.style_notes}
            </p>
          </section>
        )}

        <section className="mt-2 border-t border-dashed border-black pt-2">
          <table className="w-full">
            <tbody>
              <tr>
                <td>Total</td>
                <td className="text-right font-semibold">{taka(order.total_amount)}</td>
              </tr>
              {order.discount > 0 && (
                <tr>
                  <td>Discount</td>
                  <td className="text-right font-semibold">− {taka(order.discount)}</td>
                </tr>
              )}
              <tr>
                <td>Payable</td>
                <td className="text-right font-semibold">{taka(payable)}</td>
              </tr>
              <tr>
                <td>Paid</td>
                <td className="text-right font-semibold">{taka(paid)}</td>
              </tr>
              <tr className="text-[13px]">
                <td className="pt-1 font-extrabold">Due (বাকি)</td>
                <td className="pt-1 text-right font-extrabold">{taka(order.due_amount)}</td>
              </tr>
            </tbody>
          </table>
        </section>

        {order.payments.length > 0 && (
          <section className="mt-2 border-t border-dashed border-black pt-2">
            <p className="mb-1 font-extrabold uppercase tracking-wide">Payments</p>
            {order.payments.map((p) => (
              <p key={p.id} className="flex justify-between gap-2">
                <span>
                  {fmtDateTime(p.paid_at)} · {p.method}
                </span>
                <span className="font-semibold">{taka(p.amount)}</span>
              </p>
            ))}
          </section>
        )}

        <footer className="mt-3 border-t border-dashed border-black pt-2 text-center">
          <p className="font-semibold">Please bring this slip at delivery.</p>
          <p>ডেলিভারির সময় এই রসিদটি আনুন।</p>
          <p className="mt-1 text-[10px]">ধন্যবাদ · Thank you for choosing AL MUSA TAILOR</p>
        </footer>
      </article>
    </div>
  );
}
