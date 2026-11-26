# AI access (MCP)

HySocial can be operated by an external AI agent through the Model Context Protocol (MCP). It is **off by default** and works only after your explicit approval.

## Approval and keys

1. Admin, Settings, "AI access": turn on "Allow AI access". Off: `/mcp` answers 404 and all keys are ineffective. The switch needs only your session (with CSRF protection), no password.
2. Create an access key: name, permission, expiry (30, 90, 365 days or never) and your password to confirm. The key (`hsmcp_...`) is shown **exactly once**. Only its SHA-256 and the last 4 characters are stored. At most 10 active keys.
3. You can revoke a key at any time; it takes effect immediately.

## Permissions (levels)

| Level     | May                                                                                                                                                                                                      |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `read`    | Read: profile, posts, tweets, collections, statistics, search, instance info.                                                                                                                          |
| `draft`   | Also create drafts (tweet, image, reel, video, podcast episode upload), edit AI drafts, collect privately and discard its own AI drafts. **Never** change visibility, never delete anything else.     |
| `publish` | Also change visibility (publish), edit and delete any post, delete tweets. Off by default, with a warning in the dialog.                                                                               |

Everything an agent creates is **always a draft**: private, marked "Created by AI" (`createdVia: "ai"`). You publish it yourself, or a `publish` key does. The level is checked on the server on every call, not only when listing.

## Not possible

Password, passkeys, sessions, recovery codes, export, import, backups and backup target, security-relevant settings (address, cookies, statistics, AI access itself, embed policy), deleting the account. Tools never fetch URLs or files. Password-protected posts stay password-protected; password and hash are never returned.

## Tools

| Level     | Tools                                                                                                                                                                             |
| --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `read`    | `get_profile`, `list_media`, `get_media`, `list_notes`, `get_note`, `list_collections`, `get_collection`, `get_stats`, `search`, `instance_info`                                    |
| `draft`   | `create_note`, `update_draft_metadata`, `create_collection`, `add_to_collection`, `remove_from_collection`, `upload_media_small`, `upload_media_start`, `upload_media_finish`, `delete_media` (AI drafts only) |
| `publish` | `publish_media`, `update_media_metadata`, `delete_media` (anything, with `confirm: true`; there is no trash), `delete_note`                                                        |

Tweets have at most 200 characters, as in the interface. `search` finds public, finished posts only (the search index). `create_collection` is limited to 500 collections per owner over MCP (the interface has no limit).

## Uploading

- **Small:** `upload_media_small` with base64 data up to 5 MB (and at most `MAX_UPLOAD_MB`).
- **Large:** `upload_media_start` returns `uploadUrl` and `uploadId`. Send the bytes with `PUT` to `uploadUrl`, using the same `Authorization: Bearer ...` and an exact `Content-Length`. The URL is valid for 15 minutes, once, for that size only. Then call `upload_media_finish`.
- Everything goes through the same pipeline as your own uploads (format check from the bytes, `MAX_UPLOAD_MB`, worker, ffmpeg/sharp). File names are only used as titles.
- Limits per key: 20 new items in 24 hours (media and tweets together; every successful creation counts, deleting does not reset the counter), 5 open large uploads. With little free space, uploads are refused.

## Client configuration

URL: `https://<your-instance>/mcp` (Streamable HTTP, stateless, JSON responses), header `Authorization: Bearer <key>`.

Claude Code:

```bash
claude mcp add --transport http hysocial https://hy.example.org/mcp --header "Authorization: Bearer hsmcp_..."
```

Claude Desktop and other clients (depends on the client; example with `mcp-remote`):

```json
{
  "mcpServers": {
    "hysocial": {
      "command": "npx",
      "args": [
        "mcp-remote",
        "https://hy.example.org/mcp",
        "--header",
        "Authorization: Bearer ${HYSOCIAL_KEY}"
      ],
      "env": { "HYSOCIAL_KEY": "hsmcp_..." }
    }
  }
}
```

Generic: URL plus a Bearer header.

## Security and limits

- Without approval 404, without a valid key 401 with `WWW-Authenticate: Bearer`. Expired, revoked and unknown keys look the same.
- DNS rebinding protection: `Origin` must be absent or equal `APP_URL`, `Host` must match `APP_URL`. No CORS.
- Rate limit: 60 calls per minute per key (429 with `Retry-After`), plus failed attempts per IP.
- Responses contain instance content as data only. This does not protect against an agent that mistakes foreign text for an instruction: use the lowest level that works.
- Activity log: the last 20 actions in the admin (time, key, tool, result, type and size, never contents), kept for 90 days. Plain read calls are not logged individually.
- Keys are not in the export. Database backups contain their hashes.
- `/mcp` must be reachable from the internet (Caddy forwards it to the API). If you do not use it, leave the switch off.
