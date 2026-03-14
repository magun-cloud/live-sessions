'use strict';

const http = require('http');
const { WebSocketServer } = require('ws');

const terminal = require('./terminal');
const filebrowser = require('./filebrowser');
const deploy = require('./deploy');

const PORT = parseInt(process.env.PORT || '4000');
const BASE_DOMAIN = process.env.BASE_DOMAIN || 'localhost';
const AUTH_TOKEN = process.env.AUTH_TOKEN || '';

// ── Auth ─────────────────────────────────────────────────────────────────────

function checkAuth(req) {
  if (!AUTH_TOKEN) return true;
  const auth = req.headers['authorization'] || '';
  if (auth === `Bearer ${AUTH_TOKEN}`) return true;
  const url = new URL(req.url, 'http://localhost');
  if (url.searchParams.get('token') === AUTH_TOKEN) return true;
  return false;
}

// ── Subdomain extraction ──────────────────────────────────────────────────────

function extractSubdomain(host) {
  if (!host) return null;
  const h = host.split(':')[0]; // strip port
  if (h === BASE_DOMAIN || h === `www.${BASE_DOMAIN}`) return null;
  const parts = h.split('.');
  const baseParts = BASE_DOMAIN.split('.');
  if (parts.length <= baseParts.length) return null;
  return parts.slice(0, parts.length - baseParts.length).join('.');
}

// ── Reverse proxy to deployed container ──────────────────────────────────────

function proxyToContainer(req, res, port) {
  const options = {
    hostname: '127.0.0.1',
    port,
    path: req.url,
    method: req.method,
    headers: { ...req.headers, host: `localhost:${port}` },
  };

  const proxy = http.request(options, (proxyRes) => {
    res.writeHead(proxyRes.statusCode, proxyRes.headers);
    proxyRes.pipe(res);
  });

  proxy.on('error', () => {
    res.writeHead(502);
    res.end(JSON.stringify({ error: 'Container not reachable' }));
  });

  req.pipe(proxy);
}

// ── HTTP Server ───────────────────────────────────────────────────────────────

const server = http.createServer((req, res) => {
  const host = req.headers.host || '';
  const subdomain = extractSubdomain(host);
  const url = new URL(req.url, 'http://localhost');
  const path = url.pathname;

  // CORS for API calls
  res.setHeader('Access-Control-Allow-Origin', '*');
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    res.writeHead(204); res.end();
    return;
  }

  // Health check
  if (path === '/health' || path === '/') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, deployments: deploy.count(), version: '1.0.0' }));
    return;
  }

  // Feature namespaces (protected)
  if (path.startsWith('/_term')) {
    if (!checkAuth(req)) { res.writeHead(401); res.end('Unauthorized'); return; }
    terminal.handleHttp(req, res);
    return;
  }

  if (path.startsWith('/_files')) {
    if (!checkAuth(req)) { res.writeHead(401); res.end('Unauthorized'); return; }
    filebrowser.handleHttp(req, res);
    return;
  }

  if (path.startsWith('/_deploy')) {
    if (!checkAuth(req)) { res.writeHead(401); res.end('Unauthorized'); return; }
    deploy.handleHttp(req, res);
    return;
  }

  // Deployed container proxy
  if (subdomain) {
    const dep = deploy.get(subdomain);
    if (dep) {
      proxyToContainer(req, res, dep.port);
      return;
    }
  }

  res.writeHead(404, { 'Content-Type': 'text/html' });
  res.end(`<!DOCTYPE html><html><head><title>404 — magun</title>
<style>body{background:#0d1117;color:#8b949e;font-family:monospace;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;}
.box{text-align:center;}.logo{color:#7c3aed;font-size:24px;font-weight:bold;margin-bottom:16px;}.code{font-size:64px;color:#30363d;}</style></head>
<body><div class="box"><div class="logo">magun-live</div><div class="code">404</div><p>No tunnel or deployment found for <b>${subdomain || host}</b></p></div></body></html>`);
});

// ── WebSocket upgrade ─────────────────────────────────────────────────────────

const wss = new WebSocketServer({ noServer: true });

server.on('upgrade', (req, socket, head) => {
  const url = new URL(req.url, 'http://localhost');
  if (!url.pathname.startsWith('/_term/ws')) {
    socket.destroy();
    return;
  }
  if (!checkAuth(req)) {
    socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
    socket.destroy();
    return;
  }
  wss.handleUpgrade(req, socket, head, (ws) => {
    terminal.handleConnection(ws, req);
  });
});

// ── Start ─────────────────────────────────────────────────────────────────────

server.listen(PORT, () => {
  console.log(`\n  \x1b[35m■\x1b[0m magun-live-sessions`);
  console.log(`  \x1b[2mserver\x1b[0m  → http://localhost:${PORT}`);
  console.log(`  \x1b[2mterminal\x1b[0m → http://localhost:${PORT}/_term`);
  console.log(`  \x1b[2mfiles\x1b[0m   → http://localhost:${PORT}/_files`);
  console.log(`  \x1b[2mdeploy\x1b[0m  → http://localhost:${PORT}/_deploy`);
  if (AUTH_TOKEN) console.log(`  \x1b[2mtoken\x1b[0m   → ${AUTH_TOKEN}`);
  console.log();
});
