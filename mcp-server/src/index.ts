import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  Tool,
} from "@modelcontextprotocol/sdk/types.js";
import { randomUUID } from "node:crypto";

import { log } from "./logger.js";
import { loadConfig } from "./config.js";
import { embedText } from "./embedding.js";
import {
  summarizeMemories,
  scoreImportance,
  extractMemories,
} from "./llm.js";
import {
  ensureCollection,
  upsertMemory,
  searchMemories,
  getMemory,
  deleteMemory,
  listRecent,
  getStats,
  searchByTag,
  findDuplicates,
  mergeMemories,
} from "./qdrant.js";
import {
  SaveMemorySchema,
  RetrieveMemoriesSchema,
  GetMemorySchema,
  UpdateMemorySchema,
  DeleteMemorySchema,
  ListRecentSchema,
  DeduplicateSchema,
  SummarizeSchema,
  ScoreImportanceSchema,
  ExtractMemoriesSchema,
  SearchByTagSchema,
  MemoryPayload,
  MemoryRecord,
} from "./types.js";

const TOOLS: Tool[] = [
  {
    name: "save_memory",
    description:
      "Save a new memory. Embeds the text and stores it in the Qdrant vector database with metadata. Use this to persist important information, decisions, user preferences, and project context. IMPORTANT: tags should be used for categorization (e.g., 'preference', 'architecture', 'bug-fix').",
    inputSchema: {
      type: "object",
      properties: {
        text: {
          type: "string",
          description: "The memory text to save. Be concise — 1-2 sentences is ideal.",
        },
        tags: {
          type: "array",
          items: { type: "string" },
          description: "Tags for categorization (e.g., ['preference', 'python'])",
        },
        importance_hint: {
          type: "number",
          minimum: 1,
          maximum: 10,
          description: "Optional manual importance score. If omitted, auto-scored via LLM.",
        },
        source: {
          type: "string",
          description: "Where the memory came from (default: 'conversation')",
        },
      },
      required: ["text"],
    },
  },
  {
    name: "retrieve_memories",
    description:
      "Retrieve memories by semantic search. Returns the most relevant memories ranked by similarity score. Use this BEFORE answering questions about the project, user preferences, or past decisions. Formulate a good natural-language query describing what you need.",
    inputSchema: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "Natural language search query (not just keywords). E.g., 'What database does the user prefer?'",
        },
        limit: {
          type: "number",
          description: "Max results (default: 10)",
        },
        filter_tags: {
          type: "array",
          items: { type: "string" },
          description: "Optional: only return memories with these tags",
        },
      },
      required: ["query"],
    },
  },
  {
    name: "get_memory",
    description: "Retrieve a single memory by its ID.",
    inputSchema: {
      type: "object",
      properties: {
        memory_id: { type: "string", description: "The memory ID" },
      },
      required: ["memory_id"],
    },
  },
  {
    name: "update_memory",
    description: "Update an existing memory's text, tags, or importance.",
    inputSchema: {
      type: "object",
      properties: {
        memory_id: { type: "string", description: "The memory ID to update" },
        text: { type: "string", description: "Updated text content" },
        tags: {
          type: "array",
          items: { type: "string" },
          description: "Replacement tags",
        },
        importance: {
          type: "number",
          minimum: 1,
          maximum: 10,
          description: "Updated importance score",
        },
      },
      required: ["memory_id"],
    },
  },
  {
    name: "delete_memory",
    description: "Delete a memory by its ID.",
    inputSchema: {
      type: "object",
      properties: {
        memory_id: { type: "string", description: "The memory ID to delete" },
      },
      required: ["memory_id"],
    },
  },
  {
    name: "list_recent",
    description:
      "List the most recently stored memories in chronological order.",
    inputSchema: {
      type: "object",
      properties: {
        limit: {
          type: "number",
          description: "Max results (default: 20)",
        },
      },
    },
  },
  {
    name: "find_duplicates",
    description:
      "Scan recent memories (up to 100) for near-duplicate pairs based on cosine similarity. Returns pairs above the deduplication threshold. Use this periodically for memory housekeeping, then call merge_memories on any found duplicates.",
    inputSchema: {
      type: "object",
      properties: {
        threshold: {
          type: "number",
          minimum: 0,
          maximum: 1,
          description: "Override the configured dedup threshold (0-1). Default from config.yaml: 0.92",
        },
      },
    },
  },
  {
    name: "merge_memories",
    description:
      "Merge duplicate memories: keep one master record, discard the rest, and update the master's text (optionally with LLM summarization). Records which IDs were merged for audit trail.",
    inputSchema: {
      type: "object",
      properties: {
        keep_id: {
          type: "string",
          description: "ID of the memory to keep as master",
        },
        discard_ids: {
          type: "array",
          items: { type: "string" },
          description: "IDs of memories to merge into the master and then delete",
        },
        merged_text: {
          type: "string",
          description: "Optional: manually specify the merged text. If omitted, the master's text is kept as-is.",
        },
      },
      required: ["keep_id", "discard_ids"],
    },
  },
  {
    name: "summarize_memories",
    description:
      "Summarize a set of memories into a single concise paragraph using LLM. Preserves all key facts, decisions, and preferences. The result can be saved as a new memory with save_memory. Set summary_of to the source IDs when saving.",
    inputSchema: {
      type: "object",
      properties: {
        memory_ids: {
          type: "array",
          items: { type: "string" },
          description: "IDs of memories to summarize together",
        },
      },
      required: ["memory_ids"],
    },
  },
  {
    name: "score_importance",
    description:
      "Score the importance of a piece of text on a 1-10 scale using LLM. Use this to evaluate whether something is worth remembering before saving it.",
    inputSchema: {
      type: "object",
      properties: {
        text: {
          type: "string",
          description: "The text to score for importance",
        },
      },
      required: ["text"],
    },
  },
  {
    name: "extract_memories",
    description:
      "Extract discrete, self-contained memories from a chunk of conversation or documentation text using LLM. Returns a list of memory candidates with importance scores. Each extracted memory is automatically saved to Qdrant. Use this after long discussions or when processing a large document.",
    inputSchema: {
      type: "object",
      properties: {
        conversation_text: {
          type: "string",
          description: "The conversation or text to extract memories from",
        },
        source: {
          type: "string",
          description: "Label for the source (default: 'conversation')",
        },
      },
      required: ["conversation_text"],
    },
  },
  {
    name: "search_by_tag",
    description: "Find all memories matching a specific tag.",
    inputSchema: {
      type: "object",
      properties: {
        tag: { type: "string", description: "The tag to filter by" },
        limit: {
          type: "number",
          description: "Max results (default: 20)",
        },
      },
      required: ["tag"],
    },
  },
  {
    name: "get_stats",
    description: "Get statistics about the memory collection (point count, vector count).",
    inputSchema: {
      type: "object",
      properties: {},
    },
  },
];

function formatMemoryRecord(
  id: string,
  payload: MemoryPayload,
  score?: number
): MemoryRecord {
  return {
    id,
    score: score ?? 0,
    text: payload.text,
    tags: payload.tags ?? [],
    importance: payload.importance ?? 5,
    source: payload.source ?? "unknown",
    timestamp: payload.timestamp ?? new Date().toISOString(),
    summary_of: payload.summary_of ?? null,
    deduplicated_from: payload.deduplicated_from ?? null,
  };
}

function printHelp(): void {
  console.log("iremember-mcp — Persistent Memory for OpenCode");
  console.log("");
  console.log("Usage:");
  console.log("  iremember-mcp               Run the MCP server (stdio transport)");
  console.log("  iremember-mcp init          Initialize iremember in the current project");
  console.log("  iremember-mcp start         Start Qdrant via Docker");
  console.log("  iremember-mcp --help        Show this help");
  console.log("");
}

async function main() {
  const subcommand = process.argv[2];

  if (subcommand === "init") {
    const { runInit } = await import("./init.js");
    await runInit();
    return;
  }

  if (subcommand === "start") {
    const { runStart } = await import("./start.js");
    await runStart();
    return;
  }

  if (subcommand === "--help" || subcommand === "-h" || subcommand === "help") {
    printHelp();
    return;
  }

  if (subcommand !== undefined) {
    console.error(`Unknown command: ${subcommand}`);
    console.error("Run 'iremember-mcp --help' for usage.");
    process.exit(1);
  }

  log("[iremember] Starting up...");

  try {
    const config = loadConfig();
    log(
      `[iremember] Qdrant: ${config.qdrant.url} / ${config.qdrant.collection}`
    );
    log(
      `[iremember] Embed: ${config.embed.provider} / ${config.embed.model}`
    );
    log(
      `[iremember] LLM: ${config.llm.provider} / ${config.llm.model}`
    );
    log(`[iremember] Dedup threshold: ${config.dedup_threshold}`);

    try {
      await ensureCollection();
      log("[iremember] Qdrant collection ready.");
    } catch (err) {
      log(
        "[iremember] Qdrant/Ollama not available at startup — will retry on first operation:",
        err instanceof Error ? err.message : String(err)
      );
    }
  } catch (err) {
    log(
      "[iremember] Failed during startup:",
      err instanceof Error ? err.message : String(err)
    );
    // Continue anyway — tools will return errors until services are available
  }

  const server = new Server(
    { name: "iremember", version: "1.0.0" },
    { capabilities: { tools: {} } }
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: TOOLS,
  }));

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params;
    const raw = (args ?? {}) as Record<string, unknown>;

    try {
      switch (name) {
        case "save_memory": {
          const { text, tags, importance_hint, source } =
            SaveMemorySchema.parse(raw);
          const id = randomUUID();
          let importance = importance_hint ?? 5;
          try {
            importance = importance_hint ?? (await scoreImportance(text));
          } catch {
            // LLM unavailable, use hint or default
          }
          const vector = await embedText(text);
          const payload: MemoryPayload = {
            text,
            tags,
            importance,
            source,
            timestamp: new Date().toISOString(),
            summary_of: null,
            deduplicated_from: null,
          };
          await upsertMemory(id, vector, payload);
          const record = formatMemoryRecord(id, payload);
          return {
            content: [
              {
                type: "text",
                text: JSON.stringify(
                  { status: "saved", memory: record },
                  null,
                  2
                ),
              },
            ],
          };
        }

        case "retrieve_memories": {
          const { query, limit, filter_tags } =
            RetrieveMemoriesSchema.parse(raw);
          const vector = await embedText(query);
          const results = await searchMemories(
            vector,
            limit,
            filter_tags
          );
          const records = results.map((r) =>
            formatMemoryRecord(r.id, r.payload, r.score)
          );
          return {
            content: [
              {
                type: "text",
                text: JSON.stringify({ results: records }, null, 2),
              },
            ],
          };
        }

        case "get_memory": {
          const { memory_id } = GetMemorySchema.parse(raw);
          const payload = await getMemory(memory_id);
          if (!payload) {
            return {
              content: [
                { type: "text", text: `Memory "${memory_id}" not found.` },
              ],
            };
          }
          const record = formatMemoryRecord(memory_id, payload);
          return {
            content: [
              {
                type: "text",
                text: JSON.stringify({ memory: record }, null, 2),
              },
            ],
          };
        }

        case "update_memory": {
          const { memory_id, text, tags, importance } =
            UpdateMemorySchema.parse(raw);
          const existing = await getMemory(memory_id);
          if (!existing) {
            return {
              content: [
                {
                  type: "text",
                  text: `Memory "${memory_id}" not found.`,
                },
              ],
            };
          }
          const newText = text ?? existing.text;
          const newPayload: MemoryPayload = {
            ...existing,
            text: newText,
            tags: tags ?? existing.tags,
            importance: importance ?? existing.importance,
            timestamp: new Date().toISOString(),
          };
          const vector = text ? await embedText(newText) : [];
          await upsertMemory(memory_id, vector.length > 0 ? vector : [], newPayload);
          const record = formatMemoryRecord(memory_id, newPayload);
          return {
            content: [
              {
                type: "text",
                text: JSON.stringify(
                  { status: "updated", memory: record },
                  null,
                  2
                ),
              },
            ],
          };
        }

        case "delete_memory": {
          const { memory_id } = DeleteMemorySchema.parse(raw);
          const ok = await deleteMemory(memory_id);
          return {
            content: [
              {
                type: "text",
                text: JSON.stringify({
                  status: ok ? "deleted" : "not_found",
                  memory_id,
                }),
              },
            ],
          };
        }

        case "list_recent": {
          const { limit } = ListRecentSchema.parse(raw);
          const items = await listRecent(limit);
          const records = items.map((i) => formatMemoryRecord(i.id, i.payload));
          return {
            content: [
              {
                type: "text",
                text: JSON.stringify({ memories: records }, null, 2),
              },
            ],
          };
        }

        case "find_duplicates": {
          const { threshold } = DeduplicateSchema.parse(raw);
          const config = loadConfig();
          const effectiveThreshold = threshold ?? config.dedup_threshold;
          const pairs = await findDuplicates(effectiveThreshold);
          return {
            content: [
              {
                type: "text",
                text: JSON.stringify(
                  {
                    threshold: effectiveThreshold,
                    duplicate_count: pairs.length,
                    duplicates: pairs,
                  },
                  null,
                  2
                ),
              },
            ],
          };
        }

        case "merge_memories": {
          const { keep_id, discard_ids, merged_text } = raw as {
            keep_id: string;
            discard_ids: string[];
            merged_text?: string;
          };
          const keep = await getMemory(keep_id);
          if (!keep) {
            return {
              content: [
                {
                  type: "text",
                  text: `Memory "${keep_id}" not found.`,
                },
              ],
            };
          }
          await mergeMemories(
            keep_id,
            discard_ids,
            merged_text ?? keep.text
          );
          return {
            content: [
              {
                type: "text",
                text: JSON.stringify({
                  status: "merged",
                  keep_id,
                  discarded: discard_ids,
                }),
              },
            ],
          };
        }

        case "summarize_memories": {
          const { memory_ids } = SummarizeSchema.parse(raw);
          const texts: string[] = [];
          for (const id of memory_ids) {
            const p = await getMemory(id);
            if (p) texts.push(p.text);
          }
          if (texts.length === 0) {
            return {
              content: [
                {
                  type: "text",
                  text: "No valid memories found for the given IDs.",
                },
              ],
            };
          }
          const summary = await summarizeMemories(texts);
          return {
            content: [
              {
                type: "text",
                text: JSON.stringify(
                  {
                    summary,
                    source_count: texts.length,
                    source_ids: memory_ids,
                  },
                  null,
                  2
                ),
              },
            ],
          };
        }

        case "score_importance": {
          const { text } = ScoreImportanceSchema.parse(raw);
          const score = await scoreImportance(text);
          return {
            content: [
              {
                type: "text",
                text: JSON.stringify({ text, importance: score }),
              },
            ],
          };
        }

        case "extract_memories": {
          const { conversation_text, source } =
            ExtractMemoriesSchema.parse(raw);
          const items = await extractMemories(conversation_text);
          const saved: MemoryRecord[] = [];
          for (const item of items) {
            const id = randomUUID();
            try {
              const vector = await embedText(item.text);
              const payload: MemoryPayload = {
                text: item.text,
                tags: [],
                importance: item.importance,
                source,
                timestamp: new Date().toISOString(),
                summary_of: null,
                deduplicated_from: null,
              };
              await upsertMemory(id, vector, payload);
              saved.push(formatMemoryRecord(id, payload));
            } catch (err) {
              log(
                `[iremember] Failed to save extracted memory "${item.text}":`,
                err instanceof Error ? err.message : String(err)
              );
            }
          }
          return {
            content: [
              {
                type: "text",
                text: JSON.stringify(
                  { extracted: items.length, saved: saved.length, memories: saved },
                  null,
                  2
                ),
              },
            ],
          };
        }

        case "search_by_tag": {
          const { tag, limit } = SearchByTagSchema.parse(raw);
          const items = await searchByTag(tag, limit);
          const records = items.map((i) =>
            formatMemoryRecord(i.id, i.payload)
          );
          return {
            content: [
              {
                type: "text",
                text: JSON.stringify(
                  { tag, count: records.length, results: records },
                  null,
                  2
                ),
              },
            ],
          };
        }

        case "get_stats": {
          const stats = await getStats();
          return {
            content: [
              {
                type: "text",
                text: JSON.stringify(stats, null, 2),
              },
            ],
          };
        }

        default:
          return {
            content: [
              {
                type: "text",
                text: `Unknown tool: ${name}`,
              },
            ],
            isError: true,
          };
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      log(`[iremember] Error in tool "${name}":`, message);
      return {
        content: [{ type: "text", text: `Error: ${message}` }],
        isError: true,
      };
    }
  });

  const transport = new StdioServerTransport();
  await server.connect(transport);
  log("[iremember] MCP server ready on stdio");
}

main().catch((err) => {
  console.error("[iremember] Fatal error:", err);
  process.exit(1);
});
