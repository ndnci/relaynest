# REST API

* OpenAPI 3.1 document: `GET /api/v1/openapi.json`
* Interactive reference: `/api/docs`

Both are served through the web app (`https://relaynest.example.com/api/...`).

## Authentication

* **Bearer tokens** — create an *API* token in <UiPath :items="['MCP','New token']" /> (kind "REST API client") and send
  `Authorization: Bearer rn_…`. Tokens carry scopes and optional identity/mailbox restrictions.
* **Browser sessions** — HttpOnly session cookie plus the `X-XSRF-TOKEN` header (value of the
  `XSRF-TOKEN` cookie) on mutating requests. `X-Workspace-Id` selects the workspace.

## Conventions

* JSON bodies; errors are `{"errors":[{"code","message","field?"}]}` with stable `code` values and
  translated messages (`Accept-Language`).
* Lists are paginated with `page` and `perPage` (max 100) and return `{ data, meta }`.
* `POST /api/v1/messages/send` accepts an `Idempotency-Key` header.
* Rate limits: 600 requests/minute per principal, 120 sends/minute, 10 login attempts/minute per IP.
  `429` responses include `Retry-After`.

## Example

```bash
curl -X POST https://relaynest.example.com/api/v1/messages/send \
  -H "Authorization: Bearer $RELAYNEST_TOKEN" -H "Content-Type: application/json" \
  -H "Idempotency-Key: order-1234" \
  -d '{"from":"jobs@example.com","to":["candidate@example.org"],"subject":"Interview","text":"Hello!"}'
```

The response (`202`) contains the queued message; its status changes to `sent`, then `delivered`,
`bounced` or `complained` as provider events arrive.
