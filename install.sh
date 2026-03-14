#!/bin/bash
# magun-live-sessions install script
# One-command setup for Ubuntu/Debian VPS
# Usage: curl -sSL https://your-domain.com/install.sh | bash
# Or: bash install.sh

set -e

BOLD="\033[1m"
GREEN="\033[32m"
YELLOW="\033[33m"
CYAN="\033[36m"
DIM="\033[2m"
RESET="\033[0m"

echo -e "\n${BOLD}  ■ magun-live-sessions installer${RESET}\n"

# Check OS
if [ -f /etc/debian_version ]; then
    PKG_MANAGER="apt-get"
elif [ -f /etc/redhat-release ]; then
    PKG_MANAGER="yum"
else
    echo "  Unsupported OS. Please install dependencies manually."
    exit 1
fi

# Check if running as root or with sudo
if [ "$EUID" -ne 0 ]; then
    SUDO="sudo"
else
    SUDO=""
fi

echo -e "  ${DIM}Updating package list...${RESET}"
$SUDO $PKG_MANAGER update -q

# Install Node.js 20
if ! command -v node &>/dev/null || [[ $(node -v | cut -d'.' -f1 | tr -d 'v') -lt 18 ]]; then
    echo -e "  ${CYAN}Installing Node.js 20...${RESET}"
    curl -fsSL https://deb.nodesource.com/setup_20.x | $SUDO bash -
    $SUDO $PKG_MANAGER install -y nodejs
fi
echo -e "  ${GREEN}✓${RESET} Node.js $(node -v)"

# Install build tools for node-pty
if ! command -v python3 &>/dev/null || ! command -v make &>/dev/null; then
    echo -e "  ${CYAN}Installing build tools...${RESET}"
    $SUDO $PKG_MANAGER install -y python3 make g++ build-essential
fi
echo -e "  ${GREEN}✓${RESET} Build tools"

# Install PM2
if ! command -v pm2 &>/dev/null; then
    echo -e "  ${CYAN}Installing PM2...${RESET}"
    $SUDO npm install -g pm2 --quiet
fi
echo -e "  ${GREEN}✓${RESET} PM2 $(pm2 --version)"

# Install Docker (for deploy feature)
if ! command -v docker &>/dev/null; then
    echo -e "  ${CYAN}Installing Docker...${RESET}"
    curl -fsSL https://get.docker.com | $SUDO sh
    $SUDO usermod -aG docker $USER
    echo -e "  ${YELLOW}⚠ Added $USER to docker group. Run 'newgrp docker' or re-login.${RESET}"
fi
echo -e "  ${GREEN}✓${RESET} Docker $(docker --version | awk '{print $3}' | tr -d ',')"

# Clone/update repo
INSTALL_DIR="$HOME/magun-live-sessions"
if [ -d "$INSTALL_DIR/.git" ]; then
    echo -e "\n  ${DIM}Updating existing installation...${RESET}"
    cd "$INSTALL_DIR" && git pull --quiet
else
    echo -e "\n  ${DIM}Repository not found at $INSTALL_DIR.${RESET}"
    echo -e "  Please clone it first:"
    echo -e "  ${CYAN}git clone <repo-url> $INSTALL_DIR${RESET}"
    echo -e "  Then re-run this script from $INSTALL_DIR\n"
    # If we're already in the repo directory, use it
    if [ -f "$(pwd)/server/index.js" ]; then
        INSTALL_DIR=$(pwd)
        echo -e "  ${GREEN}Found installation at $(pwd)${RESET}"
    else
        exit 1
    fi
fi

# Install server dependencies
echo -e "\n  ${DIM}Installing server dependencies...${RESET}"
cd "$INSTALL_DIR/server"
npm install --quiet
echo -e "  ${GREEN}✓${RESET} Server dependencies"

# Configure environment
ENV_FILE="$INSTALL_DIR/server/.env"
if [ ! -f "$ENV_FILE" ]; then
    echo -e "\n  ${BOLD}Configuration${RESET}"
    read -p "  Enter your domain (e.g. magun.cloud): " DOMAIN
    read -p "  Enter auth token (leave blank for no auth): " AUTH_TOKEN

    cat > "$ENV_FILE" <<EOF
PORT=4000
BASE_DOMAIN=${DOMAIN}
AUTH_TOKEN=${AUTH_TOKEN}
SERVE_PATH=${HOME}
DEPLOY_PORT_MIN=40000
DEPLOY_PORT_MAX=49999
DEFAULT_TTL=7200
EOF
    echo -e "  ${GREEN}✓${RESET} Config saved to $ENV_FILE"
else
    echo -e "  ${DIM}Using existing config at $ENV_FILE${RESET}"
fi

# Load .env into ecosystem config
export $(grep -v '^#' "$ENV_FILE" | xargs)

# Start with PM2
echo -e "\n  ${DIM}Starting server with PM2...${RESET}"
cd "$INSTALL_DIR/server"
pm2 delete magun-live 2>/dev/null || true
pm2 start ecosystem.config.js --env production
pm2 save
pm2 startup | tail -1 | bash 2>/dev/null || true

echo -e "\n  ${GREEN}${BOLD}✓ magun-live-sessions is running!${RESET}"
echo -e "\n  ${BOLD}Access:${RESET}"
echo -e "  Terminal  → http://localhost:4000/_term"
echo -e "  Files     → http://localhost:4000/_files"
echo -e "  Deploy    → http://localhost:4000/_deploy"
echo -e "\n  ${DIM}Configure nginx using nginx/magun-live.conf${RESET}"

# Install CLI tool globally
echo -e "\n  ${DIM}Installing mdeploy CLI...${RESET}"
$SUDO npm install -g "$INSTALL_DIR/cli" --quiet
echo -e "  ${GREEN}✓${RESET} mdeploy installed ($(mdeploy --version))"
echo -e "  ${DIM}Usage: mdeploy --help${RESET}\n"
