import { getConfig } from "./config.js";
import { log } from "./logger.js";

let dimensionsCache: number | null = null;

async function ollamaEmbed(texts: string[]): Promise<number[][]> {
  const config = getConfig();
  const url = `${config.embed.base_url}/api/embed`;
  const resp = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model: config.embed.model, input: texts }),
  });
  if (!resp.ok) {
    const body = await resp.text();
    throw new Error(`Ollama embed failed (${resp.status}): ${body}`);
  }
  const data = (await resp.json()) as { embeddings: number[][] };
  return data.embeddings;
}

async function openaiEmbed(texts: string[]): Promise<number[][]> {
  const config = getConfig();
  const url = `${config.embed.base_url}/embeddings`;
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (config.embed.api_key) {
    headers["Authorization"] = `Bearer ${config.embed.api_key}`;
  }
  const resp = await fetch(url, {
    method: "POST",
    headers,
    body: JSON.stringify({ model: config.embed.model, input: texts }),
  });
  if (!resp.ok) {
    const body = await resp.text();
    throw new Error(`OpenAI embed failed (${resp.status}): ${body}`);
  }
  const data = (await resp.json()) as { data: Array<{ embedding: number[] }> };
  return data.data.map((d) => d.embedding);
}

export async function embedText(text: string): Promise<number[]> {
  const result = await embedTexts([text]);
  return result[0];
}

export async function embedTexts(texts: string[]): Promise<number[][]> {
  const config = getConfig();
  switch (config.embed.provider) {
    case "ollama":
      return ollamaEmbed(texts);
    case "openai":
    case "custom":
      return openaiEmbed(texts);
    default:
      throw new Error(`Unknown embed provider: ${config.embed.provider}`);
  }
}

export async function getEmbeddingDimensions(): Promise<number> {
  if (dimensionsCache) return dimensionsCache;
  const config = getConfig();
  if (config.embed.dimensions) {
    dimensionsCache = config.embed.dimensions;
    return dimensionsCache;
  }
  try {
    const vec = await embedText("test");
    dimensionsCache = vec.length;
    return dimensionsCache;
  } catch (err) {
    log("[iremember] Failed to detect embedding dimensions:", err);
    throw err;
  }
}
