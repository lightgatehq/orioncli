'use strict';

// Response bodies mirroring real Orion API shapes captured from live mainnet
// probes, redacted: no API keys, synthetic transaction hashes. Used only by the
// test mock server; never shipped in the package.

const WALLET = 'GDL75PXBUUMD43KPEMAIVHJVP2KG3EQCPJ3NYKK444M55FXAD6RKOZCJ';

module.exports = {
  WALLET,

  health: {
    data: {
      status: 'ok',
      database: 'ok',
      cache: 'not_configured',
      adapters: [{ adapter_id: 'blend', status: 'synced', last_sync_ledger: 65947183 }],
    },
    meta: {
      last_indexed_ledger: 65947183,
      data_staleness_seconds: 58,
      oracle_staleness_seconds: null,
    },
  },

  protocols: {
    data: {
      protocols: [
        { protocol_id: 'blend', display_name: 'Blend', status: 'supported', has_activity_feed: true },
      ],
    },
    meta: { last_indexed_ledger: 65947307, partial_result: true },
  },

  positions: {
    data: {
      address: WALLET,
      total_value_usd: '37407.9946173316447',
      aggregate_health_factor: '1.0154789232202829532353002339',
      aggregate_net_apy: '0',
      protocols: [
        {
          protocol_id: 'blend',
          deposited_usd: '336231.1217975771883',
          borrowed_usd: '298823.1271802455436',
          health_factor: '1.015478923220282953',
        },
      ],
    },
    meta: { last_indexed_ledger: 65947245, partial_result: true },
  },

  activities: {
    data: {
      address: WALLET,
      activities: [
        { ledger: 65510135, activity_type: 'withdraw_collateral', usd_value: null, asset_symbol: 'USDC', tx_hash: '620ef0f1bc70000000000000000000000000000000000000000000000000000' },
        { ledger: 65481225, activity_type: 'withdraw_collateral', usd_value: null, asset_symbol: 'USDC', tx_hash: '1e0a72efaabd00000000000000000000000000000000000000000000000000' },
        { ledger: 65407696, activity_type: 'supply_collateral', usd_value: null, asset_symbol: 'USDC', tx_hash: 'c8560ebadbfc00000000000000000000000000000000000000000000000000' },
      ],
      next_cursor: 'act:v1:1794324522:0:793860',
    },
    meta: { last_indexed_ledger: 65947245 },
  },

  // Shape of GET /v1/protocols/{id}/contracts. Synthetic addresses and hashes;
  // the second entry has no recorded provenance, which the API serves as null.
  contracts: {
    data: {
      protocol_id: 'blend',
      limit: 100,
      offset: 0,
      contracts: [
        {
          address: 'CBLENDPOOLAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
          contract_type: 'pool',
          name: 'Blend USDC Pool',
          version: 'v2',
          status: 'active',
          wasm_hash: 'a41fc53d00000000000000000000000000000000000000000000000000c0ffee',
          factory: 'CBLENDFACTORYAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAF',
          deployment_ledger: 52011907,
          deployment_time: '2025-04-24T09:41:37Z',
          discovered_at_ledger: 52011907,
          last_write_ledger: 65947183,
          position_types: ['supply', 'collateral', 'liability', 'backstop'],
        },
        {
          address: 'CBLENDPOOLBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB',
          contract_type: 'pool',
          name: 'Blend XLM Pool',
          version: 'v2',
          status: 'on_ice',
          wasm_hash: null,
          factory: null,
          deployment_ledger: null,
          deployment_time: null,
          discovered_at_ledger: null,
          last_write_ledger: null,
          position_types: ['supply', 'collateral', 'liability', 'backstop'],
        },
      ],
    },
    meta: { last_indexed_ledger: 65947183 },
  },

  // Verbatim server error bodies. Kept as strings so the CLI's excerpt-based
  // passthrough is exercised exactly as it is against the live API.
  positions501: '{"error":{"code":"not_implemented","message":"as_of_ledger is not supported for aggregate positions yet; position_summaries are current-state only"}}',
  rateLimited: '{"code":"rate_limited","message":"Rate limit exceeded. Retry in 25 seconds, or contact partnerships@lightgate.xyz to raise the quota."}',
  unauthorized: { error: { code: 'unauthorized', message: 'invalid or missing token' } },
  unknownProtocol: '{"error":{"code":"not_found","message":"protocol \'uniswap\' is not a recognised Orion protocol"}}',
};
