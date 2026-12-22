import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type TextareaHTMLAttributes,
} from 'react';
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

/** A one-line field that grows to show all typed text, so long names are never cut off. */
function GrowingInput({
  value,
  onChange,
  className = '',
  ...rest
}: Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'onChange' | 'rows'> & {
  onChange: (value: string) => void;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);

  return (
    <textarea
      ref={ref}
      rows={1}
      value={value}
      onChange={(e) => onChange(e.target.value.replace(/[\r\n]+/g, ' '))}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.preventDefault();
      }}
      className={`input min-h-[48px] resize-none overflow-hidden py-3 leading-snug ${className}`}
      {...rest}
    />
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
    <section className="card space-y-4 p-3 sm:p-5">
      <div>
        <h2 className="text-base font-bold text-stone-900">
          Garment Items {showBn && <span className="bn ml-1">পোশাকের তালিকা</span>}
        </h2>
        <p className="mt-1 text-xs text-stone-500">
          Add, rename or remove the garments shown on the New Order page. Changes apply right away.
        </p>
      </div>

      {/* Add new */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5 lg:items-end">
        <label className="block">
          <span className="label">Category</span>
          <select
            className="input min-w-0 py-3"
            aria-label="Garment category"
            value={newCategory}
            onChange={(e) => setNewCategory(e.target.value as 'Men' | 'Women')}
          >
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="label">Garment name</span>
          <GrowingInput
            aria-label="Garment name"
            autoComplete="off"
            value={newName}
            onChange={setNewName}
            placeholder="e.g. Sherwani"
          />
        </label>
        <label className="block">
          <span className="label">Bengali name</span>
          <GrowingInput
            aria-label="Bengali name"
            autoComplete="off"
            value={newBn}
            onChange={setNewBn}
            placeholder="e.g. শেরওয়ানি (optional)"
          />
        </label>
        <label className="block">
          <span className="label">Default price (৳)</span>
          <input
            className="input min-w-0 py-3"
            aria-label="Default price in taka"
            value={newPrice}
            onChange={(e) => setNewPrice(e.target.value.replace(/[^0-9.]/g, ''))}
            inputMode="decimal"
            placeholder="0"
          />
        </label>
        <button type="button" onClick={handleAdd} disabled={busy} className="btn-primary min-h-[48px] justify-center">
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
                      className={
                        editingId === item.id
                          ? 'rounded-xl border-2 border-emerald-500 bg-emerald-50/40 p-2 sm:p-3'
                          : 'rounded-xl border border-stone-200 bg-white px-2.5 py-2.5 sm:px-3 sm:py-2'
                      }
                    >
                      {editingId === item.id ? (
                        <div className="grid gap-3 sm:flex sm:flex-wrap sm:items-end">
                          <label className="block sm:w-28">
                            <span className="label">Category</span>
                            <select
                              className="input min-w-0 py-3 text-[17px]"
                              aria-label="Garment category"
                              value={editCategory}
                              onChange={(e) => setEditCategory(e.target.value as 'Men' | 'Women')}
                            >
                              {categories.map((c) => (
                                <option key={c} value={c}>
                                  {c}
                                </option>
                              ))}
                            </select>
                          </label>
                          <label className="block min-w-0 sm:flex-1">
                            <span className="label">Garment name</span>
                            <GrowingInput
                              className="text-[17px]"
                              aria-label="Garment name"
                              autoComplete="off"
                              value={editName}
                              onChange={setEditName}
                              placeholder="e.g. Sherwani"
                            />
                          </label>
                          <label className="block min-w-0 sm:flex-1">
                            <span className="label">Bengali name</span>
                            <GrowingInput
                              className="text-[17px]"
                              aria-label="Bengali name"
                              autoComplete="off"
                              value={editBn}
                              onChange={setEditBn}
                              placeholder="e.g. শেরওয়ানি (optional)"
                            />
                          </label>
                          <label className="block min-w-0 sm:w-32">
                            <span className="label">Default price (৳)</span>
                            <input
                              className="input min-w-0 py-3 text-[17px]"
                              aria-label="Default price in taka"
                              value={editPrice}
                              onChange={(e) => setEditPrice(e.target.value.replace(/[^0-9.]/g, ''))}
                              inputMode="decimal"
                              placeholder="0"
                            />
                          </label>
                          <div className="grid grid-cols-2 gap-2 sm:ml-auto sm:flex">
                            <button
                              type="button"
                              onClick={() => saveEdit(item.id)}
                              disabled={busy}
                              className="btn-primary min-h-[48px] justify-center sm:min-h-0"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={cancelEdit}
                              className="btn-secondary min-h-[48px] justify-center sm:min-h-0"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="w-full space-y-2">
                          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                            <span className="min-w-0 text-sm font-semibold text-stone-900">
                              <span className="block break-words">
                                {item.name}
                                {showBn && item.bn && (
                                  <span className="ml-1.5 text-xs font-normal text-stone-500">{item.bn}</span>
                                )}
                              </span>
                              <span className="mt-1 block text-xs font-medium text-stone-500 sm:mt-0 sm:inline sm:ml-2">
                                {item.default_price != null ? taka(item.default_price) : 'No default price'}
                              </span>
                            </span>
                            <div className="flex shrink-0 flex-wrap gap-2">
                              <button
                                type="button"
                                onClick={() => startEdit(item)}
                                className="btn-secondary min-h-[44px] flex-1 justify-center sm:min-h-0 sm:flex-none"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => (fieldsItemId === item.id ? cancelFields() : startFields(item))}
                                className="btn-secondary min-h-[44px] flex-1 justify-center sm:min-h-0 sm:flex-none"
                              >
                                {fieldsItemId === item.id ? 'Close Fields' : 'Fields'}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDelete(item)}
                                className="btn-danger min-h-[44px] flex-1 justify-center sm:min-h-0 sm:flex-none"
                                title={`Delete ${item.name}`}
                                aria-label={`Delete ${item.name}`}
                              >
                                Delete
                              </button>
                            </div>
                          </div>
                          {fieldsItemId === item.id && (
                            <div className="space-y-2 rounded-xl bg-stone-50 p-2.5 sm:p-3">
                              <div>
                                <p className="text-xs font-semibold text-stone-600">
                                  Measurement fields for {item.name}
                                </p>
                                <p className="mt-0.5 text-xs text-stone-500">
                                  Change a name, add a new field, or remove a field you do not need.
                                </p>
                              </div>
                              <ul className="space-y-2">
                                {fieldsDraft.map((f, idx) => (
                                  <li key={idx} className="space-y-2 rounded-xl border border-stone-200 bg-white p-2.5 sm:p-3">
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="min-w-0 text-xs font-semibold text-stone-600">
                                        Measurement field {idx + 1}
                                        {f.en.trim() !== '' && (
                                          <span className="block truncate text-[11px] font-normal text-stone-400">
                                            {f.en}
                                          </span>
                                        )}
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => removeField(idx)}
                                        className="min-h-[44px] shrink-0 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-100"
                                        aria-label={`Remove measurement field ${idx + 1}`}
                                      >
                                        Remove field {idx + 1}
                                      </button>
                                    </div>
                                    <div className="flex flex-col gap-2 sm:flex-row">
                                      <label className="block min-w-0 sm:flex-1">
                                        <span className="label">English name</span>
                                        <GrowingInput
                                          aria-label={`Field ${idx + 1} English name`}
                                          autoComplete="off"
                                          value={f.en}
                                          onChange={(v) =>
                                            setFieldsDraft((prev) =>
                                              prev.map((x, i) => (i === idx ? { ...x, en: v } : x))
                                            )
                                          }
                                          placeholder="e.g. Length"
                                        />
                                      </label>
                                      <label className="block min-w-0 sm:flex-1">
                                        <span className="label">Bengali name</span>
                                        <GrowingInput
                                          aria-label={`Field ${idx + 1} Bengali name`}
                                          autoComplete="off"
                                          value={f.bn}
                                          onChange={(v) =>
                                            setFieldsDraft((prev) =>
                                              prev.map((x, i) => (i === idx ? { ...x, bn: v } : x))
                                            )
                                          }
                                          placeholder="e.g. লম্বা"
                                        />
                                      </label>
                                    </div>
                                  </li>
                                ))}
                              </ul>
                              <div className="sticky bottom-0 z-10 -mx-3 space-y-2 border-t border-stone-200 bg-stone-50/95 px-3 pb-1 pt-2 backdrop-blur sm:static sm:mx-0 sm:flex sm:flex-wrap sm:items-center sm:gap-2 sm:space-y-0 sm:border-0 sm:bg-transparent sm:p-0">
                                <button
                                  type="button"
                                  onClick={addField}
                                  className="btn-secondary min-h-[44px] w-full justify-center sm:min-h-0 sm:w-auto"
                                >
                                  + Add Field
                                </button>
                                <div className="grid grid-cols-2 gap-2 sm:flex">
                                  <button
                                    type="button"
                                    onClick={() => saveFields(item.id)}
                                    disabled={fieldsBusy}
                                    className="btn-primary min-h-[44px] justify-center sm:min-h-0"
                                  >
                                    {fieldsBusy ? 'Saving…' : 'Save Fields'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={cancelFields}
                                    className="btn-secondary min-h-[44px] justify-center sm:min-h-0"
                                  >
                                    Cancel
                                  </button>
                                </div>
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