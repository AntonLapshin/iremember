# iremember install script (Windows PowerShell)
# Run: .\install.ps1

$ErrorActionPreference = "Stop"

Write-Host "========================================" -ForegroundColor Cyan
Write-Host "  iremember — Memory for OpenCode" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$projectRoot = Get-Location

# Detect if we are in the iremember project itself
$isSelf = (Split-Path -Leaf $projectRoot) -eq "iremember"
if ($isSelf) {
    $localCmd = 'node", "./mcp-server/dist/index.js'
    $cfgRelPath = "./config.yaml"
} else {
    $localCmd = 'node", "./iremember/mcp-server/dist/index.js'
    $cfgRelPath = "./iremember/config.yaml"
}

# Step 1: Check prerequisites
Write-Host "[1/7] Checking prerequisites..." -ForegroundColor Yellow

$docker = Get-Command docker -ErrorAction SilentlyContinue
if (-not $docker) {
    Write-Host "ERROR: Docker not found. Install Docker Desktop" -ForegroundColor Red
    exit 1
}
Write-Host "  Docker: OK" -ForegroundColor Green

$node = Get-Command node -ErrorAction SilentlyContinue
if (-not $node) {
    Write-Host "ERROR: Node.js not found (v18+)" -ForegroundColor Red
    exit 1
}
Write-Host "  Node.js: $(node -v)" -ForegroundColor Green

$ollamaCmd = Get-Command ollama -ErrorAction SilentlyContinue
$ollamaFound = $false
if (-not $ollamaCmd) {
    Write-Host "  WARNING: Ollama not found (install from https://ollama.com)" -ForegroundColor Yellow
} else {
    Write-Host "  Ollama: OK" -ForegroundColor Green
    $ollamaFound = $true
}

# Step 2: Start Qdrant
Write-Host ""
Write-Host "[2/7] Starting Qdrant via Docker..." -ForegroundColor Yellow
Push-Location $scriptDir
docker compose up -d
if ($LASTEXITCODE -ne 0) {
    Write-Host "ERROR: Failed to start Qdrant. Is Docker running?" -ForegroundColor Red
    Pop-Location
    exit 1
}
Write-Host "  Waiting for Qdrant..."
$retries = 0
do {
    Start-Sleep -Seconds 2
    try {
        $null = Invoke-RestMethod -Uri "http://localhost:6333/health" -Method Get -TimeoutSec 5
        break
    } catch { }
    $retries++
} while ($retries -lt 15)
if ($retries -ge 15) {
    Write-Host "ERROR: Qdrant not healthy" -ForegroundColor Red
    Pop-Location
    exit 1
}
Write-Host "  Qdrant: Healthy on http://localhost:6333" -ForegroundColor Green
Pop-Location

# Step 3: Pull Ollama models
Write-Host ""
Write-Host "[3/7] Pulling Ollama models..." -ForegroundColor Yellow
if ($ollamaFound) {
    Write-Host "  Pulling nomic-embed-text (embedding)..."
    ollama pull nomic-embed-text
    Write-Host "  Pulling llama3.2 (LLM for summarization/scoring)..."
    ollama pull llama3.2
    Write-Host "  Done." -ForegroundColor Green
} else {
    Write-Host "  Skipping (Ollama not installed). Configure providers in config.yaml." -ForegroundColor Yellow
}

# Step 4: Install & build
Write-Host ""
Write-Host "[4/7] Installing dependencies and building..." -ForegroundColor Yellow
Push-Location "$scriptDir\mcp-server"
npm install
if ($LASTEXITCODE -ne 0) {
    Write-Host "ERROR: npm install failed" -ForegroundColor Red
    Pop-Location
    exit 1
}
npm run build
if ($LASTEXITCODE -ne 0) {
    Write-Host "ERROR: Build failed" -ForegroundColor Red
    Pop-Location
    exit 1
}
Write-Host "  Build succeeded." -ForegroundColor Green

# Step 5: Global install (optional, enables iremember-mcp command)
Write-Host ""
Write-Host "[5/7] Installing globally (iremember-mcp command)..." -ForegroundColor Yellow
npm install -g --force
if ($LASTEXITCODE -ne 0) {
    Write-Host "  WARNING: Global install failed (permissions?). Use local path instead." -ForegroundColor Yellow
} else {
    Write-Host "  Global install OK. iremember-mcp command is available." -ForegroundColor Green
}
Pop-Location

# Step 6: Run test harness (verify it works)
Write-Host ""
Write-Host "[6/7] Running test harness..." -ForegroundColor Yellow
Push-Location "$scriptDir\mcp-server"
try {
    npx tsx test-mcp.ts
    if ($LASTEXITCODE -ne 0) {
        Write-Host "  WARNING: Test harness reported failures. Check Qdrant/Ollama are running." -ForegroundColor Yellow
    }
} catch {
    Write-Host "  WARNING: Could not run test harness (tsx not installed). Run manually: npx tsx test-mcp.ts" -ForegroundColor Yellow
}
Pop-Location

# Step 7: OpenCode config
Write-Host ""
Write-Host "[7/7] OpenCode configuration" -ForegroundColor Yellow

$localJson = @"
{
  "mcp": {
    "iremember": {
      "type": "local",
      "command": [$localCmd],
      "environment": {
        "IREMEMBER_CONFIG": "$cfgRelPath"
      },
      "enabled": true,
      "timeout": 60000
    }
  }
}
"@

Write-Host ""
Write-Host "=" * 56 -ForegroundColor Cyan
Write-Host "  INSTALLATION COMPLETE" -ForegroundColor Cyan
Write-Host "=" * 56 -ForegroundColor Cyan
Write-Host ""
Write-Host "Add this to your opencode.json:"
Write-Host ""
Write-Host $localJson -ForegroundColor White
Write-Host ""
Write-Host "Then restart OpenCode. Tools appear as iremember_*"
Write-Host ""
Write-Host "For DEBUG mode (see MCP server logs):" -ForegroundColor Yellow
Write-Host '  Add "IREMEMBER_DEBUG": "true" to the environment block above'
Write-Host ""
Write-Host "Test: Ask OpenCode 'save a test memory' or 'list recent memories'" -ForegroundColor Green
