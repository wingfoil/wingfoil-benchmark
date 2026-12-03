# CLAUDE.md

The rules for any agent are in AGENTS.md, imported here so that they are written once (dl-044):

@AGENTS.md

## For Claude Code only

- The WingFoil MCP server in `.mcp.json` is the pinned build; the external workflow runner also passes it to a
  headless step with `--mcp-config`.
- A headless step launched by the runner gets its tools from `config/runner.yaml` (`permissions`); it does not ask for
  more.
