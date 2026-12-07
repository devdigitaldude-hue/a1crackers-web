/** Strip HTML tags / control chars and collapse whitespace. Output is plain text. */
export function cleanText(v, { multiline = false } = {}) {
  if (typeof v !== 'string') return v;
  let s = v.replace(/<[^>]*>/g, ' ').replace(/[<>]/g, '');
  s = s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
  s = multiline ? s.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n') : s.replace(/\s+/g, ' ');
  return s.trim();
}

/** Normalise an Indian mobile number to 10 digits (accepts +91 / 91 / 0 prefixes). */
export function normalizePhone(v) {
  let d = String(v ?? '').replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
  else if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  return d;
}
export const PHONE_RE = /^[6-9]\d{9}$/;
export const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
