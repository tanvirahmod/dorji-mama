import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { useBn } from '../lib/prefs';
import { useGarments } from '../lib/garments-context';
import { CUSTOM_GARMENT_FIELDS, parseGarmentFields } from '../lib/garments';
import { taka } from '../lib/format';
import type { GarmentItem } from '../lib/types';

function ToggleRow({
  title,
  hint,
  description,
  checked,
  onChange,
}: {
  title: string;
  hint?: string;
  description: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-3 rounded-xl border border-stone-200 bg-white px-3.5 py-3 transition hover:border-emerald-300">
      <span className="min-w-0">
        <span className="block text-sm font-bold text-stone-900">
          {title}
          {hint && <span className="ml-1.5 text-xs font-normal text-stone-400">{hint}</span>}
        </span>
        <span className="mt-0.5 block text-xs text-stone-500">{description}</span>
      </span>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-1 h-5 w-5 shrink-0 accent-emerald-700"
      />
    </label>
  );
}

function GarmentManager() {
  const { showBn, showWomen } = useBn();
  const { reload } = useGarments();
  const [items, setItems] = useState<GarmentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Add form
  const [newCategory, setNewCategory] = useState<'Men' | 'Women'>('Men');
  const [newName, setNewName] = useState('');
  const [newBn, setNewBn] = useState('');
  const [newPrice, setNewPrice] = useState('');

  // Edit state
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editName, setEditName] = useState('');
  const [editBn, setEditBn] = useState('');
  const [editPrice, setEditPrice] = useState('');
  const [editCategory, setEditCategory] = useState<'Men' | 'Women'>('Men');

  // Measurement fields edit state
  const [fieldsItemId, setFieldsItemId] = useState<number | null>(null);
  const [fieldsDraft, setFieldsDraft] = useState<Array<{ key: string; en: string; bn: string }>>([]);
  const [fieldsBusy, setFieldsBusy] = useState(false);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const rows = await api.get<GarmentItem[]>('/api/garments');
      setItems(rows);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load garment items.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const refreshAll = async () => {
    await load();
    await reload();
  };

  const handleAdd = async () => {
    if (!newName.trim()) {
      setError('Write the garment name.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.post('/api/garments', {
        category: newCategory,
        name: newName.trim(),
        bn: newBn.trim() || null,
        default_price: newPrice.trim() === '' ? null : Number(newPrice),
        fields: CUSTOM_GARMENT_FIELDS.map((f) => ({ key: f.key, en: f.en, bn: f.bn })),
      });
      setNewName('');
      setNewBn('');
      setNewPrice('');
      await refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add the garment.');
    } finally {
      setBusy(false);
    }
  };

  const startEdit = (item: GarmentItem) => {
    setEditingId(item.id);
    setEditName(item.name);
    setEditBn(item.bn ?? '');
    setEditPrice(item.default_price != null ? String(item.default_price) : '');
    setEditCategory(item.category);
  };

  const cancelEdit = () => {
    setEditingId(null);
  };

  const startFields = (item: GarmentItem) => {
    setFieldsItemId(item.id);
    setFieldsDraft(parseGarmentFields(item).map((f) => ({ key: f.key, en: f.en, bn: f.bn })));
  };

  const cancelFields = () => {
    setFieldsItemId(null);
    setFieldsDraft([]);
  };

  const addField = () => {
    setFieldsDraft((prev) => [...prev, { key: `field_${prev.length + 1}`, en: '', bn: '' }]);
  };

  const removeField = (index: number) => {
    setFieldsDraft((prev) => prev.filter((_, i) => i !== index));
  };

  const saveFields = async (id: number) => {
    setFieldsBusy(true);
    setError(null);
    try {
      await api.put(`/api/garments/${id}`, { fields: fieldsDraft });
      setFieldsItemId(null);
      setFieldsDraft([]);
      await refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save measurement fields.');
    } finally {
      setFieldsBusy(false);
    }
  };

  const saveEdit = async (id: number) => {
    if (!editName.trim()) {
      setError('Write the garment name.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.put(`/api/garments/${id}`, {
        category: editCategory,
        name: editName.trim(),
        bn: editBn.trim() || null,
        default_price: editPrice.trim() === '' ? null : Number(editPrice),
      });
      setEditingId(null);
      await refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not rename the garment.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (item: GarmentItem) => {
    if (!window.confirm(`Delete "${item.name}" from the garment list?`)) return;
    setBusy(true);
    setError(null);
    try {
      await api.del(`/api/garments/${item.id}`);
      await refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete the garment.');
    } finally {
      setBusy(false);
    }
  };

  const categories: Array<'Men' | 'Women'> = showWomen ? ['Men', 'Women'] : ['Men'];

  return (
    <section className="card space-y-4 p-4 sm:p-5">
      <div>
        <h2 className="text-base font-bold text-stone-900">
          Garment Items {showBn && <span className="bn ml-1">পোশাকের তালিকা</span>}
        </h2>
        <p className="mt-1 text-xs text-stone-500">
          Add, rename or remove the garments shown on the New Order page. Changes apply right away.
        </p>
      </div>

      {/* Add new */}
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
        <select
          className="input"
          value={newCategory}
          onChange={(e) => setNewCategory(e.target.value as 'Men' | 'Women')}
        >
          {categories.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <input
          className="input sm:col-span-1"
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder="Garment name (e.g. Sherwani)"
        />
        <input
          className="input"
          value={newBn}
          onChange={(e) => setNewBn(e.target.value)}
          placeholder="Bengali name (optional)"
        />
        <input
          className="input"
          value={newPrice}
          onChange={(e) => setNewPrice(e.target.value.replace(/[^0-9.]/g, ''))}
          inputMode="decimal"
          placeholder="Default price ৳"
        />
        <button type="button" onClick={handleAdd} disabled={busy} className="btn-primary">
          {busy ? 'Adding…' : 'Add Item'}
        </button>
      </div>

      {error && (
        <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-700">
          {error}
        </p>
      )}

      {loading ? (
        <p className="text-sm text-stone-500">Loading garment items…</p>
      ) : (
        <div className="space-y-4">
          {categories.map((cat) => {
            const rows = items.filter((g) => g.category === cat);
            return (
              <div key={cat}>
                <p className="mb-2 text-xs font-bold uppercase tracking-wide text-stone-500">
                  {cat} {showBn && <span className="bn ml-1">{cat === 'Men' ? 'পুরুষ' : 'মহিলা'}</span>}
                </p>
                <ul className="space-y-2">
                  {rows.map((item) => (
                    <li
                      key={item.id}
                      className="flex flex-wrap items-center gap-2 rounded-xl border border-stone-200 bg-white px-3 py-2"
                    >
                      {editingId === item.id ? (
                        <>
                          <select
                            className="input w-full min-w-0 sm:w-24"
                            value={editCategory}
                            onChange={(e) => setEditCategory(e.target.value as 'Men' | 'Women')}
                          >
                            {categories.map((c) => (
                              <option key={c} value={c}>
                                {c}
                              </option>
                            ))}
                          </select>
                          <input
                            className="input flex-1 min-w-0"
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            placeholder="Garment name"
                          />
                          <input
                            className="input flex-1 min-w-0"
                            value={editBn}
                            onChange={(e) => setEditBn(e.target.value)}
                            placeholder="Bengali name"
                          />
                          <input
                            className="input w-28 min-w-0"
                            value={editPrice}
                            onChange={(e) => setEditPrice(e.target.value.replace(/[^0-9.]/g, ''))}
                            inputMode="decimal"
                            placeholder="Price ৳"
                          />
                          <button
                            type="button"
                            onClick={() => saveEdit(item.id)}
                            disabled={busy}
                            className="btn-primary btn-sm"
                          >
                            Save
                          </button>
                          <button type="button" onClick={cancelEdit} className="btn-secondary btn-sm">
                            Cancel
                          </button>
                        </>
                      ) : (
                        <div className="w-full space-y-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="flex-1 text-sm font-semibold text-stone-900">
                              {item.name}
                              {showBn && item.bn && (
                                <span className="ml-1.5 text-xs font-normal text-stone-500">{item.bn}</span>
                              )}
                              <span className="ml-2 text-xs font-medium text-stone-500">
                                {item.default_price != null ? taka(item.default_price) : 'No default price'}
                              </span>
                            </span>
                            <button
                              type="button"
                              onClick={() => startEdit(item)}
                              className="btn-secondary btn-sm"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => (fieldsItemId === item.id ? cancelFields() : startFields(item))}
                              className="btn-secondary btn-sm"
                            >
                              {fieldsItemId === item.id ? 'Close Fields' : 'Fields'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(item)}
                              className="rounded-lg p-1.5 text-stone-400 hover:bg-red-50 hover:text-red-600"
                              title="Delete this garment"
                              aria-label="Delete this garment"
                            >
                              <svg
                                xmlns="http://www.w3.org/2000/svg"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                className="h-4 w-4"
                              >
                                <polyline points="3 6 5 6 21 6" />
                                <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                                <path d="M10 11v6M14 11v6" />
                                <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
                              </svg>
                            </button>
                          </div>
                          {fieldsItemId === item.id && (
                            <div className="space-y-2 rounded-xl bg-stone-50 p-3">
                              <p className="text-xs font-semibold text-stone-600">Measurement fields</p>
                              <ul className="space-y-2">
                                {fieldsDraft.map((f, idx) => (
                                  <li key={idx} className="space-y-2 rounded-xl border border-stone-200 bg-white p-3">
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="text-xs font-semibold text-stone-600">
                                        Measurement field {idx + 1}
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => removeField(idx)}
                                        className="rounded-lg px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50"
                                        aria-label="Remove field"
                                      >
                                        Remove
                                      </button>
                                    </div>
                                    <div className="flex flex-col gap-2 sm:flex-row">
                                      <input
                                        className="input w-full min-w-0 sm:flex-1"
                                        value={f.en}
                                        onChange={(e) =>
                                          setFieldsDraft((prev) =>
                                            prev.map((x, i) => (i === idx ? { ...x, en: e.target.value } : x))
                                          )
                                        }
                                        placeholder="Field name (e.g. Length)"
                                      />
                                      <input
                                        className="input w-full min-w-0 sm:flex-1"
                                        value={f.bn}
                                        onChange={(e) =>
                                          setFieldsDraft((prev) =>
                                            prev.map((x, i) => (i === idx ? { ...x, bn: e.target.value } : x))
                                          )
                                        }
                                        placeholder="Bengali name"
                                      />
                                    </div>
                                  </li>
                                ))}
                              </ul>
                              <div className="flex flex-wrap gap-2">
                                <button type="button" onClick={addField} className="btn-secondary btn-sm">
                                  + Add Field
                                </button>
                                <button
                                  type="button"
                                  onClick={() => saveFields(item.id)}
                                  disabled={fieldsBusy}
                                  className="btn-primary btn-sm"
                                >
                                  {fieldsBusy ? 'Saving…' : 'Save Fields'}
                                </button>
                                <button type="button" onClick={cancelFields} className="btn-secondary btn-sm">
                                  Cancel
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </li>
                  ))}
                  {rows.length === 0 && (
                    <li className="text-sm text-stone-400">No items in this category.</li>
                  )}
                </ul>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

export default function Settings() {
  const { showBn, showWomen, setShowWomen, showWeight, setShowWeight, settingsSaving, settingsError } = useBn();

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-stone-900 sm:text-2xl">
          Settings {showBn && <span className="bn ml-1">সেটিংস</span>}
        </h1>
        <p className="text-xs text-stone-500 sm:text-sm">
          Choose what appears in the shop forms. Changes are saved to the shop database.
          {settingsSaving && <span className="ml-1 font-medium text-stone-600">Saving…</span>}
        </p>
      </div>

      <section className="card space-y-3 p-4 sm:p-5">
        <h2 className="text-base font-bold text-stone-900">
          Shop Options {showBn && <span className="bn ml-1">দোকানের অপশন</span>}
        </h2>

        <ToggleRow
          title="Women's garments"
          hint="মহিলা"
          description="Show the Women tab in the garment picker. Turn off if the shop does not stitch women's clothes."
          checked={showWomen}
          onChange={setShowWomen}
        />

        <ToggleRow
          title="Weight check"
          hint="ওজন"
          description="Show weight fields on New Order and customer forms. When off, you can pick any saved measurement profile for the customer, with no weight check."
          checked={showWeight}
          onChange={setShowWeight}
        />

        {settingsError && (
          <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-700">
            {settingsError}
          </p>
        )}
      </section>

      <GarmentManager />
    </div>
  );
}