import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { WebSocketServer } from 'ws';
import { IMAGE_MIME } from './media.js';
import { logger } from './lib/log.js';

const log = logger('http');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.txt': 'text/plain; charset=utf-8',
};

function sendJson(res, status, body) {
  res.writeHead(status, { 'Content-Type': MIME['.json'], 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

function readBody(req, limit = 64 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) {
        reject(Object.assign(new Error('too large'), { status: 413 }));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

/**
 * HTTP + WebSocket server for the kiosk UI. Binds to localhost only: the UI
 * runs on the Pi itself, and hooks come from local services.
 */
export function createServer({ cfg, store, media, onCommand, hooks }) {
  const uiDir = path.resolve(cfg.uiDir);

  async function handleApi(req, res, url) {
    const q = url.searchParams;
    if (req.method === 'GET' && url.pathname === '/api/state') return sendJson(res, 200, store.get());
    if (req.method === 'GET' && url.pathname === '/api/roots') {
      return sendJson(res, 200, media.roots().map(({ id, label, kind }) => ({ id, label, kind })));
    }
    if (req.method === 'GET' && url.pathname === '/api/list') {
      return sendJson(res, 200, media.list(q.get('root'), q.get('path') ?? ''));
    }
    if (req.method === 'GET' && url.pathname === '/api/file') {
      const { abs } = media.resolve(q.get('root'), q.get('path') ?? '');
      const mime = IMAGE_MIME[path.extname(abs).slice(1).toLowerCase()];
      if (!mime) return sendJson(res, 415, { error: 'Tylko obrazy' });
      res.writeHead(200, { 'Content-Type': mime, 'Cache-Control': 'max-age=3600' });
      fs.createReadStream(abs).on('error', () => res.destroy()).pipe(res);
      return undefined;
    }
    if (req.method === 'POST' && url.pathname === '/api/hook/spotify') {
      const body = JSON.parse((await readBody(req)) || '{}');
      hooks.spotify(body);
      return sendJson(res, 200, { ok: true });
    }
    if (req.method === 'POST' && url.pathname === '/api/hook/airplay') {
      hooks.airplay(q.get('event'));
      return sendJson(res, 200, { ok: true });
    }
    if (req.method === 'POST' && url.pathname === '/api/command') {
      const body = JSON.parse((await readBody(req)) || '{}');
      await onCommand(body);
      return sendJson(res, 200, { ok: true });
    }
    return sendJson(res, 404, { error: 'not found' });
  }

  function handleStatic(req, res, url) {
    let rel = decodeURIComponent(url.pathname);
    if (rel === '/' || rel === '') rel = '/index.html';
    const file = path.resolve(uiDir, '.' + rel);
    if (!file.startsWith(uiDir + path.sep)) {
      res.writeHead(403).end();
      return;
    }
    fs.stat(file, (err, st) => {
      if (err || !st.isFile()) {
        res.writeHead(404).end('not found');
        return;
      }
      res.writeHead(200, {
        'Content-Type': MIME[path.extname(file)] ?? 'application/octet-stream',
        'Cache-Control': path.extname(file) === '.woff2' ? 'max-age=86400' : 'no-cache',
      });
      fs.createReadStream(file).pipe(res);
    });
  }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    try {
      if (url.pathname.startsWith('/api/')) await handleApi(req, res, url);
      else handleStatic(req, res, url);
    } catch (err) {
      const status = err.status ?? (err instanceof SyntaxError ? 400 : 500);
      if (status === 500) log.error(err);
      if (!res.headersSent) sendJson(res, status, { error: err.message });
    }
  });

  const wss = new WebSocketServer({ server, path: '/ws' });
  wss.on('connection', (ws) => {
    ws.send(JSON.stringify({ type: 'state', state: store.get() }));
    ws.on('message', async (data) => {
      try {
        await onCommand(JSON.parse(String(data)));
      } catch (err) {
        log.warn(`command failed: ${err.message}`);
        store.set('message', { text: err.message, at: Date.now() });
      }
    });
  });

  const broadcast = (msg) => {
    const text = JSON.stringify(msg);
    for (const ws of wss.clients) if (ws.readyState === 1) ws.send(text);
  };
  store.on('change', (state) => broadcast({ type: 'state', state }));

  server.listen(cfg.port, cfg.host, () => log.info(`UI on http://${cfg.host}:${cfg.port}/`));
  return { server, broadcast };
}
