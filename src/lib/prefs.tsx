import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { api } from './api';

interface Prefs {
  showBn: boolean;
  setShowBn: (value: boolean) => void;
  showWomen: boolean;
  setShowWomen: (value: boolean) => void;
  showWeight: boolean;
  setShowWeight: (value: boolean) => void;
  settingsSaving: boolean;
  settingsError: string | null;
}

type ShopSettings = { show_women: boolean; show_weight: boolean };

function readStoredBool(key: string, fallback: boolean): boolean {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return fallback;
    return raw !== '0';
  } catch {
    return fallback;
  }
}

function writeStoredBool(key: string, value: boolean) {
  try {
    localStorage.setItem(key, value ? '1' : '0');
  } catch {
    // ignore storage errors
  }
}

const PrefsContext = createContext<Prefs>({
  showBn: true,
  setShowBn: () => undefined,
  showWomen: true,
  setShowWomen: () => undefined,
  showWeight: true,
  setShowWeight: () => undefined,
  settingsSaving: false,
  settingsError: null,
});

export function BnProvider({ children }: { children: ReactNode }) {
  const [showBn, setShowBnState] = useState(() => readStoredBool('db_show_bn', true));
  // Local storage is only a fast first paint; the database is the source of truth.
  const [showWomen, setShowWomenState] = useState(() => readStoredBool('db_show_women', true));
  const [showWeight, setShowWeightState] = useState(() => readStoredBool('db_show_weight', true));
  const [settingsSaving, setSettingsSaving] = useState(false);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const touched = useRef({ showWomen: false, showWeight: false });

  const setShowBn = (value: boolean) => {
    setShowBnState(value);
    writeStoredBool('db_show_bn', value);
  };

  useEffect(() => {
    let cancelled = false;
    api
      .get<ShopSettings>('/api/settings')
      .then((s) => {
        if (cancelled) return;
        if (typeof s.show_women === 'boolean' && !touched.current.showWomen) {
          setShowWomenState(s.show_women);
          writeStoredBool('db_show_women', s.show_women);
        }
        if (typeof s.show_weight === 'boolean' && !touched.current.showWeight) {
          setShowWeightState(s.show_weight);
          writeStoredBool('db_show_weight', s.show_weight);
        }
      })
      .catch(() => {
        // Keep the values saved on this device when settings cannot be loaded.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function saveSetting(key: keyof ShopSettings, value: boolean) {
    setSettingsSaving(true);
    setSettingsError(null);
    try {
      await api.put('/api/settings', { [key]: value });
    } catch (err) {
      setSettingsError(err instanceof Error ? err.message : 'Could not save settings to the database.');
    } finally {
      setSettingsSaving(false);
    }
  }

  const setShowWomen = (value: boolean) => {
    touched.current.showWomen = true;
    setShowWomenState(value);
    writeStoredBool('db_show_women', value);
    void saveSetting('show_women', value);
  };

  const setShowWeight = (value: boolean) => {
    touched.current.showWeight = true;
    setShowWeightState(value);
    writeStoredBool('db_show_weight', value);
    void saveSetting('show_weight', value);
  };

  return (
    <PrefsContext.Provider
      value={{ showBn, setShowBn, showWomen, setShowWomen, showWeight, setShowWeight, settingsSaving, settingsError }}
    >
      {children}
    </PrefsContext.Provider>
  );
}

export function useBn(): Prefs {
  return useContext(PrefsContext);
}
