/** Keep only an optional leading + and digits, so numbers compare and save in one form. */
export function normalizePhone(value: string): string {
  const raw = value.trim();
  if (!raw) return '';
  const plus = raw.startsWith('+');
  const digits = raw.replace(/\D/g, '');
  return `${plus ? '+' : ''}${digits}`;
}

/** Accept any country's number, with or without country code (6 to 15 digits). */
export function isValidPhone(value: string): boolean {
  const raw = value.trim();
  if (!/^\+?[\d\s().-]+$/.test(raw)) return false;
  return /^\+?\d{6,15}$/.test(normalizePhone(raw));
}

/** Strip characters that cannot be part of a phone number while the user types. */
export function filterPhoneInput(value: string): string {
  return value.replace(/[^\d+\s().-]/g, '').slice(0, 22);
}
