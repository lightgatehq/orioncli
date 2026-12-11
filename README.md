# orioncli

[![test](https://github.com/lightgatehq/orioncli/actions/workflows/test.yml/badge.svg)](https://github.com/lightgatehq/orioncli/actions/workflows/test.yml)

A small command-line client for the [Orion API](https://mainnet.g.orionhq.run) —
Stellar/Soroban lending data (positions, activity, protocols) served from Lightgate's
gold read-model.

I kept it deliberately minimal: a single Node file, **no dependencies**. It uses the
built-in `fetch` and `readline`, so there is nothing to compile and nothing to audit
beyond one script. No telemetry, no update checks — the only network calls are the
Orion requests you ask for.

## Requirements

- Node.js **>= 18** (for the global `fetch`). I run it on Node 24.

## Quickstart

```sh
# 1. one-time setup — prompts for your key, validates it live, saves it 0600
npx github:lightgatehq/orioncli init

# 2. use it
npx github:lightgatehq/orioncli health
npx github:lightgatehq/orioncli positions <wallet>
```

If you would rather not store a key on disk, skip `init` and pass the key per call:

```sh
ORION_API_KEY=sk-orion-… npx github:lightgatehq/orioncli protocols
```

## Install

There is no npm-registry publish. Install and run straight from GitHub:

```sh
npx github:lightgatehq/orioncli health
```

or clone and link:

```sh
git clone https://github.com/lightgatehq/orioncli
cd orioncli && npm link      # puts `orion` and `orioncli` on your PATH
orion health
```

### Install names: `orion` and `orioncli`

The package is named `orioncli`, and its `bin` maps **both** `orion` and
`orioncli` to the same script. A global install — `npm link`, or a registry
install once published — puts both commands on your PATH, so `orion health` and
`orioncli health` are identical.

Today it installs from the Git repo (`github:lightgatehq/orioncli`), so no
registry name is resolved. The bare `orioncli` name is free on npm; publishing it
is an owner step (see [PUBLISH.md](PUBLISH.md)) and would additionally enable
`npx orioncli health` without the `github:` prefix. The short name `orion` on the
registry is an unrelated Eclipse Foundation package — which is why the npm handle
is `orioncli`, not `orion`.

## Configuration

Two settings, resolved with this precedence **everywhere**:

| Setting | Env var | Config file key | Default |
|---------|---------|-----------------|---------|
| Base URL | `ORION_API_URL` | `apiUrl` | `https://mainnet.g.orionhq.run` |
| API key | `ORION_API_KEY` | `apiKey` | — (required for authed commands) |

**Precedence: environment variable → config file → error.** For the key, if neither is
set, authed commands stop with `run \`orion init\` or set ORION_API_KEY`.

The config file is `~/.config/orion/config.json` (honoring `XDG_CONFIG_HOME`), written
by `orion init` with permissions `600`. The API key is sent as the `x-orion-token`
request header.

## Commands

### `orion init`

Interactive first-run setup. It prompts for the URL (defaulted) and key (input hidden),
checks the API is healthy, validates the key against an authed endpoint, and only then
writes the config. A bad key is rejected at setup time, not on your first real call.

```
$ orion init
Orion CLI setup

API URL [https://mainnet.g.orionhq.run]:
API key (input hidden):

Checking https://mainnet.g.orionhq.run …
  health: ok
  key:    accepted

Saved /home/you/.config/orion/config.json (mode 600).
Try: orion health
```

A wrong key never writes anything:

```
$ orion init
…
  health: ok
error: that API key was rejected (401). Check the key and run `orion init` again. Nothing written.
```

### `orion health`

Service status, the last indexed ledger, and staleness/lag. Unauthenticated, so it works
before you set a key.

```
$ orion health
Orion API — https://mainnet.g.orionhq.run
  status                 ok
  last indexed ledger    65947183
  data staleness         58s
  oracle staleness       n/a
  database               ok
  cache                  not_configured
```

### `orion positions <wallet> [--at-ledger N]`

A wallet's current aggregate positions across protocols.

```
$ orion positions GDL75PXBUUMD43KPEMAIVHJVP2KG3EQCPJ3NYKK444M55FXAD6RKOZCJ
Positions — GDL75PXBUUMD43KPEMAIVHJVP2KG3EQCPJ3NYKK444M55FXAD6RKOZCJ
  total value (USD)      37407.9946173316447
  aggregate health       1.0154789232202829532353002339
  aggregate net APY      0
  protocols
    blend      deposited 336231.1217975771883  borrowed 298823.1271802455436  HF 1.015478923220282953
  (indexed @ 65947245 | partial result)
```

`--at-ledger N` maps to the API's `as_of_ledger` query parameter. The **aggregate**
positions endpoint does not yet back point-in-time reads and answers a pinned request
with a `501`, surfaced verbatim (see [Ledger pinning](#ledger-pinning)):

```
$ orion positions GDL75PXBUUMD43KPEMAIVHJVP2KG3EQCPJ3NYKK444M55FXAD6RKOZCJ --at-ledger 65000000
error: request failed (501): {"error":{"code":"not_implemented","message":"as_of_ledger is not supported for aggregate positions yet; position_summaries are current-state only"} …
```

### `orion activities <wallet> [--limit N] [--at-ledger N]`

A wallet's activity feed. `--limit` caps rows (server default 50, max 100). `--at-ledger`
returns rows **at or before** that ledger.

```
$ orion activities GDL75PXBUUMD43KPEMAIVHJVP2KG3EQCPJ3NYKK444M55FXAD6RKOZCJ --limit 3
Activities — GDL75PXBUUMD43KPEMAIVHJVP2KG3EQCPJ3NYKK444M55FXAD6RKOZCJ  (3 rows)
  ledger     type                          usd  asset    tx
  65510135   withdraw_collateral             —  USDC     620ef0f1bc70…
  65481225   withdraw_collateral             —  USDC     1e0a72efaabd…
  65407696   supply_collateral               —  USDC     c8560ebadbfc…
  next_cursor: act:v1:1794324522:0:793860
  (indexed @ 65947245)
```

### `orion protocols`

The supported-protocol registry.

```
$ orion protocols
Protocols (1)
  blend      Blend              supported  activity feed
  (indexed @ 65947307 | partial result)
```

## Flags

| Flag | Effect |
|------|--------|
| `--json` | print the raw JSON response instead of the formatted view (on any command) |
| `--at-ledger N` | pin the read to ledger `N` (API parameter `as_of_ledger`) |
| `--limit N` | cap activity rows |
| `-h, --help` | usage |
| `-v, --version` | version |

## Ledger pinning

The API's point-in-time parameter is **`as_of_ledger`** (echoed back on supporting
endpoints as `meta.as_of_ledger`). The CLI exposes it as `--at-ledger N`. Support is
per-endpoint, and the CLI does not pretend otherwise:

- **`activities`** honors it — you get the feed as of ledger `N` (rows at or before `N`).
- **aggregate `positions`** does **not** back it yet and returns a real `501`
  (`as_of_ledger is not supported for aggregate positions yet`). The CLI surfaces the
  server's own message rather than faking a historical answer.

## Reviewer-grade reproducible example

Pin the activity feed at a finalized ledger below the current frontier and it replays to
the same rows every time. At capture the mainnet frontier was ledger `65,947,245`, so a
pin at `65,000,000` reads only finalized history:

```
$ orion activities GDL75PXBUUMD43KPEMAIVHJVP2KG3EQCPJ3NYKK444M55FXAD6RKOZCJ --at-ledger 65000000 --limit 3
Activities — GDL75PXBUUMD43KPEMAIVHJVP2KG3EQCPJ3NYKK444M55FXAD6RKOZCJ  (3 rows)
  ledger     type                          usd  asset    tx
  64927620   supply_collateral               —  USDC     71a606c04c6c…
  64927594   supply_collateral               —  USDC     8350930e7547…
  64152406   withdraw_collateral             —  USDC     6ddf708086ea…
  next_cursor: act:v1:1787857724:0:793845
  (indexed @ 65947245)
```

Every row is at ledger `≤ 65,000,000`, and the three rows are byte-for-byte identical on
every run — the pin reads finalized, immutable history. (The `indexed @` footer reflects
the live chain head at query time and therefore advances between runs; the activity rows,
which are the pinned data, do not. Use `--json` and compare the `data.activities` array
for an exact diff.)

## Errors

The CLI aims for one clear line on failure:

- **No key** for an authed command → `no API key found. Run \`orion init\` or set ORION_API_KEY.`
- **`401`** → `API key rejected (401). Set a valid ORION_API_KEY or run \`orion init\`.`
- **Any other non-2xx** → `request failed (<status>): <body excerpt>` (e.g. the `501` and
  `429` the API returns are passed through with their own messages).
- **Network failure** → `could not reach <host> (<reason>)`.

## Tests

The suite is dependency-free, like the CLI: it uses the built-in `node:test`
runner and `node:assert`, with a local `node:http` server standing in for the API
so nothing touches the network.

```sh
npm test      # node --test test/*.test.js
```

It covers argument parsing and dispatch, the `env > config file > error`
precedence, `init` (writes mode 600, rejects a bad key, writes nothing on
failure), error rendering (401 guidance, 429 passthrough, the aggregate-positions
501 surfaced verbatim), and the `health`/`positions`/`activities`/`protocols`
happy paths. Node 18 and 22 run it on every push (see the badge above).

## No telemetry

The CLI makes no calls other than the Orion request a command needs. No analytics, no
version pings.

## License

MIT — see [LICENSE](LICENSE).
