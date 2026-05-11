import { QdrantClient } from "@qdrant/js-client-rest";
import { getConfig } from "./config.js";
import { MemoryPayload } from "./types.js";
import { getEmbeddingDimensions } from "./embedding.js";
import { log } from "./logger.js";

let client: QdrantClient | null = null;
let initialized = false;

export function getClient(): QdrantClient {
  if (!client) {
    const config = getConfig();
    client = new QdrantClient({ url: config.qdrant.url });
  }
  return client;
}

export async function ensureCollection(): Promise<void> {
  if (initialized) return;
  const config = getConfig();
  const qdrant = getClient();
  const name = config.qdrant.collection;

  try {
    const info = await qdrant.getCollection(name);
    const dims = await getEmbeddingDimensions();
    const existingDims = info.config?.params?.vectors?.size;
    if (existingDims && existingDims !== dims) {
      throw new Error(
        `Collection "${name}" has ${existingDims} dimensions but embedding model produces ${dims}. Delete the collection or change the embed model in config.yaml.`
      );
    }
    initialized = true;
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    const msgLower = msg.toLowerCase();
    if (msgLower.includes("not found") || msgLower.includes("doesn't exist")) {
      const dims = await getEmbeddingDimensions();
      await qdrant.createCollection(name, {
        vectors: {
          size: dims,
          distance: "Cosine",
        },
      });
      log(
        `[iremember] Created collection "${name}" with ${dims}d vectors (Cosine distance)`
      );
      initialized = true;
    } else {
      throw err;
    }
  }
}

export async function upsertMemory(
  id: string,
  vector: number[],
  payload: MemoryPayload
): Promise<void> {
  await ensureCollection();
  const config = getConfig();
  const qdrant = getClient();
  await qdrant.upsert(config.qdrant.collection, {
    points: [
      {
        id,
        vector,
        payload: payload as unknown as Record<string, unknown>,
      },
    ],
  });
}

export async function searchMemories(
  queryVector: number[],
  limit: number,
  filterTags?: string[]
): Promise<
  Array<{ id: string; score: number; payload: MemoryPayload }>
> {
  await ensureCollection();
  const config = getConfig();
  const qdrant = getClient();

  let filter: Record<string, unknown> | undefined;
  if (filterTags && filterTags.length > 0) {
    filter = {
      must: filterTags.map((tag) => ({
        key: "tags",
        match: { value: tag },
      })),
    };
  }

  const result = await qdrant.search(config.qdrant.collection, {
    vector: queryVector,
    limit,
    filter,
    with_payload: true,
  });

  return result.map((r) => ({
    id: String(r.id),
    score: r.score,
    payload: r.payload as unknown as MemoryPayload,
  }));
}

export async function getMemory(
  id: string
): Promise<MemoryPayload | null> {
  await ensureCollection();
  const config = getConfig();
  const qdrant = getClient();
  try {
    const result = await qdrant.retrieve(config.qdrant.collection, {
      ids: [id],
      with_payload: true,
    });
    if (result.length === 0) return null;
    return result[0].payload as unknown as MemoryPayload;
  } catch {
    return null;
  }
}

export async function deleteMemory(id: string): Promise<boolean> {
  await ensureCollection();
  const config = getConfig();
  const qdrant = getClient();
  try {
    await qdrant.delete(config.qdrant.collection, {
      points: [id],
    });
    return true;
  } catch {
    return false;
  }
}

export async function listRecent(
  limit: number
): Promise<Array<{ id: string; payload: MemoryPayload }>> {
  await ensureCollection();
  const config = getConfig();
  const qdrant = getClient();
  const result = await qdrant.scroll(config.qdrant.collection, {
    limit,
    with_payload: true,
    with_vector: false,
  });
  return result.points.map((p) => ({
    id: String(p.id),
    payload: p.payload as unknown as MemoryPayload,
  }));
}

export async function getStats(): Promise<{
  collection: string;
  pointsCount: number;
  vectorsCount: number;
}> {
  const config = getConfig();
  const qdrant = getClient();
  try {
    await ensureCollection();
    const info = await qdrant.getCollection(config.qdrant.collection);
    return {
      collection: config.qdrant.collection,
      pointsCount: info.points_count ?? 0,
      vectorsCount: info.indexed_vectors_count ?? 0,
    };
  } catch {
    return {
      collection: config.qdrant.collection,
      pointsCount: 0,
      vectorsCount: 0,
    };
  }
}

export async function searchByTag(
  tag: string,
  limit: number
): Promise<Array<{ id: string; payload: MemoryPayload }>> {
  await ensureCollection();
  const config = getConfig();
  const qdrant = getClient();
  const result = await qdrant.scroll(config.qdrant.collection, {
    filter: {
      must: [{ key: "tags", match: { value: tag } }],
    },
    limit,
    with_payload: true,
    with_vector: false,
  });
  return result.points.map((p) => ({
    id: String(p.id),
    payload: p.payload as unknown as MemoryPayload,
  }));
}

function cosineSimilarity(a: number[], b: number[]): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  if (denom === 0) return 0;
  return dot / denom;
}

export interface DedupPair {
  id_a: string;
  text_a: string;
  id_b: string;
  text_b: string;
  similarity: number;
}

export async function findDuplicates(
  threshold: number
): Promise<DedupPair[]> {
  await ensureCollection();
  const config = getConfig();
  const qdrant = getClient();
  const limit = 100;

  const result = await qdrant.scroll(config.qdrant.collection, {
    limit,
    with_payload: true,
    with_vector: true,
  });

  const points = result.points;
  const pairs: DedupPair[] = [];

  for (let i = 0; i < points.length; i++) {
    for (let j = i + 1; j < points.length; j++) {
      const a = points[i];
      const b = points[j];
      if (!a.vector || !b.vector) continue;
      const sim = cosineSimilarity(
        a.vector as number[],
        b.vector as number[]
      );
      if (sim >= threshold) {
        pairs.push({
          id_a: String(a.id),
          text_a: (a.payload as Record<string, unknown>)?.text as string ?? "",
          id_b: String(b.id),
          text_b: (b.payload as Record<string, unknown>)?.text as string ?? "",
          similarity: Math.round(sim * 10000) / 10000,
        });
      }
    }
  }

  pairs.sort((a, b) => b.similarity - a.similarity);
  return pairs;
}

export async function mergeMemories(
  keepId: string,
  discardIds: string[],
  mergedText: string
): Promise<void> {
  await ensureCollection();
  const config = getConfig();
  const qdrant = getClient();

  const existing = await getMemory(keepId);
  if (!existing) throw new Error(`Memory ${keepId} not found`);

  const dedupFrom = [
    ...(existing.deduplicated_from ?? []),
    ...discardIds,
  ];

  await upsertMemory(keepId, [], {
    ...existing,
    text: mergedText,
    deduplicated_from: dedupFrom,
  });

  if (discardIds.length > 0) {
    await qdrant.delete(config.qdrant.collection, {
      points: discardIds,
    });
  }
}
