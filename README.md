# iremember — Persistent Memory for OpenCode

> A persistent memory system for [OpenCode](https://github.com/anomalyco/opencode), powered by [Qdrant](https://qdrant.tech/) vector database and [Ollama](https://ollama.com/) for local embeddings.

iremember gives OpenCode long-term memory via an MCP server. It can save, retrieve, deduplicate, summarize, and score memories — all backed by semantic vector search.

## Architecture

```
                    ┌──────────────┐
                    │   OpenCode   │
                    └──────┬───────┘
                           │ MCP protocol (stdio)
                    ┌──────▼───────┐     ┌──────────┐
                    │  iremember   │────▶│  Qdrant  │
                    │  MCP Server  │     │  :6333   │
                    └──┬────────┬──┘     └──────────┘
                       │        │
                 ┌─────▼──┐ ┌──▼─────┐
                 │ Ollama │ │OpenAI  │ (configurable)
                 │ embed  │ │ embed  │
                 └────────┘ └────────┘
```

- **Qdrant** (Docker, port 6333) — vector store for memory embeddings
- **iremember MCP server** (TypeScript, stdio) — bridges OpenCode and Qdrant
- **Ollama** (default) — provides embedding model (`nomic-embed-text`) and LLM (`llama3.2`) for summarization/scoring/extraction
- **Skills** (SKILL.md) — reusable instructions for OpenCode on when to save, retrieve, and manage memories

## Prerequisites

| Component | Required | Notes |
|-----------|----------|-------|
| [Docker](https://docs.docker.com/engine/install/) | Yes | Runs Qdrant |
| [Node.js](https://nodejs.org/) v18+ | Yes | Runs the MCP server |
| [Ollama](https://ollama.com/) | Recommended | Default embed + LLM provider |
| [OpenCode](https://github.com/anomalyco/opencode) | Yes | The AI coding agent |

## Quick Start

```powershell
# Windows
.\install.ps1

# macOS / Linux
bash install.sh
```

The install script performs 7 steps:

1. Checks prerequisites (Docker, Node.js, Ollama)
2. Starts Qdrant via `docker compose up -d`
3. Pulls Ollama models (`nomic-embed-text`, `llama3.2`)
4. Installs npm dependencies
5. Builds the MCP server
6. Installs globally (`iremember-mcp` command)
7. Runs the test harness to verify everything works

Then add the following to your `opencode.json`:

```json
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "iremember": {
      "type": "local",
      "command": ["node", "./mcp-server/dist/index.js"],
      "environment": {
        "IREMEMBER_CONFIG": "./config.yaml"
      },
      "enabled": true,
      "timeout": 60000
    }
  }
}
```

> If iremember is a subdirectory of your project (e.g., cloned into `my-project/iremember/`), adjust the paths accordingly:
> - `command`: `["node", "./iremember/mcp-server/dist/index.js"]`
> - `IREMEMBER_CONFIG`: `"./iremember/config.yaml"`

Restart OpenCode. Tools appear as `iremember_*` in the MCP tool list (`/mcps`).

## Configuration

Edit `config.yaml` to customize providers:

```yaml
qdrant:
  url: "http://localhost:6333"
  collection: "iremember_memories"

embed:
  provider: "ollama"            # ollama | openai | custom
  model: "nomic-embed-text"
  base_url: "http://localhost:11434"
  # dimensions: 768             # auto-detected if omitted

llm:
  provider: "ollama"            # ollama | openai | custom
  model: "llama3.2"
  base_url: "http://localhost:11434"
  # api_key: "sk-..."          # for OpenAI / custom providers

dedup_threshold: 0.92           # cosine similarity (0.0 - 1.0)
default_retrieval_limit: 10
```

### Using OpenAI

```yaml
embed:
  provider: "openai"
  model: "text-embedding-3-small"
  base_url: "https://api.openai.com/v1"
  api_key: "sk-..."

llm:
  provider: "openai"
  model: "gpt-4o-mini"
  base_url: "https://api.openai.com/v1"
  api_key: "sk-..."
```

## MCP Tools

### Core (save & retrieve)

| Tool | Description |
|------|-------------|
| `save_memory` | Embed text → store in Qdrant with metadata. Auto-scores importance via LLM. |
| `retrieve_memories` | Semantic search with natural language query. Optional tag filter. |
| `get_memory` | Fetch a single memory by ID. |
| `update_memory` | Modify an existing memory's text, tags, or importance. |
| `delete_memory` | Remove a memory by ID. |
| `list_recent` | List N most recently stored memories. |
| `search_by_tag` | Find all memories with a specific tag. |
| `get_stats` | Collection point count and vector count. |

### Management (deduplication & summarization)

| Tool | Description |
|------|-------------|
| `find_duplicates` | Scan up to 100 recent memories for near-duplicate pairs (cosine similarity). |
| `merge_memories` | Merge duplicates into a master record, discard the rest. Tracks merge history. |
| `summarize_memories` | LLM condenses multiple memories into a single concise paragraph. |
| `score_importance` | LLM rates text importance 1-10. |
| `extract_memories` | LLM extracts discrete, self-contained memories from conversation text and auto-saves them. |

## Skills

Three skills in `.agents/skills/` teach OpenCode when and how to use iremember:

| Skill | When to load | Description |
|-------|-------------|-------------|
| `iremember-retrieve` | Before answering questions | Fetch relevant past context |
| `iremember-save` | After decisions, preferences, or discoveries | Persist important information |
| `iremember-manage` | Periodically for housekeeping | Deduplicate, summarize, extract |

Load a skill with: `skill({ name: "iremember-save" })`

Skills are auto-discovered by OpenCode from `.agents/skills/`.

## Project Structure

```
iremember/
├── config.yaml                     # User-configurable settings
├── docker-compose.yml              # Qdrant Docker service
├── AGENTS.md                       # OpenCode standing instructions
├── install.ps1 / install.sh        # One-command setup
├── mcp-server/
│   ├── package.json
│   ├── tsconfig.json
│   ├── src/
│   │   ├── index.ts                # MCP server entry (stdio transport, 13 tools)
│   │   ├── config.ts               # YAML config loader with multi-path search
│   │   ├── embedding.ts            # Ollama + OpenAI-compat embedding providers
│   │   ├── llm.ts                  # Summarize, score importance, extract memories
│   │   ├── qdrant.ts               # Collection init, CRUD, vector search, dedup
│   │   ├── logger.ts               # Conditional debug logging
│   │   └── types.ts                # Zod schemas for config + all tool inputs
│   ├── test-mcp.ts                 # Integration test harness (6 tests)
│   ├── add-shebang.cjs             # Post-build shebang injector
│   └── dist/                       # Compiled output
└── .agents/skills/
    ├── iremember-save/SKILL.md
    ├── iremember-retrieve/SKILL.md
    └── iremember-manage/SKILL.md
```

## Qdrant Collection Schema

Each memory is stored as a Qdrant point with the following payload:

```json
{
  "text": "The user prefers TypeScript for MCP server development.",
  "tags": ["preference", "typescript"],
  "importance": 8,
  "source": "conversation",
  "timestamp": "2026-05-10T20:00:00.000Z",
  "summary_of": null,
  "deduplicated_from": null
}
```

- **`text`**: The memory content (1-2 sentences recommended)
- **`tags`**: Lowercase, hyphen-separated categories (`preference`, `architecture`, `bug-fix`, `python`)
- **`importance`**: 1-10 score, auto-evaluated by LLM or manually set
- **`source`**: Where the memory originated (`conversation`, `code-review`, `documentation`)
- **`summary_of`**: IDs of source memories if this is a summarized super-memory
- **`deduplicated_from`**: IDs of merged-in duplicate memories

## Debugging

Set `IREMEMBER_DEBUG=true` in the MCP environment to enable stderr logs:

```json
"environment": {
  "IREMEMBER_CONFIG": "./config.yaml",
  "IREMEMBER_DEBUG": "true"
}
```

Optionally write logs to a file:

```json
"IREMEMBER_LOG_FILE": "C:/temp/iremember.log"
```

### Test Harness

```
npx tsx mcp-server/test-mcp.ts
```

Runs 6 integration tests against the live MCP server:
1. MCP initialize handshake
2. List tools
3. Save a test memory
4. Retrieve by semantic search
5. Get collection stats
6. Clean up test data

Requires Qdrant (Docker) to be running. Ollama is optional — the test saves with a manual importance hint if LLM is unavailable.

### Manual Verification

```powershell
# Run the MCP server directly (enters stdio mode — leave it running)
node .\mcp-server\dist\index.js

# In another terminal, verify Qdrant is healthy
curl http://localhost:6333/health

# Verify Ollama has the models
ollama list
```

## What to Save

- User preferences (tools, languages, code style)
- Architectural decisions and their rationale
- Bug fixes and their solutions (`bug-fix` tag)
- Reusable code patterns (`pattern` tag)
- Project conventions and workflows
- Key facts about the codebase structure

## What NOT to Save

- Transient information that won't matter in future sessions
- Trivial conversational remarks
- Things the user explicitly tells you not to remember

## License

MIT
