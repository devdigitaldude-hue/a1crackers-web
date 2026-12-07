// Tiny logger. Redacts anything that looks like a connection-string credential.
const redact = (s) => String(s).replace(/(mongodb(?:\+srv)?:\/\/)[^@\s/]+@/gi, '$1***@');
const fmt = (lvl, args) =>
  `${new Date().toISOString()} [${lvl}] ${args
    .map((a) => (a instanceof Error ? redact(a.stack || a.message) : redact(typeof a === 'string' ? a : JSON.stringify(a))))
    .join(' ')}`;

let silent = false;
export const setSilent = (v) => { silent = v; };
export const log = {
  info: (...a) => { if (!silent) console.log(fmt('info', a)); },
  warn: (...a) => { if (!silent) console.warn(fmt('warn', a)); },
  error: (...a) => { if (!silent) console.error(fmt('error', a)); },
};
export { redact };
