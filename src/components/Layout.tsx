import { useEffect, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { api, downloadBackup, onWaking } from '../lib/api';
import { useBn } from '../lib/prefs';
import Logo from './Logo';

const NAV = [
  { to: '/', label: 'Dashboard', bn: 'ড্যাশবোর্ড', end: true, icon: 'home' },
  { to: '/customers', label: 'Customers', bn: 'কাস্টমার', end: false, icon: 'users' },
  { to: '/orders/new', label: 'New Order', bn: 'নতুন অর্ডার', end: false, icon: 'plus' },
  { to: '/settings', label: 'Settings', bn: 'সেটিংস', end: false, icon: 'settings' },
] as const;

function NavIcon({ name }: { name: 'home' | 'users' | 'plus' | 'backup' | 'settings' }) {
  const common = {
    width: 18,
    height: 18,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 2,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
  };
  if (name === 'home') {
    return (
      <svg {...common}>
        <path d="M3 10.5 12 3l9 7.5" />
        <path d="M5 9.5V21h14V9.5" />
        <path d="M9.5 21v-6h5v6" />
      </svg>
    );
  }
  if (name === 'users') {
    return (
      <svg {...common}>
        <circle cx="9" cy="8" r="3.5" />
        <path d="M2.5 20c0-3.3 3-6 6.5-6s6.5 2.7 6.5 6" />
        <path d="M16 4.6a3.5 3.5 0 0 1 0 6.8" />
        <path d="M18 14.4c2 .8 3.5 2.8 3.5 5.6" />
      </svg>
    );
  }
  if (name === 'plus') {
    return (
      <svg {...common}>
        <path d="M12 5v14M5 12h14" />
      </svg>
    );
  }
  if (name === 'settings') {
    return (
      <svg {...common}>
        <circle cx="12" cy="12" r="3" />
        <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3h.1a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9v.1a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <path d="M12 3v12" />
      <path d="m7 10 5 5 5-5" />
      <path d="M4 20h16" />
    </svg>
  );
}

export default function Layout({ onLogout }: { onLogout: () => void }) {
  const navigate = useNavigate();
  const { showBn, setShowBn } = useBn();
  const [waking, setWaking] = useState(false);
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupMsg, setBackupMsg] = useState<string | null>(null);

  useEffect(() => onWaking(setWaking), []);

  useEffect(() => {
    if (!backupMsg) return;
    const timer = window.setTimeout(() => setBackupMsg(null), 3000);
    return () => window.clearTimeout(timer);
  }, [backupMsg]);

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
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-3 py-2.5 sm:gap-3 sm:px-4 sm:py-3">
          <NavLink to="/" className="flex min-w-0 items-center gap-2.5">
            <Logo size="sm" />
            <span className="min-w-0 leading-tight">
              <span className="block truncate text-sm font-bold tracking-tight text-stone-900 sm:text-base">AL MUSA TAILOR</span>
              <span className="block truncate text-[9px] font-medium uppercase tracking-normal text-stone-500 sm:text-[11px] sm:tracking-wider">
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

      <nav className="no-print fixed inset-x-0 bottom-0 z-30 flex w-full items-stretch gap-0.5 border-t border-stone-200 bg-white px-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] pt-1.5 shadow-[0_-4px_12px_rgba(0,0,0,0.06)] sm:static sm:mx-auto sm:max-w-5xl sm:justify-start sm:gap-1 sm:border-0 sm:bg-transparent sm:px-4 sm:pb-10 sm:pt-4 sm:shadow-none">
        {NAV.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) =>
              `flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1.5 text-center text-[11px] font-semibold leading-tight transition active:scale-[0.97] sm:flex-none sm:flex-row sm:gap-1.5 sm:rounded-full sm:px-4 sm:py-1.5 sm:text-sm ${
                isActive ? 'bg-emerald-700 text-white shadow-sm' : 'text-stone-600 hover:bg-stone-100'
              }`
            }
          >
            <NavIcon name={item.icon} />
            <span className="flex min-w-0 flex-col items-center leading-tight sm:flex-row sm:gap-1.5">
              <span className="max-w-full truncate">{item.label}</span>
              {showBn && <span className="max-w-full truncate text-[9px] font-medium opacity-80 sm:text-xs">{item.bn}</span>}
            </span>
          </NavLink>
        ))}
        <button
          type="button"
          onClick={handleBackup}
          disabled={backupBusy}
          className="flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1.5 text-center text-[11px] font-semibold leading-tight text-stone-600 transition hover:bg-stone-100 active:scale-[0.97] disabled:opacity-50 sm:ml-auto sm:flex-none sm:flex-row sm:gap-1.5 sm:rounded-full sm:border sm:border-stone-300 sm:bg-white sm:px-4 sm:py-1.5 sm:text-sm"
        >
          <NavIcon name="backup" />
          <span className="flex min-w-0 flex-col items-center leading-tight sm:flex-row sm:gap-1.5">
            <span className="max-w-full truncate">{backupBusy ? 'Preparing…' : 'Backup'}</span>
            {showBn && <span className="max-w-full truncate text-[9px] font-medium opacity-80 sm:text-xs">ব্যাকআপ</span>}
          </span>
        </button>
      </nav>
    </div>
  );
}
