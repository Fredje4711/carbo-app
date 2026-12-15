const DEFAULT_ALLOWED_ORIGINS = [
  "https://carbo-app.vercel.app",
  "https://fredje4711.github.io",
];

const VERCEL_TEAM_SUFFIX = "-fredje4711-gmailcoms-projects.vercel.app";

const buckets = new Map();

export function allowedOrigins() {
  const configured = (process.env.ALLOWED_ORIGINS || "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

  return new Set([...DEFAULT_ALLOWED_ORIGINS, ...configured]);
}

export function applyCors(req, res) {
  const origin = req.headers.origin;
  const allowed = allowedOrigins();

  if (origin && (allowed.has(origin) || isTrustedVercelPreview(origin))) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
  }

  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-Scanner-Action");
  res.setHeader("Access-Control-Expose-Headers", "Retry-After, X-RateLimit-Remaining, X-RateLimit-Reset");
  res.setHeader("Access-Control-Max-Age", "86400");
}

export function isOriginAllowed(req) {
  const origin = req.headers.origin;
  return !origin || allowedOrigins().has(origin) || isTrustedVercelPreview(origin);
}

export function isTrustedVercelPreview(origin) {
  try {
    const url = new URL(origin);
    return url.protocol === "https:"
      && url.hostname.startsWith("carbo-")
      && url.hostname.endsWith(VERCEL_TEAM_SUFFIX);
  } catch {
    return false;
  }
}

export function clientIp(req) {
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.trim()) {
    return forwarded.split(",")[0].trim();
  }
  return req.socket?.remoteAddress || "unknown";
}

export function checkRateLimit(key, { limit, windowMs }) {
  const now = Date.now();
  if (buckets.size > 1000) {
    for (const [bucketKey, bucket] of buckets) {
      if (bucket.resetAt <= now) buckets.delete(bucketKey);
    }
  }

  const current = buckets.get(key);
  if (!current || current.resetAt <= now) {
    const next = { count: 1, resetAt: now + windowMs };
    buckets.set(key, next);
    return { allowed: true, remaining: limit - 1, resetAt: next.resetAt };
  }

  current.count += 1;
  return {
    allowed: current.count <= limit,
    remaining: Math.max(0, limit - current.count),
    resetAt: current.resetAt,
  };
}

export function setRateLimitHeaders(res, result) {
  res.setHeader("X-RateLimit-Remaining", String(result.remaining));
  res.setHeader("X-RateLimit-Reset", String(Math.ceil(result.resetAt / 1000)));
  if (!result.allowed) res.setHeader("Retry-After", String(Math.max(1, Math.ceil((result.resetAt - Date.now()) / 1000))));
}

export function reportProviderError(operation, response, data) {
  const { code, type } = data?.error || {};
  const quota = [code, type].some(value =>
    ['credit_balance_exhausted', 'insufficient_quota', 'billing_hard_limit_reached'].includes(value));
  const reason = quota ? 'quota' : response.status === 429 ? 'rate_limit_or_busy' : 'provider_error';
  console.error('OpenAI service error', {
    operation, status: response.status, reason,
    code: ['credit_balance_exhausted', 'insufficient_quota', 'billing_hard_limit_reached', 'rate_limit_exceeded'].includes(code) ? code : undefined,
    requestId: response.headers?.get?.('x-request-id')
  });
  return quota;
}

export function sendJson(res, status, payload) {
  res.setHeader("Cache-Control", "no-store");
  res.recordUsage?.(status, payload);
  res.status(status).json(payload);
}

export function extractResponseText(data) {
  if (typeof data?.output_text === "string") return data.output_text;

  for (const item of data?.output || []) {
    for (const content of item?.content || []) {
      if (content?.type === "output_text" && typeof content.text === "string") {
        return content.text;
      }
    }
  }

  return "";
}
