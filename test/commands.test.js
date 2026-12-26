'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { startMock, runCli, GOOD_TOKEN } = require('./helpers');
const fx = require('./fixtures');

const W = fx.WALLET;

// Command happy paths, flag plumbing, and error rendering, all against the local
// mock. Each run asserts both what the user sees and what the CLI sent upstream.

test('health renders the formatted view without a key', async () => {
  const mock = await startMock();
  try {
    const r = await runCli(['health'], { env: { ORION_API_URL: mock.url } });
    assert.equal(r.code, 0, r.stderr);
    assert.match(r.stdout, /status\s+ok/);
    assert.match(r.stdout, /last indexed ledger\s+65947183/);
    assert.equal(mock.requests.at(-1).path, '/v1/health');
    assert.equal(mock.requests.at(-1).token, null, 'health is unauthenticated');
  } finally {
    await mock.close();
  }
});

test('--json emits the raw response body', async () => {
  const mock = await startMock();
  try {
    const r = await runCli(['health', '--json'], { env: { ORION_API_URL: mock.url } });
    assert.equal(r.code, 0, r.stderr);
    const parsed = JSON.parse(r.stdout);
    assert.equal(parsed.data.status, 'ok');
  } finally {
    await mock.close();
  }
});

test('protocols dispatches to /v1/protocols with the token', async () => {
  const mock = await startMock();
  try {
    const r = await runCli(['protocols'], { env: { ORION_API_URL: mock.url, ORION_API_KEY: GOOD_TOKEN } });
    assert.equal(r.code, 0, r.stderr);
    assert.match(r.stdout, /Protocols \(1\)/);
    assert.match(r.stdout, /blend\s+Blend/);
    assert.equal(mock.requests.at(-1).path, '/v1/protocols');
  } finally {
    await mock.close();
  }
});

test('activities renders rows and plumbs --limit into the query', async () => {
  const mock = await startMock();
  try {
    const r = await runCli(['activities', W, '--limit', '3'], {
      env: { ORION_API_URL: mock.url, ORION_API_KEY: GOOD_TOKEN },
    });
    assert.equal(r.code, 0, r.stderr);
    assert.match(r.stdout, /\(3 rows\)/);
    // tx hashes are printed in full so they can be copied straight from the table
    for (const a of fx.activities.data.activities) {
      assert.ok(r.stdout.includes(a.tx_hash), `full tx hash ${a.tx_hash} in output`);
    }
    const last = mock.requests.at(-1);
    assert.equal(last.path, `/v1/users/${W}/activities`);
    assert.equal(last.query.limit, '3');
  } finally {
    await mock.close();
  }
});

test('activities plumbs --at-ledger through as as_of_ledger', async () => {
  const mock = await startMock();
  try {
    const r = await runCli(['activities', W, '--at-ledger', '65000000'], {
      env: { ORION_API_URL: mock.url, ORION_API_KEY: GOOD_TOKEN },
    });
    assert.equal(r.code, 0, r.stderr);
    assert.equal(mock.requests.at(-1).query.as_of_ledger, '65000000');
  } finally {
    await mock.close();
  }
});

test('positions renders the aggregate view', async () => {
  const mock = await startMock();
  try {
    const r = await runCli(['positions', W], {
      env: { ORION_API_URL: mock.url, ORION_API_KEY: GOOD_TOKEN },
    });
    assert.equal(r.code, 0, r.stderr);
    assert.match(r.stdout, /total value \(USD\)\s+37407\.99/);
    assert.equal(mock.requests.at(-1).path, `/v1/users/${W}/positions`);
    assert.equal(mock.requests.at(-1).query.as_of_ledger, undefined, 'no pin by default');
  } finally {
    await mock.close();
  }
});

test('positions prints n/a for a value the API could not calculate', async () => {
  const body = {
    data: {
      address: W,
      total_value_usd: null,
      protocols: [
        { protocol_id: 'blend', deposited_usd: null, borrowed_usd: null },
        { protocol_id: 'soroswap', deposited_usd: '12.5', borrowed_usd: '0' },
      ],
    },
  };
  const mock = await startMock({ override: () => ({ status: 200, body }) });
  try {
    const r = await runCli(['positions', W], {
      env: { ORION_API_URL: mock.url, ORION_API_KEY: GOOD_TOKEN },
    });
    assert.equal(r.code, 0, r.stderr);
    assert.match(r.stdout, /total value \(USD\)\s+n\/a/);
    assert.match(r.stdout, /blend\s+deposited n\/a  borrowed n\/a/);
    assert.match(r.stdout, /soroswap\s+deposited 12\.5  borrowed 0 /);
  } finally {
    await mock.close();
  }
});

test('positions names the pool of a health factor and the reason for a withheld value', async () => {
  const pool = 'CPOOL';
  const protocols = [
    { protocol_id: 'blend', deposited_usd: '10', borrowed_usd: '5', health_factor: '1.0014', health_factor_pool: pool },
    {
      protocol_id: 'other',
      deposited_usd: null,
      borrowed_usd: null,
      totals_unavailable_reason: 'backstop_value_unavailable',
      health_factor: null,
      health_factor_unavailable_reason: 'oracle_price_unavailable',
    },
    { protocol_id: 'soroswap', deposited_usd: '12.5', borrowed_usd: '0' },
  ];
  const mock = await startMock({ override: () => ({ status: 200, body: { data: { address: W, protocols } } }) });
  try {
    const r = await runCli(['positions', W], {
      env: { ORION_API_URL: mock.url, ORION_API_KEY: GOOD_TOKEN },
    });
    assert.equal(r.code, 0, r.stderr);
    assert.match(r.stdout, /blend .* HF 1\.0014 \(pool CPOOL\)\n/);
    assert.match(
      r.stdout,
      /other\s+deposited n\/a  borrowed n\/a \(backstop_value_unavailable\)  HF n\/a \(oracle_price_unavailable\)\n/
    );
    assert.match(r.stdout, /soroswap\s+deposited 12\.5  borrowed 0  HF n\/a\n/);
  } finally {
    await mock.close();
  }
});

test('positions --at-ledger surfaces the server 501 verbatim', async () => {
  const mock = await startMock();
  try {
    const r = await runCli(['positions', W, '--at-ledger', '65000000'], {
      env: { ORION_API_URL: mock.url, ORION_API_KEY: GOOD_TOKEN },
    });
    assert.equal(r.code, 1);
    assert.match(r.stderr, /request failed \(501\)/);
    assert.match(r.stderr, /as_of_ledger is not supported for aggregate positions yet/);
    assert.equal(mock.requests.at(-1).query.as_of_ledger, '65000000');
  } finally {
    await mock.close();
  }
});

test('a 401 renders the key-rejected guidance', async () => {
  const mock = await startMock();
  try {
    const r = await runCli(['protocols'], { env: { ORION_API_URL: mock.url, ORION_API_KEY: 'wrong-key' } });
    assert.equal(r.code, 1);
    assert.match(r.stderr, /API key rejected \(401\)\. Set a valid ORION_API_KEY or run `orioncli init`\./);
  } finally {
    await mock.close();
  }
});

test('a 429 passes the server rate-limit message through', async () => {
  const mock = await startMock({
    override: (req) => (req.path === '/v1/protocols' ? { status: 429, body: fx.rateLimited } : null),
  });
  try {
    const r = await runCli(['protocols'], { env: { ORION_API_URL: mock.url, ORION_API_KEY: GOOD_TOKEN } });
    assert.equal(r.code, 1);
    assert.match(r.stderr, /request failed \(429\)/);
    assert.match(r.stderr, /Rate limit exceeded\. Retry in 25 seconds/);
  } finally {
    await mock.close();
  }
});

test('contracts renders the catalogue with shortened provenance and plumbs --limit', async () => {
  const mock = await startMock();
  try {
    const r = await runCli(['contracts', 'blend', '--limit', '25'], {
      env: { ORION_API_URL: mock.url, ORION_API_KEY: GOOD_TOKEN },
    });
    assert.equal(r.code, 0, r.stderr);
    assert.match(r.stdout, /Contracts — blend\s+\(2 contracts\)/);
    const [withProvenance, withoutProvenance] = fx.contracts.data.contracts;
    // addresses are printed in full so they can be copied from the table
    assert.ok(r.stdout.includes(withProvenance.address));
    assert.ok(r.stdout.includes(withoutProvenance.address));
    assert.ok(r.stdout.includes('a41fc5…ffee'), 'wasm hash shortened');
    assert.ok(r.stdout.includes('CBLEND…AAAF'), 'factory shortened');
    assert.ok(r.stdout.includes('52011907'));
    assert.ok(r.stdout.includes('2025-04-24T09:41:37Z'));
    // missing provenance renders as a dash, never a made-up value
    const bare = r.stdout.split('\n').find((l) => l.includes(withoutProvenance.address));
    assert.match(bare, /pool\s+—\s+—\s+—\s+—\s+—\s*$/);
    const last = mock.requests.at(-1);
    assert.equal(last.path, '/v1/protocols/blend/contracts');
    assert.equal(last.token, GOOD_TOKEN);
    assert.equal(last.query.limit, '25');
  } finally {
    await mock.close();
  }
});

test('contracts --json emits the raw response with nulls intact', async () => {
  const mock = await startMock();
  try {
    const r = await runCli(['contracts', 'blend', '--json'], {
      env: { ORION_API_URL: mock.url, ORION_API_KEY: GOOD_TOKEN },
    });
    assert.equal(r.code, 0, r.stderr);
    const parsed = JSON.parse(r.stdout);
    assert.deepEqual(parsed, fx.contracts);
    assert.equal(parsed.data.contracts[1].factory, null);
    assert.equal(mock.requests.at(-1).query.limit, undefined, 'no limit unless asked');
  } finally {
    await mock.close();
  }
});

test('contracts surfaces an unknown protocol 404 verbatim', async () => {
  const mock = await startMock();
  try {
    const r = await runCli(['contracts', 'uniswap'], {
      env: { ORION_API_URL: mock.url, ORION_API_KEY: GOOD_TOKEN },
    });
    assert.equal(r.code, 1);
    assert.match(r.stderr, /request failed \(404\)/);
    assert.match(r.stderr, /not a recognised Orion protocol/);
  } finally {
    await mock.close();
  }
});

// SushiSwap. The two 404 bodies are what an API without SushiSwap data answers.
const POOL = 'CA3PZRINSFG2DUPLGG3XXOSUWEVWUQXEHRWCRNZJZTSS5KG6FGEHUMBZ';
const TOKEN0 = 'CCBNWP5L7ZSXA3DBWCMFAVKFVRW3ZHWO7B5J557W42O64DDZNPJP7VDS';
const TOKEN1 = 'CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75';

async function runSushi(args, status, body) {
  const mock = await startMock({ override: () => ({ status, body }) });
  try {
    const r = await runCli(['sushi', ...args], {
      env: { ORION_API_URL: mock.url, ORION_API_KEY: GOOD_TOKEN },
    });
    return { ...r, request: mock.requests.at(-1) };
  } finally {
    await mock.close();
  }
}

const sushiPosition = {
  position_id: 'pm:CMANAGER:7',
  pool_address: POOL,
  token_id: '7',
  fee: 3000,
  tick_lower: -60,
  tick_upper: 60,
  pool_tick: 12,
  in_range: true,
  price_ledger: 66139845,
  snapshot_ledger: 66138559,
  amount_unavailable_reason: null,
  tokens: [
    { asset_address: TOKEN0, symbol: 'USDC', decimals: 7, amount: '1267829776867', credited_uncollected: '0' },
    { asset_address: TOKEN1, symbol: null, decimals: null, amount: '42', credited_uncollected: '5' },
  ],
  net_usd: null,
};

test('sushi positions shows amounts, contracts and the ledger of the price', async () => {
  const r = await runSushi(['positions', W, '--at-ledger', '66139900'], 200, {
    data: { address: W, positions: [sushiPosition] },
    meta: { last_indexed_ledger: 66140000, as_of_ledger: 66139845 },
  });
  assert.equal(r.code, 0, r.stderr);
  assert.equal(r.request.path, `/v1/users/${W}/positions/sushi`);
  assert.equal(r.request.query.as_of_ledger, '66139900');
  assert.match(r.stdout, /1 open position\)/);
  assert.match(r.stdout, /#7\s+in range\s+fee 0\.3%\s+ticks -60 to 60, pool at 12/);
  assert.match(r.stdout, new RegExp(`pool\\s+${POOL}`));
  // The contract always leads; a symbol is only ever shown as reported.
  assert.match(r.stdout, new RegExp(`${TOKEN0} +126782\\.9776867 +credited 0 +\\(reported symbol: USDC\\)`));
  assert.match(r.stdout, new RegExp(`${TOKEN1} +42 raw +credited 5 raw\\n`));
  assert.match(r.stdout, /price at ledger 66139845, credited at ledger 66138559/);
  assert.match(r.stdout, /not all fees owed/);
  assert.doesNotMatch(r.stdout, /\$/);
});

test('sushi positions says why an amount is missing', async () => {
  const r = await runSushi(['positions', W], 200, {
    data: {
      address: W,
      positions: [{
        ...sushiPosition,
        token_id: null,
        in_range: null,
        price_ledger: null,
        amount_unavailable_reason: 'pool price unknown',
        tokens: sushiPosition.tokens.map((t) => ({ ...t, amount: null })),
      }],
    },
  });
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stdout, /pm:CMANAGER:7\s+range status unknown/);
  assert.match(r.stdout, new RegExp(`${TOKEN0} +n/a`));
  assert.match(r.stdout, /amounts unavailable: pool price unknown/);
});

test('sushi positions says so when there are none', async () => {
  const r = await runSushi(['positions', W], 200, { data: { address: W, positions: [] } });
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stdout, /no open positions/);
});

test('sushi pools lists every pool by contract', async () => {
  const r = await runSushi(['pools'], 200, {
    data: {
      protocol_id: 'sushi',
      pools: [{
        pool_address: POOL,
        fee: 500,
        tick: -61229,
        snapshot_ledger: 66139845,
        tokens: [
          { asset_address: TOKEN0, symbol: TOKEN0, decimals: 7, balance: '10000000' },
          { asset_address: TOKEN1, symbol: 'USDT', decimals: null, balance: '3' },
        ],
      }],
    },
  });
  assert.equal(r.code, 0, r.stderr);
  assert.equal(r.request.path, '/v1/protocols/sushi/pools');
  assert.match(r.stdout, /\(1 pool\)/);
  assert.match(r.stdout, new RegExp(`${POOL} +fee 0\\.05% +tick -61229 +ledger 66139845`));
  // A symbol that only repeats the contract is not worth printing.
  assert.match(r.stdout, new RegExp(`${TOKEN0} +1\\n`));
  assert.match(r.stdout, new RegExp(`${TOKEN1} +3 raw +\\(reported symbol: USDT\\)`));
});

test('sushi explains an API that does not serve it yet', async () => {
  for (const [args, message] of [
    [['positions', W], "protocol 'sushi' is not a recognised Orion protocol"],
    [['pools'], 'no such route'],
    [['pools', '--json'], 'no such route'],
  ]) {
    const r = await runSushi(args, 404, { error: { code: 'not_found', message } });
    assert.equal(r.code, 1);
    assert.match(r.stderr, /SushiSwap is not available on this Orion API yet/);
    assert.equal(r.stdout, '');
  }
});

test('sushi rejects incomplete or meaningless arguments before any request', async () => {
  for (const args of [[], ['nope'], ['positions'], ['pools', '--at-ledger', '5']]) {
    const r = await runSushi(args, 200, {});
    assert.equal(r.code, 2, args.join(' '));
    assert.equal(r.request, undefined);
  }
});
