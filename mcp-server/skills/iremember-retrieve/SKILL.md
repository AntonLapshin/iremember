---
name: iremember-retrieve
description: Retrieve relevant memories from the iremember MCP before answering questions or making decisions. Use this to recall past context, user preferences, decisions, and project knowledge.
---

## When to Use Me

Call this skill when:

- The user asks a **question** that may have been discussed before
- You need **context** to make a recommendation or decision
- You're about to write code and want to check for **documented patterns/preferences**
- The user references something vague ("like we discussed before", "remember that thing?")
- You start a new session and need to understand the project background
- You want to check if a similar problem was solved before

## How to Retrieve

Use the `retrieve_memories` MCP tool from the iremember MCP server:

```
retrieve_memories
  query: "<natural language search query>"
  limit: <number>                    (default: 10)
  filter_tags: ["<tag>"]            (optional: narrow by tag)
```

### Guidelines

- **Form good queries**: Write a natural language sentence describing what you're looking for, not just keywords
  - Good: "What database does the user prefer for new projects?"
  - Poor: "database"
- **Check before answering**: If the user's question involves past context, retrieve first
- **Use filter_tags for precision**: If you know the category, filter by tag (e.g., `filter_tags: ["preference"]`)
- **Iterate if needed**: If the first search doesn't yield relevant results, try rephrasing or broader queries
- **Cite memories**: When you use retrieved information, mention it came from memory so the user knows

### Supporting Tools

- `search_by_tag` — List all memories with a specific tag
- `list_recent` — See what was saved recently
- `get_memory` — Fetch a specific memory by ID
