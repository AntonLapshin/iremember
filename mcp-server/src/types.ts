import { z } from "zod";

export const EmbedProviderSchema = z.enum(["ollama", "openai", "custom"]);
export const LlmProviderSchema = z.enum(["ollama", "openai", "custom"]);

export const ConfigSchema = z.object({
  qdrant: z.object({
    url: z.string().default("http://localhost:6333"),
    collection: z.string().default("iremember_memories"),
  }),
  embed: z.object({
    provider: EmbedProviderSchema.default("ollama"),
    model: z.string().default("nomic-embed-text"),
    base_url: z.string().default("http://localhost:11434"),
    dimensions: z.number().int().positive().optional(),
    api_key: z.string().optional(),
  }),
  llm: z.object({
    provider: LlmProviderSchema.default("ollama"),
    model: z.string().default("llama3.2"),
    base_url: z.string().default("http://localhost:11434"),
    api_key: z.string().optional(),
  }),
  dedup_threshold: z.number().min(0).max(1).default(0.92),
  default_retrieval_limit: z.number().int().positive().default(10),
});

export type Config = z.infer<typeof ConfigSchema>;

export interface MemoryPayload {
  text: string;
  tags: string[];
  importance: number;
  source: string;
  timestamp: string;
  summary_of: string[] | null;
  deduplicated_from: string[] | null;
}

export interface MemoryRecord {
  id: string;
  score: number;
  text: string;
  tags: string[];
  importance: number;
  source: string;
  timestamp: string;
  summary_of: string[] | null;
  deduplicated_from: string[] | null;
}

export const SaveMemorySchema = z.object({
  text: z.string().min(1),
  tags: z.array(z.string()).default([]),
  importance_hint: z.number().min(1).max(10).optional(),
  source: z.string().default("conversation"),
});

export const RetrieveMemoriesSchema = z.object({
  query: z.string().min(1),
  limit: z.number().int().positive().default(10),
  filter_tags: z.array(z.string()).optional(),
});

export const GetMemorySchema = z.object({
  memory_id: z.string().min(1),
});

export const UpdateMemorySchema = z.object({
  memory_id: z.string().min(1),
  text: z.string().min(1).optional(),
  tags: z.array(z.string()).optional(),
  importance: z.number().min(1).max(10).optional(),
});

export const DeleteMemorySchema = z.object({
  memory_id: z.string().min(1),
});

export const ListRecentSchema = z.object({
  limit: z.number().int().positive().default(20),
});

export const DeduplicateSchema = z.object({
  threshold: z.number().min(0).max(1).optional(),
});

export const SummarizeSchema = z.object({
  memory_ids: z.array(z.string().min(1)).min(1),
});

export const ScoreImportanceSchema = z.object({
  text: z.string().min(1),
});

export const ExtractMemoriesSchema = z.object({
  conversation_text: z.string().min(1),
  source: z.string().default("conversation"),
});

export const SearchByTagSchema = z.object({
  tag: z.string().min(1),
  limit: z.number().int().positive().default(20),
});
