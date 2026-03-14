'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const { execFile, spawn } = require('child_process');
const { randomUUID } = require('crypto');
const { detect, generateDockerfile } = require('./detector');

const BASE_DOMAIN = process.env.BASE_DOMAIN || 'localhost';
const PORT_MIN = parseInt(process.env.DEPLOY_PORT_MIN || '40000');
const PORT_MAX = parseInt(process.env.DEPLOY_PORT_MAX || '49999');
const DEFAULT_TTL = parseInt(process.env.DEFAULT_TTL || '7200'); // 2 hours
const WORK_DIR = process.env.DEPLOY_WORK_DIR || '/tmp/magun-deploy';

// deployments: subdomain → { id, containerId, port, expiresAt, projectType, createdAt, sseSubscribers }
const deployments = new Map();
const usedPorts = new Set();

fs.mkdirSync(WORK_DIR, { recursive: true });

// ── Port allocation ───────────────────────────────────────────────────────────

function allocPort() {
  for (let p = PORT_MIN; p <= PORT_MAX; p++) {
    if (!usedPorts.has(p)) { usedPorts.add(p); return p; }
  }
  throw new Error('No available ports');
}

function freePort(p) { usedPorts.delete(p); }

// ── Docker helpers ────────────────────────────────────────────────────────────

function docker(args) {
  return new Promise((resolve, reject) => {
    execFile('docker', args, { maxBuffer: 10 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) { reject(new Error(stderr || err.message)); return; }
      resolve(stdout.trim());
    });
  });
}

function dockerStream(args, onLine) {
  return new Promise((resolve, reject) => {
    const proc = spawn('docker', args);
    const readStream = (stream) => stream.on('data', d => d.toString().split('\n').filter(Boolean).forEach(onLine));
    readStream(proc.stdout);
    readStream(proc.stderr);
    proc.on('close', (code) => code === 0 ? resolve() : reject(new Error(`docker ${args[0]} failed (exit ${code})`)));
  });
}

// ── Cleanup on TTL expiry ─────────────────────────────────────────────────────

async function cleanupDeployment(subdomain, dep) {
  console.log(`[deploy] cleaning up ${subdomain} (container ${dep.containerId})`);
  try { await docker(['stop', dep.containerId]); } catch {}
  try { await docker(['rm', dep.containerId]); } catch {}
  try { await docker(['rmi', dep.imageTag]); } catch {}
  try { fs.rmSync(dep.workDir, { recursive: true, force: true }); } catch {}
  freePort(dep.port);
  deployments.delete(subdomain);
  console.log(`[deploy] cleaned up ${subdomain}`);
}

// ── SSE helpers ───────────────────────────────────────────────────────────────

function sseWrite(res, event, data) {
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

// ── HTTP handler ──────────────────────────────────────────────────────────────

function handleHttp(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const urlPath = url.pathname;

  // GET /_deploy — dashboard UI
  if ((urlPath === '/_deploy' || urlPath === '/_deploy/') && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      deployments: [...deployments.entries()].map(([sub, d]) => ({
        subdomain: sub,
        url: `https://${sub}.${BASE_DOMAIN}`,
        projectType: d.projectType,
        port: d.port,
        createdAt: d.createdAt,
        expiresAt: d.expiresAt,
        ttlRemaining: Math.max(0, Math.floor((d.expiresAt - Date.now()) / 1000)),
      })),
    }));
    return;
  }

  // POST /_deploy/upload — accept tarball and deploy
  if (urlPath === '/_deploy/upload' && req.method === 'POST') {
    const subdomain = url.searchParams.get('subdomain') || randomUUID().slice(0, 8);
    const ttl = Math.min(parseInt(url.searchParams.get('ttl') || String(DEFAULT_TTL)), 86400);
    const envVars = (url.searchParams.getAll('env') || []);

    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no',
    });

    const emit = (event, data) => sseWrite(res, event, data);
    emit('started', { subdomain, ttl });

    const deployDir = path.join(WORK_DIR, subdomain);
    fs.mkdirSync(deployDir, { recursive: true });
    const tarPath = path.join(deployDir, 'upload.tar.gz');

    // Stream upload to file
    const writeStream = fs.createWriteStream(tarPath);
    req.pipe(writeStream);

    writeStream.on('finish', async () => {
      try {
        emit('extracting', { msg: 'Extracting project files...' });

        // Extract tar.gz
        const srcDir = path.join(deployDir, 'src');
        fs.mkdirSync(srcDir, { recursive: true });
        await new Promise((resolve, reject) => {
          const proc = spawn('tar', ['-xzf', tarPath, '-C', srcDir, '--strip-components=0']);
          proc.on('close', code => code === 0 ? resolve() : reject(new Error('tar extraction failed')));
        });

        // Detect project type
        const info = detect(srcDir);
        emit('detected', { type: info.type, port: info.port });

        // Generate Dockerfile if needed
        if (!fs.existsSync(path.join(srcDir, 'Dockerfile'))) {
          const dockerfile = generateDockerfile(info, srcDir);
          fs.writeFileSync(path.join(srcDir, 'Dockerfile'), dockerfile);
          emit('dockerfile', { generated: true, type: info.type });
        } else {
          emit('dockerfile', { generated: false, msg: 'Using existing Dockerfile' });
        }

        // Allocate port
        const port = allocPort();
        const imageTag = `magun-deploy-${subdomain}:latest`;

        // Build Docker image
        emit('building', { msg: `Building Docker image...` });
        await dockerStream(
          ['build', '-t', imageTag, srcDir],
          (line) => emit('log', { msg: line })
        );
        emit('built', { msg: 'Image built successfully' });

        // Env var args
        const envArgs = envVars.flatMap(e => ['-e', e]);

        // Run container
        emit('starting', { msg: `Starting container on port ${port}...` });
        const containerId = await docker([
          'run', '-d',
          '--name', `magun-${subdomain}`,
          '-p', `${port}:${info.port}`,
          '--restart', 'unless-stopped',
          '--memory', '512m',
          '--cpus', '1',
          ...envArgs,
          imageTag,
        ]);

        // Register deployment
        const expiresAt = Date.now() + ttl * 1000;
        deployments.set(subdomain, {
          id: subdomain,
          containerId,
          imageTag,
          port,
          expiresAt,
          projectType: info.type,
          createdAt: Date.now(),
          workDir: deployDir,
        });

        // Schedule cleanup
        setTimeout(() => {
          const dep = deployments.get(subdomain);
          if (dep) cleanupDeployment(subdomain, dep);
        }, ttl * 1000);

        const publicUrl = `https://${subdomain}.${BASE_DOMAIN}`;
        emit('deployed', {
          url: publicUrl,
          subdomain,
          ttl,
          expiresAt,
          projectType: info.type,
          port,
        });
        res.end();
        console.log(`[deploy] ${subdomain} deployed → ${publicUrl} (${info.type}, TTL ${ttl}s)`);

      } catch (err) {
        emit('error', { message: err.message });
        res.end();
        freePort && usedPorts.delete(0); // best-effort cleanup
      }
    });

    writeStream.on('error', (err) => {
      emit('error', { message: err.message });
      res.end();
    });

    return;
  }

  // DELETE /_deploy/:subdomain — stop deployment
  if (urlPath.startsWith('/_deploy/') && req.method === 'DELETE') {
    const sub = urlPath.replace('/_deploy/', '');
    const dep = deployments.get(sub);
    if (!dep) {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Deployment not found' }));
      return;
    }
    cleanupDeployment(sub, dep).then(() => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, subdomain: sub }));
    }).catch(err => {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    });
    return;
  }

  // GET /_deploy/logs/:subdomain — tail container logs
  if (urlPath.startsWith('/_deploy/logs/') && req.method === 'GET') {
    const sub = urlPath.replace('/_deploy/logs/', '');
    const dep = deployments.get(sub);
    if (!dep) {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Deployment not found' }));
      return;
    }

    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no',
    });

    const proc = spawn('docker', ['logs', '-f', '--tail', '50', dep.containerId]);
    const write = (d) => res.write(`data: ${JSON.stringify({ msg: d.toString() })}\n\n`);
    proc.stdout.on('data', write);
    proc.stderr.on('data', write);
    req.on('close', () => proc.kill());
    return;
  }

  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: 'Not found' }));
}

module.exports = {
  handleHttp,
  get: (subdomain) => deployments.get(subdomain),
  count: () => deployments.size,
};
