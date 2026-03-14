'use strict';

const fs = require('fs');
const path = require('path');
const chokidar = require('chokidar');
const renderer = require('./renderer');

const SERVE_PATH = process.env.SERVE_PATH || process.env.HOME || process.cwd();
const MAX_FILE_SIZE = 1024 * 1024; // 1MB

// watchers: watchPath → { watcher, subscribers: Set<res> }
const watchers = new Map();

// ── Security: prevent path traversal ─────────────────────────────────────────

function safePath(requested) {
  const resolved = path.resolve(requested || SERVE_PATH);
  // Allow access under SERVE_PATH or anywhere if SERVE_PATH is /
  if (SERVE_PATH !== '/' && !resolved.startsWith(SERVE_PATH)) {
    return null;
  }
  return resolved;
}

// ── File tree builder ─────────────────────────────────────────────────────────

function buildTree(dirPath, depth = 0) {
  if (depth > 8) return [];
  let entries;
  try { entries = fs.readdirSync(dirPath, { withFileTypes: true }); } catch { return []; }

  const IGNORE = new Set(['.git', 'node_modules', '__pycache__', '.next', 'dist', 'build', '.venv', 'venv', '.DS_Store']);

  return entries
    .filter(e => !IGNORE.has(e.name) && !e.name.startsWith('.'))
    .sort((a, b) => {
      if (a.isDirectory() !== b.isDirectory()) return a.isDirectory() ? -1 : 1;
      return a.name.localeCompare(b.name);
    })
    .map(e => {
      const fullPath = path.join(dirPath, e.name);
      const isDir = e.isDirectory();
      return {
        name: e.name,
        path: fullPath,
        type: isDir ? 'dir' : 'file',
        ext: isDir ? null : path.extname(e.name).slice(1),
        children: isDir && depth < 2 ? buildTree(fullPath, depth + 1) : undefined,
      };
    });
}

// ── HTTP handler ──────────────────────────────────────────────────────────────

function handleHttp(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const urlPath = url.pathname;

  if (urlPath === '/_files' || urlPath === '/_files/') {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end(renderer.renderFileBrowser());
    return;
  }

  // GET /_files/tree?path=/some/dir
  if (urlPath === '/_files/tree') {
    const dir = safePath(url.searchParams.get('path') || SERVE_PATH);
    if (!dir) { res.writeHead(403); res.end(JSON.stringify({ error: 'Access denied' })); return; }

    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ root: dir, tree: buildTree(dir) }));
    return;
  }

  // GET /_files/content?path=/some/file.js
  if (urlPath === '/_files/content') {
    const filePath = safePath(url.searchParams.get('path'));
    if (!filePath) { res.writeHead(403); res.end(JSON.stringify({ error: 'Access denied' })); return; }

    let stat;
    try { stat = fs.statSync(filePath); } catch {
      res.writeHead(404); res.end(JSON.stringify({ error: 'File not found' }));
      return;
    }

    if (stat.size > MAX_FILE_SIZE) {
      res.writeHead(200, { 'Content-Type': 'application/json', 'x-truncated': 'true' });
      const fd = fs.openSync(filePath, 'r');
      const buf = Buffer.alloc(MAX_FILE_SIZE);
      fs.readSync(fd, buf, 0, MAX_FILE_SIZE, 0);
      fs.closeSync(fd);
      res.end(JSON.stringify({ path: filePath, content: buf.toString('utf8'), truncated: true }));
      return;
    }

    try {
      const content = fs.readFileSync(filePath, 'utf8');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ path: filePath, content, size: stat.size }));
    } catch {
      res.writeHead(400); res.end(JSON.stringify({ error: 'Cannot read file (binary?)' }));
    }
    return;
  }

  // GET /_files/stream?path=/some/dir  — SSE for file changes
  if (urlPath === '/_files/stream') {
    const watchPath = safePath(url.searchParams.get('path') || SERVE_PATH);
    if (!watchPath) { res.writeHead(403); res.end('Access denied'); return; }

    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no',
    });

    const write = (event, data) => {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    write('state', { path: watchPath, ts: Date.now() });

    let entry = watchers.get(watchPath);
    if (!entry) {
      const IGNORE_GLOBS = ['**/.git/**', '**/node_modules/**', '**/__pycache__/**', '**/.next/**'];
      const watcher = chokidar.watch(watchPath, {
        ignored: IGNORE_GLOBS,
        persistent: true,
        ignoreInitial: true,
        depth: 5,
      });
      entry = { watcher, subscribers: new Set() };
      watchers.set(watchPath, entry);

      const emit = (event) => (fp) => {
        for (const sub of entry.subscribers) {
          sub.write(`event: change\ndata: ${JSON.stringify({ event, path: fp, ts: Date.now() })}\n\n`);
        }
      };
      watcher.on('add', emit('add'));
      watcher.on('change', emit('change'));
      watcher.on('unlink', emit('unlink'));
      watcher.on('addDir', emit('addDir'));
      watcher.on('unlinkDir', emit('unlinkDir'));
    }

    entry.subscribers.add(res);

    req.on('close', () => {
      entry.subscribers.delete(res);
      if (entry.subscribers.size === 0) {
        entry.watcher.close();
        watchers.delete(watchPath);
      }
    });
    return;
  }

  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: 'Not found' }));
}

module.exports = { handleHttp };
