![Trademark Terminal — USPTO trademark search for print-on-demand sellers](assets/brand/github-header.png)

# Trademark Terminal

US trademark search for print-on-demand sellers. It keeps a copy of the USPTO's trademark record for
Class 025 (clothing, footwear and headwear), updates it daily, and answers three questions:

- **Search:** is this word or phrase a trademark?
- **Check text:** which live trademarks appear in this listing?
- **Bulk check:** how many live trademarks match each of these phrases?

Dead marks stay searchable, and each mark has its status, owner, goods and history.

This is information, not legal advice. Check important decisions with the USPTO or a lawyer.

## Ways to use it

| | |
| --- | --- |
| [Website](https://tmterminal.merchbase.co) | Search and mark pages, with a Merchbase sign-in |
| [MCP server](apps/docs/mcp.md) | Search, mark lookup and text screening for agents, with a Merchbase sign-in |
| [HTTP client](packages/http-client/README.md) | Typed TypeScript calls, with a Merchbase API key |
| [`tt` CLI](packages/cli/README.md) | JSON in the terminal, with a Merchbase API key |

The [user docs](https://tmterminal.merchbase.co/docs/) cover each one.

## Run it

You need Bun, Docker and access to the Merchbase 1Password vaults.

```sh
. scripts/install-tokens && bun install
bun run dev
```

This starts a local database with made-up trademarks, the API and the website, and prints their
addresses.

## Find your way

| Path | Holds |
| --- | --- |
| `apps/server` | The API, the MCP server and the worker that loads USPTO files |
| `apps/web` | The website |
| `apps/docs` | The user docs |
| `packages` | The HTTP client and the CLI |

Working on the code: start with [AGENTS.md](AGENTS.md). Why things are the way they are:
[decisions](docs/decisions.md). What we learned about the USPTO: [providers](docs/providers.md).
