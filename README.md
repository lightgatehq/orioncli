# orioncli

A tiny command-line client for the [Orion API](https://mainnet.g.orionhq.run) — DeFi positions, activity history, and protocol data on Stellar, straight from your terminal.

Zero dependencies. One file. Node 18+.

## Try it in 30 seconds

No install, no API key — the health check is public:

```
npx github:lightgatehq/orioncli health
```

If that prints a live ledger number, you're talking to mainnet.

## Install

Run it ad hoc with `npx` (as above), or install globally:

```
npm install -g github:lightgatehq/orioncli
orioncli health
```

## Set up your API key

Data commands (positions, activities, protocols, contracts) need an API key. Get one from the Lightgate team, then run:

```
orioncli init
```

It asks for the API URL (press Enter for the default) and your key, checks the key against the live API before saving anything, and writes it to `~/.config/orion/config.json` with owner-only permissions (600). A rejected key is never written.

Prefer environment variables? Skip `init` and set `ORION_API_KEY` instead — it always wins over the config file:

```
ORION_API_KEY=sk-orion-… orioncli protocols
```

## Commands

| Command | What you get |
|---|---|
| `orioncli health` | API status and the last indexed ledger (no key needed) |
| `orioncli init` | interactive API-key setup |
| `orioncli protocols` | the protocols Orion tracks |
| `orioncli contracts <protocol> [--limit N]` | a protocol's catalogued contracts with deployment provenance: type, wasm hash, factory, deployment ledger/time, discovery ledger (default 100 rows, max 1000) |
| `orioncli positions <wallet>` | a wallet's DeFi positions across protocols |
| `orioncli activities <wallet> [--limit N]` | a wallet's activity feed (default 50 rows, max 100) |
| `orioncli sushi positions <wallet> [--at-ledger N]` | a wallet's open SushiSwap V3 positions: range, token amounts at the pool's last stored price, and fees credited so far |
| `orioncli sushi pools` | SushiSwap V3 pools with their token balances |

The `sushi` commands identify tokens by contract address, because a symbol such as USDC can be issued by anyone. They show no USD values. On an Orion API that does not serve SushiSwap yet they say so and exit with status 1.

Example:

```
orioncli positions GDL75PXBUUMD43KPEMAIVHJVP2KG3EQCPJ3NYKK444M55FXAD6RKOZCJ
```

The default output is a formatted, human-readable view. Add `--json` to any command for the raw JSON response — that pipes cleanly into `jq`.

## Repeatable reads: `--at-ledger`

Live data moves. If you want an answer that comes out identical every time you ask — for a report, a test fixture, or comparing notes with someone else — pin the read to a ledger:

```
orioncli activities GDL75PXBUUMD43KPEMAIVHJVP2KG3EQCPJ3NYKK444M55FXAD6RKOZCJ --at-ledger 65000000 --limit 3
```

Run it today or next month: same ledger, same rows. `--at-ledger N` maps to the API's `as_of_ledger` parameter. Routes that don't support historical reads say so with an explicit error instead of silently returning live data.

## Troubleshooting

- **`401`** — your key is wrong, expired, or missing. Run `orioncli init` again or check `ORION_API_KEY`.
- **`429`** — you're sending requests faster than your key's rate limit allows. Back off and retry.
- **`command not found: orioncli`** — you ran the `npx github:…` form once and expected a global command. Install with `npm install -g` for that.

## License

MIT
