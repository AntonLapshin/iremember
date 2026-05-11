# iremember — Persistent Memory for OpenCode

This project provides a persistent memory system for OpenCode, powered by Qdrant vector database.

## How It Works

- **Qdrant** stores memory embeddings in a Docker container on port 6333
- **iremember MCP server** bridges OpenCode and Qdrant, providing tools for save/retrieve/manage
- **Ollama** provides embedding and LLM capabilities locally (configurable)

## Core Rules

### Always retrieve context first

Before answering questions about the project, the user's preferences, or past decisions:

1. Load the `iremember-retrieve` skill
2. Use `retrieve_memories` with a well-formed query
3. Incorporate any relevant memories into your response

### Always save important information

After a decision is made, a preference is stated, or a key fact emerges:

1. Load the `iremember-save` skill
2. Use `save_memory` with concise text, appropriate tags, and source
3. Confirm what was saved briefly

### Maintain memory health

Periodically, especially when approaching context limits or after many saves:

1. Load the `iremember-manage` skill
2. Run `get_stats` to monitor growth
3. Run `find_duplicates` and `merge_memories` to deduplicate
4. Run `summarize_memories` on groups of related memories to consolidate

### What to save

- User preferences (tools, languages, frameworks, code style)
- Architectural decisions and their rationale
- Bug fixes and their solutions (tag: `bug-fix`)
- Reusable code patterns (tag: `pattern`)
- Project conventions and workflows
- Key facts about the codebase structure

### What NOT to save

- Transient information that won't matter later
- Trivial conversational remarks
- Things the user explicitly asks you not to remember

## Skill Usage

| Skill | When to Load |
|-------|-------------|
| `iremember-save` | When you need to persist something |
| `iremember-retrieve` | Before answering questions that need context |
| `iremember-manage` | For dedup, summarize, extract, or stats |

Load skills with `skill({ name: "iremember-save" })` etc.
