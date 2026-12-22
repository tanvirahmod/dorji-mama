import type { OrderStatus, PaymentMethod, FabricSource } from './types';

export type GarmentCategory = 'Men' | 'Women';

export interface GarmentField {
  key: string;
  en: string;
  bn: string;
}

export interface GarmentPreset {
  id: string;
  name: string;
  bn: string;
  category: GarmentCategory;
  fields: GarmentField[];
  defaultPrice?: number | null;
}

const F = (key: string, en: string, bn: string): GarmentField => ({ key, en, bn });

// Shared field builders
const LENGTH = F('length', 'Length', 'লম্বা');
const CHEST = F('chest', 'Chest', 'বুক');
const WAIST = F('waist', 'Waist', 'কোমর');
const HIP = F('hip', 'Hip', 'হিপ');
const SHOULDER = F('shoulder', 'Shoulder', 'কাঁধ / পুট');
const SLEEVE = F('sleeve', 'Sleeve', 'হাতা');
const COLLAR = F('collar', 'Collar', 'গলা / কলার');
const CUFF = F('cuff', 'Cuff', 'মোহুরি (হাতার মুখ)');
const BOTTOM = F('bottom', 'Bottom', 'মোহুরি (নিচের মুখ)');
const THIGH = F('thigh', 'Thigh', 'রান');
const INSEAM = F('inseam', 'Inseam', 'ইনসিম');
const ARMHOLE = F('armhole', 'Armhole', 'আর্মহোল');
const BUST = F('bust', 'Bust', 'বুক');

export const GARMENT_PRESETS: GarmentPreset[] = [
  // ------------------------------ Men
  {
    id: 'panjabi_regular',
    category: 'Men',
    name: 'Panjabi (Regular)',
    bn: 'পাঞ্জাবি (রেগুলার)',
    fields: [LENGTH, CHEST, WAIST, HIP, SHOULDER, SLEEVE, COLLAR, CUFF],
  },
  {
    id: 'panjabi_slim',
    category: 'Men',
    name: 'Panjabi (Slim)',
    bn: 'পাঞ্জাবি (স্লিম)',
    fields: [LENGTH, CHEST, WAIST, HIP, SHOULDER, SLEEVE, COLLAR, CUFF],
  },
  {
    id: 'panjabi_short',
    category: 'Men',
    name: 'Panjabi (Short)',
    bn: 'পাঞ্জাবি (শর্ট)',
    fields: [
      F('length', 'Length (Short)', 'লম্বা (শর্ট)'),
      CHEST,
      WAIST,
      SHOULDER,
      F('sleeve', 'Sleeve (Half)', 'হাতা (হাফ)'),
      COLLAR,
      CUFF,
    ],
  },
  {
    id: 'kabli_set',
    category: 'Men',
    name: 'Kabli Set',
    bn: 'কাবলি সেট',
    fields: [
      F('upper_length', 'Upper Length', 'উপরের লম্বা'),
      CHEST,
      WAIST,
      SHOULDER,
      SLEEVE,
      COLLAR,
      CUFF,
      F('trouser_length', 'Trouser Length', 'পায়জামার লম্বা'),
      F('trouser_waist', 'Trouser Waist', 'পায়জামার কোমর'),
      F('trouser_bottom', 'Trouser Bottom', 'পায়জামার মোহুরি'),
    ],
  },
  {
    id: 'fatua',
    category: 'Men',
    name: 'Fatua',
    bn: 'ফতুয়া',
    fields: [LENGTH, CHEST, WAIST, SHOULDER, F('sleeve', 'Sleeve (Half)', 'হাতা (হাফ)'), COLLAR],
  },
  {
    id: 'shirt',
    category: 'Men',
    name: 'Shirt',
    bn: 'শার্ট',
    fields: [LENGTH, CHEST, WAIST, HIP, SHOULDER, SLEEVE, COLLAR, CUFF],
  },
  {
    id: 'trouser',
    category: 'Men',
    name: 'Trouser / Pant',
    bn: 'ট্রাউজার / প্যান্ট',
    fields: [
      WAIST,
      HIP,
      THIGH,
      F('length', 'Length (Outseam)', 'লম্বা (বাইরের মাপ)'),
      INSEAM,
      F('rise', 'Rise', 'রাইজ'),
      BOTTOM,
    ],
  },
  {
    id: 'pajama_drawstring',
    category: 'Men',
    name: 'Pajama (Drawstring)',
    bn: 'পায়জামা (ডোরি)',
    fields: [LENGTH, WAIST, HIP, THIGH, INSEAM, BOTTOM],
  },
  {
    id: 'pajama_churidar',
    category: 'Men',
    name: 'Pajama (Churidar)',
    bn: 'পায়জামা (চুড়িদার)',
    fields: [LENGTH, WAIST, HIP, THIGH, INSEAM, F('bottom', 'Bottom (Fitted)', 'মোহুরি (ফিটেড)')],
  },
  {
    id: 'blazer_suit',
    category: 'Men',
    name: 'Blazer / Suit',
    bn: 'ব্লেজার / স্যুট',
    fields: [
      LENGTH,
      CHEST,
      WAIST,
      HIP,
      SHOULDER,
      SLEEVE,
      COLLAR,
      F('back_width', 'Back Width', 'পিঠের চওড়া'),
      CUFF,
    ],
  },

  // ------------------------------ Women
  {
    id: 'salwar_kameez',
    category: 'Women',
    name: 'Salwar Kameez (3-Piece)',
    bn: 'সালোয়ার কামিজ (থ্রি-পিস)',
    fields: [
      F('kameez_length', 'Kameez Length', 'কামিজের লম্বা'),
      BUST,
      WAIST,
      HIP,
      SHOULDER,
      SLEEVE,
      ARMHOLE,
      F('kameez_bottom', 'Kameez Bottom (Daaman)', 'কামিজের ডামান'),
      F('salwar_length', 'Salwar Length', 'সালোয়ারের লম্বা'),
      F('salwar_waist', 'Salwar Waist', 'সালোয়ারের কোমর'),
      F('salwar_bottom', 'Salwar Bottom', 'সালোয়ারের মোহুরি'),
    ],
  },
  {
    id: 'kurti',
    category: 'Women',
    name: 'Kurti / Tunic',
    bn: 'কুর্তি / টিউনিক',
    fields: [LENGTH, BUST, WAIST, HIP, SHOULDER, SLEEVE, ARMHOLE, CUFF, F('bottom', 'Bottom (Daaman)', 'ডামান')],
  },
  {
    id: 'blouse',
    category: 'Women',
    name: 'Blouse (for Sharee)',
    bn: 'ব্লাউজ (শাড়ি)',
    fields: [
      F('blouse_length', 'Blouse Length', 'ব্লাউজের লম্বা'),
      BUST,
      WAIST,
      SHOULDER,
      F('sleeve_length', 'Sleeve Length', 'হাতার লম্বা'),
      ARMHOLE,
      F('front_neck', 'Front Neck Depth', 'সামনের গলা'),
      F('back_neck', 'Back Neck Depth', 'পিছনের গলা'),
      CUFF,
    ],
  },
  {
    id: 'petticoat',
    category: 'Women',
    name: 'Petticoat / Saya',
    bn: 'পেটিকোট / সায়া',
    fields: [LENGTH, WAIST, HIP, F('bottom', 'Bottom (Flare)', 'নিচের ঘের')],
  },
  {
    id: 'borka',
    category: 'Women',
    name: 'Borka / Abaya',
    bn: 'বোরকা / আবায়া',
    fields: [LENGTH, BUST, WAIST, HIP, SHOULDER, SLEEVE, CUFF, F('neck', 'Neck', 'গলা')],
  },
  {
    id: 'gown',
    category: 'Women',
    name: 'Gown / Maxi',
    bn: 'গাউন / ম্যাক্সি',
    fields: [LENGTH, BUST, WAIST, HIP, SHOULDER, SLEEVE, ARMHOLE, CUFF, F('bottom', 'Bottom (Flare)', 'নিচের ঘের')],
  },
];

export const CUSTOM_GARMENT_FIELDS: GarmentField[] = [
  LENGTH,
  CHEST,
  WAIST,
  HIP,
  SHOULDER,
  SLEEVE,
  COLLAR,
  CUFF,
  F('bottom', 'Bottom', 'নিচের ঘের'),
];

/** A free-text garment for anything not in the preset list. */
export function makeCustomPreset(category: GarmentCategory, name: string): GarmentPreset {
  return {
    id: `custom_${category.toLowerCase()}`,
    category,
    name: name.trim() || 'Other',
    bn: 'অন্যান্য',
    fields: CUSTOM_GARMENT_FIELDS,
  };
}

export function isCustomPreset(preset: GarmentPreset): boolean {
  return preset.id.startsWith('custom_');
}

export const FABRIC_SOURCES: FabricSource[] = ['Customer Supplied', 'Shop Fabric'];

export const ORDER_STATUSES: OrderStatus[] = ['Measured', 'Cutting', 'Stitching', 'Trial/Ready', 'Delivered'];

export const PAYMENT_METHODS: PaymentMethod[] = ['Cash', 'bKash', 'Nagad', 'Rocket', 'Bank/Card'];

export const STYLE_CHIPS: string[] = [
  'Mandarin collar',
  'Ban collar',
  'Spread collar',
  'Hidden placket',
  'Front button placket',
  '1 chest pocket',
  '2 side pockets',
  'Side slit 10"',
  'Side slit 12"',
  'Karchupi work',
  'Machine embroidery',
  'Hand embroidery',
  'Slim fit',
  'Loose fit',
];

const BY_NAME = new Map<string, GarmentPreset>();
const FIELD_BY_KEY = new Map<string, GarmentField>();

for (const preset of GARMENT_PRESETS) {
  BY_NAME.set(preset.name.toLowerCase(), preset);
  BY_NAME.set(preset.bn, preset);
  for (const field of preset.fields) {
    if (!FIELD_BY_KEY.has(field.key)) FIELD_BY_KEY.set(field.key, field);
  }
}

import type { GarmentItem } from './types';

export function parseGarmentFields(item: GarmentItem): GarmentField[] {
  if (item.fields_json) {
    try {
      const parsed = JSON.parse(item.fields_json);
      if (Array.isArray(parsed)) {
        const out: GarmentField[] = [];
        for (const raw of parsed) {
          if (!raw || typeof raw !== 'object') continue;
          const en = String(raw.en ?? '').trim();
          if (!en) continue;
          out.push({
            key: String(raw.key ?? '').trim() || en.toLowerCase().replace(/[^a-z0-9]+/g, '_'),
            en,
            bn: String(raw.bn ?? '').trim(),
          });
        }
        if (out.length > 0) return out;
      }
    } catch {
      // fall through to static/default
    }
  }
  const staticPreset =
    (item.preset_key ? GARMENT_PRESETS.find((p) => p.id === item.preset_key) : undefined) ??
    GARMENT_PRESETS.find((p) => p.name === item.name);
  return staticPreset?.fields ?? CUSTOM_GARMENT_FIELDS;
}

export function toPreset(item: GarmentItem): GarmentPreset {
  const staticPreset =
    (item.preset_key ? GARMENT_PRESETS.find((p) => p.id === item.preset_key) : undefined) ??
    GARMENT_PRESETS.find((p) => p.name === item.name);
  return {
    id: `g_${item.id}`,
    name: item.name,
    bn: item.bn || staticPreset?.bn || '',
    category: item.category,
    fields: parseGarmentFields(item),
    defaultPrice: item.default_price ?? null,
  };
}

export function findGarmentByName(list: GarmentPreset[], name: string | null | undefined): GarmentPreset | undefined {
  if (!name) return undefined;
  return list.find((p) => p.name === name) ?? findPreset(name);
}

export function findPreset(nameOrBn: string | null | undefined): GarmentPreset | undefined {
  if (!nameOrBn) return undefined;
  return BY_NAME.get(nameOrBn.toLowerCase()) ?? BY_NAME.get(nameOrBn);
}

export function fieldLabel(key: string): { en: string; bn: string } {
  return FIELD_BY_KEY.get(key) ?? { en: key.replace(/_/g, ' '), bn: '' };
}

/** Convert every numeric value in a measurements map between inches and cm. */
export function convertMeasurements(values: Record<string, string>, from: 'in' | 'cm', to: 'in' | 'cm') {
  if (from === to) return { ...values };
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(values)) {
    const n = Number(v);
    if (v === '' || Number.isNaN(n)) {
      out[k] = v;
    } else {
      const converted = from === 'in' ? n * 2.54 : n / 2.54;
      out[k] = String(Math.round(converted * 10) / 10);
    }
  }
  return out;
}

export function statusBadgeClass(status: OrderStatus): string {
  switch (status) {
    case 'Measured':
      return 'bg-slate-100 text-slate-700 border-slate-200';
    case 'Cutting':
      return 'bg-amber-100 text-amber-800 border-amber-200';
    case 'Stitching':
      return 'bg-indigo-100 text-indigo-800 border-indigo-200';
    case 'Trial/Ready':
      return 'bg-sky-100 text-sky-800 border-sky-200';
    case 'Delivered':
      return 'bg-emerald-100 text-emerald-800 border-emerald-200';
    default:
      return 'bg-stone-100 text-stone-700 border-stone-200';
  }
}
