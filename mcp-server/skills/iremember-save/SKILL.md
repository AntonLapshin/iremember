---
name: iremember-save
description: Save important information as persistent memories using the iremember MCP. Use this when you need to remember facts, decisions, user preferences, code patterns, or project context for future retrieval.
---

## When to Use Me

Call this skill whenever you should persist information for later recall:

- The user states a **preference** (e.g., "I prefer tabs over spaces", "Use Python for scripts")
- A **decision** is made during the conversation (e.g., "Let's use PostgreSQL", "We'll refactor next sprint")
- You discover an important **fact** about the codebase (e.g., how auth works, the build system)
- The user gives you **context** that will matter in future sessions (e.g., project goals, constraints)
- A **bug fix** or **pattern** is identified that may recur
- The user explicitly asks you to **remember something**

## How to Save

Use the `save_memory` MCP tool from the iremember MCP server:

```
save_memory
  text: "<clear, self-contained memory text>"
  tags: ["<tag1>", "<tag2>"]         (categorize: e.g. preference, bug, architecture, python, react)
  importance_hint: <1-10>            (optional, auto-scored if omitted)
  source: "<source>"                 (default: "conversation")
```

### Guidelines

- **Be concise**: Memory text should be 1-2 sentences max, self-contained, and understandable out of context
- **Tag thoughtfully**: Use lowercase, hyphen-separated tags. Good tags: `preference`, `architecture`, `bug-fix`, `python`, `api-design`
- **Auto-importance**: If you don't set `importance_hint`, the LLM will score it. Only set it manually if you're confident
- **Save proactively**: When in doubt, save it. Redundant memories are cleaned up by deduplication
- **After saving**: Briefly confirm what was saved (e.g., "Saved: preference for React over Vue")
