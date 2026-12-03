// Browser side of the UMI integration. Every call goes to our own relay (/api/umi):
// a Vercel function in production, a Vite middleware in development.

async function relay(init, query = '') {
  let res;
  try {
    res = await fetch(`/api/umi${query}`, { cache: 'no-store', ...init });
  } catch (e) {
    return { ok: false, error: `relay unreachable: ${e.message}` };
  }
  try {
    return await res.json();
  } catch {
    // e.g. a static-only host with no /api function: we get HTML or a 404 page
    return { ok: false, error: `relay not available (HTTP ${res.status}). Deploy with the api/ folder or run npm run dev.` };
  }
}

/** Send one request built by umiRequests(). Resolves to { ok, upstreamStatus, ms, path, data | error }. */
export function callUmi(r) {
  return relay({
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ org: r.org, endpoint: r.endpoint, id: r.id, params: r.params, useCaseId: r.useCaseId, payload: r.payload }),
  });
}

export const umiHealth = (org = 'org1') => relay({ method: 'GET' }, `?op=health&org=${org}`);
export const umiConfig = () => relay({ method: 'GET' }, '?op=config');
