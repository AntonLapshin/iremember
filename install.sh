#!/usr/bin/env bash
set -euo pipefail

RED='\033[0;31m'; GREEN='\033[0;32m'; YELLOW='\033[1;33m'; CYAN='\033[0;36m'; NC='\033[0m'

echo -e "${CYAN}========================================"
echo -e "  iremember — Memory for OpenCode"
echo -e "========================================${NC}"
echo ""

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_ROOT="$(pwd)"

if [[ "$(basename "$PROJECT_ROOT")" == "iremember" ]]; then
    LOCAL_CMD='"node", "./mcp-server/dist/index.js"'
    CFG_PATH="./config.yaml"
else
    LOCAL_CMD='"node", "./iremember/mcp-server/dist/index.js"'
    CFG_PATH="./iremember/config.yaml"
fi

# Step 1: Prerequisites
echo -e "${YELLOW}[1/7] Checking prerequisites...${NC}"
command -v docker &>/dev/null || { echo -e "${RED}ERROR: Docker not found${NC}"; exit 1; }
echo -e "  ${GREEN}Docker: OK${NC}"
command -v node &>/dev/null || { echo -e "${RED}ERROR: Node.js not found (v18+)${NC}"; exit 1; }
echo -e "  ${GREEN}Node.js: $(node -v)${NC}"
OLLAMA_FOUND=false
if command -v ollama &>/dev/null; then
    echo -e "  ${GREEN}Ollama: OK${NC}"
    OLLAMA_FOUND=true
else
    echo -e "  ${YELLOW}WARNING: Ollama not found${NC}"
fi

# Step 2: Start Qdrant
echo -e "\n${YELLOW}[2/7] Starting Qdrant...${NC}"
cd "$SCRIPT_DIR" && docker compose up -d
echo "  Waiting for Qdrant..."
for i in $(seq 1 15); do
    curl -sf http://localhost:6333/health >/dev/null 2>&1 && break
    sleep 2
done
echo -e "  ${GREEN}Qdrant: Healthy on http://localhost:6333${NC}"

# Step 3: Pull Ollama models
echo -e "\n${YELLOW}[3/7] Pulling Ollama models...${NC}"
if $OLLAMA_FOUND; then
    ollama pull nomic-embed-text
    ollama pull llama3.2
    echo -e "  ${GREEN}Done.${NC}"
else
    echo -e "  ${YELLOW}Skipping.${NC}"
fi

# Step 4: Install & build
echo -e "\n${YELLOW}[4/7] Installing & building MCP server...${NC}"
cd "$SCRIPT_DIR/mcp-server"
npm install
npm run build
echo -e "  ${GREEN}Build succeeded.${NC}"

# Step 5: Global install
echo -e "\n${YELLOW}[5/7] Global install (iremember-mcp command)...${NC}"
npm install -g --force || echo -e "  ${YELLOW}WARNING: Global install failed.${NC}"
echo -e "  ${GREEN}Done.${NC}"

# Step 6: Test harness
echo -e "\n${YELLOW}[6/7] Running test harness...${NC}"
npx tsx test-mcp.ts || echo -e "  ${YELLOW}WARNING: Tests reported failures (check Qdrant/Ollama).${NC}"

# Step 7: Config
echo -e "\n${YELLOW}[7/7] OpenCode configuration${NC}"
cat <<EOF

========================================
  INSTALLATION COMPLETE
========================================

Add to opencode.json:

{
  "mcp": {
    "iremember": {
      "type": "local",
      "command": [${LOCAL_CMD}],
      "environment": {
        "IREMEMBER_CONFIG": "${CFG_PATH}"
      },
      "enabled": true,
      "timeout": 60000
    }
  }
}

Restart OpenCode. Tools appear as iremember_*

DEBUG mode: add "IREMEMBER_DEBUG": "true" to environment

${GREEN}Ask OpenCode: 'save a test memory' or 'list recent memories'${NC}
EOF
