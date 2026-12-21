import { useBn } from '../lib/prefs';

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
    </div>
  );
}
