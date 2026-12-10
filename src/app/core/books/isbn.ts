/**
 * ISBN-10/13 → ISBN-13 (same rules as the lookup-book Edge Function), so a typed or scanned
 * ISBN also finds the book in our own catalogue.
 */
export function toIsbn13(value: string): string | null {
  const raw = value.replace(/[\s-]/g, '').toUpperCase();
  if (/^\d{13}$/.test(raw)) return checkDigit13(raw.slice(0, 12)) === raw[12] ? raw : null;
  if (/^\d{9}[\dX]$/.test(raw)) {
    const sum = [...raw].reduce((acc, ch, i) => acc + (ch === 'X' ? 10 : Number(ch)) * (10 - i), 0);
    if (sum % 11 !== 0) return null;
    const body = `978${raw.slice(0, 9)}`;
    return body + checkDigit13(body);
  }
  return null;
}

function checkDigit13(body12: string): string {
  const sum = [...body12].reduce((acc, d, i) => acc + Number(d) * (i % 2 ? 3 : 1), 0);
  return String((10 - (sum % 10)) % 10);
}
