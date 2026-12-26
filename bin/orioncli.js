#!/usr/bin/env node
'use strict';

// orioncli — a lightweight, dependency-free CLI for the Orion API.
// Node >= 18 only (uses the global fetch and WHATWG URL). No third-party
// packages, no telemetry, no update checks: the only network calls are the
// Orion requests a command explicitly makes.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const readline = require('node:readline');

const pkg = require('../package.json');

const DEFAULT_API_URL = 'https://mainnet.g.orionhq.run';
const TOKEN_HEADER = 'x-orion-token';

function configDir() {
  const base = process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config');
  return path.join(base, 'orion');
}

function configPath() {
  return path.join(configDir(), 'config.json');
}

function readConfig() {
  try {
    const parsed = JSON.parse(fs.readFileSync(configPath(), 'utf8'));
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

// Resolution precedence, applied everywhere: environment variable first, then
// the config file written by `orioncli init`, then the built-in default (for the
// URL) or an error telling you how to set a key.
function resolveApiUrl(config) {
  return (process.env.ORION_API_URL || config.apiUrl || DEFAULT_API_URL).replace(/\/+$/, '');
}

function resolveApiKey(config) {
  return process.env.ORION_API_KEY || config.apiKey || null;
}

function fail(message, code = 1) {
  process.stderr.write(`error: ${message}\n`);
  process.exit(code);
}

function requireKey(config) {
  const key = resolveApiKey(config);
  if (!key) {
    fail('no API key found. Run `orioncli init` or set ORION_API_KEY.', 2);
  }
  return key;
}

async function apiGet(baseUrl, pathname, { key, query } = {}) {
  const target = new URL(baseUrl + pathname);
  if (query) {
    for (const [name, value] of Object.entries(query)) {
      if (value != null) target.searchParams.set(name, value);
    }
  }
  const headers = { accept: 'application/json', 'user-agent': `orioncli/${pkg.version}` };
  if (key) headers[TOKEN_HEADER] = key;

  let res;
  try {
    res = await fetch(target, { headers });
  } catch (err) {
    fail(`could not reach ${target.origin} (${err.message})`);
    return; // unreachable; fail() exits
  }

  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    // leave json null for non-JSON bodies (surfaced in error excerpts)
  }
  return { status: res.status, ok: res.ok, text, json };
}

function handleHttpError(res) {
  if (res.status === 401) {
    fail('API key rejected (401). Set a valid ORION_API_KEY or run `orioncli init`.');
  }
  const excerpt = (res.text || '').replace(/\s+/g, ' ').trim().slice(0, 400);
  fail(`request failed (${res.status})${excerpt ? ': ' + excerpt : ''}`);
}

function printJson(value) {
  process.stdout.write(JSON.stringify(value, null, 2) + '\n');
}

function row(label, value) {
  return `  ${String(label).padEnd(22)} ${value == null ? '' : value}`;
}

function seconds(value) {
  return value == null ? 'n/a' : `${value}s`;
}

function metaFooter(meta) {
  if (!meta) return null;
  const parts = [];
  if (meta.last_indexed_ledger != null) parts.push(`indexed @ ${meta.last_indexed_ledger}`);
  if (meta.as_of_ledger != null) parts.push(`as of ledger ${meta.as_of_ledger}`);
  if (meta.partial_result) parts.push('partial result');
  return parts.length ? `  (${parts.join(' | ')})` : null;
}

function parseLedger(value) {
  if (!/^\d+$/.test(String(value))) {
    fail(`--at-ledger must be a positive integer, got "${value}"`, 2);
  }
  return String(value);
}

function parseLimit(value) {
  if (!/^\d+$/.test(String(value)) || Number(value) < 1) {
    fail(`--limit must be a positive integer, got "${value}"`, 2);
  }
  return String(value);
}

async function cmdHealth(flags, config) {
  const url = resolveApiUrl(config);
  // /v1/health is unauthenticated, so this works before `orioncli init`.
  const res = await apiGet(url, '/v1/health');
  if (!res.ok) handleHttpError(res);
  if (flags.json) {
    printJson(res.json ?? res.text);
    return;
  }
  const data = res.json?.data ?? {};
  const meta = res.json?.meta ?? {};
  const lines = [`Orion API — ${url}`];
  lines.push(row('status', data.status ?? 'unknown'));
  lines.push(row('last indexed ledger', meta.last_indexed_ledger ?? 'unknown'));
  lines.push(row('data staleness', seconds(meta.data_staleness_seconds)));
  lines.push(row('oracle staleness', seconds(meta.oracle_staleness_seconds)));
  lines.push(row('database', data.database ?? 'unknown'));
  lines.push(row('cache', data.cache ?? 'unknown'));
  if (Array.isArray(data.adapters) && data.adapters.length) {
    lines.push('  adapters');
    for (const a of data.adapters) {
      lines.push(`    ${String(a.adapter_id ?? '?').padEnd(18)} ${a.status ?? '?'} (synced @ ${a.last_sync_ledger ?? '?'})`);
    }
  }
  process.stdout.write(lines.join('\n') + '\n');
}

async function cmdPositions(positional, flags, config) {
  const wallet = positional[0];
  if (!wallet) {
    fail('positions requires a wallet address. Usage: orioncli positions <wallet> [--at-ledger N]', 2);
  }
  const key = requireKey(config);
  const url = resolveApiUrl(config);
  const query = {};
  // The API's ledger-pin parameter is `as_of_ledger`. The aggregate positions
  // endpoint does not yet back point-in-time reads and answers a pinned request
  // with a 501 (surfaced verbatim by handleHttpError); per-protocol positions
  // and the activities feed do honor it.
  if (flags.atLedger != null) query.as_of_ledger = parseLedger(flags.atLedger);
  const res = await apiGet(url, `/v1/users/${encodeURIComponent(wallet)}/positions`, { key, query });
  if (!res.ok) handleHttpError(res);
  if (flags.json) {
    printJson(res.json ?? res.text);
    return;
  }
  const data = res.json?.data ?? {};
  const lines = [`Positions — ${data.address ?? wallet}`];
  lines.push(row('total value (USD)', data.total_value_usd ?? 'n/a'));
  lines.push(row('aggregate health', data.aggregate_health_factor ?? 'n/a'));
  lines.push(row('aggregate net APY', data.aggregate_net_apy ?? 'n/a'));
  const protocols = Array.isArray(data.protocols) ? data.protocols : [];
  if (!protocols.length) {
    lines.push('  (no open positions)');
  } else {
    lines.push('  protocols');
    const note = (text) => (text ? ` (${text})` : '');
    for (const p of protocols) {
      const pool = p.health_factor_pool && `pool ${p.health_factor_pool}`;
      lines.push(
        `    ${String(p.protocol_id ?? '?').padEnd(10)} deposited ${p.deposited_usd ?? 'n/a'}  borrowed ${p.borrowed_usd ?? 'n/a'}${note(p.totals_unavailable_reason)}  HF ${p.health_factor ?? 'n/a'}${note(p.health_factor_unavailable_reason ?? pool)}`
      );
    }
  }
  const footer = metaFooter(res.json?.meta);
  if (footer) lines.push(footer);
  process.stdout.write(lines.join('\n') + '\n');
}

async function cmdActivities(positional, flags, config) {
  const wallet = positional[0];
  if (!wallet) {
    fail('activities requires a wallet address. Usage: orioncli activities <wallet> [--limit N] [--at-ledger N]', 2);
  }
  const key = requireKey(config);
  const url = resolveApiUrl(config);
  const query = {};
  if (flags.limit != null) query.limit = parseLimit(flags.limit);
  // The activities feed honors `as_of_ledger`: it returns rows at or before the
  // pinned ledger, which makes a pinned read reproducible.
  if (flags.atLedger != null) query.as_of_ledger = parseLedger(flags.atLedger);
  const res = await apiGet(url, `/v1/users/${encodeURIComponent(wallet)}/activities`, { key, query });
  if (!res.ok) handleHttpError(res);
  if (flags.json) {
    printJson(res.json ?? res.text);
    return;
  }
  const data = res.json?.data ?? {};
  const rows = Array.isArray(data.activities) ? data.activities : [];
  const lines = [`Activities — ${data.address ?? wallet}  (${rows.length} row${rows.length === 1 ? '' : 's'})`];
  if (!rows.length) {
    lines.push('  (no activity)');
  } else {
    lines.push(`  ${'ledger'.padEnd(10)} ${'type'.padEnd(20)} ${'usd'.padStart(12)}  ${'asset'.padEnd(8)} tx`);
    for (const r of rows) {
      const ledger = String(r.ledger ?? '').padEnd(10);
      const type = String(r.activity_type ?? '').padEnd(20);
      const usd = String(r.usd_value ?? '—').padStart(12);
      const asset = String(r.asset_symbol ?? '—').padEnd(8);
      const tx = r.tx_hash ? String(r.tx_hash) : '—';
      lines.push(`  ${ledger} ${type} ${usd}  ${asset} ${tx}`);
    }
  }
  if (data.next_cursor) lines.push(`  next_cursor: ${data.next_cursor}`);
  const footer = metaFooter(res.json?.meta);
  if (footer) lines.push(footer);
  process.stdout.write(lines.join('\n') + '\n');
}

async function cmdProtocols(flags, config) {
  const key = requireKey(config);
  const url = resolveApiUrl(config);
  const res = await apiGet(url, '/v1/protocols', { key });
  if (!res.ok) handleHttpError(res);
  if (flags.json) {
    printJson(res.json ?? res.text);
    return;
  }
  const data = res.json?.data ?? {};
  const protocols = Array.isArray(data.protocols) ? data.protocols : [];
  const lines = [`Protocols (${protocols.length})`];
  for (const p of protocols) {
    const feed = p.has_activity_feed ? 'activity feed' : 'no feed';
    lines.push(`  ${String(p.protocol_id ?? '?').padEnd(10)} ${String(p.display_name ?? '').padEnd(18)} ${p.status ?? ''}  ${feed}`);
  }
  const footer = metaFooter(res.json?.meta);
  if (footer) lines.push(footer);
  process.stdout.write(lines.join('\n') + '\n');
}

// Shorten a long identifier (wasm hash, contract id) for a table cell while
// keeping both ends recognisable. Missing values render as an em dash; they
// are never filled in.
function shortId(value, head = 6, tail = 4) {
  if (value == null || value === '') return '—';
  const s = String(value);
  return s.length > head + tail + 1 ? `${s.slice(0, head)}…${s.slice(-tail)}` : s;
}

async function cmdContracts(positional, flags, config) {
  const protocol = positional[0];
  if (!protocol) {
    fail('contracts requires a protocol id. Usage: orioncli contracts <protocol> [--limit N]', 2);
  }
  const key = requireKey(config);
  const url = resolveApiUrl(config);
  const query = {};
  if (flags.limit != null) query.limit = parseLimit(flags.limit);
  const res = await apiGet(url, `/v1/protocols/${encodeURIComponent(protocol)}/contracts`, { key, query });
  if (!res.ok) handleHttpError(res);
  if (flags.json) {
    printJson(res.json ?? res.text);
    return;
  }
  const data = res.json?.data ?? {};
  const rows = Array.isArray(data.contracts) ? data.contracts : [];
  const lines = [`Contracts — ${data.protocol_id ?? protocol}  (${rows.length} contract${rows.length === 1 ? '' : 's'})`];
  if (!rows.length) {
    lines.push('  (no catalogued contracts)');
  } else {
    lines.push(
      `  ${'address'.padEnd(56)} ${'type'.padEnd(8)} ${'wasm_hash'.padEnd(11)} ${'factory'.padEnd(11)} ${'deploy ledger'.padEnd(13)} ${'deploy time'.padEnd(20)} discovered`
    );
    for (const c of rows) {
      const address = String(c.address ?? '').padEnd(56);
      const type = String(c.contract_type ?? '—').padEnd(8);
      const wasm = shortId(c.wasm_hash).padEnd(11);
      const factory = shortId(c.factory).padEnd(11);
      const deployLedger = String(c.deployment_ledger ?? '—').padEnd(13);
      const deployTime = String(c.deployment_time ?? '—').padEnd(20);
      const discovered = String(c.discovered_at_ledger ?? '—');
      lines.push(`  ${address} ${type} ${wasm} ${factory} ${deployLedger} ${deployTime} ${discovered}`);
    }
  }
  if (data.limit != null && rows.length >= data.limit) {
    lines.push(`  (first ${data.limit} shown; raise --limit, max 1000, for more)`);
  }
  const footer = metaFooter(res.json?.meta);
  if (footer) lines.push(footer);
  process.stdout.write(lines.join('\n') + '\n');
}

const SUSHI_USAGE = 'Usage: orioncli sushi positions <wallet> [--at-ledger N] | orioncli sushi pools';

// Raw integer amounts are scaled as text, because they exceed what a JS number
// holds. Without known decimals the raw integer is printed and marked as such.
function units(raw, decimals) {
  if (raw == null) return 'n/a';
  if (decimals == null) return raw === '0' ? '0' : `${raw} raw`;
  const digits = String(raw).padStart(decimals + 1, '0');
  const split = digits.length - decimals;
  const fraction = digits.slice(split).replace(/0+$/, '');
  return digits.slice(0, split) + (fraction ? `.${fraction}` : '');
}

// Anyone can issue a token with a well-known symbol, so the contract is what
// identifies it here. The symbol only follows as reported.
function reportedSymbol(token) {
  return token.symbol && token.symbol !== token.asset_address ? `  (reported symbol: ${token.symbol})` : '';
}

function feePercent(fee) {
  return fee == null ? 'fee n/a' : `fee ${fee / 10000}%`;
}

function count(rows, noun) {
  return `(${rows.length} ${noun}${rows.length === 1 ? '' : 's'})`;
}

function sushiPositionLines(p) {
  const range = p.in_range == null ? 'range status unknown' : p.in_range ? 'in range' : 'out of range';
  const lines = [
    `  ${p.token_id != null ? `#${p.token_id}` : p.position_id}  ${range}  ${feePercent(p.fee)}  ticks ${p.tick_lower ?? '?'} to ${p.tick_upper ?? '?'}, pool at ${p.pool_tick ?? '?'}`,
    `    pool ${p.pool_address}`,
  ];
  for (const t of p.tokens ?? []) {
    lines.push(
      `    ${t.asset_address}  ${units(t.amount, t.decimals)}  credited ${units(t.credited_uncollected, t.decimals)}${reportedSymbol(t)}`
    );
  }
  if (p.amount_unavailable_reason) lines.push(`    amounts unavailable: ${p.amount_unavailable_reason}`);
  lines.push(`    price at ledger ${p.price_ledger ?? 'n/a'}, credited at ledger ${p.snapshot_ledger ?? 'n/a'}`);
  return lines;
}

async function cmdSushi(positional, flags, config) {
  const [what, wallet] = positional;
  if (what !== 'pools' && !(what === 'positions' && wallet)) fail(SUSHI_USAGE, 2);
  const query = {};
  if (flags.atLedger != null) {
    if (what === 'pools') fail('sushi pools is latest-only; --at-ledger is not supported', 2);
    query.as_of_ledger = parseLedger(flags.atLedger);
  }
  const key = requireKey(config);
  const url = resolveApiUrl(config);
  const pathname =
    what === 'pools' ? '/v1/protocols/sushi/pools' : `/v1/users/${encodeURIComponent(wallet)}/positions/sushi`;
  const res = await apiGet(url, pathname, { key, query });
  if (res.status === 404) fail(`SushiSwap is not available on this Orion API yet (${url}).`);
  if (!res.ok) handleHttpError(res);
  if (flags.json) {
    printJson(res.json ?? res.text);
    return;
  }
  const data = res.json?.data ?? {};
  const lines = [];
  if (what === 'pools') {
    const pools = Array.isArray(data.pools) ? data.pools : [];
    lines.push(`SushiSwap pools  ${count(pools, 'pool')}`);
    for (const p of pools) {
      lines.push(`  ${p.pool_address}  ${feePercent(p.fee)}  tick ${p.tick ?? 'n/a'}  ledger ${p.snapshot_ledger ?? 'n/a'}`);
      for (const t of p.tokens ?? []) {
        lines.push(`    ${t.asset_address}  ${units(t.balance, t.decimals)}${reportedSymbol(t)}`);
      }
    }
  } else {
    const positions = Array.isArray(data.positions) ? data.positions : [];
    lines.push(`SushiSwap positions — ${data.address ?? wallet}  ${count(positions, 'open position')}`);
    if (!positions.length) lines.push('  (no open positions)');
    for (const p of positions) lines.push(...sushiPositionLines(p));
    if (positions.length) {
      lines.push('  "credited" is what the pool last credited and is still uncollected, not all fees owed');
    }
  }
  lines.push('  (no USD values for SushiSwap yet)');
  const footer = metaFooter(res.json?.meta);
  if (footer) lines.push(footer);
  process.stdout.write(lines.join('\n') + '\n');
}

// A line reader that works for both an interactive terminal and piped input.
// Node's readline drops a pending `question` callback when piped stdin reaches
// EOF, so instead we queue `line` events and hand them out one request at a
// time, resolving to null once the stream closes. `hidden` mutes readline's
// echo so a pasted key never lands on the terminal or in scrollback.
function createPrompter(rl) {
  const queue = [];
  const waiters = [];
  let closed = false;
  rl.on('line', (line) => {
    const waiter = waiters.shift();
    if (waiter) waiter(line);
    else queue.push(line);
  });
  rl.on('close', () => {
    closed = true;
    let waiter;
    while ((waiter = waiters.shift())) waiter(null);
  });
  const readLine = () => {
    if (queue.length) return Promise.resolve(queue.shift());
    if (closed) return Promise.resolve(null);
    return new Promise((resolve) => waiters.push(resolve));
  };
  return {
    async ask(promptText, { hidden = false } = {}) {
      let priorWriter;
      if (hidden) {
        priorWriter = rl._writeToOutput;
        rl._writeToOutput = () => {};
      }
      process.stdout.write(promptText);
      const line = await readLine();
      if (hidden) {
        rl._writeToOutput = priorWriter;
        process.stdout.write('\n');
      }
      return line == null ? '' : line.trim();
    },
  };
}

async function cmdInit() {
  const current = readConfig();
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const prompter = createPrompter(rl);

  process.stdout.write('Orion CLI setup\n\n');
  const defaultUrl = (process.env.ORION_API_URL || current.apiUrl || DEFAULT_API_URL).replace(/\/+$/, '');
  const url = ((await prompter.ask(`API URL [${defaultUrl}]: `)) || defaultUrl).replace(/\/+$/, '');
  const key = await prompter.ask('API key (input hidden): ', { hidden: true });
  rl.close();

  if (!key) fail('no API key entered; nothing written.', 2);

  process.stdout.write(`\nChecking ${url} …\n`);
  const health = await apiGet(url, '/v1/health');
  if (!health.ok) {
    fail(`could not reach a healthy Orion API at ${url} (health returned ${health.status}). Nothing written.`);
  }
  process.stdout.write(`  health: ${health.json?.data?.status ?? 'unknown'}\n`);

  // Validate the key against an authed endpoint so a bad key is rejected now,
  // not on the first real command.
  const check = await apiGet(url, '/v1/protocols', { key });
  if (check.status === 401) {
    fail('that API key was rejected (401). Check the key and run `orioncli init` again. Nothing written.');
  }
  if (!check.ok) {
    const excerpt = (check.text || '').replace(/\s+/g, ' ').trim().slice(0, 200);
    fail(`key check failed (${check.status})${excerpt ? ': ' + excerpt : ''}. Nothing written.`);
  }
  process.stdout.write('  key:    accepted\n');

  const dir = configDir();
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = configPath();
  fs.writeFileSync(file, JSON.stringify({ apiUrl: url, apiKey: key }, null, 2) + '\n', { mode: 0o600 });
  fs.chmodSync(file, 0o600); // enforce 600 regardless of umask
  process.stdout.write(`\nSaved ${file} (mode 600).\nTry: orioncli health\n`);
}

const USAGE = `orioncli — lightweight CLI for the Orion API

Usage:
  orioncli init                                             interactive first-run setup
  orioncli health                                           service health, last indexed ledger, lag
  orioncli positions <wallet> [--at-ledger N]               authed portfolio positions
  orioncli activities <wallet> [--limit N] [--at-ledger N]  authed activity feed
  orioncli protocols                                        supported protocol registry
  orioncli contracts <protocol> [--limit N]                 authed contract catalogue with deployment provenance
  orioncli sushi positions <wallet> [--at-ledger N]         open SushiSwap V3 positions with token amounts
  orioncli sushi pools                                      SushiSwap V3 pools with token balances

Flags:
  --json          print the raw JSON response
  --at-ledger N   pin the read to ledger N (API parameter: as_of_ledger)
  --limit N       cap rows: activities (server default 50, max 100),
                  contracts (server default 100, max 1000)
  -h, --help      show this help
  -v, --version   print the version

Config (precedence: env > config file > error):
  ORION_API_URL   base URL (default ${DEFAULT_API_URL})
  ORION_API_KEY   API key, sent as the ${TOKEN_HEADER} header
  config file     ~/.config/orion/config.json (written by \`orioncli init\`)
`;

function parseArgs(argv) {
  const flags = {};
  const positional = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--json') flags.json = true;
    else if (a === '-h' || a === '--help') flags.help = true;
    else if (a === '-v' || a === '--version') flags.version = true;
    else if (a === '--limit') flags.limit = argv[++i];
    else if (a.startsWith('--limit=')) flags.limit = a.slice('--limit='.length);
    else if (a === '--at-ledger') flags.atLedger = argv[++i];
    else if (a.startsWith('--at-ledger=')) flags.atLedger = a.slice('--at-ledger='.length);
    else if (a.startsWith('-')) fail(`unknown flag: ${a}`, 2);
    else positional.push(a);
  }
  return { positional, flags };
}

async function main() {
  const { positional, flags } = parseArgs(process.argv.slice(2));
  const command = positional.shift();

  if (flags.version) {
    process.stdout.write(pkg.version + '\n');
    return;
  }
  if (!command || flags.help) {
    process.stdout.write(USAGE);
    return;
  }

  const config = readConfig();
  switch (command) {
    case 'init':
      await cmdInit();
      break;
    case 'health':
      await cmdHealth(flags, config);
      break;
    case 'positions':
      await cmdPositions(positional, flags, config);
      break;
    case 'activities':
      await cmdActivities(positional, flags, config);
      break;
    case 'protocols':
      await cmdProtocols(flags, config);
      break;
    case 'contracts':
      await cmdContracts(positional, flags, config);
      break;
    case 'sushi':
      await cmdSushi(positional, flags, config);
      break;
    default:
      fail(`unknown command: ${command}\n\n${USAGE}`, 2);
  }
}

main().catch((err) => fail(err && err.message ? err.message : String(err)));
