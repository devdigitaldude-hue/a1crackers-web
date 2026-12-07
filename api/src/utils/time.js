// All business dates are Indian Standard Time (UTC+5:30, no DST).
const IST_MS = 5.5 * 3600 * 1000;
export const startOfISTDay = (d = new Date()) => {
  const t = d.getTime() + IST_MS;
  return new Date(t - (t % 86400000) - IST_MS);
};
export const addDays = (d, n) => new Date(d.getTime() + n * 86400000);
export const istDateKey = (d) => new Date(d.getTime() + IST_MS).toISOString().slice(0, 10);
/** 'YYYY-MM-DD' -> Date at IST midnight (or null). */
export const parseISTDate = (s) =>
  /^\d{4}-\d{2}-\d{2}$/.test(s || '') ? new Date(new Date(`${s}T00:00:00Z`).getTime() - IST_MS) : null;
