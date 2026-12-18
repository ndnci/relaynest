# Without the web interface

Another program can drive Relaynest through its [API](../reference/api) alone: it creates the
domains, identities, mailboxes and aliases, reads the messages and sends. It then needs the API,
the worker, PostgreSQL and Redis, but not the web interface, the MCP server or the SMTP gateway.
`docker-compose.headless.yml` starts exactly those four services.

```bash
make headless-up        # or: docker compose -f docker-compose.headless.yml up -d --build --wait
make headless-down      # stops it; the data volumes are kept
```

The API listens on `127.0.0.1:3333` only (`HEADLESS_API_PORT` changes the port). PostgreSQL and
Redis publish no port.

## The first account and its token

With no web interface, nobody can sign up. The API container creates the first account itself,
after the migrations, from the `RELAYNEST_BOOTSTRAP_*` variables
([Configuration](../reference/configuration)):

| Variable | In `docker-compose.headless.yml` |
| --- | --- |
| `RELAYNEST_BOOTSTRAP_EMAIL` | `owner@relaynest.localhost` (change it in `.env`) |
| `RELAYNEST_BOOTSTRAP_WORKSPACE` | `Default` |
| `RELAYNEST_BOOTSTRAP_PASSWORD_FILE` | `/bootstrap/password` |
| `RELAYNEST_BOOTSTRAP_TOKEN_FILE` | `/bootstrap/token` |

When a file is absent, a generated value is written there, readable by its owner only. When the
token file already holds a token (`rn_` followed by 10 and 40 letters or digits, separated by
`_`), that token is accepted instead: the program that installs Relaynest can generate it and
keep its own copy. The token has every scope of the account. Read the generated one with:

```bash
docker compose -f docker-compose.headless.yml exec api cat /bootstrap/token
```

Running the command again changes nothing: an existing password is never rewritten, and a token
already accepted is not added twice. If accounts exist but none has the bootstrap email, it stops
without changing anything. The same command runs by hand:

```bash
node ace.js relaynest:bootstrap --email owner@example.com \
  --password-file /path/password --token-file /path/token --workspace "Default"
```

## Receiving mail

Inbound webhooks are `<PUBLIC_URL>/api/webhooks/…`, and providers must reach them on the API. Set
`PUBLIC_URL` to the public address that leads to the API. It may have a path: with
`PUBLIC_URL=https://host.example/relaynest`, webhooks are
`https://host.example/relaynest/api/webhooks/…`, and the reverse proxy in front of the API removes
`/relaynest` before passing them on. Expose `/api/webhooks/` only; the rest of the API is for the
program that drives Relaynest, on its own network.

## Memory

Measured on 2026-12-18 with the image built from this repository (`linux/amd64`, Intel Core
i7-10870H, Linux 7.0, Docker's own figures from `docker stats`), one workspace, no other activity.
The load was 252 API calls (creating, listing and deleting temporary aliases, identities and
message lists) and 50 messages sent at once through a generic SMTP provider, in 3.5 seconds.

| Service | Just started | At rest, after the load | Highest during the load |
| --- | --- | --- | --- |
| API | 174 MiB | 125 MiB | 252 MiB |
| Worker | 191 MiB | 118 MiB | 211 MiB |
| PostgreSQL | 41 MiB | 45 MiB | 103 MiB |
| Redis | 9 MiB | 10 MiB | 11 MiB |
| **Total** | **415 MiB** | **298 MiB** | **577 MiB** |

Plan for about 600 MiB of free memory, more with large attachments: the API and the worker hold a
message in memory while they parse or send it (`MAX_MESSAGE_BYTES`, 25 MiB by default).
