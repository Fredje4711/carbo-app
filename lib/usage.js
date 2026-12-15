import { put } from '@vercel/blob';
import { waitUntil } from '@vercel/functions';

export function usageKind(req, service, env = process.env) {
  if (env.VERCEL_ENV !== 'production' || req.method !== 'POST' ||
    !['https://carbo-app.vercel.app', 'https://fredje4711.github.io'].includes(req.headers.origin)) return;
  const kind = req.headers['x-scanner-action'];
  // Clients before action reporting send no header. Never infer the photo source.
  if (kind === undefined) {
    const ua = req.headers['user-agent'] || '';
    if (!/Android|iPhone|iPad|iPod|Mobile\//i.test(ua) || /Windows/i.test(ua)) return;
    return service === 'analysis' ? 'unknown' : 'speech';
  }
  if (kind === 'exclude') return;
  if ((service === 'analysis' ? ['camera','file','again','unknown'] : ['speech']).includes(kind)) return kind;
}

// Estimate only when the default model reports token counts. Unit: billionths of USD.
export function estimate(kind, usage, env = process.env) {
  const input = usage?.input_tokens, output = usage?.output_tokens;
  if (![input,output].every(n => Number.isSafeInteger(n) && n >= 0)) return 'na';
  if (kind === 'speech') {
    const audio = usage.input_token_details?.audio_tokens;
    if (env.OPENAI_TRANSCRIPTION_MODEL || !Number.isInteger(audio) || audio < 0 || audio > input) return 'na';
    return audio * 3000 + (input - audio) * 1250 + output * 5000;
  }
  if (env.OPENAI_VISION_MODEL) return 'na';
  const cached = usage.input_tokens_details?.cached_tokens || 0;
  if (!Number.isInteger(cached) || cached < 0 || cached > input) return 'na';
  return input * 150 - cached * 75 + output * 600;
}

export function observe(req, res, service, env = process.env, save = put, defer = waitUntil) {
  const kind = usageKind(req, service, env);
  if (!kind || !env.BLOB_READ_WRITE_TOKEN) return {};
  const start = Date.now();
  const info = {};
  res.recordUsage = (status, payload) => {
    try {
      const result = status === 200 ? (payload.analysis?.meal_detected === false || kind === 'speech' && !payload.text ? 'empty' : 'ok')
        : info.quota ? 'quota' : info.upstream ? 'api' + info.upstream : 'http' + status;
      const name = ['usage/v1/' + start, kind, result, Date.now() - start, estimate(kind, info.tokens, env)].join('_');
      defer(save(name + '.txt', '1', { access: 'private', addRandomSuffix: true,
        token: env.BLOB_READ_WRITE_TOKEN, abortSignal: AbortSignal.timeout(6000) })
        .catch(() => console.warn('Telling niet opgeslagen')));
    } catch { console.warn('Telling niet gestart'); }
  };
  return info;
}
