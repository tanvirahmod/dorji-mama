import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { api } from './api';
import { toPreset, GARMENT_PRESETS, type GarmentPreset } from './garments';
import type { GarmentItem } from './types';

interface GarmentsCtx {
  garments: GarmentPreset[];
  loading: boolean;
  reload: () => Promise<void>;
}

const Ctx = createContext<GarmentsCtx>({
  garments: GARMENT_PRESETS,
  loading: true,
  reload: async () => undefined,
});

export function GarmentsProvider({ children }: { children: ReactNode }) {
  const [garments, setGarments] = useState<GarmentPreset[]>(GARMENT_PRESETS);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    try {
      const rows = await api.get<GarmentItem[]>('/api/garments');
      setGarments(rows.map(toPreset));
    } catch {
      setGarments(GARMENT_PRESETS);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  return <Ctx.Provider value={{ garments, loading, reload: load }}>{children}</Ctx.Provider>;
}

export function useGarments(): GarmentsCtx {
  return useContext(Ctx);
}