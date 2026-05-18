#!/usr/bin/env bash
set -euo pipefail

CYAN='\033[36m'
GREEN='\033[32m'
YELLOW='\033[33m'
RED='\033[31m'
DIM='\033[2m'
BOLD='\033[1m'
RESET='\033[0m'

ICOMMERCE_DIR="/home/dom/icommerce-app"
MARKETPLACE_DIR="$(cd "$(dirname "$0")" && pwd)"

log()  { echo -e "${CYAN}[marketplace]${RESET} $*"; }
ok()   { echo -e "${GREEN}[ok]${RESET} $*"; }
warn() { echo -e "${YELLOW}[!]${RESET} $*"; }
err()  { echo -e "${RED}[x]${RESET} $*"; }

header() {
  echo ""
  echo -e "${BOLD}================================================${RESET}"
  echo -e "${BOLD}  $*${RESET}"
  echo -e "${BOLD}================================================${RESET}"
  echo ""
}

usage() {
  echo "Usage: ./setup.sh [OPTIONS]"
  echo ""
  echo "Options:"
  echo "  (default)       Install deps, detect stack, deploy contracts if possible"
  echo "  --demo          Run the full lifecycle demo"
  echo "  --all-demos     Run all 3 demos"
  echo "  --deploy        Deploy contracts to local Anvil"
  echo "  --frontend      Install deps and start the frontend dev server"
  echo "  --status        Check stack health"
  echo "  --help          Show this help"
  echo ""
}

check_health() {
  header "Stack Health Check"

  if curl -sf http://localhost:8545 -X POST -H "Content-Type: application/json" \
    -d '{"jsonrpc":"2.0","method":"eth_chainId","params":[],"id":1}' > /dev/null 2>&1; then
    ok "Anvil (Set Chain L2) -- http://localhost:8545"
  else
    err "Anvil not running"
  fi

  if curl -sf http://localhost:8080/health > /dev/null 2>&1; then
    ok "Sequencer -- http://localhost:8080"
  else
    err "Sequencer not running"
  fi

  if curl -sf http://localhost:9090/health > /dev/null 2>&1; then
    ok "Anchor -- http://localhost:9090"
  else
    warn "Anchor not running (optional)"
  fi

  if curl -sf http://localhost:3001 > /dev/null 2>&1; then
    ok "Marketplace Frontend -- http://localhost:3001"
  else
    warn "Frontend not running (run: ./setup.sh --frontend)"
  fi
  echo ""
}

install_deps() {
  header "Installing Dependencies"

  cd "$MARKETPLACE_DIR"
  if [ ! -d node_modules ]; then
    log "Installing root dependencies..."
    npm install --silent
    ok "Root deps installed"
  else
    ok "Root deps already installed"
  fi
}

deploy_contracts() {
  header "Deploying Marketplace Contracts"

  if ! command -v forge &> /dev/null; then
    warn "Foundry not installed -- skipping contract deployment"
    warn "Install: curl -L https://foundry.paradigm.xyz | bash && foundryup"
    return
  fi

  cd "$MARKETPLACE_DIR"

  if [ ! -d contracts/lib/forge-std ]; then
    log "Installing forge-std..."
    forge install foundry-rs/forge-std --no-commit 2>/dev/null || {
      warn "forge-std install failed -- skipping"
      return
    }
  fi

  log "Building contracts..."
  forge build 2>&1 | tail -1 || { warn "Build failed"; return; }

  log "Deploying to Anvil..."
  # Use anvil's first account key for local deployment
  PRIVATE_KEY=0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80 \
    forge script contracts/script/Deploy.s.sol \
    --rpc-url http://localhost:8545 \
    --broadcast 2>&1 | grep -E "deployed|Escrow|Marketplace|Reputation" || warn "Deploy may have failed"

  ok "Contracts deployed"
}

start_frontend() {
  header "Starting Marketplace Frontend"

  cd "$MARKETPLACE_DIR/app"
  if [ ! -d node_modules ]; then
    log "Installing frontend dependencies..."
    npm install --silent
  fi

  log "Starting Next.js dev server on port 3001..."
  log "Press Ctrl+C to stop"
  exec npm run dev
}

run_demo() {
  cd "$MARKETPLACE_DIR"
  node "demos/$1"
}

main() {
  header "StateSet Marketplace Setup"

  case "${1:-}" in
    --help|-h)
      usage
      exit 0
      ;;
    --status)
      check_health
      exit 0
      ;;
    --demo)
      install_deps
      run_demo "full-lifecycle.mjs"
      exit 0
      ;;
    --all-demos)
      install_deps
      run_demo "full-lifecycle.mjs"
      echo ""
      run_demo "agent-procurement.mjs"
      echo ""
      run_demo "reputation-system.mjs"
      echo ""
      run_demo "cross-border-trade.mjs"
      echo ""
      run_demo "dropship-coordination.mjs"
      exit 0
      ;;
    --deploy)
      deploy_contracts
      exit 0
      ;;
    --frontend)
      start_frontend
      ;;
    "")
      install_deps

      if ! curl -sf http://localhost:8545 > /dev/null 2>&1; then
        warn "iCommerce stack not running. Start it first:"
        echo "  cd $ICOMMERCE_DIR && ./setup.sh"
        echo ""
        log "Continuing with local-only setup (demos will work without stack)..."
      else
        ok "iCommerce stack detected"
        deploy_contracts
      fi

      ok "Setup complete!"
      echo ""
      echo -e "  ${BOLD}Run demos:${RESET}"
      echo "    node demos/full-lifecycle.mjs"
      echo "    node demos/agent-procurement.mjs"
      echo "    node demos/reputation-system.mjs"
      echo ""
      echo -e "  ${BOLD}Start frontend:${RESET}"
      echo "    ./setup.sh --frontend"
      echo ""
      echo -e "  ${BOLD}Deploy contracts:${RESET}"
      echo "    ./setup.sh --deploy"
      echo ""
      ;;
    *)
      err "Unknown option: $1"
      usage
      exit 1
      ;;
  esac
}

main "$@"
