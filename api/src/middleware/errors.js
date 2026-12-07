import { ZodError } from 'zod';
import { log } from '../utils/logger.js';

export const notFound = (_req, res) => res.status(404).json({ success: false, message: 'Not found' });

export function zodToFields(err) {
  const fields = {};
  for (const i of err.issues) {
    const k = i.path.join('.') || '_';
    if (!fields[k]) fields[k] = i.message;
  }
  return fields;
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, _next) {
  if (res.headersSent) return;
  if (err instanceof ZodError) {
    const errors = zodToFields(err);
    return res.status(400).json({ success: false, message: Object.values(errors)[0] || 'Invalid input', errors });
  }
  if (err.type === 'entity.parse.failed') return res.status(400).json({ success: false, message: 'Invalid JSON body' });
  if (err.type === 'entity.too.large') return res.status(413).json({ success: false, message: 'Request too large' });
  if (err.name === 'CastError') return res.status(400).json({ success: false, message: 'Invalid identifier or value' });
  if (err.name === 'ValidationError') return res.status(400).json({ success: false, message: 'Invalid input' });
  if (err.expose && err.status) {
    return res.status(err.status).json({ success: false, message: err.message, ...(err.errors ? { errors: err.errors } : {}) });
  }
  log.error(`${req.method} ${req.path} failed:`, err);
  res.status(500).json({ success: false, message: 'Something went wrong. Please try again.' });
}
