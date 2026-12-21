import { useCallback, useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ApiError, api, onUnauthorized } from './lib/api';
import { BnProvider } from './lib/prefs';
import { GarmentsProvider } from './lib/garments-context';
import Layout from './components/Layout';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Customers from './pages/Customers';
import CustomerDetail from './pages/CustomerDetail';
import Logo from './components/Logo';
import NewOrder from './pages/NewOrder';
import OrderDetail from './pages/OrderDetail';
import OrderSlip from './pages/OrderSlip';
import Settings from './pages/Settings';

type AuthState = 'loading' | 'in' | 'out' | 'offline';

function BrandMark() {
  return (
    <div className="flex flex-col items-center text-center">
      <Logo />
      <h1 className="mt-4 text-2xl font-bold text-stone-900">AL MUSA TAILOR</h1>
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-stone-500">Owner: MD SALAM, MD ARSAD</p>
    </div>
  );
}

function Splash() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-6">
      <BrandMark />
      <div className="mt-8 flex items-center gap-2 text-sm font-medium text-stone-600">
        <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-emerald-700 border-t-transparent" />
        Connecting to the shop server…
      </div>
      <p className="mt-2 max-w-xs text-center text-xs text-stone-500">
        If the server was asleep or just restarted, this can take up to a minute.
      </p>
    </div>
  );
}

function Offline({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-6">
      <BrandMark />
      <div className="card mt-8 w-full max-w-sm p-5 text-center">
        <p className="text-sm font-semibold text-stone-800">Could not reach the shop server.</p>
        <p className="mt-1 text-xs text-stone-500">
          The server may still be waking up. Check your internet connection and try again.
        </p>
        <button type="button" onClick={onRetry} className="btn-primary mt-4 w-full">
          Try again
        </button>
      </div>
    </div>
  );
}

export default function App() {
  const [auth, setAuth] = useState<AuthState>('loading');

  const check = useCallback(async () => {
    setAuth('loading');
    try {
      await api.get('/api/me');
      setAuth('in');
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) setAuth('out');
      else setAuth('offline');
    }
  }, []);

  useEffect(() => {
    check();
  }, [check]);

  useEffect(
    () =>
      onUnauthorized(() => {
        setAuth((prev) => (prev === 'in' ? 'out' : prev));
      }),
    []
  );

  if (auth === 'loading') return <Splash />;
  if (auth === 'offline') return <Offline onRetry={check} />;

  return (
    <BnProvider>
      <GarmentsProvider>
      <BrowserRouter>
        <Routes>
          <Route
            path="/login"
            element={auth === 'in' ? <Navigate to="/" replace /> : <Login onLogin={() => setAuth('in')} />}
          />
          <Route
            element={auth === 'in' ? <Layout onLogout={() => setAuth('out')} /> : <Navigate to="/login" replace />}
          >
            <Route path="/" element={<Dashboard />} />
            <Route path="/customers" element={<Customers />} />
            <Route path="/customers/:id" element={<CustomerDetail />} />
            <Route path="/orders/new" element={<NewOrder />} />
            <Route path="/orders/:id" element={<OrderDetail />} />
            <Route path="/settings" element={<Settings />} />
          </Route>
          <Route
            path="/orders/:id/slip"
            element={auth === 'in' ? <OrderSlip /> : <Navigate to="/login" replace />}
          />
          <Route path="*" element={<Navigate to="/" replace />}           />
        </Routes>
      </BrowserRouter>
      </GarmentsProvider>
    </BnProvider>
  );
}
