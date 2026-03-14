#!/usr/bin/env node
'use strict';

const https = require('https');
const http = require('http');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { execSync, spawn } = require('child_process');

const VERSION = '1.0.0';

// ── Argument parsing ──────────────────────────────────────────────────────────

const args = process.argv.slice(2);

if (args.includes('--help') || args.includes('-h')) {
  console.log(`
  \x1b[35mmdeploy\x1b[0m v${VERSION} — deploy to magun-live-sessions

  Usage:
    mdeploy [directory]                  Deploy current (or given) directory
    mdeploy --ttl <seconds>              Time-to-live (default: 7200 = 2h)
    mdeploy --subdomain <name>           Request specific subdomain
    mdeploy --server <url>               Deploy server URL
    mdeploy --token <token>              Auth token
    mdeploy --env <KEY=VALUE>            Pass env var (repeatable)
    mdeploy --json                       Machine-readable JSON output
    mdeploy --stop <subdomain>           Stop a running deployment
    mdeploy --list                       List active deployments
    mdeploy --version                    Show version

  Environment:
    MDEPLOY_SERVER    Server base URL   (e.g. https://magun.cloud)
    MDEPLOY_TOKEN     Auth token

  Examples:
    mdeploy                              Deploy current directory for 2 hours
    mdeploy --ttl 3600                   Deploy for 1 hour
    mdeploy --subdomain myapi            Use myapi.your-domain.com
    mdeploy --env PORT=8080              Set PORT env var in container
    mdeploy --json                       JSON output for AI/scripting
`);
  process.exit(0);
}

if (args.includes('--version') || args.includes('-v')) {
  console.log(VERSION);
  process.exit(0);
}

function getArg(flag, def = null) {
  const i = args.indexOf(flag);
  return i !== -1 && args[i + 1] ? args[i + 1] : def;
}

function getAllArgs(flag) {
  const vals = [];
  args.forEach((a, i) => { if (a === flag && args[i + 1]) vals.push(args[i + 1]); });
  return vals;
}

const jsonMode = args.includes('--json');
const SERVER = (getArg('--server') || process.env.MDEPLOY_SERVER || 'http://localhost:4000').replace(/\/$/, '');
const TOKEN = getArg('--token') || process.env.MDEPLOY_TOKEN || '';
const TTL = parseInt(getArg('--ttl', '7200'));
const SUBDOMAIN = getArg('--subdomain', '');
const ENV_VARS = getAllArgs('--env');
const DIR = args.find(a => !a.startsWith('--') && a !== args[args.indexOf('--server') + 1] && a !== args[args.indexOf('--token') + 1] && a !== args[args.indexOf('--ttl') + 1] && a !== args[args.indexOf('--subdomain') + 1] && a !== args[args.indexOf('--env') + 1]) || process.cwd();

// ── Output helpers ────────────────────────────────────────────────────────────

function emit(type, data) {
  if (jsonMode) {
    console.log(JSON.stringify({ type, ts: Date.now(), ...data }));
  }
}

function log(msg, color = '') {
  if (!jsonMode) {
    const c = { green: '\x1b[32m', yellow: '\x1b[33m', red: '\x1b[31m', cyan: '\x1b[36m', dim: '\x1b[2m', reset: '\x1b[0m' };
    const col = c[color] || '';
    console.log(`  ${col}${msg}${c.reset}`);
  }
}

function logBanner() {
  if (jsonMode) return;
  console.log(`\n  \x1b[35m■\x1b[0m \x1b[1mmdeploy\x1b[0m v${VERSION}`);
  console.log(`  \x1b[2mserver\x1b[0m  ${SERVER}`);
  console.log(`  \x1b[2mdir\x1b[0m     ${path.resolve(DIR)}`);
  console.log(`  \x1b[2mttl\x1b[0m     ${TTL}s (${Math.round(TTL / 3600 * 10) / 10}h)`);
  if (SUBDOMAIN) console.log(`  \x1b[2mname\x1b[0m    ${SUBDOMAIN}`);
  console.log();
}

// ── Stop / List commands ──────────────────────────────────────────────────────

if (args.includes('--stop')) {
  const sub = getArg('--stop');
  if (!sub) { console.error('Usage: mdeploy --stop <subdomain>'); process.exit(1); }
  const url = new URL(`/_deploy/${sub}`, SERVER);
  const req = (url.protocol === 'https:' ? https : http).request(url, { method: 'DELETE', headers: { 'Authorization': `Bearer ${TOKEN}` } }, (res) => {
    let body = '';
    res.on('data', d => body += d);
    res.on('end', () => {
      const data = JSON.parse(body);
      if (data.ok) { log(`Stopped ${sub}`, 'green'); } else { log(data.error, 'red'); }
    });
  });
  req.on('error', e => { console.error(e.message); process.exit(1); });
  req.end();
  return;
}

if (args.includes('--list')) {
  const url = new URL('/_deploy', SERVER);
  (url.protocol === 'https:' ? https : http).get(url, { headers: { 'Authorization': `Bearer ${TOKEN}` } }, (res) => {
    let body = '';
    res.on('data', d => body += d);
    res.on('end', () => {
      const data = JSON.parse(body);
      if (jsonMode) { console.log(JSON.stringify(data)); return; }
      if (!data.deployments.length) { log('No active deployments', 'dim'); return; }
      console.log();
      for (const d of data.deployments) {
        log(`${d.subdomain}  →  ${d.url}  [${d.projectType}]  ${d.ttlRemaining}s left`, 'cyan');
      }
      console.log();
    });
  }).on('error', e => { console.error(e.message); process.exit(1); });
  return;
}

// ── Main deploy flow ──────────────────────────────────────────────────────────

const resolvedDir = path.resolve(DIR);

if (!fs.existsSync(resolvedDir)) {
  console.error(`Directory not found: ${resolvedDir}`);
  process.exit(1);
}

logBanner();
emit('packaging', { dir: resolvedDir });
log('Packaging project...', 'dim');

// ── Create tar.gz of directory ────────────────────────────────────────────────

const IGNORE = ['node_modules', '.git', '.next', 'dist', 'build', '__pycache__', '.venv', 'venv', '*.log', '.env.local', '.DS_Store', 'target', '*.tmp'];

// Use system tar for packaging (reliable, handles large dirs)
const tarArgs = ['--exclude=node_modules', '--exclude=.git', '--exclude=.next', '--exclude=dist', '--exclude=build', '--exclude=__pycache__', '--exclude=.venv', '--exclude=target', '-czf', '-', '-C', resolvedDir, '.'];

let totalBytes = 0;

const tarProc = spawn('tar', tarArgs, { stdio: ['inherit', 'pipe', 'pipe'] });

tarProc.stderr.on('data', (d) => {
  if (!jsonMode) process.stderr.write(d);
});

// ── Upload via HTTP/HTTPS ─────────────────────────────────────────────────────

const uploadUrl = new URL('/_deploy/upload', SERVER);
uploadUrl.searchParams.set('ttl', TTL);
if (SUBDOMAIN) uploadUrl.searchParams.set('subdomain', SUBDOMAIN);
ENV_VARS.forEach(e => uploadUrl.searchParams.append('env', e));

const protocol = uploadUrl.protocol === 'https:' ? https : http;

const uploadReq = protocol.request(uploadUrl, {
  method: 'POST',
  headers: {
    'Authorization': `Bearer ${TOKEN}`,
    'Content-Type': 'application/octet-stream',
    'Transfer-Encoding': 'chunked',
  },
}, (res) => {
  // Parse SSE stream from server
  let buf = '';

  res.on('data', (chunk) => {
    buf += chunk.toString();
    const parts = buf.split('\n\n');
    buf = parts.pop(); // incomplete

    for (const part of parts) {
      let event = 'message', data = '';
      for (const line of part.split('\n')) {
        if (line.startsWith('event: ')) event = line.slice(7);
        if (line.startsWith('data: ')) data = line.slice(6);
      }
      if (!data) continue;

      try {
        const obj = JSON.parse(data);
        emit(event, obj);

        switch (event) {
          case 'started':    log(`Upload received. Deploying as ${obj.subdomain}...`, 'dim'); break;
          case 'extracting': log('Extracting...', 'dim'); break;
          case 'detected':   log(`Detected: ${obj.type} (port ${obj.port})`, 'cyan'); break;
          case 'dockerfile': log(obj.generated ? `Generated Dockerfile for ${obj.type}` : 'Using existing Dockerfile', 'dim'); break;
          case 'building':   log('Building Docker image...', 'dim'); break;
          case 'log':        if (!jsonMode) process.stdout.write('\x1b[2m  ' + obj.msg + '\x1b[0m\n'); break;
          case 'built':      log('Image built ✓', 'green'); break;
          case 'starting':   log('Starting container...', 'dim'); break;
          case 'deployed': {
            const url = obj.url;
            if (!jsonMode) {
              console.log(`\n  \x1b[32m✓ Deployed!\x1b[0m`);
              console.log(`\n  \x1b[1m${url}\x1b[0m`);
              console.log(`  \x1b[2mtype\x1b[0m    ${obj.projectType}`);
              console.log(`  \x1b[2mttl\x1b[0m     ${obj.ttl}s (auto-cleanup at ${new Date(obj.expiresAt).toLocaleTimeString()})`);
              console.log(`  \x1b[2mstop\x1b[0m    mdeploy --stop ${obj.subdomain}`);
              console.log();
            }
            break;
          }
          case 'error':
            log(`Error: ${obj.message}`, 'red');
            emit('error', obj);
            process.exit(1);
        }
      } catch {}
    }
  });

  res.on('end', () => {
    process.exit(0);
  });
});

uploadReq.on('error', (e) => {
  log(`Connection failed: ${e.message}`, 'red');
  log(`Is the server running at ${SERVER}?`, 'dim');
  emit('error', { message: e.message });
  process.exit(1);
});

// Pipe tar output → upload request
tarProc.stdout.on('data', (chunk) => {
  totalBytes += chunk.length;
  uploadReq.write(chunk);
});

tarProc.stdout.on('end', () => {
  uploadReq.end();
  emit('uploading', { bytes: totalBytes });
  log(`Uploaded ${(totalBytes / 1024).toFixed(1)} KB → ${SERVER}`, 'dim');
});

tarProc.on('error', (e) => {
  log(`tar failed: ${e.message}`, 'red');
  log('Make sure tar is installed on your system.', 'dim');
  process.exit(1);
});
