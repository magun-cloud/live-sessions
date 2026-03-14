# magun-live-sessions

Self-hosted developer sessions: web terminal, file browser, and instant backend deployment — all accessible from your phone.

Built to complement [magun-host (mbeam)](../magun-host) — same VPS, same domain, zero extra infrastructure.

---

## What's inside

| Feature | URL | Description |
|---------|-----|-------------|
| **Web Terminal** | `/_term` | Full shell in browser. Mobile-optimized with touch key bar. Reconnects after sleep. |
| **File Browser** | `/_files` | Real-time codebase explorer with syntax highlighting. Live updates via SSE. |
| **Deploy** | `/_deploy` | Package → upload → build → run. Any backend for 2 hours. Auto-cleanup. |
| **mdeploy CLI** | `cli/` | One command to deploy. AI-readable JSON mode. |

---

## Quick start (VPS)

```bash
# 1. Clone
git clone <repo-url> ~/magun-live-sessions
cd ~/magun-live-sessions

# 2. One-command install (Node, Docker, PM2, mdeploy CLI)
bash install.sh

# 3. Configure nginx (replace your-domain.com)
sudo cp nginx/magun-live.conf /etc/nginx/sites-available/magun-live.conf
sudo sed -i 's/your-domain.com/yourdomain.com/g' /etc/nginx/sites-available/magun-live.conf
sudo ln -s /etc/nginx/sites-available/magun-live.conf /etc/nginx/sites-enabled/
sudo nginx -t && sudo nginx -s reload

# 4. Open in browser
open https://live.your-domain.com/_term
```

---

## Quick start (local / Docker)

```bash
cp .env.example .env   # edit as needed
docker-compose up -d
open http://localhost:4000/_term
```

---

## Deploy a backend app

From your development machine:

```bash
# Install CLI
npm install -g @magun/mdeploy

# Set server
export MDEPLOY_SERVER=https://live.your-domain.com
export MDEPLOY_TOKEN=your-token

# Deploy current directory for 2 hours
cd my-project
mdeploy

# Output:
# ■ mdeploy v1.0.0
# Packaging project...
# Uploading 142 KB → https://live.your-domain.com
# Detected: nextjs (port 3000)
# Building Docker image...
# ✓ Deployed!
#
# https://a3f9c12b.live.your-domain.com
# type    nextjs
# ttl     7200s (auto-cleanup at 4:30 PM)
# stop    mdeploy --stop a3f9c12b
```

### For AI agents (Claude Code)

```bash
# JSON mode — parse the deployed URL
mdeploy --json
# {"type":"deployed","url":"https://abc123.live.your-domain.com","ttl":7200,...}
```

See [CLAUDE.md](./CLAUDE.md) for the full AI skills reference.

---

## Architecture

```
nginx (443)  *.live.your-domain.com
    │
    ▼
magun-live server (port 4000)
    │
    ├── /_term        Web Terminal (WebSocket + node-pty)
    ├── /_files       File Browser (chokidar + SSE)
    ├── /_deploy      Deploy API (Docker lifecycle manager)
    │
    └── *.live.domain  Reverse proxy to running containers
                       (port 40000–49999)
```

**No database.** All state is in-memory Maps. Restart = clean slate.

---

## Project types auto-detected

| Detected by | Type | Default port |
|-------------|------|-------------|
| `next.config.*` or `next` dep | Next.js | 3000 |
| `vite.config.*` or `vite` dep | Vite (static) | 80 |
| `remix.config.js` | Remix | 3000 |
| `package.json` (other) | Node.js | 3000 |
| `manage.py` | Django | 8000 |
| FastAPI in `main.py` | FastAPI | 8000 |
| `requirements.txt` | Flask/Python | 5000 |
| `go.mod` | Go | 8080 |
| `Cargo.toml` | Rust | 8080 |
| `index.html` | Static | 80 |
| `Dockerfile` exists | Custom | (from EXPOSE) |

---

## Configuration

```bash
# server/.env
PORT=4000
BASE_DOMAIN=live.your-domain.com
AUTH_TOKEN=your-secret              # leave blank = no auth
SERVE_PATH=/home/user               # file browser root
DEPLOY_PORT_MIN=40000
DEPLOY_PORT_MAX=49999
DEFAULT_TTL=7200                    # seconds (2 hours)
```

---

## Self-hosting requirements

- Node.js 18+ (for the server)
- Docker (for deployments)
- `tar` (for CLI packaging)
- nginx + wildcard SSL (for production; optional for local use)

---

## Part of the magun ecosystem

- **[magun-host (mbeam)](../magun-host)** — ngrok-like tunnel for frontend dev servers
- **magun-live-sessions** ← you are here — web terminal + backend deploy
