import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { handleUmi } from './server/umi-proxy.js';

// Serves /api/umi during `npm run dev` / `npm run preview`, with the same code as the
// Vercel function in api/umi.js, so live UMI calls work locally too.
function umiApi(env) {
  // returns nothing on purpose: a function returned from configureServer is treated as a post-hook
  const mount = (server) => { server.middlewares.use('/api/umi', (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    let raw = '';
    req.on('data', (c) => { raw += c; if (raw.length > 70000) req.destroy(); });
    req.on('end', async () => {
      let body = null;
      try { body = raw ? JSON.parse(raw) : null; } catch { body = null; }
      const { status, json } = await handleUmi({ method: req.method, query: Object.fromEntries(url.searchParams), body }, env);
      res.statusCode = status;
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Cache-Control', 'no-store');
      res.end(JSON.stringify(json));
    });
  }); };
  return { name: 'umi-api', configureServer: mount, configurePreviewServer: mount };
}

export default defineConfig(({ mode }) => {
  const env = { ...process.env, ...loadEnv(mode, process.cwd(), 'UMI_') };
  return { plugins: [react(), tailwindcss(), umiApi(env)] };
});
