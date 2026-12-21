import { useEffect, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { api, downloadBackup, onWaking } from '../lib/api';
import { useBn } from '../lib/prefs';

const NAV = [
  { to: '/', label: 'Dashboard', bn: 'ড্যাশবোর্ড', end: true },
  { to: '/customers', label: 'Customers', bn: 'কাস্টমার', end: false },
  { to: '/orders/new', label: 'New Order', bn: 'নতুন অর্ডার', end: false },
];

export default function Layout({ onLogout }: { onLogout: () => void }) {
  const navigate = useNavigate();
  const { showBn, setShowBn } = useBn();
  const [waking, setWaking] = useState(false);
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupMsg, setBackupMsg] = useState<string | null>(null);

  useEffect(() => onWaking(setWaking), []);

  async function handleBackup() {
    setBackupBusy(true);
    setBackupMsg(null);
    try {
      await downloadBackup();
      setBackupMsg('Backup downloaded.');
    } catch (err) {
      setBackupMsg(err instanceof Error ? err.message : 'Backup failed.');
    } finally {
      setBackupBusy(false);
    }
  }

  async function handleLogout() {
    try {
      await api.post('/api/logout');
    } catch {
      // ignore network errors on logout
    }
    onLogout();
    navigate('/login', { replace: true });
  }

  return (
    <div className="min-h-screen">
      {waking && (
        <div className="no-print fixed inset-x-0 top-0 z-50 flex items-center justify-center gap-2 bg-amber-400 px-3 py-1.5 text-xs font-semibold text-amber-950 shadow">
          <span className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-amber-900 border-t-transparent" />
          Waking up the shop server… this can take up to a minute.
        </div>
      )}

      <header className={`no-print sticky top-0 z-30 border-b border-stone-200 bg-white/95 backdrop-blur ${waking ? 'mt-7' : ''}`}>
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3">
          <NavLink to="/" className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-700 text-lg font-bold text-white">
              A
            </span>
            <span className="min-w-0 leading-tight">
              <span className="block truncate text-base font-bold text-stone-900">AL MUSA TAILOR</span>
              <span className="block truncate text-[11px] font-medium uppercase tracking-wider text-stone-500">
                Owner: MD SALAM, MD ARSAD
              </span>
            </span>
          </NavLink>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setShowBn(!showBn)}
              className={`btn btn-sm border ${showBn ? 'border-emerald-300 bg-emerald-50 text-emerald-800' : 'border-stone-300 bg-white text-stone-500'}`}
              title="Show or hide Bangla hints"
            >
              <span className="font-semibold">বাংলা</span>
              <span className="text-[10px]">{showBn ? 'ON' : 'OFF'}</span>
            </button>
            <button type="button" onClick={handleLogout} className="btn btn-sm btn-secondary">
              Logout
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 pb-28 pt-5 sm:pb-10">
        <Outlet />
      </main>

      {backupMsg && (
        <div className="no-print fixed bottom-20 left-1/2 z-40 -translate-x-1/2 rounded-xl bg-stone-900 px-4 py-2 text-sm text-white shadow-lg sm:bottom-6">
          {backupMsg}
        </div>
      )}

      <nav className="no-print fixed inset-x-0 bottom-0 z-30 flex items-stretch gap-1 border-t border-stone-200 bg-white px-2 py-1.5 shadow-[0_-4px_12px_rgba(0,0,0,0.04)] sm:static sm:mx-auto sm:max-w-5xl sm:justify-start sm:border-0 sm:bg-transparent sm:px-4 sm:py-0 sm:shadow-none">
        {NAV.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) =>
              `flex flex-1 flex-col items-center rounded-xl px-3 py-2 text-center text-xs font-semibold transition sm:flex-none sm:flex-row sm:gap-1.5 sm:rounded-full sm:px-4 sm:py-1.5 sm:text-sm ${
                isActive ? 'bg-emerald-700 text-white' : 'text-stone-600 hover:bg-stone-100'
              }`
            }
          >
            <span>{item.label}</span>
            {showBn && <span className="text-[10px] opacity-80 sm:text-xs">{item.bn}</span>}
          </NavLink>
        ))}
        <button
          type="button"
          onClick={handleBackup}
          disabled={backupBusy}
          className="flex flex-1 flex-col items-center rounded-xl px-3 py-2 text-center text-xs font-semibold text-stone-600 transition hover:bg-stone-100 disabled:opacity-50 sm:ml-auto sm:flex-none sm:flex-row sm:gap-1.5 sm:rounded-full sm:border sm:border-stone-300 sm:bg-white sm:px-4 sm:py-1.5 sm:text-sm"
        >
          <span>{backupBusy ? 'Preparing…' : 'Backup JSON'}</span>
          {showBn && <span className="text-[10px] opacity-80 sm:text-xs">ব্যাকআপ</span>}
        </button>
      </nav>
    </div>
  );
}
