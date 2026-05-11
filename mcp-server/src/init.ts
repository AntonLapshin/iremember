import * as readline from "node:readline";
import { writeFileSync, readFileSync, existsSync, mkdirSync, cpSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { execSync } from "node:child_process";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

function ask(rl: readline.Interface, question: string): Promise<string> {
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      resolve(answer.trim());
    });
  });
}

function printSection(n: number, total: number, label: string): void {
  console.log(`\n\x1b[33m[${n}/${total}] ${label}\x1b[0m`);
}

function checkCommand(cmd: string): boolean {
  try {
    execSync(`${cmd} --version`, { stdio: "pipe" });
    return true;
  } catch {
    return false;
  }
}

interface WizardConfig {
  qdrantUrl: string;
  qdrantCollection: string;
  embedProvider: string;
  embedModel: string;
  embedBaseUrl: string;
  embedApiKey: string;
  llmProvider: string;
  llmModel: string;
  llmBaseUrl: string;
  llmApiKey: string;
  dedupThreshold: string;
  retrievalLimit: string;
}

function installSkills(): void {
  const skillsSrc = resolve(__dirname, "..", "skills");
  const skillsDest = resolve(process.cwd(), ".agents", "skills");

  if (!existsSync(skillsSrc)) {
    console.log("  \x1b[33mWARNING: Skills directory not found in package — skipping\x1b[0m");
    return;
  }

  mkdirSync(skillsDest, { recursive: true });

  const skillDirs = ["iremember-save", "iremember-retrieve", "iremember-manage"];

  for (const dir of skillDirs) {
    const srcDir = resolve(skillsSrc, dir);
    const destDir = resolve(skillsDest, dir);
    if (existsSync(srcDir)) {
      cpSync(srcDir, destDir, { recursive: true });
      console.log(`  \x1b[32mInstalled skill: ${dir}\x1b[0m`);
    }
  }
}

const AGENTS_CONTENT = `# iremember — Persistent Memory for OpenCode

This project uses the iremember MCP server to maintain persistent memory, powered by Qdrant vector database.

## How It Works

- **iremember MCP server** provides tools for save/retrieve/manage of memories
- **Qdrant** stores memory embeddings in a Docker container on port 6333
- **Ollama** provides embedding and LLM capabilities locally (configurable)

## Core Rules

### Always retrieve context first

Before answering questions about the project, the user's preferences, or past decisions:

1. Load the \`iremember-retrieve\` skill
2. Use \`retrieve_memories\` with a well-formed query
3. Incorporate any relevant memories into your response

### Always save important information

After a decision is made, a preference is stated, or a key fact emerges:

1. Load the \`iremember-save\` skill
2. Use \`save_memory\` with concise text, appropriate tags, and source
3. Confirm what was saved briefly

### Maintain memory health

Periodically, especially when approaching context limits or after many saves:

1. Load the \`iremember-manage\` skill
2. Run \`get_stats\` to monitor growth
3. Run \`find_duplicates\` and \`merge_memories\` to deduplicate
4. Run \`summarize_memories\` on groups of related memories to consolidate

### What to save

- User preferences (tools, languages, frameworks, code style)
- Architectural decisions and their rationale
- Bug fixes and their solutions (tag: \`bug-fix\`)
- Reusable code patterns (tag: \`pattern\`)
- Project conventions and workflows
- Key facts about the codebase structure

### What NOT to save

- Transient information that won't matter later
- Trivial conversational remarks
- Things the user explicitly asks you not to remember

## Skill Usage

| Skill | When to Load |
|-------|-------------|
| \`iremember-save\` | When you need to persist something |
| \`iremember-retrieve\` | Before answering questions that need context |
| \`iremember-manage\` | For dedup, summarize, extract, or stats |

Load skills with \`skill({ name: "iremember-save" })\` etc.
`;

function installAgents(): void {
  const agentsPath = resolve(process.cwd(), "AGENTS.md");

  if (existsSync(agentsPath)) {
    const existing = readFileSync(agentsPath, "utf-8");
    if (existing.includes("iremember")) {
      console.log("  \x1b[33mAGENTS.md already contains iremember instructions — skipping\x1b[0m");
      return;
    }

    const updated = `<!-- iremember instructions added by iremember-mcp init -->\n\n${AGENTS_CONTENT}\n\n<!-- end iremember instructions -->\n\n${existing}`;
    writeFileSync(agentsPath, updated, "utf-8");
    console.log(`  \x1b[32mPrepended iremember instructions to existing AGENTS.md\x1b[0m`);
  } else {
    writeFileSync(agentsPath, AGENTS_CONTENT, "utf-8");
    console.log(`\x1b[32mCreated AGENTS.md\x1b[0m`);
  }
}

export async function runInit(): Promise<void> {
  console.log("\x1b[36m========================================\x1b[0m");
  console.log("\x1b[36m  iremember — Memory for OpenCode\x1b[0m");
  console.log("\x1b[36m  Interactive Setup\x1b[0m");
  console.log("\x1b[36m========================================\x1b[0m");

  // Prerequisite checks
  console.log("\n\x1b[33mChecking prerequisites...\x1b[0m");

  let dockerOk = false;
  try {
    execSync("docker --version", { stdio: "pipe" });
    console.log("  \x1b[32mDocker: OK\x1b[0m");
    dockerOk = true;
  } catch {
    console.log("  \x1b[31mDocker: NOT FOUND — Qdrant requires Docker\x1b[0m");
  }

  try {
    const version = execSync("node --version", { stdio: "pipe" }).toString().trim();
    console.log(`  \x1b[32mNode.js: ${version}\x1b[0m`);
  } catch {
    console.log("  \x1b[31mNode.js: NOT FOUND\x1b[0m");
  }

  const ollamaOk = checkCommand("ollama");
  if (ollamaOk) {
    console.log("  \x1b[32mOllama: OK\x1b[0m");
  } else {
    console.log("  \x1b[33mOllama: not found (optional — install from https://ollama.com)\x1b[0m");
  }

  if (!dockerOk) {
    console.log("\n\x1b[31mERROR: Docker is required to run Qdrant. Install Docker first.\x1b[0m");
    process.exit(1);
  }

  const totalSteps = 8;
  let step = 0;
  const cfg: WizardConfig = {
    qdrantUrl: "http://localhost:6333",
    qdrantCollection: "iremember_memories",
    embedProvider: "ollama",
    embedModel: "nomic-embed-text",
    embedBaseUrl: "http://localhost:11434",
    embedApiKey: "",
    llmProvider: "ollama",
    llmModel: "llama3.2",
    llmBaseUrl: "http://localhost:11434",
    llmApiKey: "",
    dedupThreshold: "0.92",
    retrievalLimit: "10",
  };

  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });

  try {
    // Qdrant
    printSection(++step, totalSteps, "Qdrant URL");
    const qurl = await ask(rl, `  URL [${cfg.qdrantUrl}]: `);
    if (qurl) cfg.qdrantUrl = qurl;

    printSection(++step, totalSteps, "Qdrant collection name");
    const qcol = await ask(rl, `  Collection [${cfg.qdrantCollection}]: `);
    if (qcol) cfg.qdrantCollection = qcol;

    // Embed
    printSection(++step, totalSteps, "Embedding provider (ollama / openai / custom)");
    const eprov = await ask(rl, `  Provider [${cfg.embedProvider}]: `);
    if (eprov) cfg.embedProvider = eprov;

    if (cfg.embedProvider === "ollama") {
      const emod = await ask(rl, `  Model [${cfg.embedModel}]: `);
      if (emod) cfg.embedModel = emod;
      const eurl = await ask(rl, `  Base URL [${cfg.embedBaseUrl}]: `);
      if (eurl) cfg.embedBaseUrl = eurl;
    } else {
      cfg.embedModel = "text-embedding-3-small";
      cfg.embedBaseUrl = "https://api.openai.com/v1";
      const emod = await ask(rl, `  Model [${cfg.embedModel}]: `);
      if (emod) cfg.embedModel = emod;
      const eurl = await ask(rl, `  Base URL [${cfg.embedBaseUrl}]: `);
      if (eurl) cfg.embedBaseUrl = eurl;
      const ekey = await ask(rl, "  API key: ");
      if (ekey) cfg.embedApiKey = ekey;
    }

    // LLM
    printSection(++step, totalSteps, "LLM provider (ollama / openai / custom)");
    const lprov = await ask(rl, `  Provider [${cfg.llmProvider}]: `);
    if (lprov) cfg.llmProvider = lprov;

    if (cfg.llmProvider === "ollama") {
      const lmod = await ask(rl, `  Model [${cfg.llmModel}]: `);
      if (lmod) cfg.llmModel = lmod;
      const lurl = await ask(rl, `  Base URL [${cfg.llmBaseUrl}]: `);
      if (lurl) cfg.llmBaseUrl = lurl;
    } else {
      cfg.llmModel = "gpt-4o-mini";
      cfg.llmBaseUrl = "https://api.openai.com/v1";
      const lmod = await ask(rl, `  Model [${cfg.llmModel}]: `);
      if (lmod) cfg.llmModel = lmod;
      const lurl = await ask(rl, `  Base URL [${cfg.llmBaseUrl}]: `);
      if (lurl) cfg.llmBaseUrl = lurl;
      const lkey = await ask(rl, "  API key: ");
      if (lkey) cfg.llmApiKey = lkey;
    }

    // Dedup
    printSection(++step, totalSteps, "Deduplication threshold (0.0 - 1.0)");
    const dth = await ask(rl, `  Threshold [${cfg.dedupThreshold}]: `);
    if (dth) cfg.dedupThreshold = dth;

    // Retrieval limit
    printSection(++step, totalSteps, "Default retrieval limit");
    const rlim = await ask(rl, `  Limit [${cfg.retrievalLimit}]: `);
    if (rlim) cfg.retrievalLimit = rlim;

    // Optional: pull ollama models
    if (
      (cfg.embedProvider === "ollama" || cfg.llmProvider === "ollama") &&
      ollamaOk
    ) {
      printSection(++step, totalSteps, "Pull Ollama models");
      const doPull = await ask(rl, "  Pull recommended models now? (y/n) [y]: ");
      if (doPull === "" || doPull.toLowerCase() === "y") {
        if (cfg.embedProvider === "ollama") {
          console.log(`  Pulling ${cfg.embedModel}...`);
          try {
            execSync(`ollama pull ${cfg.embedModel}`, { stdio: "inherit" });
          } catch {
            console.log(`  \x1b[33mWARNING: Failed to pull ${cfg.embedModel} — pull manually later\x1b[0m`);
          }
        }
        if (cfg.llmProvider === "ollama") {
          console.log(`  Pulling ${cfg.llmModel}...`);
          try {
            execSync(`ollama pull ${cfg.llmModel}`, { stdio: "inherit" });
          } catch {
            console.log(`  \x1b[33mWARNING: Failed to pull ${cfg.llmModel} — pull manually later\x1b[0m`);
          }
        }
      }
    } else {
      printSection(totalSteps, totalSteps, "Ollama models");
      console.log("  \x1b[33mSkipping (Ollama not installed or not configured)\x1b[0m");
    }
  } finally {
    rl.close();
  }

  // Build config.yaml content
  let yaml = "# iremember configuration\n";
  yaml += "# Generated by iremember-mcp init\n\n";
  yaml += "qdrant:\n";
  yaml += `  url: "${cfg.qdrantUrl}"\n`;
  yaml += `  collection: "${cfg.qdrantCollection}"\n`;
  yaml += "\n";
  yaml += "embed:\n";
  yaml += `  provider: "${cfg.embedProvider}"\n`;
  yaml += `  model: "${cfg.embedModel}"\n`;
  yaml += `  base_url: "${cfg.embedBaseUrl}"\n`;
  if (cfg.embedApiKey) {
    yaml += `  api_key: "${cfg.embedApiKey}"\n`;
  }
  yaml += "\n";
  yaml += "llm:\n";
  yaml += `  provider: "${cfg.llmProvider}"\n`;
  yaml += `  model: "${cfg.llmModel}"\n`;
  yaml += `  base_url: "${cfg.llmBaseUrl}"\n`;
  if (cfg.llmApiKey) {
    yaml += `  api_key: "${cfg.llmApiKey}"\n`;
  }
  yaml += "\n";
  yaml += `dedup_threshold: ${cfg.dedupThreshold}\n`;
  yaml += `default_retrieval_limit: ${cfg.retrievalLimit}\n`;

  const configPath = resolve(process.cwd(), "config.yaml");
  writeFileSync(configPath, yaml, "utf-8");
  console.log(`\n\x1b[32mWrote ${configPath}\x1b[0m`);

  // Install skills
  console.log("\n\x1b[33mInstalling skills...\x1b[0m");
  installSkills();

  // Install AGENTS.md
  installAgents();

  // Update/create opencode.json
  const opencodePath = resolve(process.cwd(), "opencode.json");
  let opencode: Record<string, unknown> = {};
  if (existsSync(opencodePath)) {
    try {
      const existing = JSON.parse(readFileSync(opencodePath, "utf-8"));
      if (existing && typeof existing === "object" && !Array.isArray(existing)) {
        opencode = existing as Record<string, unknown>;
      }
    } catch {
      console.log("  \x1b[33mWARNING: Could not parse opencode.json — creating new\x1b[0m");
    }
  }

  const mcp = (opencode.mcp as Record<string, unknown>) ?? {};
  mcp.iremember = {
    type: "local",
    command: ["iremember-mcp"],
    environment: { IREMEMBER_CONFIG: "./config.yaml" },
    enabled: true,
    timeout: 60000,
  };
  opencode.mcp = mcp;

  const existingSchema = opencode.$schema;
  if (!existingSchema) {
    opencode.$schema = "https://opencode.ai/config.json";
  }

  writeFileSync(opencodePath, JSON.stringify(opencode, null, 2) + "\n", "utf-8");
  console.log(`\x1b[32mUpdated ${opencodePath}\x1b[0m`);

  console.log("\n\x1b[36m========================================\x1b[0m");
  console.log("\x1b[36m  Setup complete!\x1b[0m");
  console.log("\x1b[36m========================================\x1b[0m");
  console.log("");
  console.log("What was set up:");
  console.log("  \x1b[32mconfig.yaml\x1b[0m — provider configuration");
  console.log("  \x1b[32mopencode.json\x1b[0m — MCP server registration");
  console.log("  \x1b[32mAGENTS.md\x1b[0m — OpenCode instructions for using iremember");
  console.log("  \x1b[32m.agents/skills/\x1b[0m — iremember skills (save, retrieve, manage)");
  console.log("");
  console.log("Next steps:");
  console.log("  1. Run \x1b[33miremember-mcp start\x1b[0m to start Qdrant");
  console.log("  2. Restart OpenCode");
  console.log("  3. Tools appear as iremember_* in the MCP tool list");
  console.log("");
  console.log("For DEBUG mode, edit opencode.json and add:");
  console.log('  "IREMEMBER_DEBUG": "true" to the environment block');
  console.log("");
}
