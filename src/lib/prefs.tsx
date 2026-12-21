import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

interface Prefs {
  showBn: boolean;
  setShowBn: (value: boolean) => void;
  showWomen: boolean;
  setShowWomen: (value: boolean) => void;
  showWeight: boolean;
  setShowWeight: (value: boolean) => void;
}

function useStoredBool(key: string, fallback: boolean): [boolean, (value: boolean) => void] {
  const [value, setValue] = useState<boolean>(() => {
    try {
      const raw = localStorage.getItem(key);
      if (raw === null) return fallback;
      return raw !== '0';
    } catch {
      return fallback;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(key, value ? '1' : '0');
    } catch {
      // ignore storage errors
    }
  }, [key, value]);

  return [value, setValue];
}

const PrefsContext = createContext<Prefs>({
  showBn: true,
  setShowBn: () => undefined,
  showWomen: true,
  setShowWomen: () => undefined,
  showWeight: true,
  setShowWeight: () => undefined,
});

export function BnProvider({ children }: { children: ReactNode }) {
  const [showBn, setShowBn] = useStoredBool('db_show_bn', true);
  const [showWomen, setShowWomen] = useStoredBool('db_show_women', true);
  const [showWeight, setShowWeight] = useStoredBool('db_show_weight', true);

  return (
    <PrefsContext.Provider value={{ showBn, setShowBn, showWomen, setShowWomen, showWeight, setShowWeight }}>
      {children}
    </PrefsContext.Provider>
  );
}

export function useBn(): Prefs {
  return useContext(PrefsContext);
}
