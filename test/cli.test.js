'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runCli } = require('./helpers');
const pkg = require('../package.json');

// Argument parsing and command dispatch — no network required: these paths
// resolve or reject before any request is made.

test('--version prints the package version', async () => {
  const r = await runCli(['--version']);
  assert.equal(r.code, 0, r.stderr);
  assert.equal(r.stdout.trim(), pkg.version);
  assert.equal(pkg.version, '0.2.1');
});

test('no command prints usage', async () => {
  const r = await runCli([]);
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stdout, /Usage:/);
  assert.match(r.stdout, /orioncli init/);
});

test('--help prints usage', async () => {
  const r = await runCli(['--help']);
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stdout, /Usage:/);
});

test('an unknown command exits 2', async () => {
  const r = await runCli(['frobnicate']);
  assert.equal(r.code, 2);
  assert.match(r.stderr, /unknown command: frobnicate/);
});

test('an unknown flag exits 2', async () => {
  const r = await runCli(['health', '--bogus']);
  assert.equal(r.code, 2);
  assert.match(r.stderr, /unknown flag: --bogus/);
});

test('--at-ledger rejects a non-integer before any request', async () => {
  const r = await runCli(['positions', 'GWALLET', '--at-ledger', 'abc'], {
    env: { ORION_API_KEY: 'k', ORION_API_URL: 'http://127.0.0.1:1' },
  });
  assert.equal(r.code, 2);
  assert.match(r.stderr, /--at-ledger must be a positive integer/);
});

test('--limit rejects a non-positive value before any request', async () => {
  const r = await runCli(['activities', 'GWALLET', '--limit', '0'], {
    env: { ORION_API_KEY: 'k', ORION_API_URL: 'http://127.0.0.1:1' },
  });
  assert.equal(r.code, 2);
  assert.match(r.stderr, /--limit must be a positive integer/);
});

test('positions without a wallet exits 2 with usage', async () => {
  const r = await runCli(['positions'], {
    env: { ORION_API_KEY: 'k', ORION_API_URL: 'http://127.0.0.1:1' },
  });
  assert.equal(r.code, 2);
  assert.match(r.stderr, /positions requires a wallet address/);
});

test('contracts without a protocol exits 2 with usage', async () => {
  const r = await runCli(['contracts'], {
    env: { ORION_API_KEY: 'k', ORION_API_URL: 'http://127.0.0.1:1' },
  });
  assert.equal(r.code, 2);
  assert.match(r.stderr, /contracts requires a protocol id/);
});

test('usage lists the contracts command', async () => {
  const r = await runCli(['--help']);
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stdout, /orioncli contracts <protocol> \[--limit N\]/);
});
