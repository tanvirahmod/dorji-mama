import { useEffect, useState, type FormEvent } from 'react';
import { api, onWaking } from '../lib/api';

export default function Login({ onLogin }: { onLogin: () => void }) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [waking, setWaking] = useState(false);

  useEffect(() => onWaking(setWaking), []);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!pin.trim()) {
      setError('Please enter the shop PIN.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.post('/api/login', { pin: pin.trim() });
      onLogin();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed. Please try again.');
      setPin('');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-5 py-10">
      <div className="mb-6 flex flex-col items-center text-center">
        <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-700 text-3xl font-bold text-white shadow-lg shadow-emerald-900/20">
          A
        </span>
        <h1 className="mt-4 text-2xl font-bold text-stone-900">AL MUSA TAILOR</h1>
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-stone-500">Owner: MD SALAM, MD ARSAD</p>
      </div>

      <form onSubmit={handleSubmit} className="card w-full max-w-sm p-6">
        <h2 className="text-lg font-bold text-stone-900">Shop Login</h2>
        <p className="mt-1 text-sm text-stone-500">
          Enter the shop PIN to open customers and orders.
          <span className="mt-0.5 block bn-muted">দোকানের পিন দিন</span>
        </p>

        <label className="mt-5 block">
          <span className="label">Shop PIN</span>
          <input
            type="password"
            inputMode="numeric"
            autoComplete="off"
            autoFocus
            maxLength={8}
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
            placeholder="••••"
            className="input text-center text-2xl font-bold tracking-[0.5em]"
          />
        </label>

        {error && (
          <p className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-700">
            {error}
          </p>
        )}
        {waking && (
          <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm font-medium text-amber-800">
            The shop server is waking up. This can take up to a minute…
          </p>
        )}

        <button type="submit" disabled={busy} className="btn-primary mt-5 w-full py-3 text-base">
          {busy ? 'Checking…' : 'Enter Shop'}
        </button>
      </form>

      <p className="mt-5 text-center text-xs text-stone-400">Only shop staff should use this app.</p>
    </div>
  );
}
