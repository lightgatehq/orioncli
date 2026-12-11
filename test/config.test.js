'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { startMock, runCli, GOOD_TOKEN } = require('./helpers');

// Configuration precedence, exercised everywhere: env var > config file > error.

function tmpHome() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'orioncli-home-'));
}

function writeConfig(home, cfg) {
  const dir = path.join(home, '.config', 'orion');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(cfg));
}

test('environment variable supplies the key', async () => {
  const mock = await startMock();
  try {
    const home = tmpHome();
    const r = await runCli(['protocols'], {
      home,
      env: { ORION_API_URL: mock.url, ORION_API_KEY: GOOD_TOKEN },
    });
    assert.equal(r.code, 0, r.stderr);
    assert.match(r.stdout, /Protocols \(1\)/);
  } finally {
    await mock.close();
  }
});

test('config file supplies the key when no env var is set', async () => {
  const mock = await startMock();
  try {
    const home = tmpHome();
    writeConfig(home, { apiUrl: mock.url, apiKey: GOOD_TOKEN });
    const r = await runCli(['protocols'], { home });
    assert.equal(r.code, 0, r.stderr);
    assert.match(r.stdout, /Protocols \(1\)/);
    // the request reached the URL from the config file, authed by its key
    assert.equal(mock.requests.at(-1).token, GOOD_TOKEN);
  } finally {
    await mock.close();
  }
});

test('the env key overrides the config file (env > file)', async () => {
  const mock = await startMock();
  try {
    const home = tmpHome();
    writeConfig(home, { apiUrl: mock.url, apiKey: GOOD_TOKEN });
    const r = await runCli(['protocols'], { home, env: { ORION_API_KEY: 'wrong-key' } });
    assert.equal(r.code, 1);
    assert.match(r.stderr, /API key rejected \(401\)/);
    assert.equal(mock.requests.at(-1).token, 'wrong-key');
  } finally {
    await mock.close();
  }
});

test('no key anywhere is a clean error (the error branch)', async () => {
  const home = tmpHome();
  const r = await runCli(['protocols'], { home });
  assert.equal(r.code, 2);
  assert.match(r.stderr, /no API key found/);
});
