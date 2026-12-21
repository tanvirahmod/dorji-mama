export function taka(value: number | string | null | undefined): string {
  const n = Number(value || 0);
  const hasPaise = Math.abs(n % 1) > 0.004;
  return (
    '৳' +
    n.toLocaleString('en-IN', {
      minimumFractionDigits: hasPaise ? 2 : 0,
      maximumFractionDigits: 2,
    })
  );
}

export function kg(value: number | string | null | undefined): string {
  if (value === null || value === undefined || value === '') return '—';
  const n = Number(value);
  if (!Number.isFinite(n)) return '—';
  return `${Math.round(n * 10) / 10} kg`;
}

function parseDate(value: string): Date {
  // Date-only strings are treated as local dates, not UTC.
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [y, m, d] = value.split('-').map(Number);
    return new Date(y, m - 1, d);
  }
  return new Date(value);
}

export function fmtDate(value: string | null | undefined): string {
  if (!value) return '—';
  const d = parseDate(value);
  if (Number.isNaN(d.getTime())) return value;
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

export function fmtDateTime(value: string | null | undefined): string {
  if (!value) return '—';
  const d = parseDate(value);
  if (Number.isNaN(d.getTime())) return value;
  return (
    `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}` +
    ', ' +
    d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
  );
}

export function fmtTime(value: string | null | undefined): string {
  if (!value) return '';
  const d = parseDate(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
}

/** Today's date in the browser's local timezone as YYYY-MM-DD. */
export function todayLocal(): string {
  const d = new Date();
  const off = d.getTimezoneOffset();
  return new Date(d.getTime() - off * 60000).toISOString().slice(0, 10);
}

/** Local date plus N days as YYYY-MM-DD. */
export function datePlusDays(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const off = d.getTimezoneOffset();
  return new Date(d.getTime() - off * 60000).toISOString().slice(0, 10);
}

export function daysUntil(dateStr: string | null | undefined): number | null {
  if (!dateStr) return null;
  const target = parseDate(dateStr);
  if (Number.isNaN(target.getTime())) return null;
  const today = parseDate(todayLocal());
  return Math.round((target.getTime() - today.getTime()) / 86400000);
}

export function dueLabel(dateStr: string | null | undefined): { text: string; tone: 'overdue' | 'today' | 'soon' | 'normal' | 'none' } {
  const days = daysUntil(dateStr);
  if (days === null) return { text: 'No date', tone: 'none' };
  if (days < 0) return { text: `${Math.abs(days)} day${Math.abs(days) === 1 ? '' : 's'} overdue`, tone: 'overdue' };
  if (days === 0) return { text: 'Today', tone: 'today' };
  if (days === 1) return { text: 'Tomorrow', tone: 'soon' };
  return { text: `In ${days} days`, tone: 'normal' };
}
