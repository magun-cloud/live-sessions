# magun-live-sessions — AI Skills

This file teaches you (Claude Code or any AI agent) how to use the `mdeploy` tool to deploy projects to a public URL.

## What is mdeploy?

`mdeploy` packages your current project directory, uploads it to a magun-live server, and runs it as a Docker container accessible at a public URL. It auto-detects the project type and generates a Dockerfile if needed.

**Supported project types:** Node.js, Next.js, Vite, Remix, FastAPI, Django, Flask, Go, Rust, static HTML

## Install

```bash
npm install -g @magun/mdeploy
# or if installed locally:
node /path/to/magun-live-sessions/cli/bin/mdeploy.js
```

## Basic usage

```bash
# Deploy current directory (2-hour default TTL)
mdeploy

# Deploy for 1 hour
mdeploy --ttl 3600

# Deploy with a named subdomain
mdeploy --subdomain my-api

# Deploy with environment variables
mdeploy --env DATABASE_URL=postgresql://... --env PORT=8080

# Stop a deployment
mdeploy --stop <subdomain>

# List all active deployments
mdeploy --list
```

## Machine-readable mode (use this in scripts)

```bash
mdeploy --json
```

This outputs one JSON object per line (JSONL). Each line has a `type` field:

| type | description | key fields |
|------|-------------|------------|
| `packaging` | Started packaging files | `dir` |
| `uploading` | Upload complete | `bytes` |
| `extracting` | Server extracting tarball | |
| `detected` | Project type detected | `type`, `port` |
| `dockerfile` | Dockerfile status | `generated`, `type` |
| `building` | Building Docker image | |
| `log` | Build log line | `msg` |
| `built` | Image built successfully | |
| `starting` | Starting container | |
| `deployed` | **Deployment live** | `url`, `subdomain`, `ttl`, `expiresAt`, `projectType` |
| `error` | Something failed | `message` |

### Get URL in a script

```bash
URL=$(mdeploy --json | grep '"type":"deployed"' | head -1 | python3 -c "import sys,json; print(json.load(sys.stdin)['url'])")
echo "App is live at: $URL"
```

Or with Node.js:
```javascript
const { execSync } = require('child_process');
const lines = execSync('mdeploy --json').toString().trim().split('\n');
const deployed = lines.map(l => JSON.parse(l)).find(e => e.type === 'deployed');
console.log('URL:', deployed.url);
```

## How to deploy an app (step-by-step for agents)

1. Make sure the project is working locally first
2. Run `mdeploy --json` from the project root
3. Parse the output for the `deployed` event to get the public URL
4. Share the URL with the user

## Configuration via environment variables

```bash
export MDEPLOY_SERVER=https://live.your-domain.com   # Server URL
export MDEPLOY_TOKEN=your-secret-token                # Auth token (if required)
```

## What gets packaged (excluded automatically)

- `node_modules/`
- `.git/`
- `.next/`, `dist/`, `build/`
- `__pycache__/`, `.venv/`, `venv/`
- `target/` (Rust)

## Dockerfile auto-generation

If your project has no `Dockerfile`, mdeploy generates one automatically:

| Detected | Dockerfile strategy |
|----------|---------------------|
| Next.js | Multi-stage: build then slim runtime |
| Vite | Multi-stage: build then nginx serving |
| Node.js | `npm ci --omit=dev && node <main>` |
| FastAPI | `uvicorn main:app --host 0.0.0.0` |
| Django | `python manage.py runserver 0.0.0.0:8000` |
| Flask | `python app.py` |
| Go | Multi-stage: compile then alpine |
| Rust | Multi-stage: cargo build --release |
| Static HTML | nginx:alpine |

To override, just add your own `Dockerfile` to the project root.

## Web terminal access

The server also provides a browser-based terminal (useful for mobile debugging):

```
https://live.your-domain.com/_term
```

## File browser

Browse the server's codebase in real-time:

```
https://live.your-domain.com/_files
```

## API reference (for advanced agents)

```bash
# List deployments
curl -H "Authorization: Bearer $TOKEN" https://live.your-domain.com/_deploy

# Stop deployment
curl -X DELETE -H "Authorization: Bearer $TOKEN" https://live.your-domain.com/_deploy/abc123

# Tail container logs
curl -H "Authorization: Bearer $TOKEN" https://live.your-domain.com/_deploy/logs/abc123

# Health check
curl https://live.your-domain.com/health
```
