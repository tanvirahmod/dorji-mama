import { get, run, all } from './db.js';
import { makeSeedSampleData } from '../functions/_lib/seed.js';

/** Loads 3 realistic Bangladeshi customers with profiles, orders and payments. */
export const seedSampleData = makeSeedSampleData({ get, run, all });
