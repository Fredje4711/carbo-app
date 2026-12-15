import { createHash } from 'node:crypto';
import { applyCors, isOriginAllowed, sendJson } from '../lib/server.js';
import { allowRequest } from '../lib/rate-limit.js';

export default async function handler(req, res) {
  applyCors(req, res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST' || !isOriginAllowed(req) || !req.headers.origin) return sendJson(res, 403, {});
  if (!await allowRequest(req, res, 'exclude', { limit: 6, windowMs: 600000 })) return;
  const code = req.body?.code;
  const ok = typeof code === 'string' && /^\d{16}$/.test(code) &&
    createHash('sha256').update(code).digest('hex') === process.env.SCANNER_EXCLUDE_HASH?.trim();
  return sendJson(res, ok ? 200 : 403, { ok });
}
