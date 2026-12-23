import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { fmtDate, kg } from '../lib/format';
import { filterPhoneInput, isValidPhone, normalizePhone } from '../lib/phone';
import { useBn } from '../lib/prefs';
import type { Customer } from '../lib/types';

function AddCustomerForm({ onCreated, onCancel }: { onCreated: (c: Customer) => void; onCancel: () => void }) {
  const { showWeight } = useBn();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [gender, setGender] = useState('Male');
  const [address, setAddress] = useState('');
  const [weight, setWeight] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!isValidPhone(phone)) {
      setError('Enter a valid phone number for any country, with or without the country code.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const created = await api.post<Customer>('/api/customers', {
        name,
        phone: normalizePhone(phone),
        gender,
        address,
        weight_kg: showWeight && weight !== '' ? Number(weight) : null,
        notes,
      });
      onCreated(created);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the customer.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="card space-y-4 p-4">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-bold text-stone-900">
          New Customer <span className="bn ml-1">নতুন কাস্টমার</span>
        </h2>
        <button type="button" onClick={onCancel} className="text-sm font-medium text-stone-500 hover:text-stone-800">
          Cancel
        </button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="label">Name *</span>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Rahim Uddin" required />
        </label>
        <label className="block">
          <span className="label">Phone (any country) *</span>
          <input
            className="input"
            type="tel"
            inputMode="tel"
            value={phone}
            onChange={(e) => setPhone(filterPhoneInput(e.target.value))}
            placeholder="01712345678 or +8801712345678"
            required
          />
        </label>
        <label className="block">
          <span className="label">Gender</span>
          <select className="input" value={gender} onChange={(e) => setGender(e.target.value)}>
            <option value="Male">Male (পুরুষ)</option>
            <option value="Female">Female (মহিলা)</option>
            <option value="Other">Other</option>
          </select>
        </label>
        {showWeight && (
          <label className="block">
            <span className="label">Weight (kg)</span>
            <input
              className="input"
              value={weight}
              onChange={(e) => setWeight(e.target.value.replace(/[^0-9.]/g, ''))}
              placeholder="e.g. 72"
              inputMode="decimal"
            />
          </label>
        )}
        <label className="block sm:col-span-2">
          <span className="label">Address</span>
          <input className="input" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="House, Road, Area, City" />
        </label>
        <label className="block sm:col-span-2">
          <span className="label">Notes</span>
          <textarea className="input resize-y" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Fit preference, references, etc." />
        </label>
      </div>

      {error && (
        <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-700">{error}</p>
      )}

      <div className="flex gap-2">
        <button type="submit" disabled={saving} className="btn-primary flex-1 sm:flex-none">
          {saving ? 'Saving…' : 'Save Customer'}
        </button>
        <button type="button" onClick={onCancel} className="btn-secondary">
          Cancel
        </button>
      </div>
    </form>
  );
}

const PAGE_SIZE = 30;

type CustomerPage = {
  items: Customer[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
};

export default function Customers() {
  const navigate = useNavigate();
  const { showBn, showWeight } = useBn();
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [list, setList] = useState<Customer[] | null>(null);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        setError(null);
        const data = await api.get<CustomerPage>(
          `/api/customers?q=${encodeURIComponent(q.trim())}&page=${page}&limit=${PAGE_SIZE}`
        );
        if (cancelled) return;
        setList(data.items);
        setTotal(data.total);
        setTotalPages(data.totalPages);
        if (data.page !== page) setPage(data.page);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Could not load customers.');
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [q, page, refresh]);

  async function deleteCustomer(c: Customer) {
    const extra = c.order_count ? ` This also deletes ${c.order_count} order${c.order_count === 1 ? '' : 's'} and all measurements.` : ' This also deletes all measurements.';
    if (!window.confirm(`Delete ${c.name}?${extra} This cannot be undone.`)) return;
    setDeletingId(c.id);
    setError(null);
    try {
      await api.del(`/api/customers/${c.id}`);
      setRefresh((n) => n + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete the customer.');
    } finally {
      setDeletingId(null);
    }
  }

  function goToPage(next: number) {
    if (next < 1 || next > totalPages || next === page) return;
    setPage(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-stone-900 sm:text-2xl">
            Customers {showBn && <span className="bn ml-1">কাস্টমার</span>}
          </h1>
          <p className="text-xs text-stone-500 sm:text-sm">Search by name or phone number.</p>
        </div>
        {!showAdd && (
          <button type="button" onClick={() => setShowAdd(true)} className="btn-primary">
            + Add Customer
          </button>
        )}
      </div>

      {showAdd && (
        <AddCustomerForm
          onCancel={() => setShowAdd(false)}
          onCreated={(c) => {
            setShowAdd(false);
            navigate(`/customers/${c.id}`);
          }}
        />
      )}

      <div className="relative">
        <input
          type="search"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setPage(1);
          }}
          placeholder="Search name or phone…"
          className="input py-3 pl-10 text-base"
          autoFocus={!showAdd}
        />
        <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-stone-400">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
        </span>
      </div>

      {showBn && <p className="-mt-2 text-xs text-stone-500">নাম বা ফোন দিয়ে খুঁজুন</p>}

      {error && <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-700">{error}</p>}

      {list === null ? (
        <div className="space-y-2">
          {[0, 1, 2].map((i) => (
            <div key={i} className="card h-20 animate-pulse bg-stone-50" />
          ))}
        </div>
      ) : list.length === 0 ? (
        <div className="card px-4 py-10 text-center">
          <p className="text-sm font-semibold text-stone-700">{q.trim() ? 'No customer matches your search.' : 'No customers yet.'}</p>
          <p className="mt-1 text-xs text-stone-500">
            {q.trim() ? 'Try a different name or phone number.' : 'Use the "+ Add Customer" button to save your first customer.'}
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {list.map((c) => (
            <div
              key={c.id}
              className="card flex items-center gap-2 pr-2 transition hover:border-emerald-300 hover:bg-emerald-50/40"
            >
              <Link to={`/customers/${c.id}`} className="flex min-w-0 flex-1 items-center justify-between gap-3 px-4 py-3">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-sm font-bold text-emerald-800">
                    {c.name.trim().charAt(0).toUpperCase() || '?'}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-stone-900">{c.name}</p>
                    <p className="truncate text-xs text-stone-500">
                      {c.phone} · {c.gender}
                      {c.last_garment_type ? ` · ${c.last_garment_type}` : ''}
                    </p>
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  {showWeight && <p className="text-sm font-bold text-stone-800">{kg(c.weight_kg)}</p>}
                  <p className="text-[11px] text-stone-500">
                    {c.last_measured_at ? `Measured ${fmtDate(c.last_measured_at)}` : 'Not measured yet'}
                  </p>
                </div>
              </Link>
              <button
                type="button"
                onClick={() => deleteCustomer(c)}
                disabled={deletingId === c.id}
                aria-label={`Delete ${c.name}`}
                title="Delete customer"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-stone-400 transition hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M3 6h18" />
                  <path d="M8 6V4h8v2" />
                  <path d="M19 6l-1 14H6L5 6" />
                  <path d="M10 11v6M14 11v6" />
                </svg>
              </button>
            </div>
          ))}
          {list.length > 0 && (
            <div className="flex flex-col items-center gap-2 pt-2 sm:flex-row sm:justify-between">
              <p className="text-xs text-stone-500">
                Showing {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, total)} of {total} customer
                {total === 1 ? '' : 's'}
              </p>
              {totalPages > 1 && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => goToPage(page - 1)}
                    disabled={page <= 1}
                    className="btn-secondary btn-sm"
                  >
                    ← Prev
                  </button>
                  <span className="min-w-[84px] text-center text-xs font-semibold text-stone-600">
                    Page {page} of {totalPages}
                  </span>
                  <button
                    type="button"
                    onClick={() => goToPage(page + 1)}
                    disabled={page >= totalPages}
                    className="btn-secondary btn-sm"
                  >
                    Next →
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
