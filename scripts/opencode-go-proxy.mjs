#!/usr/bin/env node
/**
 * Proxy lokal OpenCode Go untuk fitur "Tanya AI" di Philia Tracker.
 *
 * Kenapa perlu proxy?
 * - Endpoint OpenCode (https://opencode.ai/zen/...) tidak melayani preflight CORS
 *   browser dan mewajibkan header `x-opencode-session` + User-Agent client.
 * - Proxy ini jalan di 127.0.0.1:41938, meneruskan request ke opencode.ai/zen/...,
 *   menambahkan header yang diminta, dan otomatis membaca API key OpenCode Go
 *   dari database OpenCode lokal (~/.local/share/opencode/opencode.db).
 *
 * Jalankan manual:
 *   node scripts/opencode-go-proxy.mjs
 *
 * Env opsional:
 *   OPENCODE_GO_PROXY_PORT (default 41938)
 *   OPENCODE_GO_API_KEY    (override key dari DB)
 *   OPENCODE_DB_PATH       (default ~/.local/share/opencode/opencode.db)
 */

import http from 'node:http';
import https from 'node:https';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

const PORT = Number(process.env.OPENCODE_GO_PROXY_PORT || 41938);
const HOST = '127.0.0.1';
const UPSTREAM_HOST = 'opencode.ai';
const USER_AGENT = 'philia-tracker/1.0';
const OPENCODE_DB =
  process.env.OPENCODE_DB_PATH ||
  path.join(os.homedir(), '.local', 'share', 'opencode', 'opencode.db');
const STATE_DIR = path.join(
  process.env.XDG_STATE_HOME || path.join(os.homedir(), '.local', 'state'),
  'philia-opencode-go-proxy'
);
const SESSION_FILE = path.join(STATE_DIR, 'session-id');

function loadSessionId() {
  if (process.env.OPENCODE_GO_SESSION_ID) {
    return process.env.OPENCODE_GO_SESSION_ID.trim();
  }
  try {
    const existing = fs.readFileSync(SESSION_FILE, 'utf8').trim();
    if (existing) return existing;
  } catch {
    // belum ada, buat baru
  }
  const id = `philia-${crypto.randomUUID()}`;
  try {
    fs.mkdirSync(STATE_DIR, { recursive: true });
    fs.writeFileSync(SESSION_FILE, id, { mode: 0o600 });
  } catch {
    // tetap pakai id di memori
  }
  return id;
}

const SESSION_ID = loadSessionId();

function readKeyFromOpenCodeDb() {
  try {
    if (!fs.existsSync(OPENCODE_DB)) return '';
    const db = new DatabaseSync(OPENCODE_DB, { readOnly: true });
    try {
      const row =
        db
          .prepare(
            "select value from credential where integration_id = 'opencode-go' and active = 1 order by time_updated desc limit 1"
          )
          .get() ||
        db
          .prepare(
            "select value from credential where integration_id = 'opencode-go' order by time_updated desc limit 1"
          )
          .get();
      if (row && row.value) {
        const parsed = JSON.parse(String(row.value));
        if (parsed && typeof parsed.key === 'string' && parsed.key.trim()) {
          return parsed.key.trim();
        }
      }
    } finally {
      db.close();
    }
  } catch {
    // DB terkunci / format berubah -> biar fallback ke Authorization dari browser
  }
  return '';
}

let dbKeyCache = '';
let dbKeyCachedAt = 0;

function resolveApiKey(req) {
  if (process.env.OPENCODE_GO_API_KEY && process.env.OPENCODE_GO_API_KEY.trim()) {
    return process.env.OPENCODE_GO_API_KEY.trim();
  }
  if (!dbKeyCache || Date.now() - dbKeyCachedAt > 15_000) {
    const fromDb = readKeyFromOpenCodeDb();
    dbKeyCache = fromDb;
    dbKeyCachedAt = Date.now();
  }
  if (dbKeyCache) return dbKeyCache;

  const auth = String(req.headers.authorization || '');
  const m = auth.match(/^Bearer\s+(.+)$/i);
  return m ? m[1].trim() : '';
}

function getCorsHeaders(req) {
  const origin = req.headers.origin || '*';
  const requestedHeaders =
    req.headers['access-control-request-headers'] ||
    'content-type, authorization, x-opencode-session';
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': String(requestedHeaders),
    'Access-Control-Allow-Private-Network': 'true',
    'Access-Control-Max-Age': '600',
    Vary: 'Origin',
  };
}

function sendJson(req, res, status, data) {
  if (res.writableEnded) return;
  res.writeHead(status, {
    ...getCorsHeaders(req),
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(data));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > 2 * 1024 * 1024) {
        reject(new Error('body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function proxyToOpenCode(req, res, upstreamPath, body) {
  const apiKey = resolveApiKey(req);
  const headers = {
    'Content-Type': req.headers['content-type'] || 'application/json',
    'User-Agent': USER_AGENT,
    Accept: req.headers.accept || '*/*',
  };
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }
  if (upstreamPath.startsWith('/zen/go/')) {
    headers['x-opencode-session'] =
      String(req.headers['x-opencode-session'] || '').trim() || SESSION_ID;
  }
  if (body.length > 0 || req.method === 'POST') {
    headers['Content-Length'] = String(body.length);
  }

  const upstreamReq = https.request(
    {
      hostname: UPSTREAM_HOST,
      port: 443,
      path: upstreamPath,
      method: req.method,
      headers,
    },
    (upstreamRes) => {
      const status = upstreamRes.statusCode || 502;
      const outHeaders = {
        ...getCorsHeaders(req),
        'Content-Type':
          upstreamRes.headers['content-type'] || 'application/json; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        'X-Accel-Buffering': 'no',
      };
      res.writeHead(status, outHeaders);
      upstreamRes.pipe(res);
      upstreamRes.on('error', () => {
        if (!res.writableEnded) res.end();
      });
    }
  );

  upstreamReq.setTimeout(120_000, () => {
    upstreamReq.destroy(new Error('upstream timeout'));
  });

  upstreamReq.on('error', (err) => {
    if (res.headersSent) {
      if (!res.writableEnded) res.end();
      return;
    }
    sendJson(req, res, 502, {
      error: {
        message: `Proxy OpenCode Go gagal terhubung ke opencode.ai: ${String(
          (err && err.message) || err
        )}`,
      },
    });
  });

  res.on('close', () => {
    if (!res.writableEnded) upstreamReq.destroy();
  });

  if (body.length > 0) upstreamReq.write(body);
  upstreamReq.end();
}

const server = http.createServer(async (req, res) => {
  try {
    const parsed = new URL(req.url || '/', `http://${HOST}:${PORT}`);
    const reqPath = parsed.pathname || '/';

    if (req.method === 'OPTIONS') {
      res.writeHead(204, getCorsHeaders(req));
      res.end();
      return;
    }

    if (req.method === 'GET' && reqPath === '/health') {
      sendJson(req, res, 200, {
        ok: true,
        service: 'philia-opencode-go-proxy',
        upstream: `https://${UPSTREAM_HOST}`,
        hasKey: Boolean(resolveApiKey(req)),
        port: PORT,
      });
      return;
    }

    if (!reqPath.startsWith('/zen/')) {
      sendJson(req, res, 404, {
        error: { message: 'Hanya path /zen/... yang diizinkan lewat proxy ini.' },
      });
      return;
    }

    if (req.method !== 'POST' && req.method !== 'GET') {
      sendJson(req, res, 405, { error: { message: 'Method tidak didukung.' } });
      return;
    }

    let body = Buffer.alloc(0);
    if (req.method === 'POST') {
      try {
        body = await readBody(req);
      } catch (err) {
        sendJson(req, res, 413, {
          error: { message: String((err && err.message) || err) },
        });
        return;
      }
    }

    if (!resolveApiKey(req)) {
      sendJson(req, res, 401, {
        error: {
          message:
            'API key OpenCode Go tidak ditemukan. Login dulu di OpenCode (opencode auth login) atau tempel key oc_sk_... di pengaturan Tanya AI.',
        },
      });
      return;
    }

    proxyToOpenCode(req, res, `${parsed.pathname}${parsed.search}`, body);
  } catch (err) {
    sendJson(req, res, 500, {
      error: { message: `Proxy error: ${String((err && err.message) || err)}` },
    });
  }
});

server.on('error', (err) => {
  console.error(`[opencode-go-proxy] gagal start di ${HOST}:${PORT}:`, err.message);
  process.exit(1);
});

server.listen(PORT, HOST, () => {
  console.log(
    `[opencode-go-proxy] jalan di http://${HOST}:${PORT} -> https://${UPSTREAM_HOST}/zen/...`
  );
});
