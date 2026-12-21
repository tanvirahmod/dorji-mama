import type { ReactNode } from 'react';
import {
  GARMENT_PRESETS,
  STYLE_CHIPS,
  fieldLabel,
  type GarmentCategory,
  type GarmentField,
  type GarmentPreset,
} from '../lib/garments';
import { useGarments } from '../lib/garments-context';
import { useBn } from '../lib/prefs';
import type { Measurements, Unit } from '../lib/types';

const CATEGORIES: GarmentCategory[] = ['Men', 'Women'];

export function GarmentPicker({
  selected,
  onChange,
  onOther,
}: {
  selected: GarmentPreset;
  onChange: (preset: GarmentPreset) => void;
  onOther: (category: GarmentCategory) => void;
}) {
  const { showWomen } = useBn();
  const { garments } = useGarments();
  const list = garments.length ? garments : GARMENT_PRESETS;
  const category: GarmentCategory = selected.category;
  const custom = selected.id.startsWith('custom_');
  const categories = showWomen ? CATEGORIES : CATEGORIES.filter((c) => c === 'Men');

  return (
    <div>
      <div className="mb-3 inline-flex rounded-xl bg-stone-200/70 p-1">
        {categories.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => {
              if (custom) {
                onOther(cat);
                return;
              }
              const first = list.find((p) => p.category === cat);
              if (first) onChange(first);
            }}
            className={`rounded-lg px-4 py-2 text-sm font-semibold transition ${
              category === cat ? 'bg-white text-emerald-800 shadow-sm' : 'text-stone-600'
            }`}
          >
            {cat === 'Men' ? 'Men' : 'Women'}
            <span className="ml-1.5 text-xs font-medium opacity-70">{cat === 'Men' ? 'পুরুষ' : 'মহিলা'}</span>
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {list.filter((p) => p.category === category).map((preset) => {
          const active = !custom && selected.id === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => onChange(preset)}
              className={`rounded-xl border px-3 py-2.5 text-left transition active:scale-[0.98] ${
                active
                  ? 'border-emerald-600 bg-emerald-50 ring-2 ring-emerald-100'
                  : 'border-stone-200 bg-white hover:border-stone-300 hover:bg-stone-50'
              }`}
            >
              <span className={`block text-sm font-semibold ${active ? 'text-emerald-900' : 'text-stone-800'}`}>
                {preset.name}
              </span>
              <span className="mt-0.5 block text-xs text-stone-500">{preset.bn}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => onOther(category)}
          className={`rounded-xl border px-3 py-2.5 text-left transition active:scale-[0.98] ${
            custom
              ? 'border-emerald-600 bg-emerald-50 ring-2 ring-emerald-100'
              : 'border-dashed border-stone-300 bg-white hover:border-stone-400 hover:bg-stone-50'
          }`}
        >
          <span className={`block text-sm font-semibold ${custom ? 'text-emerald-900' : 'text-stone-800'}`}>
            Other (write your own)
          </span>
          <span className="mt-0.5 block text-xs text-stone-500">অন্যান্য — নিজে লিখুন</span>
        </button>
      </div>
    </div>
  );
}

export function UnitToggle({ unit, onChange }: { unit: Unit; onChange: (unit: Unit) => void }) {
  return (
    <div className="inline-flex rounded-xl bg-stone-200/70 p-1">
      {(['in', 'cm'] as Unit[]).map((u) => (
        <button
          key={u}
          type="button"
          onClick={() => onChange(u)}
          className={`rounded-lg px-3.5 py-1.5 text-sm font-semibold transition ${
            unit === u ? 'bg-white text-emerald-800 shadow-sm' : 'text-stone-600'
          }`}
        >
          {u === 'in' ? 'Inches (in)' : 'Centimeter (cm)'}
        </button>
      ))}
    </div>
  );
}

export function MeasurementGrid({
  fields,
  values,
  unit,
  onChange,
  showBn,
}: {
  fields: GarmentField[];
  values: Record<string, string>;
  unit: Unit;
  onChange: (key: string, value: string) => void;
  showBn: boolean;
}) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
      {fields.map((field) => (
        <label key={field.key} className="block">
          <span className="mb-1 block text-sm font-semibold text-stone-700">{field.en}</span>
          {showBn && <span className="bn-muted -mt-1 mb-1 block">{field.bn}</span>}
          <div className="relative">
            <input
              type="text"
              inputMode="decimal"
              autoComplete="off"
              value={values[field.key] ?? ''}
              onChange={(e) => onChange(field.key, e.target.value.replace(/[^0-9.]/g, ''))}
              placeholder="—"
              className="input pr-10"
            />
            <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs font-medium text-stone-400">
              {unit}
            </span>
          </div>
        </label>
      ))}
    </div>
  );
}

export function StyleNotesInput({
  value,
  onChange,
  showBn,
}: {
  value: string;
  onChange: (value: string) => void;
  showBn: boolean;
}) {
  function addChip(chip: string) {
    if (value.toLowerCase().includes(chip.toLowerCase())) return;
    onChange(value.trim() ? `${value.trim()}, ${chip}` : chip);
  }

  return (
    <div>
      <textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        rows={3}
        placeholder="Collar style, placket, pockets, slit height, karchupi / embroidery…"
        className="input resize-y"
      />
      <div className="mt-2 flex flex-wrap gap-1.5">
        {STYLE_CHIPS.map((chip) => (
          <button
            key={chip}
            type="button"
            onClick={() => addChip(chip)}
            className="rounded-full border border-stone-200 bg-stone-50 px-2.5 py-1 text-xs font-medium text-stone-600 hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-800"
          >
            + {chip}
          </button>
        ))}
      </div>
      {showBn && (
        <p className="bn-muted mt-2">
          স্টাইল নোট: কলার, প্লাকেট, পকেট, স্লিট, কারচুপি বা এমব্রয়ডারির কথা লিখুন।
        </p>
      )}
    </div>
  );
}

export function MeasurementsView({
  values,
  unit,
  showBn,
}: {
  values: Measurements | Record<string, string>;
  unit: Unit;
  showBn: boolean;
}) {
  const entries = Object.entries(values);
  if (entries.length === 0) {
    return <p className="text-sm text-stone-500">No measurements saved.</p>;
  }
  return (
    <div className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3 lg:grid-cols-4">
      {entries.map(([key, raw]) => {
        const label = fieldLabel(key);
        return (
          <div key={key} className="flex items-baseline justify-between gap-2 border-b border-dashed border-stone-200 pb-1.5">
            <span className="text-sm text-stone-600">
              {label.en}
              {showBn && label.bn && <span className="ml-1.5 text-xs text-stone-400">{label.bn}</span>}
            </span>
            <span className="whitespace-nowrap text-sm font-bold text-stone-900">
              {String(raw)}
              <span className="ml-0.5 text-xs font-medium text-stone-400">{unit}</span>
            </span>
          </div>
        );
      })}
    </div>
  );
}

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-semibold text-stone-700">
        {label}
        {hint && <span className="ml-1.5 text-xs font-normal text-stone-400">{hint}</span>}
      </span>
      {children}
    </label>
  );
}
