import type { Cents } from '../lib/money';
import { monthDiff, type Month } from '../lib/month';
import type { Recurring } from './types';

export function recurringAmount(r: Recurring, m: Month): Cents {
  if (monthDiff(r.from, m) < 0) return 0;
  if (r.until && monthDiff(m, r.until) < 0) return 0;
  return r.overrides[m] ?? r.amount;
}
