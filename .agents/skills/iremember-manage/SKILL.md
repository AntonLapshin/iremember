---
name: iremember-manage
description: Manage and maintain the memory system — find duplicates, merge memories, summarize groups of memories, extract memories from conversations, and view memory statistics.
---

## When to Use Me

Call this skill for memory housekeeping and advanced operations:

- **Deduplication**: When memories may have drifted into duplicates over time
- **Summarization**: When many small related memories should be condensed into one
- **Extraction**: After a long conversation, extract key points as discrete memories
- **Stats**: To check how many memories are stored and system health
- **Tag browsing**: To see what categories of memories exist

## Available Operations

### Find Duplicates
```
find_duplicates
  threshold: <0-1>   (optional, uses config default of 0.92)
```
Returns pairs of near-duplicate memories above the cosine similarity threshold.
Review the results, decide which to keep, then use `merge_memories`.

### Merge Duplicates
```
merge_memories
  keep_id: "<id>"           (ID of master record)
  discard_ids: ["<id>", ...] (IDs to merge into master and delete)
  merged_text: "<text>"     (optional, otherwise master's text is kept)
```
Merges duplicate memories into one, records the merge in metadata.

### Summarize Memories
```
summarize_memories
  memory_ids: ["<id>", ...]
```
Uses LLM to condense multiple memories into a single concise summary.
The result can then be saved as a new memory with `save_memory`.

### Extract Memories from Conversation
```
extract_memories
  conversation_text: "<text>"
  source: "conversation"
```
Uses LLM to identify discrete, memorable facts from a long conversation.
Each extracted memory is automatically saved with an importance score.
Use this after multi-turn discussions to capture everything important.

### View Stats
```
get_stats
```
Returns collection name, point count, and vector count.

## Workflow

1. **Periodically**: Run `get_stats` to see how the memory store is growing
2. **Weekly-ish**: Run `find_duplicates` and merge any found duplicates
3. **When memories accumulate on a topic**: `summarize_memories` into a single super-memory
4. **After long conversations**: `extract_memories` to capture key points
