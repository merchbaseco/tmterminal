---
title: Sign in
---

# Sign in

Every data procedure needs a Cloudflare browser session, OAuth token, or a suite-wide machine credential. There are no Trademark Terminal-only keys and no anonymous search routes.

## Website

Open [tmterminal.merchbase.co](https://tmterminal.merchbase.co/search) and sign in. The whole site needs it, including [Status](/status) and these docs.

Search defaults live on [Account](https://tmterminal.merchbase.co/account).

## API keys

Create and retire keys in the [MerchBase Account Center](https://merchbase.co/account/api-keys/). The same `mbk_v1` key works for `tt` and `@tmterminal/http-client`; it contains the native Cloudflare service-token transport.

```sh
export MERCHBASE_API_KEY="your_api_key"
```

Hosted MCP does not accept API keys. It uses Cloudflare Access OAuth. See [MCP](/mcp).

## What a key can call

| Job | Session | API key |
| --- | --- | --- |
| Search, get, screen, match | Yes | Yes |
| Account identity and status totals | Yes | Yes |
| Search defaults | Yes | No |
| Operator source pages | Operator session | No |
| Hosted MCP | OAuth only | No |

## What's next

- [Quickstart](/quickstart)
- [CLI](/cli)
- [HTTP client](/http-client)
- [MCP](/mcp)
