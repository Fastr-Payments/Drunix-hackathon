// Vercel serverless function: POST /api/umi relays one UMI call to the sandbox.
// GET /api/umi?op=health checks reachability, GET /api/umi?op=config shows the target.
import { handleUmi } from '../server/umi-proxy.js';

export default async function handler(req, res) {
  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch { body = null; }
  }
  const { status, json } = await handleUmi({ method: req.method, query: req.query || {}, body });
  res.setHeader('Cache-Control', 'no-store');
  res.status(status).json(json);
}
