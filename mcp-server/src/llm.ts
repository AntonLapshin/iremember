import { getConfig } from "./config.js";

interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

async function chatCompletion(messages: ChatMessage[]): Promise<string> {
  const config = getConfig();
  const provider = config.llm.provider;

  switch (provider) {
    case "ollama": {
      const url = `${config.llm.base_url}/api/chat`;
      const resp = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: config.llm.model,
          messages,
          stream: false,
        }),
      });
      if (!resp.ok) {
        const body = await resp.text();
        throw new Error(`Ollama chat failed (${resp.status}): ${body}`);
      }
      const data = (await resp.json()) as {
        message: { content: string };
      };
      return data.message.content;
    }
    case "openai":
    case "custom": {
      const url = `${config.llm.base_url}/chat/completions`;
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (config.llm.api_key) {
        headers["Authorization"] = `Bearer ${config.llm.api_key}`;
      }
      const resp = await fetch(url, {
        method: "POST",
        headers,
        body: JSON.stringify({
          model: config.llm.model,
          messages,
        }),
      });
      if (!resp.ok) {
        const body = await resp.text();
        throw new Error(`OpenAI chat failed (${resp.status}): ${body}`);
      }
      const data = (await resp.json()) as {
        choices: Array<{ message: { content: string } }>;
      };
      return data.choices[0]?.message?.content ?? "";
    }
    default:
      throw new Error(`Unknown LLM provider: ${provider}`);
  }
}

export async function summarizeMemories(texts: string[]): Promise<string> {
  const joined = texts.map((t, i) => `[${i + 1}] ${t}`).join("\n\n");
  const messages: ChatMessage[] = [
    {
      role: "system",
      content:
        "You are a memory summarizer. Combine the following memory fragments into a single concise summary paragraph. Preserve all important facts, decisions, preferences, and context. Do not omit any key information.",
    },
    {
      role: "user",
      content: `Summarize these memory fragments into one paragraph:\n\n${joined}`,
    },
  ];
  return chatCompletion(messages);
}

export async function scoreImportance(text: string): Promise<number> {
  const messages: ChatMessage[] = [
    {
      role: "system",
      content:
        "You rate the importance of a piece of information on a scale of 1-10.\n" +
        "1 = trivial, 5 = moderately useful, 10 = critical to remember.\n" +
        "Consider: long-term relevance, uniqueness, actionability, and whether it reflects preferences, decisions, or important facts.\n" +
        "Respond with ONLY a single integer between 1 and 10. No explanation.",
    },
    {
      role: "user",
      content: `Rate the importance (1-10) of this information:\n\n"${text}"`,
    },
  ];
  const resp = await chatCompletion(messages);
  const match = resp.match(/\d+/);
  if (!match) return 5;
  const score = parseInt(match[0], 10);
  return Math.max(1, Math.min(10, score));
}

export interface ExtractedMemoryItem {
  text: string;
  importance: number;
}

export async function extractMemories(
  conversationText: string
): Promise<ExtractedMemoryItem[]> {
  const messages: ChatMessage[] = [
    {
      role: "system",
      content:
        "You are a memory extraction engine. From the given conversation or text, extract discrete, self-contained memories that are worth remembering. Each memory should be a standalone sentence that captures a fact, decision, preference, or important context.\n\n" +
        "Respond with a JSON array of objects, each with fields:\n" +
        '- "text": the memory text (string, max 200 chars)\n' +
        '- "importance": integer 1-10 rating how important this is to remember\n\n' +
        "Only extract genuinely useful information. Skip small talk, greetings, and trivial remarks.",
    },
    {
      role: "user",
      content: `Extract memories from the following text. Return ONLY a JSON array:\n\n${conversationText}`,
    },
  ];
  const resp = await chatCompletion(messages);
  const jsonMatch = resp.match(/\[[\s\S]*\]/);
  if (!jsonMatch) return [];
  try {
    const items = JSON.parse(jsonMatch[0]) as ExtractedMemoryItem[];
    return items.map((item) => ({
      text: item.text,
      importance: Math.max(1, Math.min(10, item.importance)),
    }));
  } catch {
    return [];
  }
}
