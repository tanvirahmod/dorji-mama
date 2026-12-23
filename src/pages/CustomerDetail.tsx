import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../lib/api';
import { fmtDate, fmtDateTime, kg, taka } from '../lib/format';
import {
  GARMENT_PRESETS,
  convertMeasurements,
  findPreset,
  isCustomPreset,
  makeCustomPreset,
  statusBadgeClass,
  type GarmentPreset,
} from '../lib/garments';
import { useBn } from '../lib/prefs';
import { useGarments } from '../lib/garments-context';
import { findGarmentByName } from '../lib/garments';
import { filterPhoneInput, isValidPhone, normalizePhone } from '../lib/phone';
import {
  Field,
  GarmentPicker,
  MeasurementGrid,
  MeasurementsView,
  StyleNotesInput,
  UnitToggle,
} from '../components/MeasurementParts';
import type { Customer, CustomerDetail as CustomerDetailData, Profile, Unit } from '../lib/types';

function toStrings(values: Record<string, number | string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(values)) out[k] = v === null || v === undefined ? '' : String(v);
  return out;
}

function EditCustomerForm({
  customer,
  onSaved,
  onCancel,
}: {
  customer: Customer;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const { showWeight } = useBn();
  const [name, setName] = useState(customer.name);
  const [phone, setPhone] = useState(customer.phone);
  const [gender, setGender] = useState(customer.gender);
  const [address, setAddress] = useState(customer.address ?? '');
  const [weight, setWeight] = useState(customer.weight_kg !== null ? String(customer.weight_kg) : '');
  const [notes, setNotes] = useState(customer.notes ?? '');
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
      await api.put(`/api/customers/${customer.id}`, {
        name,
        phone: normalizePhone(phone),
        gender,
        address,
        weight_kg: showWeight ? (weight === '' ? null : Number(weight)) : customer.weight_kg,
        notes,
      });
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save customer.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="mt-4 space-y-3 border-t border-dashed border-stone-200 pt-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Name *">
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} required />
        </Field>
        <Field label="Phone (any country) *">
          <input
            className="input"
            type="tel"
            inputMode="tel"
            value={phone}
            onChange={(e) => setPhone(filterPhoneInput(e.target.value))}
            placeholder="01712345678 or +8801712345678"
            required
          />
        </Field>
        <Field label="Gender">
          <select className="input" value={gender} onChange={(e) => setGender(e.target.value)}>
            <option value="Male">Male (পুরুষ)</option>
            <option value="Female">Female (মহিলা)</option>
            <option value="Other">Other</option>
          </select>
        </Field>
        {showWeight && (
          <Field label="Weight (kg)">
            <input
              className="input"
              value={weight}
              onChange={(e) => setWeight(e.target.value.replace(/[^0-9.]/g, ''))}
              inputMode="decimal"
            />
          </Field>
        )}
        <div className="sm:col-span-2">
          <Field label="Address">
            <input className="input" value={address} onChange={(e) => setAddress(e.target.value)} />
          </Field>
        </div>
        <div className="sm:col-span-2">
          <Field label="Notes">
            <textarea className="input resize-y" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </Field>
        </div>
      </div>
      {error && <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-700">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={saving} className="btn-primary btn-sm">
          {saving ? 'Saving…' : 'Save Changes'}
        </button>
        <button type="button" onClick={onCancel} className="btn-secondary btn-sm">
          Cancel
        </button>
      </div>
    </form>
  );
}

function ProfileEditor({
  customerId,
  initial,
  defaultWeight,
  onSaved,
  onCancel,
}: {
  customerId: number;
  initial: Profile | null;
  defaultWeight: number | null;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const { showBn, showWeight } = useBn();
  const { garments } = useGarments();
  const initialPreset =
    findGarmentByName(garments, initial?.garment_type) ??
    (initial?.garment_type ? makeCustomPreset('Men', initial.garment_type) : (garments[0] ?? GARMENT_PRESETS[0]));
  const [preset, setPreset] = useState<GarmentPreset>(initialPreset);
  const [otherName, setOtherName] = useState(
    initial?.garment_type && !findPreset(initial.garment_type) ? initial.garment_type : ''
  );
  const [unit, setUnit] = useState<Unit>(initial?.unit ?? 'in');
  const [values, setValues] = useState<Record<string, string>>(() => toStrings(initial?.measurements ?? {}));
  const [notes, setNotes] = useState(initial?.style_notes ?? '');
  const [weight, setWeight] = useState(
    initial?.weight_at_measure_kg != null
      ? String(initial.weight_at_measure_kg)
      : defaultWeight != null
        ? String(defaultWeight)
        : ''
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function changeUnit(next: Unit) {
    if (next === unit) return;
    setValues((prev) => convertMeasurements(prev, unit, next));
    setUnit(next);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (isCustomPreset(preset) && otherName.trim() === '') {
      setError('Write the garment name.');
      return;
    }
    setSaving(true);
    setError(null);
    const picked: Record<string, string> = {};
    for (const f of preset.fields) {
      const v = (values[f.key] ?? '').trim();
      if (v !== '') picked[f.key] = v;
    }
    const payload = {
      garment_type: preset.name,
      unit,
      measurements: picked,
      style_notes: notes,
      weight_at_measure_kg: showWeight
        ? weight === ''
          ? null
          : Number(weight)
        : (initial?.weight_at_measure_kg ?? null),
    };
    try {
      if (initial) await api.put(`/api/profiles/${initial.id}`, payload);
      else await api.post(`/api/customers/${customerId}/profiles`, payload);
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save measurements.');
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="card space-y-4 border-emerald-300 p-4 ring-2 ring-emerald-100">
      <div className="flex items-center justify-between">
        <h3 className="text-base font-bold text-stone-900">
          {initial ? 'Edit Measurement Profile' : 'Add Measurement Profile'}
          {showBn && <span className="bn ml-1.5">{initial ? 'মাপ সম্পাদনা' : 'নতুন মাপ'}</span>}
        </h3>
        <button type="button" onClick={onCancel} className="text-sm font-medium text-stone-500 hover:text-stone-800">
          Cancel
        </button>
      </div>

      <GarmentPicker
        selected={preset}
        onChange={setPreset}
        onOther={(cat) => setPreset(makeCustomPreset(cat, otherName))}
      />

      {isCustomPreset(preset) && (
        <Field label="What should we make?" hint="কী বানাতে চান লিখুন">
          <input
            className="input py-3"
            value={otherName}
            onChange={(e) => {
              setOtherName(e.target.value);
              setPreset(makeCustomPreset(preset.category, e.target.value));
            }}
            placeholder="e.g. Sherwani, Maternity gown, Panjabi with karchupi…"
          />
        </Field>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="label">Measurement Unit</span>
          <UnitToggle unit={unit} onChange={changeUnit} />
        </div>
        {showWeight && (
          <div className="w-36">
            <Field label="Weight (kg)">
              <input
                className="input"
                value={weight}
                onChange={(e) => setWeight(e.target.value.replace(/[^0-9.]/g, ''))}
                inputMode="decimal"
                placeholder="e.g. 72"
              />
            </Field>
          </div>
        )}
      </div>

      <div>
        <span className="label">
          Measurements — {preset.name} <span className="ml-1 normal-case text-emerald-800">{preset.bn}</span>
        </span>
        <MeasurementGrid
          fields={preset.fields}
          values={values}
          unit={unit}
          showBn={showBn}
          onChange={(key, value) => setValues((prev) => ({ ...prev, [key]: value }))}
        />
      </div>

      <div>
        <span className="label">Style Notes (স্টাইল নোট)</span>
        <StyleNotesInput value={notes} onChange={setNotes} showBn={showBn} />
      </div>

      {error && <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-700">{error}</p>}

      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={saving} className="btn-primary">
          {saving ? 'Saving…' : initial ? 'Update Profile' : 'Save Profile'}
        </button>
        <button type="button" onClick={onCancel} className="btn-secondary">
          Cancel
        </button>
      </div>
    </form>
  );
}

export default function CustomerDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { showBn, showWeight } = useBn();
  const { garments } = useGarments();
  const [data, setData] = useState<CustomerDetailData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [editor, setEditor] = useState<{ mode: 'new' } | { mode: 'edit'; profile: Profile } | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      const d = await api.get<CustomerDetailData>(`/api/customers/${id}`);
      setData(d);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load the customer.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  async function deleteProfile(p: Profile) {
    if (!window.confirm(`Delete the "${p.garment_type}" measurement profile? Past orders keep their own copy.`)) return;
    setActionError(null);
    try {
      await api.del(`/api/profiles/${p.id}`);
      await load();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not delete the profile.');
    }
  }

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="card h-36 animate-pulse bg-stone-50" />
        <div className="card h-48 animate-pulse bg-stone-50" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="card p-6 text-center">
        <p className="text-sm font-semibold text-red-700">{error ?? 'Customer not found.'}</p>
        <Link to="/customers" className="btn-secondary mt-4">
          Back to customers
        </Link>
      </div>
    );
  }

  const { customer, profiles, orders } = data;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link to="/customers" className="text-sm font-semibold text-emerald-800 hover:underline">
          ← All customers
        </Link>
        <button type="button" onClick={() => navigate(`/orders/new?customer=${customer.id}`)} className="btn-primary">
          + New Order for {customer.name.split(' ')[0]}
        </button>
      </div>

      {/* Customer card */}
      <section className="card p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-lg font-bold text-emerald-800">
              {customer.name.trim().charAt(0).toUpperCase() || '?'}
            </span>
            <div className="min-w-0">
              <h1 className="truncate text-xl font-bold text-stone-900">{customer.name}</h1>
              <p className="text-sm text-stone-500">
                <a href={`tel:${customer.phone}`} className="font-semibold text-emerald-800 hover:underline">
                  {customer.phone}
                </a>{' '}
                · {customer.gender}
              </p>
            </div>
          </div>
          <button type="button" onClick={() => setEditing((v) => !v)} className="btn-secondary btn-sm">
            {editing ? 'Close' : 'Edit'}
          </button>
        </div>

        <div className={`mt-4 grid grid-cols-2 gap-3 ${showWeight ? 'sm:grid-cols-4' : 'sm:grid-cols-3'}`}>
          {showWeight && (
            <div className="rounded-xl bg-stone-50 px-3 py-2">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-stone-500">Last Weight</p>
              <p className="text-lg font-bold text-stone-900">{kg(customer.weight_kg)}</p>
            </div>
          )}
          <div className="rounded-xl bg-stone-50 px-3 py-2">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-stone-500">Last Measured</p>
            <p className="text-sm font-bold text-stone-900">{fmtDate(customer.last_measured_at)}</p>
          </div>
          <div className="rounded-xl bg-stone-50 px-3 py-2">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-stone-500">Profiles</p>
            <p className="text-lg font-bold text-stone-900">{profiles.length}</p>
          </div>
          <div className="rounded-xl bg-stone-50 px-3 py-2">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-stone-500">Orders</p>
            <p className="text-lg font-bold text-stone-900">{orders.length}</p>
          </div>
        </div>

        {(customer.address || customer.notes) && (
          <div className="mt-3 space-y-1 text-sm text-stone-600">
            {customer.address && (
              <p>
                <span className="font-semibold text-stone-700">Address:</span> {customer.address}
              </p>
            )}
            {customer.notes && (
              <p>
                <span className="font-semibold text-stone-700">Notes:</span> {customer.notes}
              </p>
            )}
          </div>
        )}

        {editing && (
          <EditCustomerForm
            customer={customer}
            onCancel={() => setEditing(false)}
            onSaved={() => {
              setEditing(false);
              load();
            }}
          />
        )}
      </section>

      {/* Measurement profiles */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-stone-900">
            Measurement Profiles {showBn && <span className="bn ml-1">মাপের প্রোফাইল</span>}
          </h2>
          {editor === null && (
            <button type="button" onClick={() => setEditor({ mode: 'new' })} className="btn-secondary btn-sm">
              + Add measurement
            </button>
          )}
        </div>

        {actionError && (
          <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-700">{actionError}</p>
        )}

        {editor?.mode === 'new' && (
          <ProfileEditor
            customerId={customer.id}
            initial={null}
            defaultWeight={customer.weight_kg}
            onCancel={() => setEditor(null)}
            onSaved={() => {
              setEditor(null);
              load();
            }}
          />
        )}

        {profiles.length === 0 && editor === null && (
          <div className="card px-4 py-8 text-center text-sm text-stone-500">
            No saved measurements yet. Add one now, or save measurements automatically when you create an order.
          </div>
        )}

        {profiles.map((p) =>
          editor?.mode === 'edit' && editor.profile.id === p.id ? (
            <ProfileEditor
              key={p.id}
              customerId={customer.id}
              initial={p}
              defaultWeight={customer.weight_kg}
              onCancel={() => setEditor(null)}
              onSaved={() => {
                setEditor(null);
                load();
              }}
            />
          ) : (
            <article key={p.id} className="card p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-stone-900">
                    {p.garment_type}
                    {(() => {
                      const preset = findGarmentByName(garments, p.garment_type);
                      return preset && showBn ? <span className="bn ml-1.5">{preset.bn}</span> : null;
                    })()}
                  </h3>
                  <p className="mt-0.5 text-xs text-stone-500">
                    Unit: <span className="font-semibold uppercase">{p.unit}</span>
                    {showWeight && (
                      <>
                        {' · '}Weight at measure: <span className="font-semibold">{kg(p.weight_at_measure_kg)}</span>
                      </>
                    )}
                    {' · '}Updated {fmtDate(p.updated_at)}
                  </p>
                </div>
                <div className="flex gap-1.5">
                  <button type="button" onClick={() => setEditor({ mode: 'edit', profile: p })} className="btn-secondary btn-sm">
                    Edit
                  </button>
                  <button type="button" onClick={() => deleteProfile(p)} className="btn-danger btn-sm">
                    Delete
                  </button>
                </div>
              </div>
              <div className="mt-3">
                <MeasurementsView values={p.measurements} unit={p.unit} showBn={showBn} />
              </div>
              {p.style_notes && (
                <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">
                  <span className="font-semibold">Style:</span> {p.style_notes}
                </p>
              )}
            </article>
          )
        )}
      </section>

      {/* Orders */}
      <section className="space-y-3">
        <h2 className="text-base font-bold text-stone-900">
          Orders {showBn && <span className="bn ml-1">অর্ডার</span>}
        </h2>
        {orders.length === 0 ? (
          <div className="card px-4 py-8 text-center text-sm text-stone-500">No orders for this customer yet.</div>
        ) : (
          <div className="space-y-2">
            {orders.map((o) => (
              <Link
                key={o.id}
                to={`/orders/${o.id}`}
                className="card flex items-center justify-between gap-3 px-4 py-3 transition hover:border-emerald-300 hover:bg-emerald-50/40"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="text-sm font-bold text-stone-900">{o.order_code}</span>
                    <span className="truncate text-sm text-stone-700">{o.garment_type}</span>
                  </div>
                  <p className="mt-0.5 text-xs text-stone-500">
                    Created {fmtDateTime(o.created_at)} · Delivery {fmtDate(o.delivery_date)}
                  </p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <span className={`badge ${statusBadgeClass(o.status)}`}>{o.status}</span>
                  <span className={`text-xs font-semibold ${o.due_amount > 0 ? 'text-rose-600' : 'text-emerald-700'}`}>
                    {o.due_amount > 0 ? `Due ${taka(o.due_amount)}` : 'Paid'}
                  </span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
