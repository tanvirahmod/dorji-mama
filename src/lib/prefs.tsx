import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

interface BnPrefs {
  showBn: boolean;
  setShowBn: (value: boolean) => void;
}

const BnContext = createContext<BnPrefs>({ showBn: true, setShowBn: () => undefined });

export function BnProvider({ children }: { children: ReactNode }) {
  const [showBn, setShowBn] = useState<boolean>(() => {
    try {
      return localStorage.getItem('db_show_bn') !== '0';
    } catch {
      return true;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('db_show_bn', showBn ? '1' : '0');
    } catch {
      // ignore storage errors
    }
  }, [showBn]);

  return <BnContext.Provider value={{ showBn, setShowBn }}>{children}</BnContext.Provider>;
}

export function useBn(): BnPrefs {
  return useContext(BnContext);
}
