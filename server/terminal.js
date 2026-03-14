'use strict';

const os = require('os');
const { randomUUID } = require('crypto');
const pty = require('node-pty');
const renderer = require('./renderer');

const SHELL = process.env.SHELL || (os.platform() === 'win32' ? 'powershell.exe' : 'bash');
const DEFAULT_CWD = process.env.SERVE_PATH || process.env.HOME || process.cwd();

// sessions: id → { pty, subscribers, cwd, cols, rows, createdAt, lastActive }
const sessions = new Map();

// Reap idle sessions every 5 minutes (idle > 2h)
setInterval(() => {
  const cutoff = Date.now() - 2 * 60 * 60 * 1000;
  for (const [id, s] of sessions) {
    if (s.lastActive < cutoff && s.subscribers.size === 0) {
      try { s.pty.kill(); } catch {}
      sessions.delete(id);
      console.log(`[terminal] reaped idle session ${id}`);
    }
  }
}, 5 * 60 * 1000);

// ── HTTP: serve the terminal UI ───────────────────────────────────────────────

function handleHttp(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const path = url.pathname;

  if (path === '/_term' || path === '/_term/') {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end(renderer.renderTerminal());
    return;
  }

  // List sessions (JSON)
  if (path === '/_term/sessions') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(
      [...sessions.entries()].map(([id, s]) => ({
        id, cwd: s.cwd, cols: s.cols, rows: s.rows,
        subscribers: s.subscribers.size,
        createdAt: s.createdAt,
        lastActive: s.lastActive,
      }))
    ));
    return;
  }

  res.writeHead(404); res.end('Not found');
}

// ── WebSocket: terminal sessions ──────────────────────────────────────────────

function handleConnection(ws, req) {
  const url = new URL(req.url, 'http://localhost');
  let session = null;

  ws.on('message', (raw, isBinary) => {
    if (isBinary && session) {
      // Binary frames = raw input to PTY
      session.pty.write(raw.toString());
      session.lastActive = Date.now();
      return;
    }

    let msg;
    try { msg = JSON.parse(raw.toString()); } catch { return; }
    session && (session.lastActive = Date.now());

    if (msg.type === 'create') {
      const id = randomUUID();
      const cwd = msg.cwd || DEFAULT_CWD;
      const cols = msg.cols || 80;
      const rows = msg.rows || 24;

      const ptyProc = pty.spawn(SHELL, [], {
        name: 'xterm-256color',
        cols, rows, cwd,
        env: { ...process.env, TERM: 'xterm-256color', COLORTERM: 'truecolor' },
      });

      session = {
        id, pty: ptyProc,
        subscribers: new Set([ws]),
        cwd, cols, rows,
        createdAt: Date.now(),
        lastActive: Date.now(),
      };
      sessions.set(id, session);

      ptyProc.onData(data => {
        const buf = Buffer.from(data);
        for (const sub of session.subscribers) {
          if (sub.readyState === sub.OPEN) sub.send(buf);
        }
      });

      ptyProc.onExit(({ exitCode }) => {
        for (const sub of session.subscribers) {
          if (sub.readyState === sub.OPEN) {
            sub.send(JSON.stringify({ type: 'exit', code: exitCode }));
          }
        }
        sessions.delete(id);
      });

      ws.send(JSON.stringify({ type: 'created', id, cwd, cols, rows }));
      console.log(`[terminal] created session ${id} pid=${ptyProc.pid} cwd=${cwd}`);
      return;
    }

    if (msg.type === 'attach') {
      const s = sessions.get(msg.id);
      if (!s) {
        ws.send(JSON.stringify({ type: 'error', message: 'session not found' }));
        return;
      }
      session = s;
      session.subscribers.add(ws);
      ws.send(JSON.stringify({ type: 'attached', id: s.id, cwd: s.cwd, cols: s.cols, rows: s.rows }));
      return;
    }

    if (msg.type === 'resize' && session) {
      const cols = Math.max(1, msg.cols || 80);
      const rows = Math.max(1, msg.rows || 24);
      session.pty.resize(cols, rows);
      session.cols = cols;
      session.rows = rows;
      return;
    }

    if (msg.type === 'input' && session) {
      session.pty.write(msg.data);
      return;
    }
  });

  ws.on('close', () => {
    if (session) {
      session.subscribers.delete(ws);
    }
  });
}

module.exports = { handleHttp, handleConnection };
