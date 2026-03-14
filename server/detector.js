'use strict';

const fs = require('fs');
const path = require('path');

// Detect project type from directory contents
// Returns: { type, port, buildCmd, startCmd, dockerfile? }

function detect(dir) {
  const has = (f) => fs.existsSync(path.join(dir, f));
  const read = (f) => { try { return fs.readFileSync(path.join(dir, f), 'utf8'); } catch { return ''; } };

  // Existing Dockerfile — user-defined
  if (has('Dockerfile')) {
    const dockerfile = read('Dockerfile');
    const exposeMatch = dockerfile.match(/EXPOSE\s+(\d+)/i);
    const port = exposeMatch ? parseInt(exposeMatch[1]) : 3000;
    return { type: 'custom', port, buildCmd: null, startCmd: null };
  }

  // Node.js
  if (has('package.json')) {
    let pkg = {};
    try { pkg = JSON.parse(read('package.json')); } catch {}
    const scripts = pkg.scripts || {};
    const deps = { ...pkg.dependencies, ...pkg.devDependencies };

    if (has('next.config.js') || has('next.config.ts') || has('next.config.mjs') || deps.next) {
      return { type: 'nextjs', port: 3000, buildCmd: 'npm ci && npm run build', startCmd: 'npm start' };
    }
    if (has('vite.config.js') || has('vite.config.ts') || deps.vite) {
      return { type: 'vite', port: 80, buildCmd: 'npm ci && npm run build', startCmd: null };
    }
    if (has('remix.config.js') || deps['@remix-run/node']) {
      return { type: 'remix', port: 3000, buildCmd: 'npm ci && npm run build', startCmd: 'npm start' };
    }
    const main = pkg.main || 'index.js';
    const startScript = scripts.start ? 'npm start' : `node ${main}`;
    return { type: 'node', port: 3000, buildCmd: 'npm ci --omit=dev', startCmd: startScript };
  }

  // Python
  if (has('requirements.txt') || has('pyproject.toml')) {
    if (has('manage.py')) {
      return { type: 'django', port: 8000, buildCmd: 'pip install -r requirements.txt', startCmd: 'python manage.py runserver 0.0.0.0:8000' };
    }
    if (has('main.py') || has('app.py')) {
      const content = read(has('main.py') ? 'main.py' : 'app.py');
      if (content.includes('fastapi') || content.includes('FastAPI')) {
        const entry = has('main.py') ? 'main' : 'app';
        return { type: 'fastapi', port: 8000, buildCmd: 'pip install -r requirements.txt', startCmd: `uvicorn ${entry}:app --host 0.0.0.0 --port 8000` };
      }
      return { type: 'flask', port: 5000, buildCmd: 'pip install -r requirements.txt', startCmd: 'python ' + (has('main.py') ? 'main.py' : 'app.py') };
    }
    return { type: 'python', port: 8000, buildCmd: 'pip install -r requirements.txt', startCmd: 'python main.py' };
  }

  // Go
  if (has('go.mod')) {
    return { type: 'go', port: 8080, buildCmd: 'go build -o app .', startCmd: './app' };
  }

  // Rust
  if (has('Cargo.toml')) {
    return { type: 'rust', port: 8080, buildCmd: 'cargo build --release', startCmd: './target/release/app' };
  }

  // Static HTML
  if (has('index.html')) {
    return { type: 'static', port: 80, buildCmd: null, startCmd: null };
  }

  return { type: 'unknown', port: 3000, buildCmd: null, startCmd: null };
}

// Generate a Dockerfile for the detected project type
function generateDockerfile(info, dir) {
  const { type, port, buildCmd, startCmd } = info;

  let pkg = {};
  try { pkg = JSON.parse(require('fs').readFileSync(require('path').join(dir, 'package.json'), 'utf8')); } catch {}

  const templates = {
    node: () => [
      'FROM node:20-alpine',
      'WORKDIR /app',
      'COPY package*.json ./',
      `RUN ${buildCmd}`,
      'COPY . .',
      `EXPOSE ${port}`,
      `CMD ${JSON.stringify(startCmd.split(' '))}`,
    ].join('\n'),

    nextjs: () => [
      'FROM node:20-alpine AS builder',
      'WORKDIR /app',
      'COPY package*.json ./',
      'RUN npm ci',
      'COPY . .',
      'RUN npm run build',
      '',
      'FROM node:20-alpine',
      'WORKDIR /app',
      'ENV NODE_ENV=production',
      'COPY --from=builder /app/.next ./.next',
      'COPY --from=builder /app/public ./public',
      'COPY --from=builder /app/package*.json ./',
      'RUN npm ci --omit=dev',
      `EXPOSE ${port}`,
      'CMD ["npm", "start"]',
    ].join('\n'),

    vite: () => [
      'FROM node:20-alpine AS builder',
      'WORKDIR /app',
      'COPY package*.json ./',
      'RUN npm ci',
      'COPY . .',
      'RUN npm run build',
      '',
      'FROM nginx:alpine',
      'COPY --from=builder /app/dist /usr/share/nginx/html',
      'COPY --from=builder /app/build /usr/share/nginx/html 2>/dev/null || true',
      `EXPOSE ${port}`,
      'CMD ["nginx", "-g", "daemon off;"]',
    ].join('\n'),

    remix: () => [
      'FROM node:20-alpine AS builder',
      'WORKDIR /app',
      'COPY package*.json ./',
      'RUN npm ci',
      'COPY . .',
      'RUN npm run build',
      '',
      'FROM node:20-alpine',
      'WORKDIR /app',
      'ENV NODE_ENV=production',
      'COPY --from=builder /app/build ./build',
      'COPY --from=builder /app/public ./public',
      'COPY --from=builder /app/package*.json ./',
      'RUN npm ci --omit=dev',
      `EXPOSE ${port}`,
      'CMD ["npm", "start"]',
    ].join('\n'),

    django: () => [
      'FROM python:3.12-slim',
      'WORKDIR /app',
      'COPY requirements.txt .',
      `RUN pip install --no-cache-dir -r requirements.txt`,
      'COPY . .',
      `EXPOSE ${port}`,
      `CMD ["python", "manage.py", "runserver", "0.0.0.0:${port}"]`,
    ].join('\n'),

    fastapi: () => [
      'FROM python:3.12-slim',
      'WORKDIR /app',
      'COPY requirements.txt .',
      'RUN pip install --no-cache-dir -r requirements.txt',
      'COPY . .',
      `EXPOSE ${port}`,
      `CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "${port}"]`,
    ].join('\n'),

    flask: () => [
      'FROM python:3.12-slim',
      'WORKDIR /app',
      'COPY requirements.txt .',
      'RUN pip install --no-cache-dir -r requirements.txt',
      'COPY . .',
      `EXPOSE ${port}`,
      `CMD ["python", "app.py"]`,
    ].join('\n'),

    python: () => [
      'FROM python:3.12-slim',
      'WORKDIR /app',
      has('requirements.txt', dir) ? 'COPY requirements.txt .' : '',
      has('requirements.txt', dir) ? 'RUN pip install --no-cache-dir -r requirements.txt' : '',
      'COPY . .',
      `EXPOSE ${port}`,
      `CMD ["python", "main.py"]`,
    ].filter(Boolean).join('\n'),

    go: () => [
      'FROM golang:1.22-alpine AS builder',
      'WORKDIR /app',
      'COPY go.* ./',
      'RUN go mod download',
      'COPY . .',
      'RUN go build -o app .',
      '',
      'FROM alpine:latest',
      'WORKDIR /app',
      'COPY --from=builder /app/app .',
      `EXPOSE ${port}`,
      'CMD ["./app"]',
    ].join('\n'),

    rust: () => [
      'FROM rust:1.77-slim AS builder',
      'WORKDIR /app',
      'COPY Cargo.* ./',
      'COPY src ./src',
      'RUN cargo build --release',
      '',
      'FROM debian:bookworm-slim',
      'WORKDIR /app',
      'COPY --from=builder /app/target/release/* ./',
      `EXPOSE ${port}`,
      'CMD ["./app"]',
    ].join('\n'),

    static: () => [
      'FROM nginx:alpine',
      'COPY . /usr/share/nginx/html',
      `EXPOSE ${port}`,
      'CMD ["nginx", "-g", "daemon off;"]',
    ].join('\n'),
  };

  const fn = templates[type];
  if (!fn) {
    return [
      'FROM ubuntu:22.04',
      'WORKDIR /app',
      'COPY . .',
      `EXPOSE ${port}`,
      `CMD ["echo", "Unknown project type: ${type}. Add a Dockerfile."]`,
    ].join('\n');
  }

  return fn();
}

function has(file, dir) {
  return fs.existsSync(path.join(dir, file));
}

module.exports = { detect, generateDockerfile };
