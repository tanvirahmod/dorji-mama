import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ApiError, api } from '../lib/api';
import { datePlusDays, fmtDate, kg, taka } from '../lib/format';
import {
  FABRIC_SOURCES,
  GARMENT_PRESETS,
  PAYMENT_METHODS,
  convertMeasurements,
  isCustomPreset,
  makeCustomPreset,
  type GarmentPreset,
} from '../lib/garments';
import { useBn } from '../lib/prefs';
import { useGarments } from '../lib/garments-context';
import { findGarmentByName } from '../lib/garments';
import {
  Field,
  GarmentPicker,
  MeasurementGrid,
  StyleNotesInput,
  UnitToggle,
} from '../components/MeasurementParts';
import DateField from '../components/DateField';
import { filterPhoneInput, isValidPhone, normalizePhone } from '../lib/phone';
import type {
  Customer,
  CustomerDetail,
  FabricSource,
  PaymentMethod,
  Profile,
  Unit,
} from '../lib/types';

export default function NewOrder() {
  const { showBn, showWeight } = useBn();
  const { garments } = useGarments();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const preselectId = searchParams.get('customer');

  // Customer selection
  const [customer, setCustomer] = useState<CustomerDetail | null>(null);
  const [loadingCustomer, setLoadingCustomer] = useState(false);
  const [custError, setCustError] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [gender, setGender] = useState('Male');
  const [results, setResults] = useState<Customer[]>([]);
  const [searching, setSearching] = useState(false);

  // Weight check
  const [currentWeight, setCurrentWeight] = useState('');

  // Garment + measurements
  const [preset, setPreset] = useState<GarmentPreset>(GARMENT_PRESETS[0]);
  const initializedPreset = useRef(false);
  useEffect(() => {
    if (!initializedPreset.current && garments.length > 0) {
      setPreset(garments[0]);
      initializedPreset.current = true;
    }
  }, [garments]);
  const [otherName, setOtherName] = useState('');
  const [unit, setUnit] = useState<Unit>('in');
  const [values, setValues] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState('');
  const [reuseInfo, setReuseInfo] = useState<string | null>(null);

  // Order details
  const [fabric, setFabric] = useState<FabricSource>('Customer Supplied');
  const [deliveryDate, setDeliveryDate] = useState(datePlusDays(7));
  const [total, setTotal] = useState('');
  const autoPricedGarment = useRef<string | null>(null);
  const [discount, setDiscount] = useState('');
  const [advance, setAdvance] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('Cash');
  const [saveProfile, setSaveProfile] = useState(true);

  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Fill Total Amount with the garment's default price when the garment changes.
  useEffect(() => {
    if (autoPricedGarment.current === preset.id) return;
    autoPricedGarment.current = preset.id;
    setTotal(preset.defaultPrice != null ? String(preset.defaultPrice) : '');
  }, [preset.id, preset.defaultPrice]);

  const loadCustomer = useCallback(async (id: number) => {
    setLoadingCustomer(true);
    setCustError(null);
    try {
      const d = await api.get<CustomerDetail>(`/api/customers/${id}`);
      setCustomer(d);
      setCurrentWeight('');
      setReuseInfo(null);
      setName(d.customer.name);
      setPhone(d.customer.phone);
      setGender(d.customer.gender);
      setResults([]);
      setCustError(null);
    } catch (err) {
      setCustError(err instanceof Error ? err.message : 'Could not load the customer.');
    } finally {
      setLoadingCustomer(false);
    }
  }, []);

  useEffect(() => {
    if (preselectId) loadCustomer(Number(preselectId));
  }, [preselectId, loadCustomer]);

  useEffect(() => {
    if (customer) return;
    const p = normalizePhone(phone);
    const q = p.length >= 3 ? p : name.trim();
    if (!q) {
      setResults([]);
      setSearching(false);
      return;
    }
    let cancelled = false;
    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const rows = await api.get<Customer[]>(`/api/customers?q=${encodeURIComponent(q)}`);
        if (!cancelled) {
          rows.sort((a, b) => Number(b.phone === p) - Number(a.phone === p));
          setResults(rows);
        }
      } catch {
        if (!cancelled) setResults([]);
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [name, phone, customer]);

  function editName(value: string) {
    setName(value);
    if (customer) setCustomer(null);
  }

  function editPhone(value: string) {
    setPhone(filterPhoneInput(value));
    if (customer) setCustomer(null);
  }

  // ---------- weight comparison ----------
  const lastWeight = customer?.customer.weight_kg ?? null;
  const parsedWeight = currentWeight.trim() === '' ? null : Number(currentWeight);
  const curW = parsedWeight !== null && Number.isFinite(parsedWeight) && parsedWeight > 0 ? parsedWeight : null;

  const weightState: 'none' | 'empty' | 'unchanged' | 'changed' =
    lastWeight === null
      ? 'none'
      : curW === null
        ? 'empty'
        : Math.abs(curW - lastWeight) <= 1.5
          ? 'unchanged'
          : 'changed';

  const profiles: Profile[] = customer?.profiles ?? [];
  const canReuse = profiles.length > 0 && (!showWeight || weightState === 'unchanged' || weightState === 'none');

  function changeUnit(next: Unit) {
    if (next === unit) return;
    setValues((prev) => convertMeasurements(prev, unit, next));
    setUnit(next);
  }

  function reuseProfile(p: Profile) {
    if (!canReuse) return;
    const target = findGarmentByName(garments, p.garment_type);
    const keys = target ? target.fields.map((f) => f.key) : Object.keys(p.measurements);
    const next: Record<string, string> = {};
    for (const key of keys) {
      const v = p.measurements[key];
      if (v !== undefined && v !== null && v !== '') next[key] = String(v);
    }
    if (target) setPreset(target);
    setUnit(p.unit);
    setValues(next);
    if (p.style_notes) setNotes(p.style_notes);
    setReuseInfo(
      `${p.garment_type} · measured at ${kg(p.weight_at_measure_kg)} · ${fmtDate(p.updated_at)}`
    );
  }

  // ---------- amounts ----------
  const totalN = Number(total) || 0;
  const discountN = Number(discount) || 0;
  const advanceN = Number(advance) || 0;
  const payable = Math.max(0, totalN - discountN);
  const due = Math.max(0, payable - advanceN);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitError(null);

    const picked: Record<string, string> = {};
    for (const f of preset.fields) {
      const v = (values[f.key] ?? '').trim();
      if (v !== '') picked[f.key] = v;
    }
    if (Object.keys(picked).length === 0) {
      if (!window.confirm('No measurements are entered for this order. Create it anyway?')) return;
    }
    if (isCustomPreset(preset) && otherName.trim() === '') {
      setSubmitError('Write the garment name (what the customer wants to make).');
      return;
    }
    if (discountN > totalN) {
      setSubmitError('Discount cannot be more than the total amount.');
      return;
    }
    if (advanceN > payable) {
      setSubmitError('Advance cannot be more than the payable amount.');
      return;
    }

    let customerId = customer?.customer.id ?? null;
    if (customerId === null) {
      if (!name.trim()) {
        setCustError('Enter the customer name.');
        return;
      }
      if (!isValidPhone(phone)) {
        setCustError('Enter a valid phone number for any country, with or without the country code.');
        return;
      }
      const cleanPhone = normalizePhone(phone);
      setCustError(null);
      setSaving(true);
      try {
        const created = await api.post<Customer>('/api/customers', {
          name: name.trim(),
          phone: cleanPhone,
          gender,
          weight_kg: showWeight ? curW : null,
        });
        customerId = created.id;
      } catch (err) {
        setSaving(false);
        if (err instanceof ApiError && err.status === 409) {
          try {
            const rows = await api.get<Customer[]>(`/api/customers?q=${encodeURIComponent(cleanPhone)}`);
            const existing = rows.find((r) => r.phone === cleanPhone);
            if (existing) {
              await loadCustomer(existing.id);
              setCustError(
                `${existing.name} already has this phone number. Loaded the saved customer. Check the order, then press Create Order again.`
              );
              return;
            }
          } catch {
            // fall through to the error below
          }
        }
        setSubmitError(err instanceof Error ? err.message : 'Could not save the new customer.');
        return;
      }
    }

    setSaving(true);
    try {
      const order = await api.post<{ id: number }>('/api/orders', {
        customer_id: customerId,
        garment_type: preset.name,
        fabric_source: fabric,
        measurement_unit: unit,
        measurements: picked,
        style_notes: notes,
        delivery_date: deliveryDate || null,
        total_amount: totalN,
        discount: discountN,
        advance_paid: advanceN,
        payment_method: method,
        weight_kg: curW,
        save_profile: saveProfile,
      });
      navigate(`/orders/${order.id}`);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Could not create the order.');
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-stone-900 sm:text-2xl">
          New Order {showBn && <span className="bn ml-1.5">নতুন অর্ডার</span>}
        </h1>
        <p className="text-xs text-stone-500 sm:text-sm">Pick a customer, check their weight, then take or reuse measurements.</p>
      </div>

      {/* Step 1: customer */}
      <section className="card p-4 sm:p-5">
        <h2 className="text-base font-bold text-stone-900">
          1. Customer {showBn && <span className="bn ml-1">কাস্টমার</span>}
        </h2>

        {customer && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/60 p-3">
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-base font-bold text-emerald-800">
                {customer.customer.name.trim().charAt(0).toUpperCase() || '?'}
              </span>
              <div className="min-w-0">
                <p className="truncate text-base font-bold text-stone-900">{customer.customer.name}</p>
                <p className="text-xs text-stone-500">
                  {customer.customer.phone} · {customer.customer.gender}
                </p>
              </div>
            </div>
            <div className="flex gap-2">
              <Link to={`/customers/${customer.customer.id}`} className="btn-secondary btn-sm">
                View Profile
              </Link>
              <button
                type="button"
                onClick={() => {
                  setCustomer(null);
                  setReuseInfo(null);
                }}
                className="btn-secondary btn-sm"
              >
                New / Change
              </button>
            </div>
          </div>
        )}

        <div className={`mt-3 grid gap-3 ${customer ? 'sm:grid-cols-2' : 'sm:grid-cols-3'}`}>
          <Field label="Customer Name" hint="কাস্টমারের নাম">
            <input
              className="input py-3"
              value={name}
              onChange={(e) => editName(e.target.value)}
              placeholder="e.g. Rahim Uddin"
              autoFocus={!preselectId}
            />
          </Field>
          <Field label="Phone Number" hint="মোবাইল নম্বর">
            <input
              className="input py-3"
              type="tel"
              inputMode="tel"
              value={phone}
              onChange={(e) => editPhone(e.target.value)}
              placeholder="01712345678 or +8801712345678"
            />
          </Field>
          {!customer && (
            <Field label="Gender" hint="লিঙ্গ">
              <select className="input py-3" value={gender} onChange={(e) => setGender(e.target.value)}>
                <option value="Male">Male</option>
                <option value="Female">Female</option>
                <option value="Other">Other</option>
              </select>
            </Field>
          )}
        </div>

        {custError && (
          <p className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-700">
            {custError}
          </p>
        )}

        {loadingCustomer && (
          <p className="mt-4 flex items-center gap-2 text-sm text-stone-500">
            <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-emerald-700 border-t-transparent" />
            Loading customer…
          </p>
        )}

        {!customer && (
          <>
            {searching && <p className="mt-3 text-sm text-stone-500">Searching…</p>}

            {results.length > 0 && (
              <div className="mt-3 space-y-1.5">
                <p className="label">Saved Customers Found</p>
                {results.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => loadCustomer(c.id)}
                    className="flex w-full items-center justify-between gap-3 rounded-xl border border-stone-200 bg-white px-3.5 py-3 text-left transition hover:border-emerald-400 hover:bg-emerald-50/50"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-bold text-stone-900">{c.name}</span>
                      <span className="block text-xs text-stone-500">
                        {c.phone} · {c.gender}
                      </span>
                    </span>
                    <span className="shrink-0 text-right text-xs text-stone-500">
                      <span className="block text-sm font-bold text-stone-800">{kg(c.weight_kg)}</span>
                      {c.last_measured_at ? fmtDate(c.last_measured_at) : 'Not measured'}
                    </span>
                  </button>
                ))}
              </div>
            )}

            {!searching && (name.trim() !== '' || phone.trim() !== '') && results.length === 0 && (
              <p className="mt-3 text-sm text-stone-500">
                No saved customer matches. This name and phone will be saved as a new customer with the order.
              </p>
            )}

            {name.trim() === '' && phone.trim() === '' && (
              <p className="mt-3 text-sm text-stone-500">
                Type a name or phone number to search saved customers. If no saved customer matches, a new one is saved
                with the order.
              </p>
            )}
          </>
        )}
      </section>

      <form onSubmit={handleSubmit} className="space-y-5">
            {/* Weight check & reuse */}
            <section className="card p-4 sm:p-5">
              <h2 className="text-base font-bold text-stone-900">
                {showWeight ? (
                  <>
                    2. Weight Check & Reuse {showBn && <span className="bn ml-1">ওজন যাচাই</span>}
                  </>
                ) : (
                  <>
                    2. Previous Measurements {showBn && <span className="bn ml-1">আগের মাপ</span>}
                  </>
                )}
              </h2>
              {showWeight ? (
                <p className="mt-1 text-sm text-stone-600">
                  {lastWeight !== null ? (
                    <>
                      Last saved weight: <span className="font-bold text-stone-900">{kg(lastWeight)}</span>
                      {' · '}Last measured: <span className="font-semibold">{fmtDate(customer?.customer.last_measured_at)}</span>
                    </>
                  ) : (
                    'No saved weight for this customer yet.'
                  )}
                </p>
              ) : (
                <p className="mt-1 text-sm text-stone-600">
                  {profiles.length > 0
                    ? 'Pick a saved measurement profile below to fill the form, or take fresh measurements.'
                    : 'No saved measurements for this customer yet. Take fresh measurements below.'}
                </p>
              )}

              {showWeight && (
                <div className="mt-3 grid gap-3 sm:grid-cols-2 sm:items-end">
                  <Field label="Today's Weight (kg)" hint="আজকের ওজন">
                    <input
                      className="input"
                      value={currentWeight}
                      onChange={(e) => setCurrentWeight(e.target.value.replace(/[^0-9.]/g, ''))}
                      inputMode="decimal"
                      placeholder={lastWeight !== null ? `Last: ${lastWeight} kg` : 'e.g. 72'}
                    />
                  </Field>
                </div>
              )}

              {showWeight && weightState === 'unchanged' && (
                <p className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-900">
                  ✓ Weight unchanged ({kg(lastWeight)} → {kg(curW)}). You can reuse a saved measurement profile below.
                </p>
              )}
              {showWeight && weightState === 'changed' && (
                <p className="mt-3 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-medium text-amber-900">
                  ⚠ Weight changed by {Math.abs((curW ?? 0) - (lastWeight ?? 0)).toFixed(1)} kg ({kg(lastWeight)} →{' '}
                  {kg(curW)}). This is more than ±1.5 kg — please measure the customer again.
                </p>
              )}
              {showWeight && weightState === 'empty' && (
                <p className="mt-3 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm text-stone-600">
                  Enter today's weight to check if past measurements can be reused.
                </p>
              )}
              {showWeight && weightState === 'none' && (
                <p className="mt-3 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm text-stone-600">
                  No previous weight to compare.
                  {profiles.length > 0
                    ? ' You can still reuse a saved profile below, but please check the fit.'
                    : ' Take fresh measurements for this order.'}
                </p>
              )}

              {profiles.length > 0 && (
                <div className="mt-4">
                  <p className="label">Saved Measurement Profiles</p>
                  <div className="space-y-1.5">
                    {profiles.map((p) => {
                      const target = findGarmentByName(garments, p.garment_type);
                      const tooDifferent = target ? target.id !== preset.id : p.garment_type !== preset.name;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          disabled={!canReuse}
                          onClick={() => reuseProfile(p)}
                          className={`flex w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition ${
                            canReuse
                              ? 'border-stone-200 bg-white hover:border-emerald-400 hover:bg-emerald-50/50'
                              : 'cursor-not-allowed border-stone-200 bg-stone-50 opacity-60'
                          }`}
                        >
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-semibold text-stone-900">
                              {p.garment_type}
                              {tooDifferent && canReuse && (
                                <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                                  different garment
                                </span>
                              )}
                            </span>
                            <span className="block text-xs text-stone-500">
                              {showWeight && p.weight_at_measure_kg != null ? `${kg(p.weight_at_measure_kg)} · ` : ''}
                              Updated {fmtDate(p.updated_at)}
                            </span>
                          </span>
                          <span
                            className={`shrink-0 text-xs font-bold ${
                              canReuse ? 'text-emerald-700' : 'text-stone-400'
                            }`}
                          >
                            {canReuse ? 'Reuse →' : 'Re-measure'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  {reuseInfo && (
                    <p className="mt-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
                      Measurements loaded from <span className="font-semibold">{reuseInfo}</span>. Please check the values
                      before saving.
                    </p>
                  )}
                </div>
              )}
            </section>

            {/* Garment & measurements */}
            <section className="card space-y-4 p-4 sm:p-5">
              <h2 className="text-base font-bold text-stone-900">
                3. Garment & Measurements {showBn && <span className="bn ml-1">পোশাক ও মাপ</span>}
              </h2>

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
                    autoFocus
                  />
                </Field>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-dashed border-stone-200 pt-4">
                <div>
                  <span className="label">Unit</span>
                  <UnitToggle unit={unit} onChange={changeUnit} />
                </div>
                <p className="text-sm text-stone-600">
                  Selected: <span className="font-bold text-stone-900">{preset.name}</span>
                  {showBn && <span className="bn ml-1.5">{preset.bn}</span>}
                </p>
              </div>

              <MeasurementGrid
                fields={preset.fields}
                values={values}
                unit={unit}
                showBn={showBn}
                onChange={(key, value) => setValues((prev) => ({ ...prev, [key]: value }))}
              />

              <div>
                <span className="label">Style Notes (স্টাইল নোট)</span>
                <StyleNotesInput value={notes} onChange={setNotes} showBn={showBn} />
              </div>

              <label className="flex items-start gap-2.5 rounded-xl bg-stone-50 px-3 py-2.5 text-sm text-stone-700">
                <input
                  type="checkbox"
                  checked={saveProfile}
                  onChange={(e) => setSaveProfile(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-emerald-700"
                />
                <span>
                  Save these measurements as a measurement profile for{' '}
                  {customer ? customer.customer.name : 'this customer'}
                  <span className="block text-xs text-stone-500">
                    Future orders can reuse it when the weight is unchanged. Past orders always keep their own copy.
                  </span>
                </span>
              </label>
            </section>

            {/* Order details & payment */}
            <section className="card space-y-4 p-4 sm:p-5">
              <h2 className="text-base font-bold text-stone-900">
                4. Order Details & Payment {showBn && <span className="bn ml-1">অর্ডার ও পেমেন্ট</span>}
              </h2>

              <div>
                <span className="label">Fabric Source</span>
                <div className="grid grid-cols-2 gap-2">
                  {FABRIC_SOURCES.map((src) => (
                    <button
                      key={src}
                      type="button"
                      onClick={() => setFabric(src)}
                      className={`rounded-xl border px-3 py-2.5 text-sm font-semibold transition ${
                        fabric === src
                          ? 'border-emerald-600 bg-emerald-50 text-emerald-900 ring-2 ring-emerald-100'
                          : 'border-stone-200 bg-white text-stone-600 hover:bg-stone-50'
                      }`}
                    >
                      {src}
                      <span className="block text-xs font-medium text-stone-500">
                        {src === 'Customer Supplied' ? 'কাস্টমারের কাপড়' : 'দোকানের কাপড়'}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <Field label="Delivery Date" hint="ডেলিভারি">
                  <DateField value={deliveryDate} onChange={setDeliveryDate} />
                </Field>
                <Field label="Total Amount (৳)" hint="মোট">
                  <input
                    className="input"
                    value={total}
                    onChange={(e) => setTotal(e.target.value.replace(/[^0-9.]/g, ''))}
                    inputMode="decimal"
                    placeholder="e.g. 1800"
                  />
                </Field>
                <Field label="Discount (৳)" hint="ছাড়">
                  <input
                    className="input"
                    value={discount}
                    onChange={(e) => setDiscount(e.target.value.replace(/[^0-9.]/g, ''))}
                    inputMode="decimal"
                    placeholder="0"
                  />
                </Field>
                <Field label="Advance Paid (৳)" hint="অগ্রিম">
                  <input
                    className="input"
                    value={advance}
                    onChange={(e) => setAdvance(e.target.value.replace(/[^0-9.]/g, ''))}
                    inputMode="decimal"
                    placeholder="0"
                  />
                </Field>
              </div>

              {advanceN > 0 && (
                <div className="sm:max-w-xs">
                  <Field label="Advance Payment Method">
                    <select className="input" value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}>
                      {PAYMENT_METHODS.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </Field>
                </div>
              )}

              <div className="grid grid-cols-3 gap-2 rounded-xl bg-stone-50 p-3 text-center">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-stone-500">Payable</p>
                  <p className="text-base font-extrabold text-stone-900">{taka(payable)}</p>
                </div>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-stone-500">Advance</p>
                  <p className="text-base font-extrabold text-emerald-700">{taka(advanceN)}</p>
                </div>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-stone-500">Due</p>
                  <p className={`text-base font-extrabold ${due > 0 ? 'text-rose-600' : 'text-emerald-700'}`}>
                    {taka(due)}
                  </p>
                </div>
              </div>

              {submitError && (
                <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-700">
                  {submitError}
                </p>
              )}

              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <Link to="/" className="btn-secondary justify-center">
                  Cancel
                </Link>
                <button type="submit" disabled={saving} className="btn-primary justify-center px-6 py-3 text-base">
                  {saving ? 'Creating order…' : `Create Order & Print Slip`}
                </button>
              </div>
            </section>
      </form>
    </div>
  );
}
