# CLAUDE.md

@AGENTS.md

## Notes for Claude Code

- Follow the rules in AGENTS.md. Rule 1 matters most: this project must never use Claude subscription auth, only `ANTHROPIC_API_KEY`.
- Before finishing a change, run `npm run typecheck` and `npm test`. For changes to bindings or imports, also run the dry-run deploy.
- Never read, print or commit `.dev.vars`, `.agent-state.json` or `config/clients.json`. They hold real tokens and client details.
- Don't run `npm run deploy`, `npm run secrets:push`, `npm run agent:setup`, `npm run webhook:set` or remote `wrangler d1` commands unless asked. They change live resources.
- For Managed Agents or MCP connector code, read the SDK's type definitions first; these APIs are in beta.
