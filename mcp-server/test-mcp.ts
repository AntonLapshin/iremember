#!/usr/bin/env node
/**
 * iremember MCP Test Harness
 *
 * Spawns the iremember MCP server, connects via stdio using the
 * Model Context Protocol, and runs basic tests.
 *
 * Usage:
 *   node --import tsx test-mcp.ts
 *   npx tsx test-mcp.ts
 */

import { spawn, ChildProcess } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const MCP_SERVER_PATH = join(__dirname, "dist", "index.js");
const TEST_TIMEOUT = 30000;

let requestId = 0;

function send(proc: ChildProcess, method: string, params?: Record<string, unknown>): number {
  const id = ++requestId;
  const msg = JSON.stringify({ jsonrpc: "2.0", id, method, params: params ?? {} });
  proc.stdin!.write(msg + "\n");
  return id;
}

function sendNotification(proc: ChildProcess, method: string, params?: Record<string, unknown>): void {
  const msg = JSON.stringify({ jsonrpc: "2.0", method, params: params ?? {} });
  proc.stdin!.write(msg + "\n");
}

function readLine(proc: ChildProcess): Promise<string> {
  return new Promise((resolve, reject) => {
    const onData = (chunk: Buffer) => {
      const text = chunk.toString();
      const lines = text.split("\n");
      for (const line of lines) {
        if (line.trim()) {
          proc.stdout!.removeListener("data", onData);
          resolve(line.trim());
          return;
        }
      }
    };
    proc.stdout!.on("data", onData);
    setTimeout(() => reject(new Error("Timeout waiting for response")), TEST_TIMEOUT);
  });
}

async function call(proc: ChildProcess, method: string, params?: Record<string, unknown>): Promise<unknown> {
  const id = send(proc, method, params);
  const line = await readLine(proc);
  const response = JSON.parse(line);
  if (response.error) throw new Error(`RPC error: ${JSON.stringify(response.error)}`);
  if (response.id !== id) throw new Error(`Response id mismatch: expected ${id}, got ${response.id}`);
  return response.result;
}

async function run() {
  console.log("=".repeat(60));
  console.log("  iremember MCP Test Harness");
  console.log("=".repeat(60));
  console.log("");

  const proc = spawn("node", [MCP_SERVER_PATH], {
    env: {
      ...process.env,
      IREMEMBER_DEBUG: "true",
      IREMEMBER_CONFIG: join(__dirname, "..", "config.yaml"),
    },
    stdio: ["pipe", "pipe", "pipe"],
  });

  proc.stderr!.on("data", (chunk: Buffer) => {
    const text = chunk.toString().trim();
    if (text) console.log(`  [server] ${text.replace(/\n/g, "\n  [server] ")}`);
  });

  proc.on("exit", (code) => {
    if (code !== null && code !== 0) {
      console.log(`\n  [ERROR] Server exited with code ${code}`);
    }
  });

  let passed = 0;
  let failed = 0;
  const results: string[] = [];
  let savedMemoryId: string | null = null;

  try {
    // Test 1: Initialize
    console.log("\n[1/6] Initializing MCP connection...");
    const initResult = (await call(proc, "initialize", {
      protocolVersion: "2024-11-05",
      capabilities: {},
      clientInfo: { name: "iremember-tester", version: "1.0.0" },
    })) as { capabilities: Record<string, unknown> };

    // Send initialized notification (must NOT have id to be a proper JSON-RPC notification)
    sendNotification(proc, "notifications/initialized");
    results.push(initResult.capabilities ? "PASS initialize" : "FAIL initialize: no capabilities");
    initResult.capabilities ? passed++ : failed++;
    console.log(`  ${initResult.capabilities ? "PASS" : "FAIL"} initialize`);

    // Test 2: List tools
    console.log("\n[2/6] Listing tools...");
    const toolsList = (await call(proc, "tools/list")) as { tools: Array<{ name: string }> };
    const toolNames = toolsList.tools.map((t: { name: string }) => t.name);
    console.log(`  PASS tools/list — ${toolNames.length} tools found`);
    console.log(`    ${toolNames.join(", ")}`);
    passed++;

    // Test 3: Save a memory
    console.log("\n[3/6] Saving a test memory...");
    const saveResult = (await call(proc, "tools/call", {
      name: "save_memory",
      arguments: {
        text: "Test memory: The user prefers TypeScript for MCP server development.",
        tags: ["test", "preference", "typescript"],
        importance_hint: 8,
        source: "test-harness",
      },
    })) as { content: Array<{ text: string }>; isError?: boolean };

    if (saveResult.isError) {
      console.log(`  FAIL save_memory — tool error: ${saveResult.content[0].text}`);
      failed++;
    } else {
      const saved = JSON.parse(saveResult.content[0].text);
      if (saved.status === "saved" && saved.memory?.id) {
        savedMemoryId = saved.memory.id;
        console.log(`  PASS save_memory (id: ${saved.memory.id})`);
        passed++;
      } else {
        console.log(`  FAIL save_memory: ${saveResult.content[0].text}`);
        failed++;
      }
    }

    // Test 4: Retrieve memories
    console.log("\n[4/6] Retrieving memories...");
    const retrieveResult = (await call(proc, "tools/call", {
      name: "retrieve_memories",
      arguments: {
        query: "TypeScript MCP server development preferences",
        limit: 5,
      },
    })) as { content: Array<{ text: string }>; isError?: boolean };

    if (retrieveResult.isError) {
      console.log(`  FAIL retrieve_memories — tool error: ${retrieveResult.content[0].text}`);
      failed++;
    } else {
      const retrieved = JSON.parse(retrieveResult.content[0].text);
      if (retrieved.results && retrieved.results.length > 0) {
        console.log(`  PASS retrieve_memories — ${retrieved.results.length} results`);
        for (const r of retrieved.results.slice(0, 3)) {
          console.log(`    [${r.id}] score=${r.score.toFixed(3)} "${r.text.slice(0, 80)}..."`);
        }
        passed++;
      } else {
        console.log(`  FAIL retrieve_memories: no results`);
        failed++;
      }
    }

    // Test 5: Get stats
    console.log("\n[5/6] Getting stats...");
    const statsResult = (await call(proc, "tools/call", {
      name: "get_stats",
      arguments: {},
    })) as { content: Array<{ text: string }>; isError?: boolean };

    if (statsResult.isError) {
      console.log(`  FAIL get_stats — tool error: ${statsResult.content[0].text}`);
      failed++;
    } else {
      const stats = JSON.parse(statsResult.content[0].text);
      console.log(`  PASS get_stats — ${stats.pointsCount} points, ${stats.vectorsCount} vectors`);
      passed++;
    }

    // Test 6: Delete test memory
    if (savedMemoryId) {
      console.log("\n[6/6] Cleaning up test memory...");
      const deleteResult = (await call(proc, "tools/call", {
        name: "delete_memory",
        arguments: { memory_id: savedMemoryId },
      })) as { content: Array<{ text: string }>; isError?: boolean };

      if (deleteResult.isError) {
        console.log(`  FAIL delete_memory — tool error: ${deleteResult.content[0].text}`);
        failed++;
      } else {
        const deleted = JSON.parse(deleteResult.content[0].text);
        if (deleted.status === "deleted") {
          console.log(`  PASS delete_memory`);
          passed++;
        } else {
          console.log(`  FAIL delete_memory: ${deleteResult.content[0].text}`);
          failed++;
        }
      }
    } else {
      console.log("\n[6/6] Skipping cleanup (no saved memory)");
    }
  } catch (err) {
    console.log(`\n  [ERROR] ${err instanceof Error ? err.message : String(err)}`);
    failed++;
  }

  // Summary
  console.log("\n" + "=".repeat(60));
  console.log(`  Results: ${passed} passed, ${failed} failed`);
  console.log("=".repeat(60));

  proc.kill();
  process.exit(failed > 0 ? 1 : 0);
}

run().catch((err) => {
  console.error("Test harness error:", err);
  process.exit(1);
});
