// Server-side relay to the UMI sandbox, shared by the Vercel function (api/umi.js) and
// the Vite dev server (vite.config.js). Browsers cannot call the sandbox directly (CORS),
// and keeping the call server-side means the base URL is configured in one place.
//
// It is NOT an open proxy: the host comes from UMI_BASE_URL only, endpoints are
// allow-listed, and org / id / query values are pattern-checked.

const DEFAULT_BASE = 'https://sandbox.nfinite.in/umi5000/umi/v1';
const ENDPOINTS = new Set(['ReqTransact', 'ReqIssue', 'ReqQuery', 'ReqSettle', 'ReqManage']);
const ORG_RE = /^org[0-9]{1,2}$/;
const ID_RE = /^[A-Za-z0-9._-]{1,160}$/;
const QUERY_KEYS = new Set(['action', 'type']);
const QUERY_VAL_RE = /^[A-Za-z0-9_-]{1,40}$/;
const USECASE_RE = /^[a-z0-9-]{1,60}$/;
const MAX_BODY = 64 * 1024;

export function umiConfig(env = process.env) {
  return {
    base: (env.UMI_BASE_URL || DEFAULT_BASE).replace(/\/+$/, ''),
    timeoutMs: Number(env.UMI_TIMEOUT_MS) || 25000,
    useCaseId: env.UMI_USECASE_ID || 'dvp-t2bond-001',
  };
}

const fail = (status, error) => ({ status, json: { ok: false, error } });

async function timedFetch(url, init, timeoutMs) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  const t0 = Date.now();
  try {
    const res = await fetch(url, { ...init, signal: ctrl.signal });
    const text = await res.text();
    let data = text;
    try { data = JSON.parse(text); } catch { /* keep text */ }
    return { res, data, ms: Date.now() - t0 };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Handle one relay request.
 * @param {{ method: string, query: Record<string,string>, body: any }} req
 * @returns {Promise<{ status: number, json: any }>}
 */
export async function handleUmi({ method, query, body }, env = process.env) {
  const cfg = umiConfig(env);

  // GET /api/umi?op=config  -> what the server is pointed at
  if (method === 'GET' && query.op === 'config') {
    return { status: 200, json: { ok: true, base: cfg.base, useCaseId: cfg.useCaseId, timeoutMs: cfg.timeoutMs } };
  }

  // GET /api/umi?op=health&org=org1  -> is the UMI service answering at all?
  if (method === 'GET' && query.op === 'health') {
    const org = ORG_RE.test(query.org || '') ? query.org : 'org1';
    const url = `${cfg.base}/${org}`;
    try {
      const { res, ms } = await timedFetch(url, { method: 'GET' }, Math.min(cfg.timeoutMs, 12000));
      // Any answer below 500 means the service itself is up (404/405 on the bare org path is fine).
      return { status: 200, json: { ok: res.status < 500, upstreamStatus: res.status, ms, base: cfg.base } };
    } catch (e) {
      return { status: 200, json: { ok: false, upstreamStatus: null, error: e.name === 'AbortError' ? 'timeout' : String(e.message || e), base: cfg.base } };
    }
  }

  if (method !== 'POST') return fail(405, 'Use POST for UMI calls');

  const { org, endpoint, id, params = {}, payload } = body || {};
  if (!ORG_RE.test(org || '')) return fail(400, 'Invalid org');
  if (!ENDPOINTS.has(endpoint)) return fail(400, 'Endpoint not allowed');
  if (!ID_RE.test(id || '')) return fail(400, 'Invalid id');
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (!QUERY_KEYS.has(k) || !QUERY_VAL_RE.test(String(v))) return fail(400, `Query param not allowed: ${k}`);
    qs.set(k, String(v));
  }
  const useCaseId = USECASE_RE.test(body.useCaseId || '') ? body.useCaseId : cfg.useCaseId;
  const raw = JSON.stringify(payload ?? {});
  if (raw.length > MAX_BODY) return fail(413, 'Payload too large');

  const search = qs.toString();
  const path = `/${org}/${endpoint}/${encodeURIComponent(id)}${search ? `?${search}` : ''}`;
  try {
    const { res, data, ms } = await timedFetch(cfg.base + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'UseCase-Id': useCaseId },
      body: raw,
    }, cfg.timeoutMs);
    return { status: 200, json: { ok: res.ok, upstreamStatus: res.status, ms, path, data } };
  } catch (e) {
    const timeout = e.name === 'AbortError';
    return { status: 200, json: { ok: false, upstreamStatus: null, ms: timeout ? cfg.timeoutMs : null, path, error: timeout ? `timeout after ${cfg.timeoutMs} ms` : String(e.message || e) } };
  }
}
